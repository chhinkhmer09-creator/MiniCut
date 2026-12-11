import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import {
  AspectRatioPreset,
  AudioClip,
  CanvasBackground,
  ClipFilters,
  ClipPlacement,
  ExportFps,
  ExportResolution,
  ExportVideoCodec,
  MediaSource,
  OverlayItem,
  ShapeItem,
  TextOverlay,
  TurboPipelineMetrics,
  VideoEffectItem,
} from '../types/editor';
import {
  ExportCapabilities,
  exportProjectToMp4,
  getExportDimensions,
  probeExportCapabilities,
} from './exporter';
import { getTargetVideoBitrate } from './exportStorage';
import { DEFAULT_CHROMA_KEY, DEFAULT_FILTERS, loadMediaSource } from './video';

export interface BenchmarkEngineRun {
  mode: 'legacy' | 'turbo';
  label: string;
  elapsedSec: number;
  achievedFps: number;
  realtimeMultiplier: number;
  outputBytes: number;
  achievedMbps: number;
  engineUsed: string;
  metrics?: TurboPipelineMetrics;
  mp4ValidSignature: boolean;
}

export interface ReferenceEditorRecord {
  editorName: string;
  measuredSeconds: number | null;
}

export interface TurboBenchmarkReport {
  timestampIso: string;
  userAgent: string;
  resolution: ExportResolution;
  fps: ExportFps;
  codec: ExportVideoCodec;
  targetBitrateMbps: number;
  clipDurationSec: number;
  sourceName: string;
  sourceBytes: number;
  capabilities: ExportCapabilities;
  legacyRun: BenchmarkEngineRun | null;
  turboRun: BenchmarkEngineRun | null;
  speedupFactor: number | null; // legacyElapsed / turboElapsed
  referenceEditors: ReferenceEditorRecord[];
}

async function verifyMp4HeaderSignature(blob: Blob): Promise<boolean> {
  if (blob.size < 24) return false;
  try {
    const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    const boxType = String.fromCharCode(head[4], head[5], head[6], head[7]);
    return boxType === 'ftyp' || boxType === 'moov' || boxType === 'mdat';
  } catch {
    return false;
  }
}

/**
 * Generates a real deterministic MP4 H.264 reference clip on-device so users can
 * benchmark MiniCut Turbo vs Legacy and export the identical file for CapCut/VN testing.
 */
