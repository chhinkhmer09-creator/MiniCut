import { FFmpeg } from '@ffmpeg/ffmpeg';
import { Muxer, StreamTarget } from 'mp4-muxer';
import {
  AspectRatioPreset,
  AudioClip,
  CanvasBackground,
  ClipPlacement,
  ExportFps,
  ExportProgress,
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
  createStreamingAudioMixer,
  encodeWavFromAudioBuffer,
  StreamingAudioMixer,
} from './audioAnalysis';
import {
  createStreamingMp4Sink,
  estimateExportBytes,
  formatBytes,
  getTargetVideoBitrate,
  probeDeviceExportResources,
  StreamingMp4Sink,
} from './exportStorage';
import {
  clamp,
  evaluateKeyframes,
  findPlacementAtTime,
  getAspectRatioNumber,
} from './time';
import {
  applyChromaKeyToContext,
  buildCssFilter,
  seekVideo,
} from './video';
import { drawKhmerTextOverlayToCanvas } from './khmerTypography';
import {
  evaluateStickerAnimation,
  renderBuiltinStickerToTransparentCanvas,
} from './stickerCatalog';
import {
  applyOpticalVideoEffectsToCanvas,
  combineCssFilters,
  computeEffectiveVisualSourceTime,
  evaluateActiveEffectsStage,
  renderVideoEffectsOverlayCanvas,
} from './videoEffects';
import { drawShapeItemToCanvas } from './shapeEffects';
import { TurboVideoDecoderPool } from './turboDecoder';
import { detectWebGl2GpuRenderer, TurboGlRenderer } from './turboGlRenderer';

export const MAX_EXPORT_DURATION_SEC = 3600; // 60 minutes recommended threshold
export const MAX_EXPORT_HARD_LIMIT_SEC = 10800; // 180 minutes when OPFS + storage allow

export interface ExportPauseController {
  readonly isPaused: boolean;
  waitIfPaused: () => Promise<void>;
}

let activeExportLock = false;
export function isExportRunning(): boolean {
  return activeExportLock;
}

export interface ExportResult {
  blob: Blob;
  extension: 'mp4' | 'webm';
  cleanup?: () => Promise<void>;
  engineUsed?: string;
  metrics?: TurboPipelineMetrics;
}

const ASSET_DB_NAME = 'minicut_assets_db';
const ASSET_DB_VERSION = 1;
const ASSET_STORE = 'assets';
const CACHE_NAME = 'minicut-ffmpeg-core-v1';

let sharedFfmpeg: FFmpeg | null = null;
let ffmpegListenerAttached = false;
let activeProgressCallback: ((p: number) => void) | null = null;
let activeTotalFramesForLog = 1;
let cachedWorkerBlobUrl: string | null = null;
let cachedCoreBlobUrl: string | null = null;
let cachedWasmBlobUrl: string | null = null;

function openAssetDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(ASSET_DB_NAME, ASSET_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ASSET_STORE)) {
        db.createObjectStore(ASSET_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readAssetFromIdb(key: string): Promise<ArrayBuffer | null> {
  try {
    const db = await openAssetDb();
    const buf = await new Promise<ArrayBuffer | null>((resolve) => {
      const tx = db.transaction(ASSET_STORE, 'readonly');
      const req = tx.objectStore(ASSET_STORE).get(key);
      req.onsuccess = () =>
        resolve(req.result instanceof ArrayBuffer ? req.result : null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return buf;
  } catch {
    return null;
  }
}

async function writeAssetToIdb(key: string, buf: ArrayBuffer): Promise<void> {
  try {
    const db = await openAssetDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(ASSET_STORE, 'readwrite');
      tx.objectStore(ASSET_STORE).put(buf, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB quota errors
  }
}

async function ensureCachedAssetBytes(relativePath: string): Promise<ArrayBuffer> {
  const fromIdb = await readAssetFromIdb(relativePath);
  if (fromIdb && fromIdb.byteLength > 0) {
    return fromIdb;
  }

  const fullUrl = new URL(relativePath, window.location.origin).href;

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(fullUrl);
      if (cached && cached.ok) {
        const buf = await cached.arrayBuffer();
        if (buf.byteLength > 0) {
          void writeAssetToIdb(relativePath, buf.slice(0));
          return buf;
        }
      }
    } catch {
      // Ignore CacheStorage read error
    }
  }

  const resp = await fetch(fullUrl);
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} (${relativePath})`);
  }
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(fullUrl, resp.clone());
    } catch {
      // Ignore CacheStorage write errors
    }
  }
  const buf = await resp.arrayBuffer();
  if (buf.byteLength > 0) {
    void writeAssetToIdb(relativePath, buf.slice(0));
  }
  return buf;
}

async function fetchLocalAsBlobUrl(
  relativePath: string,
  mimeType: string,
): Promise<string> {
  const buf = await ensureCachedAssetBytes(relativePath);
  return URL.createObjectURL(new Blob([buf], { type: mimeType }));
}

function getInlineFfmpegWorkerUrl(): string {
  if (cachedWorkerBlobUrl) return cachedWorkerBlobUrl;
  const workerSource = `
const FFMessageType = {
  LOAD: "LOAD",
  EXEC: "EXEC",
  FFPROBE: "FFPROBE",
  WRITE_FILE: "WRITE_FILE",
  READ_FILE: "READ_FILE",
  DELETE_FILE: "DELETE_FILE",
  RENAME: "RENAME",
  CREATE_DIR: "CREATE_DIR",
  LIST_DIR: "LIST_DIR",
  DELETE_DIR: "DELETE_DIR",
  ERROR: "ERROR",
  DOWNLOAD: "DOWNLOAD",
  PROGRESS: "PROGRESS",
  LOG: "LOG",
  MOUNT: "MOUNT",
  UNMOUNT: "UNMOUNT"
};
const ERROR_UNKNOWN_MESSAGE_TYPE = new Error("unknown message type");
const ERROR_NOT_LOADED = new Error("ffmpeg is not loaded");
const ERROR_IMPORT_FAILURE = new Error("failed to import ffmpeg-core.js");
let ffmpeg;

const load = async ({ coreURL: _coreURL, wasmURL: _wasmURL, workerURL: _workerURL }) => {
  const first = !ffmpeg;
  try {
    importScripts(_coreURL);
  } catch {
    self.createFFmpegCore = (await import(_coreURL)).default;
    if (!self.createFFmpegCore) {
      throw ERROR_IMPORT_FAILURE;
    }
  }
  const coreURL = _coreURL;
  const wasmURL = _wasmURL ? _wasmURL : _coreURL.replace(/.js$/g, ".wasm");
  const workerURL = _workerURL ? _workerURL : _coreURL.replace(/.js$/g, ".worker.js");
  ffmpeg = await self.createFFmpegCore({
    mainScriptUrlOrBlob: coreURL + "#" + btoa(JSON.stringify({ wasmURL, workerURL })),
  });
  ffmpeg.setLogger((data) => self.postMessage({ type: FFMessageType.LOG, data }));
  ffmpeg.setProgress((data) => self.postMessage({ type: FFMessageType.PROGRESS, data }));
  return first;
};

self.onmessage = async ({ data: { id, type, data: _data } }) => {
  const trans = [];
  let data;
  try {
    if (type !== FFMessageType.LOAD && !ffmpeg) throw ERROR_NOT_LOADED;
    switch (type) {
      case FFMessageType.LOAD:
        data = await load(_data);
        break;
      case FFMessageType.EXEC: {
        ffmpeg.setTimeout(_data.timeout ?? -1);
        ffmpeg.exec(..._data.args);
        data = ffmpeg.ret;
        ffmpeg.reset();
        break;
      }
      case FFMessageType.FFPROBE: {
        ffmpeg.setTimeout(_data.timeout ?? -1);
        ffmpeg.ffprobe(..._data.args);
        data = ffmpeg.ret;
        ffmpeg.reset();
        break;
      }
      case FFMessageType.WRITE_FILE:
        ffmpeg.FS.writeFile(_data.path, _data.data);
        data = true;
        break;
      case FFMessageType.READ_FILE:
        data = ffmpeg.FS.readFile(_data.path, { encoding: _data.encoding });
        break;
      case FFMessageType.DELETE_FILE:
        ffmpeg.FS.unlink(_data.path);
        data = true;
        break;
      case FFMessageType.RENAME:
        ffmpeg.FS.rename(_data.oldPath, _data.newPath);
        data = true;
        break;
      case FFMessageType.CREATE_DIR:
        ffmpeg.FS.mkdir(_data.path);
        data = true;
        break;
      case FFMessageType.LIST_DIR: {
        const names = ffmpeg.FS.readdir(_data.path);
        const nodes = [];
        for (const name of names) {
          const stat = ffmpeg.FS.stat(_data.path + "/" + name);
          nodes.push({ name, isDir: ffmpeg.FS.isDir(stat.mode) });
        }
        data = nodes;
        break;
      }
      case FFMessageType.DELETE_DIR:
        ffmpeg.FS.rmdir(_data.path);
        data = true;
        break;
      case FFMessageType.MOUNT: {
        const fs = ffmpeg.FS.filesystems[_data.fsType];
        if (!fs) { data = false; break; }
        ffmpeg.FS.mount(fs, _data.options, _data.mountPoint);
        data = true;
        break;
      }
      case FFMessageType.UNMOUNT:
        ffmpeg.FS.unmount(_data.mountPoint);
        data = true;
        break;
      default:
        throw ERROR_UNKNOWN_MESSAGE_TYPE;
    }
  } catch (e) {
    self.postMessage({
      id,
      type: FFMessageType.ERROR,
      data: e ? e.toString() : "unknown error",
    });
    return;
  }
  if (data instanceof Uint8Array) {
    trans.push(data.buffer);
  }
  self.postMessage({ id, type, data }, trans);
};
`;
  cachedWorkerBlobUrl = URL.createObjectURL(
    new Blob([workerSource], { type: 'text/javascript' }),
  );
  return cachedWorkerBlobUrl;
}

let warmStarted = false;
export function warmFfmpegCache(): void {
  if (warmStarted || typeof window === 'undefined') return;
  warmStarted = true;
  void ensureCachedAssetBytes('/ffmpeg/ffmpeg-core.js').catch(() => {});
  void ensureCachedAssetBytes('/ffmpeg/ffmpeg-core.wasm').catch(() => {});
}

function setFfmpegProgressScope(
  onProgress: ((p: number) => void) | null,
  totalFramesForLog: number,
): void {
  activeProgressCallback = onProgress;
  activeTotalFramesForLog = Math.max(1, totalFramesForLog);
}

async function getLoadedFfmpeg(
  onProgress: (p: number) => void,
  totalFramesForLog: number,
  updateProgressScope = true,
): Promise<FFmpeg> {
  if (!sharedFfmpeg) {
    sharedFfmpeg = new FFmpeg();
    ffmpegListenerAttached = false;
  }
  const ff = sharedFfmpeg;
  if (updateProgressScope) {
    setFfmpegProgressScope(onProgress, totalFramesForLog);
  }

  if (!ffmpegListenerAttached) {
    ffmpegListenerAttached = true;
    ff.on('progress', ({ progress }) => {
      if (Number.isFinite(progress) && progress >= 0 && progress <= 1.05) {
        activeProgressCallback?.(clamp(Math.round(progress * 100), 0, 100));
      }
    });
    ff.on('log', ({ message }) => {
      const m = /frame=\s*(\d+)/.exec(message);
      if (m) {
        const frameNum = parseInt(m[1], 10);
        if (Number.isFinite(frameNum) && activeTotalFramesForLog > 0) {
          activeProgressCallback?.(
            clamp(Math.round((frameNum / activeTotalFramesForLog) * 100), 0, 100),
          );
        }
      }
    });
  }

  if (!ff.loaded) {
    try {
      const classWorkerURL = getInlineFfmpegWorkerUrl();
      if (!cachedCoreBlobUrl) {
        cachedCoreBlobUrl = await fetchLocalAsBlobUrl(
          '/ffmpeg/ffmpeg-core.js',
          'text/javascript',
        );
      }
      if (!cachedWasmBlobUrl) {
        cachedWasmBlobUrl = await fetchLocalAsBlobUrl(
          '/ffmpeg/ffmpeg-core.wasm',
          'application/wasm',
        );
      }
      await ff.load({
        classWorkerURL,
        coreURL: cachedCoreBlobUrl,
        wasmURL: cachedWasmBlobUrl,
      });
    } catch (err) {
      sharedFfmpeg = null;
      ffmpegListenerAttached = false;
      throw err;
    }
  }
  return ff;
}

export function getExportDimensions(
  aspectRatio: AspectRatioPreset,
  resolution: ExportResolution,
): { width: number; height: number } {
  const shortSide =
    resolution === '2160p'
      ? 2160
      : resolution === '1440p'
        ? 1440
        : resolution === '1080p'
          ? 1080
          : resolution === '720p'
            ? 720
            : 480;
  const ratio = getAspectRatioNumber(aspectRatio);
  let width: number;
  let height: number;
  if (ratio >= 1) {
    height = shortSide;
    width = Math.round(height * ratio);
  } else {
    width = shortSide;
    height = Math.round(width / ratio);
  }
  return {
    width: width % 2 === 0 ? width : width + 1,
    height: height % 2 === 0 ? height : height + 1,
  };
}

export interface ExportCapabilities {
  supports2k: boolean;
  supports4k: boolean;
  supports60fps: boolean;
  supportsWebCodecs: boolean;
  supportsH264: boolean;
  supportsH265: boolean;
  supportsHardwareH264: boolean;
  supportsHardwareH265: boolean;
  supportsHardwareDecode: boolean;
  supportsWebGl2: boolean;
  gpuRenderer?: string;
  platformHint: 'android-mediacodec' | 'ios-avfoundation' | 'desktop-gpu' | 'software';
  supportsAac: boolean;
  supportsOpfs: boolean;
}

function detectPlatformHint(hasHardwareEncode: boolean): ExportCapabilities['platformHint'] {
  if (!hasHardwareEncode) return 'software';
  if (typeof navigator === 'undefined') return 'desktop-gpu';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android-mediacodec';
  const isTouchMac =
    /macintosh/i.test(ua) &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  if (/iphone|ipad|ipod/i.test(ua) || isTouchMac) return 'ios-avfoundation';
  return 'desktop-gpu';
}

export async function probeExportCapabilities(
  aspectRatio: AspectRatioPreset,
): Promise<ExportCapabilities> {
  const supportsOpfs = Boolean(
    typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.getDirectory === 'function',
  );
  const glInfo = detectWebGl2GpuRenderer();

  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return {
      supports2k: false,
      supports4k: false,
      supports60fps: false,
      supportsWebCodecs: false,
      supportsH264: false,
      supportsH265: false,
      supportsHardwareH264: false,
      supportsHardwareH265: false,
      supportsHardwareDecode: false,
      supportsWebGl2: glInfo.supported,
      gpuRenderer: glInfo.gpuRenderer,
      platformHint: 'software',
      supportsAac: false,
      supportsOpfs,
    };
  }

  const checkDim = async (
    res: ExportResolution,
    fps: ExportFps,
    codecFamily: ExportVideoCodec,
    hwOnly = false,
  ): Promise<boolean> => {
    const { width, height } = getExportDimensions(aspectRatio, res);
    const bitrate = getTargetVideoBitrate(res, false, codecFamily, fps);
    const codecs =
      codecFamily === 'h265'
        ? res === '2160p'
          ? ['hvc1.1.6.L150.B0', 'hvc1.1.6.L153.B0', 'hev1.1.6.L150.B0']
          : ['hvc1.1.6.L120.B0', 'hev1.1.6.L120.B0', 'hvc1.1.6.L93.B0']
        : res === '2160p'
          ? ['avc1.640033', 'avc1.640034', 'avc1.4d0033']
          : res === '1440p'
            ? ['avc1.640032', 'avc1.640033', 'avc1.4d0032']
            : ['avc1.64002a', 'avc1.4d002a', 'avc1.420028', 'avc1.42001f'];
    for (const codec of codecs) {
      try {
        const sup = await VideoEncoder.isConfigSupported({
          codec,
          width,
          height,
          bitrate,
          framerate: fps,
          ...(hwOnly ? { hardwareAcceleration: 'prefer-hardware' as const } : {}),
        });
        if (sup.supported) return true;
      } catch {
        // ignore unsupported codec string
      }
    }
    return false;
  };

  const checkHwDecode = async (): Promise<boolean> => {
    if (typeof VideoDecoder === 'undefined') return false;
    try {
      const sup = await VideoDecoder.isConfigSupported({
        codec: 'avc1.64002a',
        codedWidth: 1920,
        codedHeight: 1080,
        hardwareAcceleration: 'prefer-hardware',
      });
      return Boolean(sup.supported);
    } catch {
      return false;
    }
  };

  const checkAac = async (): Promise<boolean> => {
    if (typeof AudioEncoder === 'undefined') return false;
    for (const sr of [48000, 44100]) {
      try {
        const sup = await AudioEncoder.isConfigSupported({
          codec: 'mp4a.40.2',
          numberOfChannels: 2,
          sampleRate: sr,
          bitrate: 160_000,
        });
        if (sup.supported) return true;
      } catch {
        // try next sample rate
      }
    }
    return false;
  };

  const [
    supportsH264,
    supportsHardwareH264,
    supportsH265,
    supportsHardwareH265,
    supports60fps,
    supports2kH264,
    supports2kH265,
    supports4kH264,
    supports4kH265,
    supportsHardwareDecode,
    supportsAac,
  ] = await Promise.all([
    checkDim('1080p', 30, 'h264', false),
    checkDim('1080p', 30, 'h264', true),
    checkDim('1080p', 30, 'h265', false),
    checkDim('1080p', 30, 'h265', true),
    checkDim('1080p', 60, 'h264', false),
    checkDim('1440p', 30, 'h264', false),
    checkDim('1440p', 30, 'h265', false),
    checkDim('2160p', 30, 'h264', false),
    checkDim('2160p', 30, 'h265', false),
    checkHwDecode(),
    checkAac(),
  ]);

  return {
    supportsWebCodecs: supportsH264 || supportsH265,
    supportsH264,
    supportsH265,
    supportsHardwareH264,
    supportsHardwareH265,
    supports60fps,
    supports2k: supports2kH264 || supports2kH265,
    supports4k: supports4kH264 || supports4kH265,
    supportsHardwareDecode,
    supportsWebGl2: glInfo.supported,
    gpuRenderer: glInfo.gpuRenderer,
    platformHint: detectPlatformHint(supportsHardwareH264 || supportsHardwareH265),
    supportsAac,
    supportsOpfs,
  };
}

function drawClipToContext(
  ctx: CanvasRenderingContext2D,
  media: HTMLVideoElement | HTMLImageElement,
  mediaW: number,
  mediaH: number,
  placement: ClipPlacement,
  t: number,
  width: number,
  height: number,
  background: CanvasBackground,
  blurScratch?: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D },
  activeEffects: VideoEffectItem[] = [],
) {
  const { clip } = placement;
  const localT = t - placement.timelineStart;
  const effStage = evaluateActiveEffectsStage(activeEffects, t);

  let tx = (effStage.txPct / 100) * width;
  const ty = (effStage.tyPct / 100) * height;
  let scale = effStage.scaleMult;
  let alpha = effStage.opacityMult;
  let wipeProgress = effStage.wipeInsetRightPct > 0 ? clamp(1 - effStage.wipeInsetRightPct / 100, 0.05, 1) : 1;

  if (clip.transitionIn !== 'none' && localT < clip.transitionDuration) {
    const p = clamp(localT / Math.max(0.05, clip.transitionDuration), 0, 1);
    if (clip.transitionIn === 'fade') alpha *= p;
    else if (clip.transitionIn === 'slide') tx += (1 - p) * width * 0.25;
    else if (clip.transitionIn === 'zoom') scale *= 0.8 + 0.2 * p;
    else if (clip.transitionIn === 'wipe') wipeProgress = Math.min(wipeProgress, p);
  }

  const kf = evaluateKeyframes(clip.keyframes, localT, {
    x: clip.x ?? 0.5,
    y: clip.y ?? 0.5,
    scale: clip.scale ?? 1,
    rotation: clip.rotation ?? 0,
    opacity: 1,
  });

  let effectFilter = '';
  let glitchOffset = 0;
  if (clip.effect === 'blur') {
    effectFilter = ' blur(5px)';
  } else if (clip.effect === 'zoomPulse') {
    scale *= 1 + Math.sin(localT * 4) * 0.045;
  } else if (clip.effect === 'glitch') {
    glitchOffset = Math.sin(localT * 36) > 0.6 ? 12 : 0;
    effectFilter = ' saturate(1.5) contrast(1.15)';
  }

  const cropLeft = clamp(clip.cropLeft ?? 0, 0, 0.45);
  const cropRight = clamp(clip.cropRight ?? 0, 0, 0.45);
  const cropTop = clamp(clip.cropTop ?? 0, 0, 0.45);
  const cropBottom = clamp(clip.cropBottom ?? 0, 0, 0.45);
  const sxSrc = mediaW * cropLeft;
  const sySrc = mediaH * cropTop;
  const swSrc = Math.max(2, mediaW * Math.max(0.1, 1 - cropLeft - cropRight));
  const shSrc = Math.max(2, mediaH * Math.max(0.1, 1 - cropTop - cropBottom));

  const fitScale = Math.min(width / swSrc, height / shSrc);
  const drawW = swSrc * fitScale;
  const drawH = shSrc * fitScale;

  const finalAlpha = clamp(alpha * kf.opacity, 0, 1);
  const finalRot = kf.rotation + effStage.rotateDeg;
  const flipH =
    (clip.effect === 'mirror' || clip.flipX ? -1 : 1) *
    (clip.effect === 'mirror' && clip.flipX ? -1 : 1) *
    (effStage.flipX ? -1 : 1);
  const flipV = clip.flipY ? -1 : 1;
  const sx = flipH * scale * kf.scale;
  const sy = flipV * scale * kf.scale;

  const cssFilter = buildCssFilter(clip.filters);
  const baseFilter =
    cssFilter === 'none'
      ? effectFilter.trim() || 'none'
      : cssFilter + effectFilter;
  const combinedFilter = combineCssFilters(baseFilter, effStage.cssFilter);

  const isGuaranteedOpaqueSource =
    placement.source.kind === 'video' ||
    placement.source.file.type === 'image/jpeg' ||
    /\.(jpe?g|bmp)$/i.test(placement.source.name);

  // Skip costly Gaussian blur + background fill only when an opaque foreground clip covers the full canvas without blur feathering
  let coversCanvasOpaquely = false;
  if (
    isGuaranteedOpaqueSource &&
    clip.effect !== 'blur' &&
    !combinedFilter.includes('blur(') &&
    finalAlpha >= 0.999 &&
    wipeProgress >= 0.999 &&
    glitchOffset === 0 &&
    Math.abs(((finalRot % 180) + 180) % 180) < 0.05
  ) {
    const cx = kf.x * width + tx;
    const cy = kf.y * height + ty;
    const halfW = (drawW * Math.abs(sx)) / 2;
    const halfH = (drawH * Math.abs(sy)) / 2;
    if (
      cx - halfW <= 0.5 &&
      cx + halfW >= width - 0.5 &&
      cy - halfH <= 0.5 &&
      cy + halfH >= height - 0.5
    ) {
      coversCanvasOpaquely = true;
    }
  }

  if (!coversCanvasOpaquely) {
    if (background.mode === 'blur') {
      if (blurScratch) {
        const bw = blurScratch.canvas.width;
        const bh = blurScratch.canvas.height;
        const coverScale = Math.max(bw / mediaW, bh / mediaH);
        const cw = mediaW * coverScale;
        const ch = mediaH * coverScale;
        blurScratch.ctx.clearRect(0, 0, bw, bh);
        blurScratch.ctx.save();
        blurScratch.ctx.filter = 'blur(4px) brightness(0.55)';
        blurScratch.ctx.drawImage(media, (bw - cw) / 2, (bh - ch) / 2, cw, ch);
        blurScratch.ctx.restore();
        ctx.drawImage(blurScratch.canvas, 0, 0, width, height);
      } else {
        ctx.save();
        ctx.filter = 'blur(24px) brightness(0.55)';
        const coverScale = Math.max(width / mediaW, height / mediaH);
        const cw = mediaW * coverScale;
        const ch = mediaH * coverScale;
        ctx.drawImage(media, (width - cw) / 2, (height - ch) / 2, cw, ch);
        ctx.restore();
      }
    } else {
      ctx.fillStyle = background.color || '#050709';
      ctx.fillRect(0, 0, width, height);
    }
  }

  ctx.save();
  if (wipeProgress < 1) {
    ctx.beginPath();
    ctx.rect(0, 0, width * wipeProgress, height);
    ctx.clip();
  }

  ctx.globalAlpha = finalAlpha;
  if (combinedFilter !== 'none') {
    ctx.filter = combinedFilter;
  }

  ctx.translate(kf.x * width + tx + glitchOffset, kf.y * height + ty);
  if (finalRot !== 0) {
    ctx.rotate((finalRot * Math.PI) / 180);
  }
  if (sx !== 1 || sy !== 1) {
    ctx.scale(sx, sy);
  }
  ctx.drawImage(media, sxSrc, sySrc, swSrc, shSrc, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  if (clip.filters.vignette > 0) {
    const strength = (clip.filters.vignette / 100) * 0.78;
    const grad = ctx.createRadialGradient(
      width / 2,
      height / 2,
      width * 0.25,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.72,
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${strength.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }
}

interface ExportMediaPool {
  stickerImages: Map<string, HTMLImageElement | HTMLCanvasElement>;
  shapeMaskImages: Map<string, HTMLImageElement>;
  getImage: (sourceId: string) => Promise<HTMLImageElement | null>;
  getVideo: (sourceId: string) => Promise<HTMLVideoElement | null>;
  prewarmSource: (sourceId: string) => void;
  peekImage: (sourceId: string) => HTMLImageElement | null;
  peekVideo: (sourceId: string) => HTMLVideoElement | null;
  pauseUnusedVideos: (keepIds: Set<string>) => void;
  dispose: () => void;
}

async function createExportMediaPool(
  sources: Record<string, MediaSource>,
  overlays: OverlayItem[],
  shapes: ShapeItem[] = [],
  isLowRamDevice = false,
): Promise<ExportMediaPool> {
  const MAX_ACTIVE_VIDEOS = isLowRamDevice ? 2 : 3;
  const MAX_ACTIVE_IMAGES = isLowRamDevice ? 6 : 8;

  const imageCache = new Map<string, HTMLImageElement>();
  const videoCache = new Map<string, HTMLVideoElement>();
  const pendingVideos = new Map<string, Promise<HTMLVideoElement | null>>();
  const pendingImages = new Map<string, Promise<HTMLImageElement | null>>();
  const stickerImages = new Map<string, HTMLImageElement | HTMLCanvasElement>();
  const shapeMaskImages = new Map<string, HTMLImageElement>();

  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

  for (const ov of overlays) {
    if (ov.kind === 'sticker') {
      if (ov.customStickerUrl && !stickerImages.has(`url:${ov.customStickerUrl}`)) {
        const img = new Image();
        img.src = ov.customStickerUrl;
        await new Promise<void>((res) => {
          img.onload = () => res();
          img.onerror = () => res();
        });
        stickerImages.set(`url:${ov.customStickerUrl}`, img);
      } else if (ov.stickerId && !stickerImages.has(ov.stickerId)) {
        const renderedCanvas = await renderBuiltinStickerToTransparentCanvas(
          ov.stickerId,
          320,
        );
        stickerImages.set(ov.stickerId, renderedCanvas);
      }
    }
  }

  for (const sh of shapes) {
    if (
      sh.shapeMaskUrl &&
      !sh.shapeMaskSourceId &&
      !shapeMaskImages.has(sh.shapeMaskUrl)
    ) {
      const img = new Image();
      img.src = sh.shapeMaskUrl;
      await new Promise<void>((res) => {
        img.onload = () => res();
        img.onerror = () => res();
      });
      shapeMaskImages.set(sh.shapeMaskUrl, img);
    }
  }

  const releaseVideoEl = (v: HTMLVideoElement) => {
    try {
      v.pause();
      v.removeAttribute('src');
      v.load();
    } catch {
      // ignore
    }
  };

  const getImage = async (sourceId: string): Promise<HTMLImageElement | null> => {
    const existing = imageCache.get(sourceId);
    if (existing) {
      imageCache.delete(sourceId);
      imageCache.set(sourceId, existing);
      return existing;
    }
    const inflight = pendingImages.get(sourceId);
    if (inflight) return inflight;

    const src = sources[sourceId];
    if (!src || src.kind !== 'image') return null;

    const p = new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        while (imageCache.size >= MAX_ACTIVE_IMAGES) {
          const oldestId = imageCache.keys().next().value;
          if (!oldestId) break;
          const oldImg = imageCache.get(oldestId);
          if (oldImg) oldImg.src = '';
          imageCache.delete(oldestId);
        }
        imageCache.set(sourceId, img);
        pendingImages.delete(sourceId);
        resolve(img);
      };
      img.onerror = () => {
        pendingImages.delete(sourceId);
        resolve(null);
      };
      img.src = src.url;
    });
    pendingImages.set(sourceId, p);
    return p;
  };

  const getVideo = async (sourceId: string): Promise<HTMLVideoElement | null> => {
    const existing = videoCache.get(sourceId);
    if (existing) {
      videoCache.delete(sourceId);
      videoCache.set(sourceId, existing);
      return existing;
    }
    const inflight = pendingVideos.get(sourceId);
    if (inflight) return inflight;

    const src = sources[sourceId];
    if (!src || src.kind !== 'video') return null;

    const p = new Promise<HTMLVideoElement | null>((resolve) => {
      while (videoCache.size >= MAX_ACTIVE_VIDEOS) {
        const oldestId = videoCache.keys().next().value;
        if (!oldestId) break;
        const oldVid = videoCache.get(oldestId);
        if (oldVid) releaseVideoEl(oldVid);
        videoCache.delete(oldestId);
      }

      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.src = src.url;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        pendingVideos.delete(sourceId);
        videoCache.set(sourceId, v);
        resolve(v);
      };
      v.onloadeddata = finish;
      v.onerror = () => {
        if (done) return;
        done = true;
        pendingVideos.delete(sourceId);
        releaseVideoEl(v);
        resolve(null);
      };
      window.setTimeout(finish, 6000);
    });
    pendingVideos.set(sourceId, p);
    return p;
  };

  return {
    stickerImages,
    shapeMaskImages,
    getImage,
    getVideo,
    prewarmSource(sourceId: string) {
      const src = sources[sourceId];
      if (!src) return;
      if (src.kind === 'video') {
        if (!videoCache.has(sourceId) && !pendingVideos.has(sourceId)) {
          void getVideo(sourceId);
        }
      } else if (src.kind === 'image') {
        if (!imageCache.has(sourceId) && !pendingImages.has(sourceId)) {
          void getImage(sourceId);
        }
      }
    },
    peekImage(sourceId: string) {
      return imageCache.get(sourceId) || null;
    },
    peekVideo(sourceId: string) {
      return videoCache.get(sourceId) || null;
    },
    pauseUnusedVideos(keepIds: Set<string>) {
      videoCache.forEach((v, id) => {
        if (!keepIds.has(id) && !v.paused) {
          v.pause();
        }
      });
    },
    dispose() {
      videoCache.forEach(releaseVideoEl);
      videoCache.clear();
      imageCache.forEach((img) => {
        img.src = '';
      });
      imageCache.clear();
      shapeMaskImages.forEach((img) => {
        img.src = '';
      });
      shapeMaskImages.clear();
      stickerImages.clear();
      pendingVideos.clear();
      pendingImages.clear();
    },
  };
}

function drawOverlaysAndTexts(options: {
  ctx: CanvasRenderingContext2D;
  chromaCanvas: HTMLCanvasElement;
  chromaCtx: CanvasRenderingContext2D;
  width: number;
  height: number;
  scaleFactor: number;
  t: number;
  activeOverlays: OverlayItem[];
  activeShapes?: ShapeItem[];
  activeTexts: TextOverlay[];
  sources: Record<string, MediaSource>;
  mediaPool: ExportMediaPool;
}) {
  const {
    ctx,
    chromaCanvas,
    chromaCtx,
    width,
    height,
    scaleFactor,
    t,
    activeOverlays,
    activeShapes = [],
    activeTexts,
    sources,
    mediaPool,
  } = options;

  for (const ov of activeOverlays) {
    const localT = Math.max(0, t - ov.startTime);
    const kf = evaluateKeyframes(ov.keyframes, localT, {
      x: ov.x,
      y: ov.y,
      scale: ov.scale,
      rotation: ov.rotation,
      opacity: ov.opacity,
    });
    const anim = evaluateStickerAnimation(ov, localT, scaleFactor);

    let drawable: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement | null = null;
    let dw = 240 * scaleFactor;
    let dh = 240 * scaleFactor;

    if (ov.kind === 'sticker') {
      if (ov.customStickerUrl) {
        const stImg = mediaPool.stickerImages.get(`url:${ov.customStickerUrl}`);
        if (stImg) {
          drawable = stImg;
        }
      } else if (ov.stickerId) {
        const stImg = mediaPool.stickerImages.get(ov.stickerId);
        if (stImg) {
          drawable = stImg;
        }
      }
    } else if (ov.sourceId) {
      const src = sources[ov.sourceId];
      if (src?.kind === 'image') {
        const img = mediaPool.peekImage(src.id);
        if (img) {
          const fit = Math.min(
            (width * 0.42) / Math.max(1, img.naturalWidth),
            (height * 0.42) / Math.max(1, img.naturalHeight),
          );
          dw = img.naturalWidth * fit;
          dh = img.naturalHeight * fit;
          drawable = img;
        }
      } else if (src?.kind === 'video') {
        const vid = mediaPool.peekVideo(src.id);
        if (vid && vid.readyState >= 2) {
          const vw = vid.videoWidth || src.width || 480;
          const vh = vid.videoHeight || src.height || 480;
          const fit = Math.min((width * 0.42) / vw, (height * 0.42) / vh);
          dw = vw * fit;
          dh = vh * fit;
          if (ov.chromaKey.enabled) {
            const cw = Math.max(2, Math.round(dw));
            const ch = Math.max(2, Math.round(dh));
            if (chromaCanvas.width !== cw || chromaCanvas.height !== ch) {
              chromaCanvas.width = cw;
              chromaCanvas.height = ch;
            }
            chromaCtx.clearRect(0, 0, cw, ch);
            chromaCtx.drawImage(vid, 0, 0, cw, ch);
            applyChromaKeyToContext(chromaCtx, cw, ch, ov.chromaKey);
            drawable = chromaCanvas;
          } else {
            drawable = vid;
          }
        }
      }
    }

    if (drawable) {
      ctx.save();
      ctx.globalAlpha = clamp(kf.opacity * anim.opacity, 0, 1);
      ctx.globalCompositeOperation =
        ov.blendMode === 'normal'
          ? 'source-over'
          : (ov.blendMode as GlobalCompositeOperation);
      ctx.translate(kf.x * width + anim.offsetX, kf.y * height + anim.offsetY);
      ctx.rotate(((kf.rotation + anim.rotationOffset) * Math.PI) / 180);
      ctx.scale(kf.scale * anim.scale * (ov.flipX ? -1 : 1), kf.scale * anim.scale);

      if (ov.strokeEnabled && (ov.strokeWidth ?? 3) > 0) {
        const sw = Math.max(2, (ov.strokeWidth ?? 3) * scaleFactor * 0.85);
        const tw = Math.max(2, Math.round(dw));
        const th = Math.max(2, Math.round(dh));
        if (chromaCanvas.width !== tw || chromaCanvas.height !== th) {
          chromaCanvas.width = tw;
          chromaCanvas.height = th;
        }
        chromaCtx.clearRect(0, 0, tw, th);
        chromaCtx.drawImage(drawable, 0, 0, tw, th);
        chromaCtx.globalCompositeOperation = 'source-in';
        chromaCtx.fillStyle = ov.strokeColor || '#FFFFFF';
        chromaCtx.fillRect(0, 0, tw, th);
        chromaCtx.globalCompositeOperation = 'source-over';
        const dirs = [
          [sw, 0],
          [-sw, 0],
          [0, sw],
          [0, -sw],
          [sw * 0.7, sw * 0.7],
          [-sw * 0.7, sw * 0.7],
          [sw * 0.7, -sw * 0.7],
          [-sw * 0.7, -sw * 0.7],
        ];
        for (const [dx, dy] of dirs) {
          ctx.drawImage(chromaCanvas, -dw / 2 + dx, -dh / 2 + dy, dw, dh);
        }
      }

      if (ov.shadowEnabled) {
        ctx.shadowColor = ov.shadowColor || 'rgba(0,0,0,0.75)';
        ctx.shadowBlur = Math.max(2, (ov.shadowBlur ?? 12) * scaleFactor);
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 3 * scaleFactor;
      }

      if (Math.abs(anim.brightnessBoost - 1) > 0.02 && 'filter' in ctx) {
        ctx.filter = `brightness(${anim.brightnessBoost.toFixed(2)})`;
      }

      ctx.drawImage(drawable, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    }
  }

  for (const sh of activeShapes) {
    const maskImage =
      (sh.shapeMaskSourceId ? mediaPool.peekImage(sh.shapeMaskSourceId) : null) ||
      (sh.shapeMaskUrl ? mediaPool.shapeMaskImages.get(sh.shapeMaskUrl) : null) ||
      null;
    drawShapeItemToCanvas(ctx, sh, {
      width,
      height,
      scaleFactor,
      t,
      maskImage:
        maskImage && (!(maskImage instanceof HTMLImageElement) || (maskImage.complete && maskImage.naturalWidth > 0))
          ? maskImage
          : null,
    });
  }

  for (const tx of activeTexts) {
    const localT = Math.max(0, t - tx.startTime);
    const kf = evaluateKeyframes(tx.keyframes, localT, {
      x: tx.x,
      y: tx.y,
      scale: tx.scale,
      rotation: tx.rotation,
      opacity: 1,
    });

    drawKhmerTextOverlayToCanvas(ctx, tx, {
      width,
      height,
      scaleFactor,
      localT,
      x: kf.x,
      y: kf.y,
      scale: kf.scale,
      rotation: kf.rotation,
      kfOpacity: kf.opacity,
    });
  }
}

function createFastBlurScratch(width: number, height: number) {
  const bw = Math.max(40, Math.round(width / 12));
  const bh = Math.max(40, Math.round(height / 12));
  const canvas = document.createElement('canvas');
  canvas.width = bw;
  canvas.height = bh;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function applyFrameVideoEffects(
  ctx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  effectScratchCanvas: HTMLCanvasElement,
  effectScratchCtx: CanvasRenderingContext2D,
  workScratch: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D },
  activeEffects: VideoEffectItem[],
  width: number,
  height: number,
  scaleFactor: number,
  t: number,
) {
  if (activeEffects.length === 0) return;
  const effStage = evaluateActiveEffectsStage(activeEffects, t);
  if (effStage.opticalEffects.length > 0) {
    if (effectScratchCanvas.width !== width || effectScratchCanvas.height !== height) {
      effectScratchCanvas.width = width;
      effectScratchCanvas.height = height;
    }
    effectScratchCtx.clearRect(0, 0, width, height);
    effectScratchCtx.drawImage(sourceCanvas, 0, 0, width, height);
    applyOpticalVideoEffectsToCanvas(
      ctx,
      effectScratchCanvas,
      width,
      height,
      activeEffects,
      t,
      workScratch,
    );
  }
  renderVideoEffectsOverlayCanvas(ctx, width, height, activeEffects, t, scaleFactor);
}

const EMPTY_OVERLAYS: OverlayItem[] = [];
const EMPTY_TEXTS: TextOverlay[] = [];
const EMPTY_EFFECTS: VideoEffectItem[] = [];
const EMPTY_SHAPES: ShapeItem[] = [];

function createFastYielder(): {
  yieldNow: () => Promise<void>;
  dispose: () => void;
} {
  if (typeof MessageChannel === 'undefined') {
    return {
      yieldNow: () => new Promise<void>((r) => setTimeout(r, 0)),
      dispose: () => {},
    };
  }
  const channel = new MessageChannel();
  let resolver: (() => void) | null = null;
  let disposed = false;
  channel.port1.onmessage = () => {
    const r = resolver;
    resolver = null;
    r?.();
  };
  const yieldNow = () =>
    disposed
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          resolver = resolve;
          channel.port2.postMessage(null);
        });
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    const r = resolver;
    resolver = null;
    channel.port1.onmessage = null;
    try {
      channel.port1.close();
      channel.port2.close();
    } catch {
      // ignore close errors
    }
    r?.();
  };
  return { yieldNow, dispose };
}

function prewarmNextPlacement(
  placements: ClipPlacement[],
  current: ClipPlacement | null,
  t: number,
  mediaPool: ExportMediaPool,
) {
  if (!current || current.timelineEnd - t > 0.8) return;
  const idx = placements.indexOf(current);
  if (idx >= 0 && idx + 1 < placements.length) {
    mediaPool.prewarmSource(placements[idx + 1].source.id);
  }
}

function checkIsStaticFrame(
  placement: ClipPlacement | null,
  t: number,
  activeOverlays: OverlayItem[],
  activeTexts: TextOverlay[],
  activeEffects: VideoEffectItem[],
  activeShapes: ShapeItem[],
  sources: Record<string, MediaSource>,
): string {
  const hasAnimEffects =
    activeEffects.length > 0 &&
    activeEffects.some((e) => e.presetId !== 'freeze-frame');
  if (hasAnimEffects) return '';

  const layersStatic =
    activeShapes.every((sh) => sh.animation === 'none') &&
    (!placement || placement.clip.keyframes.length === 0) &&
    (!placement ||
      placement.clip.transitionIn === 'none' ||
      t - placement.timelineStart >= placement.clip.transitionDuration) &&
    (!placement || placement.clip.effect === 'none') &&
    activeOverlays.every(
      (o) =>
        o.keyframes.length === 0 &&
        (!o.animation || o.animation === 'none') &&
        (o.kind === 'sticker' || sources[o.sourceId || '']?.kind === 'image'),
    ) &&
    activeTexts.every(
      (tx) =>
        tx.animation === 'none' && !(tx.keyframes && tx.keyframes.length > 0),
    );
  if (!layersStatic) return '';

  const layerSuffix = `${activeOverlays.map((o) => o.id).join(',')}|${activeShapes.map((sh) => sh.id).join(',')}|${activeTexts.map((tx) => tx.id).join(',')}|${activeEffects.map((e) => e.id).join(',')}`;

  if (!placement || placement.source.kind === 'image') {
    return `img:${placement?.clip.id || 'none'}|${layerSuffix}`;
  }

  // Video source: only reuse when consecutive export frames map to the exact same 120Hz quantized source frame
  // (e.g., slow-motion clips or freeze-frame segments)
  const localT = t - placement.timelineStart;
  const rawSourceTime =
    activeEffects.length > 0
      ? computeEffectiveVisualSourceTime(placement, t, activeEffects)
      : clamp(
          placement.clip.reversed
            ? placement.clip.trimEnd - localT * placement.clip.speed
            : placement.clip.trimStart + localT * placement.clip.speed,
          placement.clip.trimStart,
          placement.clip.trimEnd,
        );
  const quantizedTick = Math.round(rawSourceTime * 120);
  return `vid:${placement.clip.id}:${quantizedTick}|${layerSuffix}`;
}

let ffmpegMutex = Promise.resolve();
function runFfmpegExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const next = ffmpegMutex.then(fn, fn);
  ffmpegMutex = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

let sharedAudioDecodeCtx: { sampleRate: number; ctx: OfflineAudioContext } | null = null;
function getAudioDecodeContext(sampleRate: number): OfflineAudioContext {
  if (!sharedAudioDecodeCtx || sharedAudioDecodeCtx.sampleRate !== sampleRate) {
    const OfflineCtor =
      window.OfflineAudioContext ||
      (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
        .webkitOfflineAudioContext;
    sharedAudioDecodeCtx = {
      sampleRate,
      ctx: new OfflineCtor(2, 128, sampleRate),
    };
  }
  return sharedAudioDecodeCtx.ctx;
}

async function extractAudioSliceWithFfmpeg(
  source: MediaSource,
  startSec: number,
  durSec: number,
  sampleRate: number,
): Promise<AudioBuffer | null> {
  return runFfmpegExclusive(async () => {
    try {
      const ffmpeg = await getLoadedFfmpeg(() => {}, 1, false);
      const safeFile = new File([source.file], 'src.bin', {
        type: source.file.type || 'application/octet-stream',
      });
      await ffmpeg.createDir('/mnt_aud').catch(() => {});
      const mounted = await ffmpeg
        .mount(
          'WORKERFS' as Parameters<FFmpeg['mount']>[0],
          { files: [safeFile] },
          '/mnt_aud',
        )
        .catch(() => false);
      if (!mounted) return null;

      try {
        const code = await ffmpeg.exec([
          '-ss',
          Math.max(0, startSec).toFixed(3),
          '-t',
          Math.max(0.2, durSec).toFixed(3),
          '-i',
          '/mnt_aud/src.bin',
          '-vn',
          '-ac',
          '2',
          '-ar',
          String(sampleRate),
          '-f',
          'wav',
          '-y',
          'aud_slice.wav',
        ]);
        if (code !== 0) return null;
        const raw = await ffmpeg.readFile('aud_slice.wav');
        const bytes =
          typeof raw === 'string'
            ? new TextEncoder().encode(raw)
            : new Uint8Array(raw);
        if (bytes.byteLength <= 44) return null;
        const decodeCtx = getAudioDecodeContext(sampleRate);
        const exactCopy = bytes.slice().buffer;
        try {
          return await decodeCtx.decodeAudioData(exactCopy);
        } catch (decodeErr) {
          sharedAudioDecodeCtx = null;
          throw decodeErr;
        }
      } finally {
        await ffmpeg.deleteFile('aud_slice.wav').catch(() => {});
        await ffmpeg.unmount('/mnt_aud').catch(() => {});
        await ffmpeg.deleteDir('/mnt_aud').catch(() => {});
      }
    } catch {
      return null;
    }
  });
}

function formatDurationShort(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

async function ensureActiveAssetsReady(
  mediaPool: ExportMediaPool,
  placement: ClipPlacement | null,
  activeOverlays: OverlayItem[],
  activeShapes: ShapeItem[],
  sources: Record<string, MediaSource>,
  t: number,
  activeEffects: VideoEffectItem[],
) {
  const keepVideos = new Set<string>();

  if (placement) {
    const localT = t - placement.timelineStart;
    const rawSourceTime =
      activeEffects.length > 0
        ? computeEffectiveVisualSourceTime(placement, t, activeEffects)
        : clamp(
            placement.clip.reversed
              ? placement.clip.trimEnd - localT * placement.clip.speed
              : placement.clip.trimStart + localT * placement.clip.speed,
            placement.clip.trimStart,
            placement.clip.trimEnd,
          );

    if (placement.source.kind === 'video') {
      keepVideos.add(placement.source.id);
      const vid = await mediaPool.getVideo(placement.source.id);
      if (vid) {
        await seekVideo(vid, rawSourceTime);
      }
    } else {
      await mediaPool.getImage(placement.source.id);
    }
  }

  for (const ov of activeOverlays) {
    if (ov.kind === 'media' && ov.sourceId) {
      const src = sources[ov.sourceId];
      if (src?.kind === 'video') {
        keepVideos.add(src.id);
        const vid = await mediaPool.getVideo(src.id);
        if (vid) {
          await seekVideo(vid, clamp((ov.trimStart || 0) + Math.max(0, t - ov.startTime), 0, src.duration));
        }
      } else if (src?.kind === 'image') {
        await mediaPool.getImage(src.id);
      }
    }
  }

  for (const sh of activeShapes) {
    if (sh.shapeMaskSourceId) {
      await mediaPool.getImage(sh.shapeMaskSourceId);
    }
  }

  mediaPool.pauseUnusedVideos(keepVideos);
}

// Tier 1: MiniCut Turbo Engine (Hardware MediaCodec/VideoToolbox VideoDecoder + WebGL2 GPU + Hardware VideoEncoder + OPFS Disk Stream)
async function tryExportWithWebCodecs(options: {
  width: number;
  height: number;
  fps: number;
  fastMode: boolean;
  resolution: ExportResolution;
  videoCodec: ExportVideoCodec;
  engineMode?: 'turbo' | 'legacy';
  background: CanvasBackground;
  placements: ClipPlacement[];
  overlays: OverlayItem[];
  texts: TextOverlay[];
  videoEffects: VideoEffectItem[];
  shapes: ShapeItem[];
  sources: Record<string, MediaSource>;
  totalDuration: number;
  mediaPool: ExportMediaPool;
  audioMixer: StreamingAudioMixer;
  estimatedBytes: number;
  deviceMemoryGb: number | null;
  isLowRamDevice: boolean;
  onProgress: (p: ExportProgress) => void;
  signal: AbortSignal;
  pauseControl?: ExportPauseController;
}): Promise<ExportResult | null> {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined'
  ) {
    return null;
  }

  const {
    width,
    height,
    fps,
    fastMode,
    resolution,
    videoCodec,
    engineMode = 'turbo',
    background,
    placements,
    overlays,
    texts,
    videoEffects,
    shapes,
    sources,
    totalDuration,
    mediaPool,
    audioMixer,
    estimatedBytes,
    deviceMemoryGb,
    isLowRamDevice,
    onProgress,
    signal,
    pauseControl,
  } = options;

  const bitrate = getTargetVideoBitrate(
    resolution,
    fastMode,
    videoCodec,
    (fps === 24 || fps === 30 || fps === 60 ? fps : 30) as ExportFps,
  );

  type VideoCandidate = {
    config: VideoEncoderConfig;
    muxerCodec: 'avc' | 'hevc' | 'vp9';
    label: string;
  };

  const videoCandidates: VideoCandidate[] =
    videoCodec === 'h265'
      ? [
          ...(resolution === '2160p' || resolution === '1440p'
            ? [
                {
                  config: {
                    codec: 'hvc1.1.6.L150.B0',
                    width,
                    height,
                    bitrate,
                    framerate: fps,
                    hardwareAcceleration: 'prefer-hardware' as const,
                  },
                  muxerCodec: 'hevc' as const,
                  label: `WebCodecs GPU (H.265 ${resolution === '2160p' ? '4K' : '2K'})`,
                },
                {
                  config: {
                    codec: 'hvc1.1.6.L153.B0',
                    width,
                    height,
                    bitrate,
                    framerate: fps,
                    hardwareAcceleration: 'prefer-hardware' as const,
                  },
                  muxerCodec: 'hevc' as const,
                  label: `WebCodecs GPU (H.265 ${resolution === '2160p' ? '4K' : '2K'})`,
                },
                {
                  config: {
                    codec: 'hev1.1.6.L150.B0',
                    width,
                    height,
                    bitrate,
                    framerate: fps,
                    hardwareAcceleration: 'prefer-hardware' as const,
                  },
                  muxerCodec: 'hevc' as const,
                  label: `WebCodecs GPU (HEVC ${resolution === '2160p' ? '4K' : '2K'})`,
                },
              ]
            : []),
          {
            config: {
              codec: 'hvc1.1.6.L120.B0',
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: 'prefer-hardware',
            },
            muxerCodec: 'hevc',
            label: 'WebCodecs GPU (H.265 HEVC)',
          },
          {
            config: {
              codec: 'hev1.1.6.L120.B0',
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: 'prefer-hardware',
            },
            muxerCodec: 'hevc',
            label: 'WebCodecs GPU (HEVC)',
          },
          {
            config: {
              codec: 'hvc1.1.6.L93.B0',
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: 'prefer-hardware',
            },
            muxerCodec: 'hevc',
            label: 'WebCodecs GPU (H.265)',
          },
          {
            config: {
              codec: 'hvc1.1.6.L120.B0',
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: 'no-preference',
            },
            muxerCodec: 'hevc',
            label: 'WebCodecs (H.265 Auto)',
          },
          {
            config: {
              codec: 'hvc1.1.6.L120.B0',
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: 'prefer-software',
            },
            muxerCodec: 'hevc',
            label: 'WebCodecs CPU (H.265)',
          },
        ]
      : [
          ...(resolution === '2160p'
            ? [
                {
                  config: {
                    codec: 'avc1.640033',
                    width,
                    height,
                    bitrate,
                    framerate: fps,
                    hardwareAcceleration: 'prefer-hardware' as const,
                  },
                  muxerCodec: 'avc' as const,
                  label: 'WebCodecs GPU (H.264 4K)',
                },
                {
                  config: {
                    codec: 'avc1.640034',
                    width,
                    height,
                    bitrate,
                    framerate: fps,
                    hardwareAcceleration: 'prefer-hardware' as const,
                  },
                  muxerCodec: 'avc' as const,
                  label: 'WebCodecs GPU (H.264 4K)',
                },
                {
                  config: {
                    codec: 'avc1.640033',
                    width,
                    height,
                    bitrate,
                    framerate: fps,
                    hardwareAcceleration: 'no-preference' as const,
                  },
                  muxerCodec: 'avc' as const,
                  label: 'WebCodecs (H.264 4K)',
                },
                {
                  config: {
                    codec: 'vp09.00.50.08',
                    width,
                    height,
                    bitrate,
                    framerate: fps,
                    hardwareAcceleration: 'no-preference' as const,
                  },
                  muxerCodec: 'vp9' as const,
                  label: 'WebCodecs (VP9 4K)',
                },
              ]
            : resolution === '1440p'
              ? [
                  {
                    config: {
                      codec: 'avc1.640032',
                      width,
                      height,
                      bitrate,
                      framerate: fps,
                      hardwareAcceleration: 'prefer-hardware' as const,
                    },
                    muxerCodec: 'avc' as const,
                    label: 'WebCodecs GPU (H.264 2K)',
                  },
                  {
                    config: {
                      codec: 'avc1.640033',
                      width,
                      height,
                      bitrate,
                      framerate: fps,
                      hardwareAcceleration: 'prefer-hardware' as const,
                    },
                    muxerCodec: 'avc' as const,
                    label: 'WebCodecs GPU (H.264 2K)',
                  },
                  {
                    config: {
                      codec: 'avc1.4d0032',
                      width,
                      height,
                      bitrate,
                      framerate: fps,
                      hardwareAcceleration: 'no-preference' as const,
                    },
                    muxerCodec: 'avc' as const,
                    label: 'WebCodecs (H.264 2K)',
                  },
                ]
              : []),
          {
            config: {
              codec: 'avc1.64002a',
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: 'prefer-hardware',
              bitrateMode: 'variable',
              latencyMode: fastMode ? 'realtime' : 'quality',
            },
            muxerCodec: 'avc',
            label: 'WebCodecs GPU (H.264 High)',
          },
          {
            config: {
              codec: 'avc1.64002a',
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: 'prefer-hardware',
            },
            muxerCodec: 'avc',
            label: 'WebCodecs GPU (H.264 High)',
          },
          {
            config: {
              codec: 'avc1.4d002a',
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: 'prefer-hardware',
            },
            muxerCodec: 'avc',
            label: 'WebCodecs GPU (H.264 Main)',
          },
          {
            config: {
              codec: 'avc1.420028',
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: 'prefer-hardware',
            },
            muxerCodec: 'avc',
            label: 'WebCodecs GPU (H.264 Baseline)',
          },
          {
            config: {
              codec: 'avc1.42001f',
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: 'prefer-hardware',
            },
            muxerCodec: 'avc',
            label: 'WebCodecs GPU (H.264)',
          },
          {
            config: {
              codec: 'avc1.4d002a',
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: 'no-preference',
            },
            muxerCodec: 'avc',
            label: 'WebCodecs (H.264 Auto)',
          },
          {
            config: {
              codec: 'avc1.42001f',
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: 'no-preference',
            },
            muxerCodec: 'avc',
            label: 'WebCodecs (H.264 Auto)',
          },
          {
            config: {
              codec: 'avc1.4d002a',
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: 'prefer-software',
            },
            muxerCodec: 'avc',
            label: 'WebCodecs CPU (H.264 Software)',
          },
          {
            config: {
              codec: 'avc1.42001f',
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: 'prefer-software',
            },
            muxerCodec: 'avc',
            label: 'WebCodecs CPU (H.264 Software)',
          },
          {
            config: {
              codec: 'vp09.00.10.08',
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: 'no-preference',
            },
            muxerCodec: 'vp9',
            label: 'WebCodecs (VP9)',
          },
        ];

  let chosenVideo: VideoCandidate | null = null;

  for (const cand of videoCandidates) {
    try {
      const sup = await VideoEncoder.isConfigSupported(cand.config);
      if (!sup.supported) continue;
      // Probe actual VideoEncoder.configure() to guard against Android drivers
      // where isConfigSupported returns true but configure throws synchronously.
      let probeErr: unknown = null;
      const probeEnc = new VideoEncoder({
        output: () => {},
        error: (e) => {
          probeErr = e;
        },
      });
      try {
        probeEnc.configure(cand.config);
        await new Promise<void>((r) => setTimeout(r, 0));
        if (!probeErr && probeEnc.state === 'configured') {
          chosenVideo = cand;
        }
      } catch {
        // try next candidate
      } finally {
        try {
          if (probeEnc.state !== 'closed') probeEnc.close();
        } catch {
          // ignore
        }
      }
      if (chosenVideo) break;
    } catch {
      // Try next candidate
    }
  }
  if (!chosenVideo) return null;

  const audioBitrate = fastMode ? 128_000 : 160_000;
  let chosenAudio: {
    config: AudioEncoderConfig;
    muxerCodec: 'aac' | 'opus';
  } | null = null;
  if (audioMixer.hasAudio) {
    if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
      return null;
    }
    const audioCandidates: Array<{
      config: AudioEncoderConfig;
      muxerCodec: 'aac' | 'opus';
    }> = [
      {
        config: {
          codec: 'mp4a.40.2',
          numberOfChannels: 2,
          sampleRate: audioMixer.sampleRate,
          bitrate: audioBitrate,
        },
        muxerCodec: 'aac',
      },
      {
        config: {
          codec: 'opus',
          numberOfChannels: 2,
          sampleRate: audioMixer.sampleRate,
          bitrate: audioBitrate,
        },
        muxerCodec: 'opus',
      },
    ];
    for (const cand of audioCandidates) {
      try {
        const sup = await AudioEncoder.isConfigSupported(cand.config);
        if (sup.supported) {
          chosenAudio = cand;
          break;
        }
      } catch {
        // Try next candidate
      }
    }
    if (!chosenAudio) return null;
  }

  let sink: StreamingMp4Sink | null = null;
  try {
    sink = await createStreamingMp4Sink(estimatedBytes, deviceMemoryGb);
  } catch (err) {
    if (err instanceof Error && err.message.includes('OPFS')) {
      throw err;
    }
    throw new Error('មិនអាចបង្កើត Streaming Storage សម្រាប់ MP4 បានទេ។');
  }

  const totalFrames = Math.max(1, Math.ceil(totalDuration * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);
  const keyFrameInterval = Math.max(1, Math.round(fps * 2));
  const scaleFactor = width / 1080;

  const expectedVideoChunks =
    totalFrames + Math.max(500, Math.ceil(totalFrames * 0.06));
  const expectedAudioChunks = chosenAudio
    ? chosenAudio.muxerCodec === 'aac'
      ? Math.ceil((totalDuration * audioMixer.sampleRate) / 1024) + 4000
      : Math.ceil(totalDuration * 110) + 4000
    : undefined;

  let encoderFailure: Error | null = null;
  const muxer = new Muxer({
    target: new StreamTarget({
      onData: (data, position) => {
        sink?.write(data, position);
      },
      chunked: true,
      chunkSize: 4 * 1024 * 1024,
    }),
    video: {
      codec: chosenVideo.muxerCodec,
      width,
      height,
      frameRate: fps,
    },
    ...(chosenAudio && audioMixer.hasAudio
      ? {
          audio: {
            codec: chosenAudio.muxerCodec,
            numberOfChannels: 2,
            sampleRate: audioMixer.sampleRate,
          },
        }
      : {}),
    fastStart: {
      expectedVideoChunks,
      ...(expectedAudioChunks ? { expectedAudioChunks } : {}),
    },
  });

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderFailure = err instanceof Error ? err : new Error(String(err));
      videoDequeueNotify?.();
    },
  });
  let videoDequeueNotify: (() => void) | null = null;
  videoEncoder.ondequeue = () => {
    const fn = videoDequeueNotify;
    videoDequeueNotify = null;
    fn?.();
  };

  let audioDequeueNotify: (() => void) | null = null;
  let audioEncoder: AudioEncoder | null = null;
  if (chosenAudio && audioMixer.hasAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        encoderFailure = err instanceof Error ? err : new Error(String(err));
        audioDequeueNotify?.();
      },
    });
    audioEncoder.ondequeue = () => {
      const fn = audioDequeueNotify;
      audioDequeueNotify = null;
      fn?.();
    };
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const chromaCanvas = document.createElement('canvas');
  const chromaCtx = chromaCanvas.getContext('2d')!;
  const effectScratchCanvas = document.createElement('canvas');
  const effectScratchCtx = effectScratchCanvas.getContext('2d')!;
  const effectWorkCanvas = document.createElement('canvas');
  const effectWorkCtx = effectWorkCanvas.getContext('2d')!;
  const effectWorkScratch = { canvas: effectWorkCanvas, ctx: effectWorkCtx };
  const blurScratch = createFastBlurScratch(width, height);

  const hasAnyOverlays = overlays.length > 0;
  const hasAnyTexts = texts.length > 0;
  const hasAnyEffects = videoEffects.length > 0;
  const hasAnyShapes = shapes.length > 0;
  const videoQueueLimit = isLowRamDevice ? 4 : 6;
  const fastYield = createFastYielder();

  const useTurbo = engineMode === 'turbo';
  const turboDecoderPool = useTurbo
    ? new TurboVideoDecoderPool(sources, isLowRamDevice)
    : null;
  const glRenderer = useTurbo ? TurboGlRenderer.create(width, height) : null;
  const platformHint = detectPlatformHint(
    chosenVideo.label.includes('GPU'),
  );

  let lastStaticSig = '';
  let cachedStaticFrame = false;
  let cachedStaticVideoFrame: VideoFrame | null = null;
  let lastRenderedUseGl = false;

  let decodeMsTotal = 0;
  let renderMsTotal = 0;
  let encodeMsTotal = 0;
  let hwDecodedFrames = 0;
  let domFallbackFrames = 0;
  let gpuRenderedFrames = 0;
  let canvas2dFallbackFrames = 0;
  let staticFramesSkipped = 0;

  const buildTurboMetrics = (processedFrames: number): TurboPipelineMetrics => {
    const denom = Math.max(1, processedFrames);
    const decoderMode: TurboPipelineMetrics['decoderMode'] =
      hwDecodedFrames > 0 && domFallbackFrames === 0
        ? 'hardware-videodecoder'
        : hwDecodedFrames > 0
          ? 'hybrid-videodecoder'
          : 'htmlvideo';
    const rendererMode: TurboPipelineMetrics['rendererMode'] =
      gpuRenderedFrames > 0 ? 'webgl2-gpu' : 'canvas2d-cpu';
    return {
      decoderMode,
      rendererMode,
      encoderLabel: chosenVideo!.label,
      platformHint,
      gpuRenderer: glRenderer?.gpuRenderer,
      hwDecodedFrames,
      domFallbackFrames,
      gpuRenderedFrames,
      canvas2dFallbackFrames,
      staticFramesSkipped,
      avgDecodeMs: Number((decodeMsTotal / denom).toFixed(2)),
      avgRenderMs: Number((renderMsTotal / denom).toFixed(2)),
      avgEncodeMs: Number((encodeMsTotal / denom).toFixed(2)),
    };
  };

  const sinkLabel =
    sink.mode === 'opfs-worker' || sink.mode === 'opfs-writable'
      ? 'OPFS Disk Stream'
      : 'Chunked Memory';
  const turboTag = useTurbo
    ? glRenderer
      ? 'Turbo WebGL2 + HW Decode'
      : 'Turbo HW Decode'
    : 'Legacy Seek + 2D';
  const engineLabel = `${turboTag} · ${chosenVideo.label} · ${sinkLabel}`;

  // Align window size to an exact multiple of 1024 samples (~19.97s at 48kHz)
  const AUDIO_WINDOW_SAMPLES = 936 * 1024;
  let nextAudioSample = 0;

  const encodeNextAudioWindow = async () => {
    if (!audioEncoder || !audioMixer.hasAudio) return;
    if (nextAudioSample >= audioMixer.totalSamples) return;

    const sr = audioMixer.sampleRate;
    const winStart = nextAudioSample;
    const winEnd = Math.min(
      audioMixer.totalSamples,
      winStart + AUDIO_WINDOW_SAMPLES,
    );
    const winBuf = await audioMixer.mixWindow(winStart, winEnd);
    const ch0 = winBuf.getChannelData(0);
    const ch1 = winBuf.numberOfChannels > 1 ? winBuf.getChannelData(1) : ch0;
    const winLen = winBuf.length;

    for (let off = 0; off < winLen; off += 1024) {
      if (signal.aborted) throw new Error('បានបោះបង់ការនាំចេញ។');
      if (encoderFailure) throw encoderFailure;

      while (
        audioEncoder.encodeQueueSize >= 12 &&
        !signal.aborted &&
        !encoderFailure
      ) {
        await new Promise<void>((resolve) => {
          audioDequeueNotify = resolve;
          setTimeout(resolve, 16);
        });
      }

      const count = Math.min(1024, winLen - off);
      const planar = new Float32Array(count * 2);
      planar.set(ch0.subarray(off, off + count), 0);
      planar.set(ch1.subarray(off, off + count), count);

      const globalSample = winStart + off;
      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate: sr,
        numberOfFrames: count,
        numberOfChannels: 2,
        timestamp: Math.round((globalSample / sr) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();
    }

    nextAudioSample = winEnd;
  };

  const exportStartMs = performance.now();
  let pausedTotalMs = 0;
  let lastYieldMs = exportStartMs;

  onProgress({
    phase: 'rendering',
    percent: 8,
    message: `កំពុងដំណើរការ ${engineLabel}...`,
    elapsedSec: 0,
    etaSec: null,
    speedFps: 0,
    speedMultiplier: 0,
    currentFrame: 0,
    totalFrames,
    engineLabel,
    canPause: true,
    turboMetrics: buildTurboMetrics(0),
  });

  try {
    videoEncoder.configure(chosenVideo.config);
    if (audioEncoder && chosenAudio) {
      audioEncoder.configure(chosenAudio.config);
    }

    for (let f = 0; f < totalFrames; f++) {
      if (signal.aborted) throw new Error('បានបោះបង់ការនាំចេញ។');
      if (encoderFailure) throw encoderFailure;

      if (pauseControl?.isPaused) {
        const pauseStarted = performance.now();
        const activeElapsedBeforePause =
          (pauseStarted - exportStartMs - pausedTotalMs) / 1000;
        const pausePct = clamp(
          8 + Math.round((f / totalFrames) * 86),
          8,
          94,
        );
        onProgress({
          phase: 'paused',
          percent: pausePct,
          message: `បានផ្អាកនៅស៊ុម ${f}/${totalFrames} — ចុចបន្តដើម្បីនាំចេញត`,
          elapsedSec: Math.max(0, activeElapsedBeforePause),
          etaSec: null,
          speedFps: 0,
          speedMultiplier: 0,
          currentFrame: f,
          totalFrames,
          engineLabel,
          canPause: true,
          turboMetrics: buildTurboMetrics(f),
        });
        await pauseControl.waitIfPaused();
        pausedTotalMs += performance.now() - pauseStarted;
        lastYieldMs = performance.now();
        if (signal.aborted) throw new Error('បានបោះបង់ការនាំចេញ។');
      }

      const t = Math.min(totalDuration, f / fps);

      // Interleave 20s streaming audio windows ahead of current video timestamp
      if (audioEncoder && audioMixer.hasAudio) {
        while (
          nextAudioSample < audioMixer.totalSamples &&
          nextAudioSample <= Math.ceil((t + 2.0) * audioMixer.sampleRate)
        ) {
          await encodeNextAudioWindow();
        }
      }

      const placement = findPlacementAtTime(placements, t);
      prewarmNextPlacement(placements, placement, t, mediaPool);

      const activeOverlays = hasAnyOverlays
        ? overlays.filter((o) => t >= o.startTime && t <= o.endTime)
        : EMPTY_OVERLAYS;
      const activeTexts = hasAnyTexts
        ? texts.filter((tx) => t >= tx.startTime && t <= tx.endTime)
        : EMPTY_TEXTS;
      const activeEffects = hasAnyEffects
        ? videoEffects.filter((e) => t >= e.startTime && t <= e.endTime)
        : EMPTY_EFFECTS;
      const activeShapes = hasAnyShapes
        ? shapes.filter((sh) => t >= sh.startTime && t <= sh.endTime)
        : EMPTY_SHAPES;

      const staticSig = checkIsStaticFrame(
        placement,
        t,
        activeOverlays,
        activeTexts,
        activeEffects,
        activeShapes,
        sources,
      );
      const reuseStatic =
        Boolean(staticSig) &&
        staticSig === lastStaticSig &&
        cachedStaticFrame &&
        (cachedStaticVideoFrame !== null || !lastRenderedUseGl);

      let frameToEncode: VideoFrame | null = null;

      if (reuseStatic) {
        staticFramesSkipped++;
        if (lastRenderedUseGl && cachedStaticVideoFrame) {
          frameToEncode = cachedStaticVideoFrame.clone();
        } else {
          frameToEncode = new VideoFrame(canvas, {
            timestamp: f * frameDurationUs,
            duration: frameDurationUs,
          });
        }
      } else {
        const decodeStartMs = performance.now();
        let mainVideoFrame: { frame: VideoFrame; width: number; height: number; rotationDeg: number } | null = null;
        const overlayVideoFrames = new Map<
          string,
          { frame: VideoFrame; width: number; height: number; rotationDeg: number }
        >();
        const keepVideos = new Set<string>();

        if (placement) {
          const localT = t - placement.timelineStart;
          const rawSourceTime =
            activeEffects.length > 0
              ? computeEffectiveVisualSourceTime(placement, t, activeEffects)
              : clamp(
                  placement.clip.reversed
                    ? placement.clip.trimEnd - localT * placement.clip.speed
                    : placement.clip.trimStart + localT * placement.clip.speed,
                  placement.clip.trimStart,
                  placement.clip.trimEnd,
                );

          if (placement.source.kind === 'video') {
            keepVideos.add(placement.source.id);
            let gotTurboFrame = false;
            if (turboDecoderPool && !placement.clip.reversed) {
              const dec = await turboDecoderPool.getDecoder(placement.source.id);
              if (dec) {
                const vf = await dec.getFrameAtTime(rawSourceTime);
                if (vf) {
                  mainVideoFrame = {
                    frame: vf,
                    width: vf.displayWidth || dec.track.codedWidth || placement.source.width || width,
                    height: vf.displayHeight || dec.track.codedHeight || placement.source.height || height,
                    rotationDeg: dec.track.rotationDeg,
                  };
                  gotTurboFrame = true;
                  hwDecodedFrames++;
                }
              }
            }
            if (!gotTurboFrame) {
              const vid = await mediaPool.getVideo(placement.source.id);
              if (vid) {
                await seekVideo(vid, rawSourceTime);
              }
              domFallbackFrames++;
            }
          } else {
            await mediaPool.getImage(placement.source.id);
          }
        }

        for (const ov of activeOverlays) {
          if (ov.kind === 'media' && ov.sourceId) {
            const src = sources[ov.sourceId];
            if (src?.kind === 'video') {
              keepVideos.add(src.id);
              const ovTime = clamp((ov.trimStart || 0) + Math.max(0, t - ov.startTime), 0, src.duration);
              let gotOvTurbo = false;
              if (turboDecoderPool && src.id !== placement?.source.id) {
                const dec = await turboDecoderPool.getDecoder(src.id);
                if (dec) {
                  const vf = await dec.getFrameAtTime(ovTime);
                  if (vf) {
                    overlayVideoFrames.set(src.id, {
                      frame: vf,
                      width: vf.displayWidth || dec.track.codedWidth || src.width || 480,
                      height: vf.displayHeight || dec.track.codedHeight || src.height || 480,
                      rotationDeg: dec.track.rotationDeg,
                    });
                    gotOvTurbo = true;
                  }
                }
              }
              if (!gotOvTurbo) {
                const vid = await mediaPool.getVideo(src.id);
                if (vid) await seekVideo(vid, ovTime);
              }
            } else if (src?.kind === 'image') {
              await mediaPool.getImage(src.id);
            }
          }
        }

        for (const sh of activeShapes) {
          if (sh.shapeMaskSourceId) {
            await mediaPool.getImage(sh.shapeMaskSourceId);
          }
        }
        mediaPool.pauseUnusedVideos(keepVideos);
        decodeMsTotal += performance.now() - decodeStartMs;

        const renderStartMs = performance.now();
        let drewClip = false;
        let renderedWithGl = false;

        if (glRenderer && !glRenderer.gl.isContextLost()) {
          let mainMediaArg: {
            source: TexImageSource;
            width: number;
            height: number;
            rotationDeg: number;
          } | null = null;

          if (placement) {
            if (placement.source.kind === 'video') {
              if (mainVideoFrame) {
                mainMediaArg = {
                  source: mainVideoFrame.frame,
                  width: mainVideoFrame.width,
                  height: mainVideoFrame.height,
                  rotationDeg: mainVideoFrame.rotationDeg,
                };
                drewClip = true;
              } else {
                const vid = mediaPool.peekVideo(placement.source.id);
                if (vid && vid.readyState >= 2) {
                  mainMediaArg = {
                    source: vid,
                    width: vid.videoWidth || placement.source.width || width,
                    height: vid.videoHeight || placement.source.height || height,
                    rotationDeg: 0,
                  };
                  drewClip = true;
                }
              }
            } else {
              const img = mediaPool.peekImage(placement.source.id);
              if (img) {
                mainMediaArg = {
                  source: img,
                  width: img.naturalWidth || width,
                  height: img.naturalHeight || height,
                  rotationDeg: 0,
                };
                drewClip = true;
              }
            }
          }

          const glOk = glRenderer.renderFrame({
            mainMedia: mainMediaArg,
            placement,
            t,
            background,
            activeOverlays,
            activeShapes,
            activeTexts,
            activeEffects,
            sources,
            stickerImages: mediaPool.stickerImages,
            shapeMaskImages: mediaPool.shapeMaskImages,
            getMediaOverlayDrawable: (srcId) => {
              const tv = overlayVideoFrames.get(srcId);
              if (tv) {
                return {
                  source: tv.frame,
                  w: tv.width,
                  h: tv.height,
                  rotDeg: tv.rotationDeg,
                };
              }
              const vid = mediaPool.peekVideo(srcId);
              if (vid && vid.readyState >= 2) {
                return {
                  source: vid,
                  w: vid.videoWidth || 480,
                  h: vid.videoHeight || 480,
                  rotDeg: 0,
                };
              }
              return null;
            },
            getImageElement: (srcId) => mediaPool.peekImage(srcId),
          });

          if (glOk) {
            renderedWithGl = true;
            gpuRenderedFrames++;
          }
        }

        if (!renderedWithGl) {
          canvas2dFallbackFrames++;
          drewClip = false;
          if (placement) {
            if (placement.source.kind === 'video') {
              if (mainVideoFrame && mainVideoFrame.rotationDeg === 0) {
                drawClipToContext(
                  ctx,
                  mainVideoFrame.frame as unknown as HTMLVideoElement,
                  mainVideoFrame.width,
                  mainVideoFrame.height,
                  placement,
                  t,
                  width,
                  height,
                  background,
                  blurScratch,
                  activeEffects,
                );
                drewClip = true;
              } else {
                let vid = mediaPool.peekVideo(placement.source.id);
                if (!vid || vid.readyState < 2) {
                  vid = await mediaPool.getVideo(placement.source.id);
                }
                if (vid) {
                  const localT = t - placement.timelineStart;
                  const srcT = clamp(
                    placement.clip.reversed
                      ? placement.clip.trimEnd - localT * placement.clip.speed
                      : placement.clip.trimStart + localT * placement.clip.speed,
                    placement.clip.trimStart,
                    placement.clip.trimEnd,
                  );
                  await seekVideo(vid, srcT);
                }
                if (vid && vid.readyState >= 2) {
                  drawClipToContext(
                    ctx,
                    vid,
                    vid.videoWidth || placement.source.width || width,
                    vid.videoHeight || placement.source.height || height,
                    placement,
                    t,
                    width,
                    height,
                    background,
                    blurScratch,
                    activeEffects,
                  );
                  drewClip = true;
                }
              }
            } else {
              const img = mediaPool.peekImage(placement.source.id);
              if (img) {
                drawClipToContext(
                  ctx,
                  img,
                  img.naturalWidth || width,
                  img.naturalHeight || height,
                  placement,
                  t,
                  width,
                  height,
                  background,
                  blurScratch,
                  activeEffects,
                );
                drewClip = true;
              }
            }
          }
          if (!drewClip) {
            ctx.fillStyle = background.color || '#050709';
            ctx.fillRect(0, 0, width, height);
          }

          if (activeEffects.length > 0) {
            applyFrameVideoEffects(
              ctx,
              canvas,
              effectScratchCanvas,
              effectScratchCtx,
              effectWorkScratch,
              activeEffects,
              width,
              height,
              scaleFactor,
              t,
            );
          }

          if (
            activeOverlays.length > 0 ||
            activeShapes.length > 0 ||
            activeTexts.length > 0
          ) {
            drawOverlaysAndTexts({
              ctx,
              chromaCanvas,
              chromaCtx,
              width,
              height,
              scaleFactor,
              t,
              activeOverlays,
              activeShapes,
              activeTexts,
              sources,
              mediaPool,
            });
          }
        }

        renderMsTotal += performance.now() - renderStartMs;

        const targetCanvas = renderedWithGl ? glRenderer!.canvas : canvas;
        frameToEncode = new VideoFrame(targetCanvas, {
          timestamp: f * frameDurationUs,
          duration: frameDurationUs,
        });

        cachedStaticVideoFrame?.close();
        cachedStaticVideoFrame = null;

        if (staticSig && (!placement || drewClip)) {
          lastStaticSig = staticSig;
          cachedStaticFrame = true;
          lastRenderedUseGl = renderedWithGl;
          if (renderedWithGl && typeof frameToEncode.clone === 'function') {
            cachedStaticVideoFrame = frameToEncode.clone();
          }
        } else {
          lastStaticSig = '';
          cachedStaticFrame = false;
          lastRenderedUseGl = false;
        }
      }

      // Event-driven ondequeue backpressure without 4ms setTimeout clamp
      while (
        videoEncoder.encodeQueueSize >= videoQueueLimit &&
        !signal.aborted &&
        !encoderFailure
      ) {
        await new Promise<void>((resolve) => {
          videoDequeueNotify = resolve;
          setTimeout(resolve, 16);
        });
      }
      if (sink.pendingWrites >= 4) {
        await sink.waitIfBusy();
      }
      if (signal.aborted) {
        frameToEncode.close();
        throw new Error('បានបោះបង់ការនាំចេញ។');
      }
      if (encoderFailure) {
        frameToEncode.close();
        throw encoderFailure;
      }

      const encStartMs = performance.now();
      videoEncoder.encode(frameToEncode, { keyFrame: f % keyFrameInterval === 0 });
      frameToEncode.close();
      encodeMsTotal += performance.now() - encStartMs;

      if (f % 6 === 0 || f === totalFrames - 1) {
        const elapsedSec = Math.max(
          0,
          (performance.now() - exportStartMs - pausedTotalMs) / 1000,
        );
        const speedFps = elapsedSec > 0.25 ? (f + 1) / elapsedSec : 0;
        const speedMultiplier = speedFps > 0 ? speedFps / fps : 0;
        const remainingFrames = Math.max(0, totalFrames - (f + 1));
        const etaSec =
          speedFps > 0.1 && f >= 8
            ? Math.round(remainingFrames / speedFps)
            : null;
        const pct = clamp(
          8 + Math.round(((f + 1) / totalFrames) * 86),
          8,
          94,
        );

        onProgress({
          phase: 'encoding',
          percent: pct,
          message: `កំពុងអ៊ិនកូដ MP4... ${pct}% (${f + 1}/${totalFrames})`,
          elapsedSec,
          etaSec,
          speedFps,
          speedMultiplier,
          currentFrame: f + 1,
          totalFrames,
          engineLabel,
          canPause: true,
          turboMetrics: buildTurboMetrics(f + 1),
        });
      }

      const nowMs = performance.now();
      if (nowMs - lastYieldMs >= 24) {
        await fastYield.yieldNow();
        lastYieldMs = performance.now();
      }
    }

    // Flush any tail audio samples beyond the last video frame
    while (
      audioEncoder &&
      audioMixer.hasAudio &&
      nextAudioSample < audioMixer.totalSamples
    ) {
      await encodeNextAudioWindow();
    }

    const finalMetrics = buildTurboMetrics(totalFrames);
    const finalElapsed = Math.max(
      0,
      (performance.now() - exportStartMs - pausedTotalMs) / 1000,
    );
    onProgress({
      phase: 'encoding',
      percent: 96,
      message: 'កំពុងបញ្ចប់ និងសរសេរឯកសារ MP4 ទៅ Disk...',
      elapsedSec: finalElapsed,
      etaSec: 1,
      currentFrame: totalFrames,
      totalFrames,
      engineLabel,
      canPause: false,
      turboMetrics: finalMetrics,
    });

    await videoEncoder.flush();
    if (audioEncoder) {
      await audioEncoder.flush();
    }
    if (encoderFailure) throw encoderFailure;

    muxer.finalize();
    videoEncoder.close();
    audioEncoder?.close();

    cachedStaticVideoFrame?.close();
    cachedStaticVideoFrame = null;
    glRenderer?.dispose();
    turboDecoderPool?.dispose();

    // Release large scratch canvases immediately before reading finalized file
    canvas.width = 1;
    canvas.height = 1;
    chromaCanvas.width = 1;
    chromaCanvas.height = 1;
    effectScratchCanvas.width = 1;
    effectScratchCanvas.height = 1;
    effectWorkCanvas.width = 1;
    effectWorkCanvas.height = 1;
    blurScratch.canvas.width = 1;
    blurScratch.canvas.height = 1;

    const finalBlob = await sink.finalize();

    onProgress({
      phase: 'done',
      percent: 100,
      message: 'នាំចេញជោគជ័យ!',
      elapsedSec: Math.max(
        0,
        (performance.now() - exportStartMs - pausedTotalMs) / 1000,
      ),
      etaSec: 0,
      currentFrame: totalFrames,
      totalFrames,
      engineLabel,
      canPause: false,
      turboMetrics: finalMetrics,
    });

    return {
      blob: finalBlob,
      extension: 'mp4',
      engineUsed: engineLabel,
      metrics: finalMetrics,
      cleanup: () => sink!.cleanup(),
    };
  } catch (err) {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {
      // ignore
    }
    try {
      if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {
      // ignore
    }
    cachedStaticVideoFrame?.close();
    cachedStaticVideoFrame = null;
    glRenderer?.dispose();
    turboDecoderPool?.dispose();
    canvas.width = 1;
    canvas.height = 1;
    chromaCanvas.width = 1;
    chromaCanvas.height = 1;
    effectScratchCanvas.width = 1;
    effectScratchCanvas.height = 1;
    effectWorkCanvas.width = 1;
    effectWorkCanvas.height = 1;
    blurScratch.canvas.width = 1;
    blurScratch.canvas.height = 1;
    await sink.cleanup().catch(() => {});
    if (signal.aborted) throw err;
    console.warn('WebCodecs candidate failed cleanly:', err);
    return null;
  } finally {
    cachedStaticVideoFrame?.close();
    glRenderer?.dispose();
    turboDecoderPool?.dispose();
    fastYield.dispose();
  }
}

// Tier 2: Bounded 12-second Segmented FFmpeg.wasm fallback (Software H.264, never holds all frames in RAM)
async function exportWithFfmpegWasm(options: {
  width: number;
  height: number;
  fps: number;
  fastMode: boolean;
  background: CanvasBackground;
  placements: ClipPlacement[];
  overlays: OverlayItem[];
  texts: TextOverlay[];
  videoEffects: VideoEffectItem[];
  shapes: ShapeItem[];
  sources: Record<string, MediaSource>;
  totalDuration: number;
  mediaPool: ExportMediaPool;
  audioMixer: StreamingAudioMixer;
  onProgress: (p: ExportProgress) => void;
  signal: AbortSignal;
  pauseControl?: ExportPauseController;
}): Promise<ExportResult> {
  const {
    width,
    height,
    fps,
    fastMode,
    background,
    placements,
    overlays,
    texts,
    videoEffects,
    shapes,
    sources,
    totalDuration,
    mediaPool,
    audioMixer,
    onProgress,
    signal,
    pauseControl,
  } = options;

  const totalFrames = Math.max(1, Math.ceil(totalDuration * fps));
  const engineLabel = 'FFmpeg.wasm (Software H.264)';
  const SEG_FRAMES = Math.max(fps * 2, Math.round(fps * 12));
  const totalSegs = Math.max(1, Math.ceil(totalFrames / SEG_FRAMES));
  const segSpan = 84 / totalSegs;
  const exportStartMs = performance.now();
  let pausedTotalMs = 0;
  let activeSegRenderEndPct = 8;
  let inFinalConcat = false;

  const onFfmpegSegProgress = (p: number) => {
    if (inFinalConcat) return;
    const mappedPct = clamp(
      Math.round(activeSegRenderEndPct + (p / 100) * (segSpan * 0.45)),
      8,
      92,
    );
    onProgress({
      phase: 'encoding',
      percent: mappedPct,
      message: `កំពុងបំប្លែង MP4 (FFmpeg)... ${mappedPct}%`,
      elapsedSec: Math.max(0, (performance.now() - exportStartMs - pausedTotalMs) / 1000),
      engineLabel,
      canPause: true,
    });
  };

  let ffmpeg: FFmpeg;
  try {
    ffmpeg = await getLoadedFfmpeg(onFfmpegSegProgress, totalFrames);
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? `មិនអាចផ្ទុក FFmpeg ក្រៅបណ្ដាញបានទេ (${err.message})។`
        : 'មិនអាចផ្ទុក FFmpeg ក្រៅបណ្ដាញបានទេ។',
    );
  }

  const canvasA = document.createElement('canvas');
  canvasA.width = width;
  canvasA.height = height;
  const ctxA = canvasA.getContext('2d', { alpha: false })!;

  const canvasB = document.createElement('canvas');
  canvasB.width = width;
  canvasB.height = height;
  const ctxB = canvasB.getContext('2d', { alpha: false })!;

  const chromaCanvas = document.createElement('canvas');
  const chromaCtx = chromaCanvas.getContext('2d')!;
  const effectScratchCanvas = document.createElement('canvas');
  const effectScratchCtx = effectScratchCanvas.getContext('2d')!;
  const effectWorkCanvas = document.createElement('canvas');
  const effectWorkCtx = effectWorkCanvas.getContext('2d')!;
  const effectWorkScratch = { canvas: effectWorkCanvas, ctx: effectWorkCtx };
  const blurScratch = createFastBlurScratch(width, height);

  const hasAnyOverlays = overlays.length > 0;
  const hasAnyTexts = texts.length > 0;
  const hasAnyEffects = videoEffects.length > 0;
  const hasAnyShapes = shapes.length > 0;

  const scaleFactor = width / 1080;
  const jpegQuality = fastMode ? 0.78 : 0.9;
  const segmentFiles: string[] = [];

  onProgress({
    phase: 'rendering',
    percent: 8,
    message: `កំពុងបង្កើតស៊ុមរូបភាព (${engineLabel})...`,
    elapsedSec: 0,
    etaSec: null,
    currentFrame: 0,
    totalFrames,
    engineLabel,
    canPause: true,
  });

  try {
    for (
      let segStartFrame = 0, segIdx = 0;
      segStartFrame < totalFrames;
      segStartFrame += SEG_FRAMES, segIdx++
    ) {
      if (signal.aborted) throw new Error('បានបោះបង់ការនាំចេញ។');

      const segEndFrame = Math.min(totalFrames, segStartFrame + SEG_FRAMES);
      const segCount = segEndFrame - segStartFrame;
      const segBasePct = 8 + segIdx * segSpan;
      activeSegRenderEndPct = segBasePct + segSpan * 0.55;
      const segChunks: Array<Uint8Array | null> = new Array(segCount).fill(null);

      let lastDynamicSig = '';
      let lastStaticOffset = -1;
      let pendingEncode: Promise<void> | null = null;

      for (let localF = 0; localF < segCount; localF++) {
        if (signal.aborted) throw new Error('បានបោះបង់ការនាំចេញ។');
        const f = segStartFrame + localF;

        if (pauseControl?.isPaused) {
          const pauseStarted = performance.now();
          onProgress({
            phase: 'paused',
            percent: clamp(
              Math.round(segBasePct + (localF / segCount) * (segSpan * 0.55)),
              8,
              92,
            ),
            message: `បានផ្អាកនៅស៊ុម ${f}/${totalFrames} — ចុចបន្តដើម្បីនាំចេញត`,
            elapsedSec: Math.max(
              0,
              (pauseStarted - exportStartMs - pausedTotalMs) / 1000,
            ),
            etaSec: null,
            currentFrame: f,
            totalFrames,
            engineLabel,
            canPause: true,
          });
          await pauseControl.waitIfPaused();
          pausedTotalMs += performance.now() - pauseStarted;
          if (signal.aborted) throw new Error('បានបោះបង់ការនាំចេញ។');
        }

        const t = Math.min(totalDuration, f / fps);

        const placement = findPlacementAtTime(placements, t);
        prewarmNextPlacement(placements, placement, t, mediaPool);

        const activeOverlays = hasAnyOverlays
          ? overlays.filter((o) => t >= o.startTime && t <= o.endTime)
          : EMPTY_OVERLAYS;
        const activeTexts = hasAnyTexts
          ? texts.filter((tx) => t >= tx.startTime && t <= tx.endTime)
          : EMPTY_TEXTS;
        const activeEffects = hasAnyEffects
          ? videoEffects.filter((e) => t >= e.startTime && t <= e.endTime)
          : EMPTY_EFFECTS;
        const activeShapes = hasAnyShapes
          ? shapes.filter((sh) => t >= sh.startTime && t <= sh.endTime)
          : EMPTY_SHAPES;

        const staticSig = checkIsStaticFrame(
          placement,
          t,
          activeOverlays,
          activeTexts,
          activeEffects,
          activeShapes,
          sources,
        );

        if (staticSig && staticSig === lastDynamicSig && lastStaticOffset >= 0) {
          if (pendingEncode) {
            await pendingEncode;
            pendingEncode = null;
          }
          segChunks[localF] = segChunks[lastStaticOffset];
          continue;
        }

        await ensureActiveAssetsReady(
          mediaPool,
          placement,
          activeOverlays,
          activeShapes,
          sources,
          t,
          activeEffects,
        );

        const activeCanvas = localF % 2 === 0 ? canvasA : canvasB;
        const ctx = localF % 2 === 0 ? ctxA : ctxB;

        let drewClip = false;
        if (placement) {
          if (placement.source.kind === 'video') {
            const vid = mediaPool.peekVideo(placement.source.id);
            if (vid && vid.readyState >= 2) {
              drawClipToContext(
                ctx,
                vid,
                vid.videoWidth || placement.source.width || width,
                vid.videoHeight || placement.source.height || height,
                placement,
                t,
                width,
                height,
                background,
                blurScratch,
                activeEffects,
              );
              drewClip = true;
            }
          } else {
            const img = mediaPool.peekImage(placement.source.id);
            if (img) {
              drawClipToContext(
                ctx,
                img,
                img.naturalWidth || width,
                img.naturalHeight || height,
                placement,
                t,
                width,
                height,
                background,
                blurScratch,
                activeEffects,
              );
              drewClip = true;
            }
          }
        }
        if (!drewClip) {
          ctx.fillStyle = background.color || '#050709';
          ctx.fillRect(0, 0, width, height);
        }

        if (activeEffects.length > 0) {
          applyFrameVideoEffects(
            ctx,
            activeCanvas,
            effectScratchCanvas,
            effectScratchCtx,
            effectWorkScratch,
            activeEffects,
            width,
            height,
            scaleFactor,
            t,
          );
        }

        if (
          activeOverlays.length > 0 ||
          activeShapes.length > 0 ||
          activeTexts.length > 0
        ) {
          drawOverlaysAndTexts({
            ctx,
            chromaCanvas,
            chromaCtx,
            width,
            height,
            scaleFactor,
            t,
            activeOverlays,
            activeShapes,
            activeTexts,
            sources,
            mediaPool,
          });
        }

        if (pendingEncode) {
          await pendingEncode;
        }

        const targetOffset = localF;
        pendingEncode = new Promise<void>((resolve, reject) => {
          activeCanvas.toBlob(
            async (b) => {
              if (!b) {
                reject(new Error('Failed frame encode'));
                return;
              }
              segChunks[targetOffset] = new Uint8Array(await b.arrayBuffer());
              resolve();
            },
            'image/jpeg',
            jpegQuality,
          );
        });

        if (staticSig && (!placement || drewClip)) {
          lastDynamicSig = staticSig;
          lastStaticOffset = targetOffset;
        } else {
          lastDynamicSig = '';
          lastStaticOffset = -1;
        }

        if (f % 4 === 0 || f === totalFrames - 1) {
          const elapsedSec = Math.max(
            0,
            (performance.now() - exportStartMs - pausedTotalMs) / 1000,
          );
          const speedFps = elapsedSec > 0.3 ? (f + 1) / elapsedSec : 0;
          const pct = clamp(
            Math.round(segBasePct + ((localF + 1) / segCount) * (segSpan * 0.55)),
            8,
            92,
          );
          onProgress({
            phase: 'rendering',
            percent: pct,
            message: `កំពុងបង្កើតស៊ុមទី ${f + 1}/${totalFrames}`,
            elapsedSec,
            etaSec:
              speedFps > 0.1 && f >= 8
                ? Math.round((totalFrames - (f + 1)) / speedFps)
                : null,
            speedFps,
            speedMultiplier: speedFps > 0 ? speedFps / fps : 0,
            currentFrame: f + 1,
            totalFrames,
            engineLabel,
            canPause: true,
          });
        }
      }

      if (pendingEncode) {
        await pendingEncode;
        pendingEncode = null;
      }

      const validChunks = segChunks.filter((c): c is Uint8Array => c !== null);
      const totalSegBytes = validChunks.reduce((acc, c) => acc + c.length, 0);
      const mjpegStream = new Uint8Array(totalSegBytes);
      let writePtr = 0;
      for (const chunk of validChunks) {
        mjpegStream.set(chunk, writePtr);
        writePtr += chunk.length;
      }
      segChunks.length = 0;

      // Mix segment audio BEFORE acquiring ffmpegMutex so sliceExtractor won't deadlock
      let segWavBytes: Uint8Array | null = null;
      if (audioMixer.hasAudio) {
        const s0 = Math.min(
          audioMixer.totalSamples - 1,
          Math.floor((segStartFrame / fps) * audioMixer.sampleRate),
        );
        const s1 = Math.min(
          audioMixer.totalSamples,
          Math.ceil((segEndFrame / fps) * audioMixer.sampleRate),
        );
        if (s1 > s0) {
          const segAudioBuf = await audioMixer.mixWindow(s0, s1);
          segWavBytes = new Uint8Array(encodeWavFromAudioBuffer(segAudioBuf));
        }
      }

      const segOutName = `seg_${segIdx}.mp4`;
      setFfmpegProgressScope(onFfmpegSegProgress, segCount);
      await runFfmpegExclusive(async () => {
        await ffmpeg.writeFile('frames.mjpeg', mjpegStream);
        if (segWavBytes) {
          await ffmpeg.writeFile('seg_audio.wav', segWavBytes);
        }

        const baseArgs = [
          '-framerate',
          String(fps),
          '-f',
          'mjpeg',
          '-i',
          'frames.mjpeg',
          ...(segWavBytes ? ['-i', 'seg_audio.wav'] : []),
        ];

        let exitCode = await ffmpeg.exec([
          ...baseArgs,
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-tune',
          'zerolatency',
          '-bf',
          '0',
          '-crf',
          fastMode ? '27' : '23',
          '-pix_fmt',
          'yuv420p',
          ...(segWavBytes ? ['-c:a', 'aac', '-b:a', '128k', '-shortest'] : []),
          '-y',
          segOutName,
        ]);

        if (exitCode !== 0) {
          exitCode = await ffmpeg.exec([
            ...baseArgs,
            '-c:v',
            'mpeg4',
            '-q:v',
            '5',
            ...(segWavBytes ? ['-c:a', 'aac', '-b:a', '128k', '-shortest'] : []),
            '-y',
            segOutName,
          ]);
        }

        await ffmpeg.deleteFile('frames.mjpeg').catch(() => {});
        if (segWavBytes) await ffmpeg.deleteFile('seg_audio.wav').catch(() => {});

        if (exitCode !== 0) {
          throw new Error('FFmpeg បរាជ័យក្នុងការបំប្លែងផ្នែកវីដេអូ។');
        }
      });

      segmentFiles.push(segOutName);
    }

    inFinalConcat = true;
    onProgress({
      phase: 'encoding',
      percent: 93,
      message: 'កំពុងភ្ជាប់ផ្នែក MP4...',
      elapsedSec: Math.max(0, (performance.now() - exportStartMs - pausedTotalMs) / 1000),
      etaSec: 2,
      currentFrame: totalFrames,
      totalFrames,
      engineLabel,
    });

    const outBytes = await runFfmpegExclusive(async () => {
      if (segmentFiles.length === 1) {
        const outData = await ffmpeg.readFile(segmentFiles[0]);
        const bytes =
          typeof outData === 'string'
            ? new TextEncoder().encode(outData)
            : new Uint8Array(outData);
        await ffmpeg.deleteFile(segmentFiles[0]).catch(() => {});
        return bytes;
      }

      const concatList = segmentFiles.map((f) => `file '${f}'`).join('\n');
      await ffmpeg.writeFile('concat.txt', concatList);
      const mergeCode = await ffmpeg.exec([
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        'concat.txt',
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        '-y',
        'output.mp4',
      ]);

      await ffmpeg.deleteFile('concat.txt').catch(() => {});
      for (const sf of segmentFiles) {
        await ffmpeg.deleteFile(sf).catch(() => {});
      }

      if (mergeCode !== 0) {
        throw new Error('FFmpeg បរាជ័យក្នុងការផ្គុំផ្នែក MP4។');
      }

      const outData = await ffmpeg.readFile('output.mp4');
      const bytes =
        typeof outData === 'string'
          ? new TextEncoder().encode(outData)
          : new Uint8Array(outData);
      await ffmpeg.deleteFile('output.mp4').catch(() => {});
      return bytes;
    });

    onProgress({
      phase: 'done',
      percent: 100,
      message: 'រួចរាល់!',
      elapsedSec: Math.max(0, (performance.now() - exportStartMs - pausedTotalMs) / 1000),
      etaSec: 0,
      currentFrame: totalFrames,
      totalFrames,
      engineLabel,
    });

    return {
      blob: new Blob([outBytes], { type: 'video/mp4' }),
      extension: 'mp4',
      engineUsed: engineLabel,
    };
  } catch (err) {
    await runFfmpegExclusive(async () => {
      await ffmpeg.deleteFile('frames.mjpeg').catch(() => {});
      await ffmpeg.deleteFile('seg_audio.wav').catch(() => {});
      await ffmpeg.deleteFile('concat.txt').catch(() => {});
      await ffmpeg.deleteFile('output.mp4').catch(() => {});
      for (const sf of segmentFiles) {
        await ffmpeg.deleteFile(sf).catch(() => {});
      }
    }).catch(() => {});
    throw err;
  } finally {
    setFfmpegProgressScope(null, 1);
    canvasA.width = 1;
    canvasA.height = 1;
    canvasB.width = 1;
    canvasB.height = 1;
    chromaCanvas.width = 1;
    chromaCanvas.height = 1;
    effectScratchCanvas.width = 1;
    effectScratchCanvas.height = 1;
    effectWorkCanvas.width = 1;
    effectWorkCanvas.height = 1;
    blurScratch.canvas.width = 1;
    blurScratch.canvas.height = 1;
  }
}

// Tier 3: Browser-native MediaRecorder fallback (for short clips <= 15m when WebCodecs & Wasm both fail)
async function exportWithNativeRecorder(options: {
  width: number;
  height: number;
  fps: number;
  background: CanvasBackground;
  placements: ClipPlacement[];
  overlays: OverlayItem[];
  texts: TextOverlay[];
  videoEffects: VideoEffectItem[];
  shapes: ShapeItem[];
  sources: Record<string, MediaSource>;
  totalDuration: number;
  mediaPool: ExportMediaPool;
  audioMixer: StreamingAudioMixer;
  onProgress: (p: ExportProgress) => void;
  signal: AbortSignal;
}): Promise<ExportResult> {
  const {
    width,
    height,
    fps,
    background,
    placements,
    overlays,
    texts,
    videoEffects,
    shapes,
    sources,
    totalDuration,
    mediaPool,
    audioMixer,
    onProgress,
    signal,
  } = options;

  if (totalDuration > 900) {
    throw new Error(
      'កម្មវិធីរុករកនេះមិនគាំទ្រ WebCodecs ឬ FFmpeg ទេ ដូច្នេះមិនអាចថតវីដេអូលើស 15 នាទីដោយ MediaRecorder ក្នុង RAM បានឡើយ។ សូមប្រើ Chrome ជំនាន់ថ្មី។',
    );
  }

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('កម្មវិធីរុករកនេះមិនគាំទ្រការថតវីដេអូក្រៅបណ្ដាញទេ។');
  }

  const engineLabel = 'Browser MediaRecorder';
  const candidates: Array<{ mime: string; ext: 'mp4' | 'webm' }> = [
    { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];
  const chosen =
    candidates.find((c) => MediaRecorder.isTypeSupported(c.mime)) || {
      mime: '',
      ext: 'webm' as const,
    };

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const chromaCanvas = document.createElement('canvas');
  const chromaCtx = chromaCanvas.getContext('2d')!;
  const effectScratchCanvas = document.createElement('canvas');
  const effectScratchCtx = effectScratchCanvas.getContext('2d')!;
  const effectWorkCanvas = document.createElement('canvas');
  const effectWorkCtx = effectWorkCanvas.getContext('2d')!;
  const effectWorkScratch = { canvas: effectWorkCanvas, ctx: effectWorkCtx };
  const blurScratch = createFastBlurScratch(width, height);
  const scaleFactor = width / 1080;

  const stream = canvas.captureStream(fps);
  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;

  if (audioMixer.hasAudio) {
    try {
      const fullAudio = await audioMixer.mixWindow(0, audioMixer.totalSamples);
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtor) {
        audioCtx = new AudioCtor({ sampleRate: fullAudio.sampleRate });
        const dest = audioCtx.createMediaStreamDestination();
        audioSource = audioCtx.createBufferSource();
        audioSource.buffer = fullAudio;
        audioSource.connect(dest);
        dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
      }
    } catch {
      // Continue silently
    }
  }

  const chunks: BlobPart[] = [];
  const recorder = chosen.mime
    ? new MediaRecorder(stream, {
        mimeType: chosen.mime,
        videoBitsPerSecond: width >= 1080 ? 5_000_000 : 2_800_000,
      })
    : new MediaRecorder(stream);

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  onProgress({
    phase: 'rendering',
    percent: 15,
    message: 'កំពុងថតរួមបញ្ចូលវីដេអូ...',
    engineLabel,
  });

  const resultPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: chosen.mime || 'video/webm' }));
    };
    recorder.onerror = () => {
      reject(new Error('MediaRecorder បរាជ័យក្នុងការបង្កើតវីដេអូ។'));
    };
  });

  if (audioCtx && audioCtx.state === 'suspended') {
    await audioCtx.resume().catch(() => {});
  }
  recorder.start(250);
  if (audioSource) {
    audioSource.start(0);
  }

  const startMs = performance.now();
  let lastClipId: string | null = null;

  try {
    await new Promise<void>((resolveLoop, rejectLoop) => {
      let rafId = 0;

      const step = () => {
        if (signal.aborted) {
          cancelAnimationFrame(rafId);
          rejectLoop(new Error('បានបោះបង់ការនាំចេញ។'));
          return;
        }

        const t = Math.min(totalDuration, (performance.now() - startMs) / 1000);
        const placement = findPlacementAtTime(placements, t);
        const activeOverlays = overlays.filter(
          (o) => t >= o.startTime && t <= o.endTime,
        );
        const activeTexts = texts.filter(
          (tx) => t >= tx.startTime && t <= tx.endTime,
        );
        const activeEffects = videoEffects.filter(
          (e) => t >= e.startTime && t <= e.endTime,
        );
        const activeShapes = shapes.filter(
          (sh) => t >= sh.startTime && t <= sh.endTime,
        );
        const effStage = evaluateActiveEffectsStage(activeEffects, t);

        const keepVideos = new Set<string>();
        if (placement?.source.kind === 'video') keepVideos.add(placement.source.id);
        for (const ov of activeOverlays) {
          if (ov.kind === 'media' && ov.sourceId && sources[ov.sourceId]?.kind === 'video') {
            keepVideos.add(ov.sourceId);
          }
        }
        mediaPool.pauseUnusedVideos(keepVideos);

        ctx.fillStyle = background.color || '#050709';
        ctx.fillRect(0, 0, width, height);

        if (placement) {
          const localT = t - placement.timelineStart;
          const rawSourceTime =
            activeEffects.length > 0
              ? computeEffectiveVisualSourceTime(placement, t, activeEffects)
              : clamp(
                  placement.clip.reversed
                    ? placement.clip.trimEnd - localT * placement.clip.speed
                    : placement.clip.trimStart + localT * placement.clip.speed,
                  placement.clip.trimStart,
                  placement.clip.trimEnd,
                );

          if (placement.source.kind === 'video') {
            let vid = mediaPool.peekVideo(placement.source.id);
            if (!vid) {
              void mediaPool.getVideo(placement.source.id);
            } else {
              if (lastClipId !== placement.clip.id) {
                lastClipId = placement.clip.id;
                vid.playbackRate = clamp(
                  placement.clip.speed * effStage.playbackSpeedMult,
                  0.25,
                  4,
                );
                if (!vid.seeking) {
                  try {
                    vid.currentTime = rawSourceTime;
                  } catch {
                    // ignore
                  }
                }
              }
              if (
                placement.clip.reversed ||
                effStage.freezeTargetTimelineTime !== null
              ) {
                if (!vid.paused) vid.pause();
                if (!vid.seeking && Math.abs(vid.currentTime - rawSourceTime) > 0.06) {
                  try {
                    vid.currentTime = rawSourceTime;
                  } catch {
                    // ignore
                  }
                }
              } else {
                const desiredRate = clamp(
                  placement.clip.speed * effStage.playbackSpeedMult,
                  0.25,
                  4,
                );
                if (Math.abs(vid.playbackRate - desiredRate) > 0.02) {
                  try {
                    vid.playbackRate = desiredRate;
                  } catch {
                    // ignore
                  }
                }
                if (Math.abs(vid.currentTime - rawSourceTime) > 0.25 && !vid.seeking) {
                  try {
                    vid.currentTime = rawSourceTime;
                  } catch {
                    // ignore
                  }
                }
                if (vid.paused && vid.readyState >= 2) {
                  vid.play().catch(() => {});
                }
              }

              if (vid.readyState >= 2) {
                drawClipToContext(
                  ctx,
                  vid,
                  vid.videoWidth || placement.source.width || width,
                  vid.videoHeight || placement.source.height || height,
                  placement,
                  t,
                  width,
                  height,
                  background,
                  blurScratch,
                  activeEffects,
                );
              }
            }
          } else {
            lastClipId = placement.clip.id;
            const img = mediaPool.peekImage(placement.source.id);
            if (!img) {
              void mediaPool.getImage(placement.source.id);
            } else {
              drawClipToContext(
                ctx,
                img,
                img.naturalWidth || width,
                img.naturalHeight || height,
                placement,
                t,
                width,
                height,
                background,
                blurScratch,
                activeEffects,
              );
            }
          }
        }

        applyFrameVideoEffects(
          ctx,
          canvas,
          effectScratchCanvas,
          effectScratchCtx,
          effectWorkScratch,
          activeEffects,
          width,
          height,
          scaleFactor,
          t,
        );

        for (const ov of activeOverlays) {
          if (ov.kind === 'media' && ov.sourceId) {
            const src = sources[ov.sourceId];
            if (src?.kind === 'video') {
              const ovVid = mediaPool.peekVideo(ov.sourceId);
              if (!ovVid) {
                void mediaPool.getVideo(ov.sourceId);
              } else {
                const ovT = clamp((ov.trimStart || 0) + Math.max(0, t - ov.startTime), 0, src.duration);
                if (Math.abs(ovVid.currentTime - ovT) > 0.3 && !ovVid.seeking) {
                  try {
                    ovVid.currentTime = ovT;
                  } catch {
                    // ignore
                  }
                }
                if (ovVid.paused && ovVid.readyState >= 2) {
                  ovVid.play().catch(() => {});
                }
              }
            } else if (src?.kind === 'image' && !mediaPool.peekImage(ov.sourceId)) {
              void mediaPool.getImage(ov.sourceId);
            }
          }
        }

        drawOverlaysAndTexts({
          ctx,
          chromaCanvas,
          chromaCtx,
          width,
          height,
          scaleFactor,
          t,
          activeOverlays,
          activeShapes,
          activeTexts,
          sources,
          mediaPool,
        });

        const elapsedSec = (performance.now() - startMs) / 1000;
        const pct = clamp(
          15 + Math.round((t / Math.max(0.1, totalDuration)) * 82),
          15,
          97,
        );
        onProgress({
          phase: 'rendering',
          percent: pct,
          message: `កំពុងនាំចេញវីដេអូ... ${pct}%`,
          elapsedSec,
          etaSec: Math.max(0, Math.round(totalDuration - t)),
          engineLabel,
        });

        if (t >= totalDuration) {
          resolveLoop();
          return;
        }
        rafId = requestAnimationFrame(step);
      };

      rafId = requestAnimationFrame(step);
    });

    try {
      if (audioSource) audioSource.stop();
    } catch {
      // ignore
    }
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const finalBlob = await resultPromise;

    onProgress({
      phase: 'done',
      percent: 100,
      message: 'រួចរាល់!',
      elapsedSec: (performance.now() - startMs) / 1000,
      etaSec: 0,
      engineLabel,
    });

    return {
      blob: finalBlob,
      extension: chosen.ext,
      engineUsed: engineLabel,
    };
  } finally {
    try {
      if (audioSource) audioSource.stop();
    } catch {
      // ignore
    }
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    stream.getTracks().forEach((tr) => tr.stop());
    if (audioCtx) {
      await audioCtx.close().catch(() => {});
    }
    canvas.width = 1;
    canvas.height = 1;
    chromaCanvas.width = 1;
    chromaCanvas.height = 1;
    effectScratchCanvas.width = 1;
    effectScratchCanvas.height = 1;
    effectWorkCanvas.width = 1;
    effectWorkCanvas.height = 1;
    blurScratch.canvas.width = 1;
    blurScratch.canvas.height = 1;
  }
}

export async function exportProjectToMp4(options: {
  aspectRatio: AspectRatioPreset;
  background: CanvasBackground;
  resolution: ExportResolution;
  fps?: ExportFps;
  videoCodec?: ExportVideoCodec;
  fastMode?: boolean;
  engineMode?: 'turbo' | 'legacy';
  placements: ClipPlacement[];
  overlays: OverlayItem[];
  texts: TextOverlay[];
  audioClips: AudioClip[];
  videoEffects?: VideoEffectItem[];
  shapes?: ShapeItem[];
  sources: Record<string, MediaSource>;
  originalAudioVolume: number;
  originalAudioMuted: boolean;
  totalDuration: number;
  onProgress: (p: ExportProgress) => void;
  signal: AbortSignal;
  pauseControl?: ExportPauseController;
}): Promise<ExportResult> {
  if (activeExportLock) {
    throw new Error('កំពុងដំណើរការនាំចេញវីដេអូផ្សេងទៀត សូមរង់ចាំឬបោះបង់ជាមុនសិន។');
  }
  activeExportLock = true;

  let cleanupAll: () => void = () => {};

  try {
    const {
      aspectRatio,
      background,
      resolution,
      fps: requestedFps,
      videoCodec = 'h264',
      fastMode = false,
      engineMode = 'turbo',
      placements,
      overlays,
      texts,
      audioClips,
      videoEffects = [],
      shapes = [],
      sources,
      originalAudioVolume,
      originalAudioMuted,
      totalDuration,
      onProgress,
      signal,
      pauseControl,
    } = options;

    if (totalDuration <= 0 || placements.length === 0) {
      throw new Error('មិនទាន់មានវីដេអូសម្រាប់នាំចេញទេ។');
    }
    if (totalDuration > MAX_EXPORT_HARD_LIMIT_SEC) {
      throw new Error(
        `រយៈពេលវីដេអូ (${formatDurationShort(totalDuration)}) លើសដែនកំណត់សុវត្ថិភាពអតិបរមា 180 នាទី។`,
      );
    }

    const { width, height } = getExportDimensions(aspectRatio, resolution);
    const chosenFps: ExportFps = requestedFps || 30;

    onProgress({
      phase: 'preparing',
      percent: 3,
      message: 'កំពុងត្រួតពិនិត្យ Storage និងរៀបចំប្រព័ន្ធ Export...',
      canPause: false,
    });

    const audioMixer = createStreamingAudioMixer({
      totalDuration,
      placements,
      overlays,
      audioClips,
      sources,
      originalAudioVolume,
      originalAudioMuted,
      sampleRate: 48000,
      channels: 2,
      sliceExtractor: extractAudioSliceWithFfmpeg,
    });

    const resources = await probeDeviceExportResources(
      totalDuration,
      resolution,
      fastMode,
      audioMixer.hasAudio,
      videoCodec,
      chosenFps,
    );

    if (totalDuration > MAX_EXPORT_DURATION_SEC && !resources.supportsOpfs) {
      audioMixer.dispose();
      throw new Error(
        'វីដេអូលើស 60 នាទី ត្រូវការ OPFS Disk Streaming (Chrome/Edge ធម្មតា មិនមែន Incognito) ដើម្បីកុំឱ្យអស់ RAM។',
      );
    }

    if (
      resources.availableBytes !== null &&
      !resources.hasEnoughStorage &&
      resources.supportsOpfs
    ) {
      audioMixer.dispose();
      throw new Error(
        `ទំហំផ្ទុកទំនេរមិនគ្រប់គ្រាន់ (${formatBytes(resources.availableBytes)} ទំនេរ · ត្រូវការប្រហែល ${formatBytes(resources.estimatedOutputBytes)})។ សូមលុបឯកសារមិនចាំបាច់ ឬជ្រើស 720p។`,
      );
    }

    const estimatedBytes = estimateExportBytes(
      totalDuration,
      resolution,
      fastMode,
      audioMixer.hasAudio,
      videoCodec,
      chosenFps,
    );

    const mediaPool = await createExportMediaPool(
      sources,
      overlays,
      shapes,
      resources.isLowRamDevice,
    );

    cleanupAll = () => {
      mediaPool.dispose();
      audioMixer.dispose();
    };

    if (signal.aborted) {
      throw new Error('បានបោះបង់ការនាំចេញ។');
    }

    // Tier 1: MiniCut Turbo Engine (Hardware VideoDecoder + WebGL2 GPU + Hardware VideoEncoder + OPFS Disk Stream)
    try {
      const webCodecsResult = await tryExportWithWebCodecs({
        width,
        height,
        fps: chosenFps,
        fastMode,
        resolution,
        videoCodec,
        engineMode,
        background,
        placements,
        overlays,
        texts,
        videoEffects,
        shapes,
        sources,
        totalDuration,
        mediaPool,
        audioMixer,
        estimatedBytes,
        deviceMemoryGb: resources.deviceMemoryGb,
        isLowRamDevice: resources.isLowRamDevice,
        onProgress,
        signal,
        pauseControl,
      });

      if (webCodecsResult) {
        return webCodecsResult;
      }
    } catch (err) {
      console.warn('WebCodecs export fallback triggered:', err);
      if (signal.aborted) {
        throw err;
      }
      if (err instanceof Error && err.message.includes('OPFS')) {
        throw err;
      }
    }

    if (videoCodec === 'h265') {
      throw new Error(
        'ឧបករណ៍ ឬ Browser នេះមិនគាំទ្រការអ៊ិនកូដ H.265 (HEVC) ក្រៅបណ្ដាញទេ។ សូមជ្រើសរើស H.264 វិញ។',
      );
    }

    // Tier 2: Offline Segmented FFmpeg.wasm fallback (bounded 12s chunks)
    try {
      const ffmpegResult = await exportWithFfmpegWasm({
        width,
        height,
        fps: chosenFps === 60 ? 30 : fastMode ? Math.min(chosenFps, 24) : chosenFps,
        fastMode,
        background,
        placements,
        overlays,
        texts,
        videoEffects,
        shapes,
        sources,
        totalDuration,
        mediaPool,
        audioMixer,
        onProgress,
        signal,
        pauseControl,
      });
      return ffmpegResult;
    } catch (err) {
      console.warn('FFmpeg Wasm export fallback triggered:', err);
      if (signal.aborted) {
        throw err;
      }
    }

    // Tier 3: Zero-failure browser-native MediaRecorder fallback (<= 15m)
    try {
      const nativeResult = await exportWithNativeRecorder({
        width,
        height,
        fps: fastMode ? 24 : 30,
        background,
        placements,
        overlays,
        texts,
        videoEffects,
        shapes,
        sources,
        totalDuration,
        mediaPool,
        audioMixer,
        onProgress,
        signal,
      });
      return nativeResult;
    } catch (err) {
      console.error('Native recorder export failed:', err);
      throw err;
    }
  } catch (err) {
    console.error('MiniCut Export Execution Error:', err);
    if (options.signal.aborted || (err instanceof Error && err.message.includes('បោះបង់'))) {
      throw new Error('បានបោះបង់ការនាំចេញ។');
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `ការនាំចេញបរាជ័យ (${msg})។ ប្រសិនបើឧបករណ៍មានអង្គចងចាំ (RAM) តិច ឬទំហំផ្ទុកជិតពេញ សូមសាកល្បងជ្រើសរើសកម្រិត 720p ជាបណ្ដោះអាសន្ន។`,
    );
  } finally {
    cleanupAll();
    activeExportLock = false;
  }
}