export async function generateReferenceBenchmarkVideo(options: {
  resolution: ExportResolution;
  fps: ExportFps;
  durationSec?: number;
  onStatus?: (msg: string) => void;
  signal?: AbortSignal;
}): Promise<MediaSource> {
  const { resolution, fps, durationSec = 5, onStatus, signal } = options;
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error('Browser នេះមិនគាំទ្រ WebCodecs ដើម្បីបង្កើតវីដេអូសាកល្បងទេ។');
  }

  const { width, height } = getExportDimensions('16:9', resolution);
  const bitrate = getTargetVideoBitrate(resolution, false, 'h264', fps);
  const totalFrames = Math.max(1, Math.round(durationSec * fps));
  const frameUs = Math.round(1_000_000 / fps);

  onStatus?.(`កំពុងបង្កើតវីដេអូសាកល្បង ${width}x${height} ${fps}fps...`);

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height, frameRate: fps },
    fastStart: 'in-memory',
  });

  const codecCandidates = ['avc1.64002a', 'avc1.4d002a', 'avc1.42001f'];
  let chosenCodec = 'avc1.42001f';
  for (const c of codecCandidates) {
    try {
      const sup = await VideoEncoder.isConfigSupported({
        codec: c,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (sup.supported) {
        chosenCodec = c;
        break;
      }
    } catch {
      // ignore
    }
  }

  let encErr: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encErr = err instanceof Error ? err : new Error(String(err));
    },
  });
  encoder.configure({
    codec: chosenCodec,
    width,
    height,
    bitrate,
    framerate: fps,
  });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false })!;

  try {
    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) throw new Error('បានបោះបង់ការបង្កើតវីដេអូសាកល្បង។');
      if (encErr) throw encErr;

      const p = f / totalFrames;
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, `hsl(${Math.round(p * 260)}, 70%, 24%)`);
      grad.addColorStop(1, `hsl(${Math.round((p * 260 + 120) % 360)}, 75%, 36%)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Moving high-contrast bars to stress hardware decode/encode motion estimation
      const barX = ((p * 2.5) % 1) * (width - width * 0.14);
      ctx.fillStyle = '#14B8A6';
      ctx.fillRect(barX, height * 0.2, width * 0.14, height * 0.6);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `bold ${Math.round(height * 0.065)}px monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(
        `MINICUT BENCHMARK · ${width}x${height} · ${fps}FPS · F${f + 1}/${totalFrames}`,
        width / 2,
        height * 0.52,
      );

      while (encoder.encodeQueueSize >= 6 && !signal?.aborted && !encErr) {
        await new Promise((r) => setTimeout(r, 8));
      }

      const frame = new VideoFrame(canvas, {
        timestamp: f * frameUs,
        duration: frameUs,
      });
      encoder.encode(frame, { keyFrame: f % fps === 0 });
      frame.close();
    }

    await encoder.flush();
    if (encErr) throw encErr;
    muxer.finalize();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
    canvas.width = 1;
    canvas.height = 1;
  }

  const file = new File(
    [target.buffer],
    `minicut-ref-${resolution}-${fps}fps-${durationSec}s.mp4`,
    { type: 'video/mp4' },
  );
  return loadMediaSource(file);
}

export async function runTurboBenchmark(options: {
  source: MediaSource;
  aspectRatio: AspectRatioPreset;
  resolution: ExportResolution;
  fps: ExportFps;
  codec: ExportVideoCodec;
  maxDurationSec?: number;
  filters?: ClipFilters;
  texts?: TextOverlay[];
  overlays?: OverlayItem[];
  audioClips?: AudioClip[];
  videoEffects?: VideoEffectItem[];
  shapes?: ShapeItem[];
  sources?: Record<string, MediaSource>;
  onStageProgress: (stage: string, percent: number) => void;
  signal: AbortSignal;
}): Promise<TurboBenchmarkReport> {
  const {
    source,
    aspectRatio,
    resolution,
    fps,
    codec,
    maxDurationSec = 6,
    filters = { ...DEFAULT_FILTERS, preset: 'vivid', contrast: 8, vignette: 18 },
    texts,
    overlays = [],
    audioClips = [],
    videoEffects = [],
    shapes = [],
    sources,
    onStageProgress,
    signal,
  } = options;

  const caps = await probeExportCapabilities(aspectRatio);
  const clipDurationSec = Math.max(1, Math.min(source.duration, maxDurationSec));
  const targetBitrateMbps = Number(
    (getTargetVideoBitrate(resolution, false, codec, fps) / 1_000_000).toFixed(2),
  );

  const benchSources: Record<string, MediaSource> = sources
    ? { ...sources, [source.id]: source }
    : { [source.id]: source };

  const benchPlacement: ClipPlacement = {
    clip: {
      id: 'bench_clip_1',
      sourceId: source.id,
      trimStart: 0,
      trimEnd: clipDurationSec,
      speed: 1,
      reversed: false,
      volume: 1,
      muted: false,
      filters,
      effect: 'none',
      transitionIn: 'none',
      transitionDuration: 0.4,
      keyframes: [],
      ...(DEFAULT_CHROMA_KEY ? {} : {}),
    },
    source,
    timelineStart: 0,
    timelineEnd: clipDurationSec,
    timelineDuration: clipDurationSec,
  };

  const benchTexts: TextOverlay[] =
    texts && texts.length > 0
      ? texts.filter((tx) => tx.startTime < clipDurationSec)
      : [
          {
            id: 'bench_txt_1',
            text: 'MiniCut Turbo Benchmark',
            x: 0.5,
            y: 0.85,
            scale: 1,
            rotation: 0,
            fontFamily: 'Kantumruy Pro',
            fontSize: 44,
            fontWeight: 700,
            color: '#FFFFFF',
            strokeColor: '#000000',
            strokeWidth: 4,
            shadowEnabled: true,
            bgEnabled: false,
            bgColor: '#000000',
            align: 'center',
            animation: 'none',
            startTime: 0,
            endTime: clipDurationSec,
          },
        ];

  const background: CanvasBackground = { mode: 'blur', color: '#050709' };

  const executeRun = async (mode: 'legacy' | 'turbo'): Promise<BenchmarkEngineRun> => {
    const label =
      mode === 'turbo'
        ? 'MiniCut Turbo (HW VideoDecoder + WebGL2 GPU)'
        : 'Legacy Engine (DOM Seek + Canvas2D)';
    const t0 = performance.now();
    const res = await exportProjectToMp4({
      aspectRatio,
      background,
      resolution,
      fps,
      videoCodec: codec,
      fastMode: false,
      engineMode: mode,
      placements: [benchPlacement],
      overlays,
      texts: benchTexts,
      audioClips,
      videoEffects,
      shapes,
      sources: benchSources,
      originalAudioVolume: 1,
      originalAudioMuted: false,
      totalDuration: clipDurationSec,
      onProgress: (p) => {
        const base = mode === 'legacy' ? 0 : 50;
        onStageProgress(
          `${label} · ${p.percent}%`,
          Math.round(base + p.percent * 0.5),
        );
      },
      signal,
    });
    const elapsedSec = Math.max(0.01, (performance.now() - t0) / 1000);
    const totalFrames = Math.max(1, Math.ceil(clipDurationSec * fps));
    const achievedFps = Number((totalFrames / elapsedSec).toFixed(2));
    const realtimeMultiplier = Number((clipDurationSec / elapsedSec).toFixed(2));
    const achievedMbps = Number(
      (((res.blob.size * 8) / clipDurationSec) / 1_000_000).toFixed(2),
    );
    const mp4ValidSignature = await verifyMp4HeaderSignature(res.blob);
    const outputBytes = res.blob.size;
    await res.cleanup?.().catch(() => {});

    return {
      mode,
      label,
      elapsedSec: Number(elapsedSec.toFixed(2)),
      achievedFps,
      realtimeMultiplier,
      outputBytes,
      achievedMbps,
      engineUsed: res.engineUsed || label,
      metrics: res.metrics,
      mp4ValidSignature,
    };
  };

  let legacyRun: BenchmarkEngineRun | null = null;
  let turboRun: BenchmarkEngineRun | null = null;

  onStageProgress('កំពុងសាកល្បង Legacy Seek + Canvas2D...', 2);
  legacyRun = await executeRun('legacy');

  if (signal.aborted) throw new Error('បានបោះបង់ Benchmark។');

  onStageProgress('កំពុងសាកល្បង MiniCut Turbo Engine...', 52);
  turboRun = await executeRun('turbo');

  const speedupFactor =
    legacyRun && turboRun && turboRun.elapsedSec > 0
      ? Number((legacyRun.elapsedSec / turboRun.elapsedSec).toFixed(2))
      : null;

  return {
    timestampIso: new Date().toISOString(),
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
    resolution,
    fps,
    codec,
    targetBitrateMbps,
    clipDurationSec,
    sourceName: source.name,
    sourceBytes: source.file.size,
    capabilities: caps,
    legacyRun,
    turboRun,
    speedupFactor,
    referenceEditors: [
      { editorName: 'CapCut', measuredSeconds: null },
      { editorName: 'VN / InShot', measuredSeconds: null },
    ],
  };
}
