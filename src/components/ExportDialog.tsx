import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FileText,
  Film,
  Gauge,
  HardDrive,
  Loader2,
  Pause,
  Play,
  X,
  Zap,
} from 'lucide-react';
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
  ExportCapabilities,
  ExportPauseController,
  exportProjectToMp4,
  isExportRunning,
  MAX_EXPORT_DURATION_SEC,
  MAX_EXPORT_HARD_LIMIT_SEC,
  probeExportCapabilities,
  warmFfmpegCache,
} from '../utils/exporter';
import {
  DeviceExportResources,
  formatBytes,
  probeDeviceExportResources,
} from '../utils/exportStorage';
import {
  generateReferenceBenchmarkVideo,
  runTurboBenchmark,
  TurboBenchmarkReport,
} from '../utils/turboBenchmark';
import { useLocale } from '../utils/i18n';
import { exportOverlaysToSrt, exportOverlaysToTxt } from '../utils/srt';
import { formatTime } from '../utils/time';

interface ExportDialogProps {
  open: boolean;
  onClose: () => void;
  onBeforeExport?: () => Promise<void> | void;
  aspectRatio: AspectRatioPreset;
  onChangeAspectRatio?: (ratio: AspectRatioPreset) => void;
  background: CanvasBackground;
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
}

export const ExportDialog: React.FC<ExportDialogProps> = ({
  open,
  onClose,
  onBeforeExport,
  aspectRatio,
  onChangeAspectRatio,
  background,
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
}) => {
  const { t } = useLocale();
  const [resolution, setResolution] = useState<ExportResolution>('1080p');
  const [fps, setFps] = useState<ExportFps>(30);
  const [videoCodec, setVideoCodec] = useState<ExportVideoCodec>('h264');
  const [fastMode, setFastMode] = useState(false);
  const [capabilities, setCapabilities] = useState<ExportCapabilities>({
    supportsWebCodecs: false,
    supports2k: false,
    supports4k: false,
    supports60fps: false,
    supportsH264: false,
    supportsH265: false,
    supportsHardwareH264: false,
    supportsHardwareH265: false,
    supportsHardwareDecode: false,
    supportsWebGl2: false,
    platformHint: 'software',
    supportsAac: false,
    supportsOpfs: false,
  });
  const [resources, setResources] = useState<DeviceExportResources | null>(null);
  const [activeTab, setActiveTab] = useState<'export' | 'benchmark'>('export');
  const [exporting, setExporting] = useState(false);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadExt, setDownloadExt] = useState<'mp4' | 'webm'>('mp4');
  const [downloadSizeBytes, setDownloadSizeBytes] = useState<number>(0);
  const [engineUsed, setEngineUsed] = useState<string | null>(null);
  const [finalMetrics, setFinalMetrics] = useState<TurboPipelineMetrics | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [benchRunning, setBenchRunning] = useState(false);
  const [benchStage, setBenchStage] = useState<string>('');
  const [benchPercent, setBenchPercent] = useState<number>(0);
  const [benchReport, setBenchReport] = useState<TurboBenchmarkReport | null>(null);
  const [benchError, setBenchError] = useState<string | null>(null);
  const [refSource, setRefSource] = useState<MediaSource | null>(null);
  const [capCutSecInput, setCapCutSecInput] = useState<string>('');
  const [vnSecInput, setVnSecInput] = useState<string>('');

  const abortRef = useRef<AbortController | null>(null);
  const benchAbortRef = useRef<AbortController | null>(null);
  const isStartingRef = useRef(false);
  const isPausedRef = useRef(false);
  const pauseWaitersRef = useRef<Array<() => void>>([]);
  const resultCleanupRef = useRef<(() => Promise<void>) | null>(null);
  const downloadUrlRef = useRef<string | null>(null);
  downloadUrlRef.current = downloadUrl;
  const refSourceRef = useRef<MediaSource | null>(null);
  refSourceRef.current = refSource;

  const hasAudio = useMemo(() => {
    const mainAudible =
      !originalAudioMuted &&
      originalAudioVolume > 0 &&
      placements.some(
        (p) =>
          p.source.kind === 'video' &&
          !p.clip.muted &&
          p.clip.volume > 0 &&
          !p.clip.reversed,
      );
    const overlayAudible = overlays.some(
      (ov) =>
        ov.kind === 'media' &&
        ov.sourceId &&
        sources[ov.sourceId]?.kind === 'video',
    );
    const trackAudible = audioClips.some(
      (ac) => !ac.muted && ac.volume > 0 && Boolean(sources[ac.sourceId]),
    );
    return mainAudible || overlayAudible || trackAudible;
  }, [
    audioClips,
    originalAudioMuted,
    originalAudioVolume,
    overlays,
    placements,
    sources,
  ]);

  const firstProjectVideoSource = useMemo(() => {
    const p = placements.find((item) => item.source.kind === 'video');
    return p?.source || null;
  }, [placements]);

  const releaseResultArtifacts = () => {
    if (downloadUrlRef.current) {
      URL.revokeObjectURL(downloadUrlRef.current);
      setDownloadUrl(null);
    }
    setDownloadSizeBytes(0);
    setEngineUsed(null);
    setFinalMetrics(null);
    if (resultCleanupRef.current) {
      const fn = resultCleanupRef.current;
      resultCleanupRef.current = null;
      void fn().catch(() => {});
    }
  };

  const resumePauseWaiters = () => {
    isPausedRef.current = false;
    setPaused(false);
    const waiters = pauseWaitersRef.current.splice(0, pauseWaitersRef.current.length);
    waiters.forEach((resolve) => resolve());
  };

  useEffect(() => {
    if (!open) return;
    warmFfmpegCache();
    let active = true;
    probeExportCapabilities(aspectRatio).then((caps) => {
      if (!active) return;
      setCapabilities(caps);
      setResolution((cur) => {
        if (cur === '2160p' && !caps.supports4k) {
          return caps.supports2k ? '1440p' : '1080p';
        }
        if (cur === '1440p' && !caps.supports2k) {
          return '1080p';
        }
        return cur;
      });
      setFps((cur) => (cur === 60 && !caps.supports60fps ? 30 : cur));
      setVideoCodec((cur) => (cur === 'h265' && !caps.supportsH265 ? 'h264' : cur));
    });
    return () => {
      active = false;
    };
  }, [aspectRatio, open]);

  useEffect(() => {
    if (!open || exporting || downloadUrl) return;
    let active = true;
    probeDeviceExportResources(
      totalDuration,
      resolution,
      fastMode,
      hasAudio,
      videoCodec,
      fps,
    ).then((res) => {
      if (active) setResources(res);
    });
    return () => {
      active = false;
    };
  }, [
    open,
    exporting,
    downloadUrl,
    totalDuration,
    resolution,
    fastMode,
    hasAudio,
    videoCodec,
    fps,
  ]);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      benchAbortRef.current?.abort();
      resumePauseWaiters();
      isStartingRef.current = false;
      setExporting(false);
      setBenchRunning(false);
      setProgress(null);
      setErrorMsg(null);
      releaseResultArtifacts();
    }
  }, [open]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      benchAbortRef.current?.abort();
      resumePauseWaiters();
      isStartingRef.current = false;
      if (downloadUrlRef.current) {
        URL.revokeObjectURL(downloadUrlRef.current);
      }
      if (refSourceRef.current?.url) {
        URL.revokeObjectURL(refSourceRef.current.url);
      }
      if (resultCleanupRef.current) {
        void resultCleanupRef.current().catch(() => {});
      }
    };
  }, []);

  if (!open) return null;

  const isOverHardLimit = totalDuration > MAX_EXPORT_HARD_LIMIT_SEC;
  const isOver60mWithoutOpfs =
    totalDuration > MAX_EXPORT_DURATION_SEC &&
    Boolean(resources && !resources.supportsOpfs);
  const isOverDurationLimit = isOverHardLimit || isOver60mWithoutOpfs;
  const isLongExportWarning =
    totalDuration > MAX_EXPORT_DURATION_SEC && !isOverDurationLimit;
  const isStorageInsufficient = Boolean(
    resources &&
      resources.availableBytes !== null &&
      resources.supportsOpfs &&
      !resources.hasEnoughStorage,
  );
  const showLowRamTip = Boolean(
    resources?.isLowRamDevice &&
      (resolution === '1080p' || resolution === '1440p' || resolution === '2160p') &&
      totalDuration > 600,
  );

  const handleClose = () => {
    abortRef.current?.abort();
    benchAbortRef.current?.abort();
    resumePauseWaiters();
    isStartingRef.current = false;
    setExporting(false);
    setBenchRunning(false);
    setProgress(null);
    setErrorMsg(null);
    releaseResultArtifacts();
    onClose();
  };

  const handleTogglePause = () => {
    if (!exporting) return;
    if (isPausedRef.current) {
      resumePauseWaiters();
    } else {
      isPausedRef.current = true;
      setPaused(true);
    }
  };

  const handleExport = async () => {
    if (isStartingRef.current || exporting || isExportRunning()) {
      return;
    }
    if (placements.length === 0 || totalDuration <= 0) {
      setErrorMsg(t('មិនទាន់មានវីដេអូសម្រាប់នាំចេញទេ។', 'No video clips to export.'));
      return;
    }
    if (isOverHardLimit) {
      setErrorMsg(
        t(
          'រយៈពេលវីដេអូលើសដែនកំណត់សុវត្ថិភាពអតិបរមា 180 នាទី។',
          'Video duration exceeds the 180-minute safety limit.',
        ),
      );
      return;
    }
    if (isOver60mWithoutOpfs) {
      setErrorMsg(
        t(
          'វីដេអូលើស 60 នាទី ត្រូវការ OPFS Disk Streaming (Chrome/Edge ធម្មតា) ដើម្បីកុំឱ្យអស់ RAM។',
          'Exports over 60 minutes require OPFS Disk Streaming (standard Chrome/Edge, non-Incognito).',
        ),
      );
      return;
    }

    isStartingRef.current = true;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    resumePauseWaiters();

    const pauseControl: ExportPauseController = {
      get isPaused() {
        return isPausedRef.current;
      },
      waitIfPaused: () => {
        if (!isPausedRef.current) return Promise.resolve();
        return new Promise<void>((resolve) => {
          pauseWaitersRef.current.push(resolve);
        });
      },
    };

    releaseResultArtifacts();
    setExporting(true);
    setErrorMsg(null);
    setProgress({
      phase: 'preparing',
      percent: 1,
      message: t('កំពុងរក្សាទុកគម្រោង និងរៀបចំឯកសារ...', 'Saving project & preparing export...'),
      canPause: false,
    });

    try {
      if (onBeforeExport) {
        await Promise.resolve(onBeforeExport()).catch(() => {});
      }

      const result = await exportProjectToMp4({
        aspectRatio,
        background,
        resolution,
        fps,
        videoCodec,
        fastMode,
        placements,
        overlays,
        texts,
        audioClips,
        videoEffects,
        shapes,
        sources,
        originalAudioVolume,
        originalAudioMuted,
        totalDuration,
        onProgress: setProgress,
        signal: controller.signal,
        pauseControl,
      });
      resultCleanupRef.current = result.cleanup || null;
      const url = URL.createObjectURL(result.blob);
      setDownloadExt(result.extension);
      setDownloadSizeBytes(result.blob.size);
      setEngineUsed(result.engineUsed || null);
      setFinalMetrics(result.metrics || null);
      setDownloadUrl(url);
    } catch (err) {
      if (!controller.signal.aborted) {
        setErrorMsg(
          err instanceof Error
            ? t(`មានបញ្ហាក្នុងការនាំចេញ៖ ${err.message}`, `Export failed: ${err.message}`)
            : t('មានបញ្ហាក្នុងការនាំចេញវីដេអូ។', 'Video export failed.'),
        );
      }
    } finally {
      resumePauseWaiters();
      isStartingRef.current = false;
      setExporting(false);
    }
  };

  const handleRunBenchmark = async () => {
    if (benchRunning || exporting || isExportRunning()) return;
    setBenchRunning(true);
    setBenchError(null);
    setBenchPercent(2);
    setBenchStage(t('កំពុងរៀបចំ Benchmark...', 'Preparing benchmark...'));
    const ctrl = new AbortController();
    benchAbortRef.current = ctrl;
    try {
      let srcToBench = firstProjectVideoSource || refSource;
      if (!srcToBench) {
        srcToBench = await generateReferenceBenchmarkVideo({
          resolution,
          fps,
          durationSec: 5,
          onStatus: (m) => setBenchStage(m),
          signal: ctrl.signal,
        });
        setRefSource(srcToBench);
      }
      const report = await runTurboBenchmark({
        source: srcToBench,
        aspectRatio,
        resolution,
        fps,
        codec: videoCodec,
        maxDurationSec: 6,
        texts: firstProjectVideoSource ? texts : undefined,
        overlays: firstProjectVideoSource ? overlays : [],
        audioClips: firstProjectVideoSource ? audioClips : [],
        videoEffects: firstProjectVideoSource ? videoEffects : [],
        shapes: firstProjectVideoSource ? shapes : [],
        sources: firstProjectVideoSource ? sources : undefined,
        onStageProgress: (stage, pct) => {
          setBenchStage(stage);
          setBenchPercent(pct);
        },
        signal: ctrl.signal,
      });
      setBenchReport(report);
    } catch (err) {
      if (!ctrl.signal.aborted) {
        setBenchError(
          err instanceof Error ? err.message : 'Benchmark failed cleanly.',
        );
      }
    } finally {
      setBenchRunning(false);
    }
  };

  const handleDownloadReferenceMp4 = async () => {
    if (benchRunning || exporting) return;
    let src = firstProjectVideoSource || refSource;
    if (!src) {
      setBenchRunning(true);
      setBenchError(null);
      const ctrl = new AbortController();
      benchAbortRef.current = ctrl;
      try {
        src = await generateReferenceBenchmarkVideo({
          resolution,
          fps,
          durationSec: 5,
          onStatus: (m) => setBenchStage(m),
          signal: ctrl.signal,
        });
        setRefSource(src);
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setBenchError(err instanceof Error ? err.message : 'Failed to create test video.');
        }
        setBenchRunning(false);
        return;
      }
      setBenchRunning(false);
    }
    const a = document.createElement('a');
    a.href = src.url;
    a.download = src.name.endsWith('.mp4') ? src.name : `${src.name}.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const resolutionDisplayLabel =
    resolution === '2160p' ? '4K' : resolution === '1440p' ? '2K' : resolution;

  const platformBadgeLabel =
    capabilities.platformHint === 'android-mediacodec'
      ? 'Android MediaCodec HW'
      : capabilities.platformHint === 'ios-avfoundation'
        ? 'iOS AVFoundation HW'
        : capabilities.platformHint === 'desktop-gpu'
          ? 'Desktop GPU WebCodecs'
          : 'Software Pipeline';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('នាំចេញវីដេអូ', 'Export Video')}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md bg-[#0E141B] border border-[#1E2A38] rounded-t-2xl sm:rounded-2xl p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Film className="w-5 h-5 text-[#14B8A6] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-white truncate">
                {t('MiniCut Turbo Engine (Offline)', 'MiniCut Turbo Engine (Offline)')}
              </h2>
              <p className="text-[10px] text-[#5EEAD4] font-mono-tabular truncate">
                {platformBadgeLabel}
                {capabilities.supportsWebGl2 ? ' · WebGL2 GPU' : ' · 2D'}
                {capabilities.supportsHardwareDecode ? ' · HW Decode' : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {!exporting && !downloadUrl && (
              <div className="flex items-center bg-[#151F29] rounded-lg p-0.5 border border-[#223040]">
                <button
                  type="button"
                  onClick={() => setActiveTab('export')}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                    activeTab === 'export'
                      ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {t('នាំចេញ', 'Export')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('benchmark')}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                    activeTab === 'benchmark'
                      ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  <Gauge className="w-3 h-3" />
                  <span>Benchmark</span>
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label={t('បិទ', 'Close')}
              className="w-8 h-8 rounded-lg bg-[#16202B] text-[#94A3B8] hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs text-[#94A3B8]">
          <div className="flex items-center gap-2">
            <span>{t('ខ្នាត', 'Ratio')} {aspectRatio}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{formatTime(totalDuration)}</span>
            <span aria-hidden="true">·</span>
            <span>{placements.length} {t('ឃ្លីប', 'clips')}</span>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-[#5EEAD4] font-mono-tabular">
            {videoEffects.length > 0 && (
              <span>
                {videoEffects.length} {t('បែបផែន', 'FX')}
              </span>
            )}
            {shapes.length > 0 && (
              <span>
                {shapes.length} {t('រូបរាង', 'shapes')}
              </span>
            )}
            {texts.length > 0 && (
              <span>
                {texts.length} {t('សាប់ថៃថល', 'subs')}
              </span>
            )}
          </div>
        </div>

        {activeTab === 'benchmark' && !exporting && !downloadUrl && (
          <div className="space-y-3 bg-[#101820] border border-[#1E2A38] rounded-xl p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-[#14B8A6]" />
                  <span>
                    {t(
                      'តេស្តល្បឿនពិតប្រាកដ (On-Device Benchmark)',
                      'Measured Hardware Export Benchmark',
                    )}
                  </span>
                </h3>
                <p className="text-[11px] text-[#94A3B8] mt-0.5 leading-relaxed">
                  {t(
                    'វាស់ល្បឿនពិតប្រាកដរវាង Legacy Engine និង MiniCut Turbo Engine លើវីដេអូ កម្រិត FPS និង Bitrate ដូចគ្នា លើឧបករណ៍នេះផ្ទាល់។',
                    'Runs Legacy Seek+2D vs MiniCut Turbo (HW Decode + WebGL2 + HW Encode) on identical source, resolution, FPS & bitrate on this hardware.',
                  )}
                </p>
              </div>
            </div>

            <div className="bg-[#0B1117] border border-[#1B2633] rounded-lg p-2.5 text-[11px] space-y-1 font-mono-tabular">
              <div className="flex justify-between text-[#CBD5E1]">
                <span>Platform:</span>
                <span className="text-[#5EEAD4]">{platformBadgeLabel}</span>
              </div>
              {capabilities.gpuRenderer && (
                <div className="flex justify-between gap-2 text-[#94A3B8]">
                  <span>GPU:</span>
                  <span className="truncate text-[#E2E8F0]">{capabilities.gpuRenderer}</span>
                </div>
              )}
              <div className="flex justify-between text-[#94A3B8]">
                <span>Target Spec:</span>
                <span className="text-[#E2E8F0]">
                  {resolutionDisplayLabel} · {fps} FPS · {videoCodec.toUpperCase()}
                </span>
              </div>
              <div className="flex justify-between text-[#94A3B8]">
                <span>Source:</span>
                <span className="text-[#E2E8F0] truncate max-w-[200px]">
                  {firstProjectVideoSource
                    ? firstProjectVideoSource.name
                    : refSource
                      ? refSource.name
                      : t('នឹងបង្កើត MP4 សាកល្បង 5s', 'Auto 5s H.264 MP4')}
                </span>
              </div>
            </div>

            {benchRunning && (
              <div className="space-y-1.5 bg-[#0D151E] border border-[#1E2A38] rounded-lg p-2.5">
                <div className="flex items-center justify-between text-[11px] text-[#E2E8F0]">
                  <span className="flex items-center gap-1.5 truncate">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#14B8A6] shrink-0" />
                    <span className="truncate">{benchStage}</span>
                  </span>
                  <span className="font-mono-tabular text-[#5EEAD4]">{benchPercent}%</span>
                </div>
                <div className="h-2 rounded-full bg-[#17212C] overflow-hidden">
                  <div
                    className="h-full bg-[#14B8A6] transition-all duration-150"
                    style={{ width: `${benchPercent}%` }}
                  />
                </div>
              </div>
            )}

            {benchError && (
              <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-900/50 rounded-lg p-2.5">
                {benchError}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={benchRunning}
                onClick={handleRunBenchmark}
                className="min-h-[38px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>
                  {benchRunning
                    ? t('កំពុងតេស្ត...', 'Running...')
                    : t('ចាប់ផ្តើម Benchmark', 'Run A/B Benchmark')}
                </span>
              </button>
              <button
                type="button"
                disabled={benchRunning}
                onClick={handleDownloadReferenceMp4}
                className="min-h-[38px] rounded-xl bg-[#151F29] hover:bg-[#1D2A37] border border-[#243242] text-[#CBD5E1] text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#5EEAD4]" />
                <span>{t('ទាញយក MP4 តេស្ត', 'Ref MP4')}</span>
              </button>
            </div>

            {benchReport && benchReport.turboRun && benchReport.legacyRun && (
              <div className="space-y-2.5 pt-1">
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono-tabular">
                  <div className="bg-[#0B1117] border border-[#1E2A38] rounded-lg p-2.5 space-y-1">
                    <div className="text-[#94A3B8] font-sans font-semibold">Legacy (Seek + 2D)</div>
                    <div className="text-sm font-bold text-white">
                      {benchReport.legacyRun.elapsedSec.toFixed(2)}s
                    </div>
                    <div className="text-[#CBD5E1]">
                      {benchReport.legacyRun.achievedFps} fps ({benchReport.legacyRun.realtimeMultiplier}×)
                    </div>
                    <div className="text-[10px] text-[#64748B]">
                      {formatBytes(benchReport.legacyRun.outputBytes)} · {benchReport.legacyRun.achievedMbps} Mbps
                    </div>
                  </div>
                  <div className="bg-[#0B1719] border border-[#14B8A6]/40 rounded-lg p-2.5 space-y-1">
                    <div className="text-[#5EEAD4] font-sans font-semibold flex items-center justify-between">
                      <span>MiniCut Turbo</span>
                      {benchReport.speedupFactor && (
                        <span className="text-[#14B8A6] font-mono-tabular">
                          {benchReport.speedupFactor}×
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-bold text-white">
                      {benchReport.turboRun.elapsedSec.toFixed(2)}s
                    </div>
                    <div className="text-[#5EEAD4]">
                      {benchReport.turboRun.achievedFps} fps ({benchReport.turboRun.realtimeMultiplier}×)
                    </div>
                    <div className="text-[10px] text-[#94A3B8]">
                      {formatBytes(benchReport.turboRun.outputBytes)} · {benchReport.turboRun.achievedMbps} Mbps
                    </div>
                  </div>
                </div>

                {benchReport.turboRun.metrics && (
                  <div className="bg-[#0B1117] border border-[#1B2633] rounded-lg p-2.5 text-[10px] font-mono-tabular text-[#94A3B8] space-y-1">
                    <div className="flex justify-between">
                      <span>Decode / Render / Encode:</span>
                      <span className="text-[#E2E8F0]">
                        {benchReport.turboRun.metrics.avgDecodeMs}ms / {benchReport.turboRun.metrics.avgRenderMs}ms / {benchReport.turboRun.metrics.avgEncodeMs}ms
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>HW Decode / GPU Frames:</span>
                      <span className="text-[#5EEAD4]">
                        {benchReport.turboRun.metrics.hwDecodedFrames} / {benchReport.turboRun.metrics.gpuRenderedFrames} (skip {benchReport.turboRun.metrics.staticFramesSkipped})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>MP4 Integrity Check:</span>
                      <span className={benchReport.turboRun.mp4ValidSignature ? 'text-[#5EEAD4]' : 'text-rose-400'}>
                        {benchReport.turboRun.mp4ValidSignature ? 'Valid ISO-BMFF' : 'Invalid'}
                      </span>
                    </div>
                  </div>
                )}

                <div className="bg-[#0B1117] border border-[#1B2633] rounded-lg p-2.5 space-y-2 text-[11px]">
                  <div className="font-semibold text-[#E2E8F0]">
                    {t(
                      'ប្រៀបធៀបជាមួយកម្មវិធីដទៃ (បញ្ចូលលទ្ធផលវាស់ផ្ទាល់លើឧបករណ៍ដូចគ្នា)',
                      'External Editor Measured Comparison (Same File & Device)',
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 text-[10px] text-[#94A3B8]">
                      <span>CapCut (seconds)</span>
                      <input
                        type="number"
                        min="0.1"
                        step="0.1"
                        placeholder="e.g. 2.4"
                        value={capCutSecInput}
                        onChange={(e) => setCapCutSecInput(e.target.value)}
                        className="w-full rounded-lg bg-[#151F29] border border-[#243242] px-2 py-1.5 text-xs text-white font-mono-tabular"
                      />
                    </label>
                    <label className="space-y-1 text-[10px] text-[#94A3B8]">
                      <span>VN / InShot (seconds)</span>
                      <input
                        type="number"
                        min="0.1"
                        step="0.1"
                        placeholder="e.g. 3.1"
                        value={vnSecInput}
                        onChange={(e) => setVnSecInput(e.target.value)}
                        className="w-full rounded-lg bg-[#151F29] border border-[#243242] px-2 py-1.5 text-xs text-white font-mono-tabular"
                      />
                    </label>
                  </div>
                  {Number(capCutSecInput) > 0 && benchReport.turboRun.elapsedSec > 0 && (
                    <div className="text-[11px] font-mono-tabular text-[#5EEAD4]">
                      MiniCut Turbo vs CapCut:{' '}
                      {(Number(capCutSecInput) / benchReport.turboRun.elapsedSec).toFixed(2)}× speed ratio (
                      {benchReport.turboRun.elapsedSec.toFixed(2)}s vs {Number(capCutSecInput).toFixed(2)}s)
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const payload: TurboBenchmarkReport = {
                        ...benchReport,
                        referenceEditors: [
                          {
                            editorName: 'CapCut',
                            measuredSeconds: Number(capCutSecInput) > 0 ? Number(capCutSecInput) : null,
                          },
                          {
                            editorName: 'VN / InShot',
                            measuredSeconds: Number(vnSecInput) > 0 ? Number(vnSecInput) : null,
                          },
                        ],
                      };
                      const blob = new Blob([JSON.stringify(payload, null, 2)], {
                        type: 'application/json',
                      });
                      const u = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = u;
                      a.download = `minicut-benchmark-${Date.now()}.json`;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      window.setTimeout(() => URL.revokeObjectURL(u), 1000);
                    }}
                    className="w-full min-h-[34px] rounded-lg bg-[#151F29] hover:bg-[#1D2A37] border border-[#243242] text-[#CBD5E1] text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#5EEAD4]" />
                    <span>{t('នាំចេញរបាយការណ៍ JSON', 'Export Benchmark Report (.JSON)')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'export' && !exporting && !downloadUrl && (
          <div className="space-y-3">
            {onChangeAspectRatio && (
              <div className="space-y-1.5">
                <span className="text-xs text-[#CBD5E1]">{t('ខ្នាតវីដេអូនាំចេញ', 'Aspect Ratio')}</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['16:9', '9:16', '1:1', '4:5'] as const).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => onChangeAspectRatio(ratio)}
                      className={`min-h-[34px] rounded-xl font-mono-tabular text-xs font-medium cursor-pointer ${
                        aspectRatio === ratio
                          ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                          : 'bg-[#151F29] text-[#CBD5E1] hover:bg-[#1D2A37]'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#CBD5E1]">{t('កម្រិតច្បាស់', 'Resolution')}</span>
                {(!capabilities.supports2k || !capabilities.supports4k) && (
                  <span className="text-[10px] text-[#94A3B8]">
                    {t('2K/4K ត្រូវការ GPU WebCodecs', '2K/4K requires WebCodecs GPU')}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {(
                  [
                    { id: '480p' as const, label: '480p', disabled: false },
                    { id: '720p' as const, label: '720p', disabled: false },
                    { id: '1080p' as const, label: '1080p', disabled: false },
                    {
                      id: '1440p' as const,
                      label: '2K',
                      disabled: !capabilities.supports2k,
                    },
                    {
                      id: '2160p' as const,
                      label: '4K',
                      disabled: !capabilities.supports4k,
                    },
                  ] as const
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    disabled={r.disabled}
                    onClick={() => setResolution(r.id)}
                    className={`min-h-[38px] rounded-xl font-mono-tabular text-xs font-medium cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      resolution === r.id
                        ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                        : 'bg-[#151F29] text-[#CBD5E1] hover:bg-[#1D2A37]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#CBD5E1]">{t('ល្បឿនស៊ុម (FPS)', 'Frame Rate (FPS)')}</span>
                {!capabilities.supports60fps && (
                  <span className="text-[10px] text-[#94A3B8]">
                    {t('60fps ត្រូវការ Hardware Encoder', '60fps needs Hardware Encoder')}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { val: 24 as const, disabled: false },
                    { val: 30 as const, disabled: false },
                    { val: 60 as const, disabled: !capabilities.supports60fps },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.val}
                    type="button"
                    disabled={item.disabled}
                    onClick={() => setFps(item.val)}
                    className={`min-h-[36px] rounded-xl font-mono-tabular text-xs font-medium cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      fps === item.val
                        ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                        : 'bg-[#151F29] text-[#CBD5E1] hover:bg-[#1D2A37]'
                    }`}
                  >
                    {item.val} FPS
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#CBD5E1]">{t('កូដិកវីដេអូ (Codec)', 'Video Codec')}</span>
                {!capabilities.supportsH265 && (
                  <span className="text-[10px] text-[#94A3B8]">
                    {t('H.265 ត្រូវការ Hardware HEVC', 'H.265 needs Hardware HEVC')}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setVideoCodec('h264')}
                  className={`min-h-[36px] rounded-xl font-mono-tabular text-xs font-medium cursor-pointer ${
                    videoCodec === 'h264'
                      ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                      : 'bg-[#151F29] text-[#CBD5E1] hover:bg-[#1D2A37]'
                  }`}
                >
                  H.264 (AVC)
                </button>
                <button
                  type="button"
                  disabled={!capabilities.supportsH265}
                  onClick={() => setVideoCodec('h265')}
                  className={`min-h-[36px] rounded-xl font-mono-tabular text-xs font-medium cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                    videoCodec === 'h265'
                      ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                      : 'bg-[#151F29] text-[#CBD5E1] hover:bg-[#1D2A37]'
                  }`}
                >
                  H.265 (HEVC)
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs text-[#CBD5E1]">{t('កម្រិតគុណភាព និងល្បឿន', 'Quality & Speed Preset')}</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFastMode(false)}
                  className={`min-h-[38px] rounded-xl text-xs font-medium cursor-pointer ${
                    !fastMode
                      ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                      : 'bg-[#151F29] text-[#CBD5E1]'
                  }`}
                >
                  {t('គុណភាពខ្ពស់ (High Quality)', 'High Quality')}
                </button>
                <button
                  type="button"
                  onClick={() => setFastMode(true)}
                  className={`min-h-[38px] rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                    fastMode
                      ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                      : 'bg-[#151F29] text-[#CBD5E1]'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{t('លឿនរហ័ស (FAST)', 'Fast Export')}</span>
                </button>
              </div>
            </div>

            {resources && (
              <div className="bg-[#111922] border border-[#1E2A38] rounded-xl p-3 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between text-[#CBD5E1]">
                  <span className="flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-[#14B8A6]" />
                    <span>{t('ទំហំ MP4 ប៉ាន់ស្មាន', 'Estimated Size')}</span>
                  </span>
                  <span className="font-mono-tabular text-white font-medium">
                    ~{formatBytes(resources.estimatedOutputBytes)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#94A3B8]">
                  <span>{t('ទំហំផ្ទុកទំនេរ (Browser)', 'Available Storage')}</span>
                  <span
                    className={`font-mono-tabular ${
                      isStorageInsufficient ? 'text-rose-400 font-semibold' : 'text-[#5EEAD4]'
                    }`}
                  >
                    {resources.availableBytes !== null
                      ? formatBytes(resources.availableBytes)
                      : t('មិនស្គាល់', 'Unknown')}
                    {resources.supportsOpfs ? ' · OPFS Disk' : ' · RAM Fallback'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#94A3B8]">
                  <span className="flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5 text-[#5EEAD4]" />
                    <span>{t('ម៉ាស៊ីនអ៊ិនកូដ', 'Encoder Engine')}</span>
                  </span>
                  <span className="font-mono-tabular text-[#CBD5E1]">
                    {videoCodec === 'h265'
                      ? capabilities.supportsHardwareH265
                        ? 'WebCodecs GPU H.265'
                        : 'WebCodecs H.265'
                      : capabilities.supportsHardwareH264
                        ? 'WebCodecs GPU H.264'
                        : capabilities.supportsWebCodecs
                          ? 'WebCodecs H.264'
                          : 'FFmpeg.wasm CPU'}
                    {hasAudio && capabilities.supportsAac ? ' + AAC' : ''}
                    {resources.deviceMemoryGb ? ` · ${resources.deviceMemoryGb}GB RAM` : ''}
                  </span>
                </div>
              </div>
            )}

            {isOverDurationLimit && (
              <div className="flex items-start gap-2 bg-rose-950/50 border border-rose-900/60 rounded-xl p-3 text-xs text-rose-200">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>
                  {isOverHardLimit
                    ? t(
                        `រយៈពេលវីដេអូ (${formatTime(totalDuration)}) លើសដែនកំណត់សុវត្ថិភាពអតិបរមា 180 នាទី។`,
                        `Video duration (${formatTime(totalDuration)}) exceeds the 180-minute safety limit.`,
                      )
                    : t(
                        'វីដេអូលើស 60 នាទី ត្រូវការ OPFS Disk Streaming (Chrome/Edge ធម្មតា មិនមែន Incognito) ដើម្បីកុំឱ្យអស់ RAM។',
                        'Exports over 60 minutes require OPFS Disk Streaming (standard browser, non-Incognito).',
                      )}
                </span>
              </div>
            )}

            {isLongExportWarning && !isStorageInsufficient && (
              <div className="flex items-start gap-2 bg-teal-950/40 border border-teal-800/50 rounded-xl p-2.5 text-[11px] text-teal-200/95 leading-relaxed">
                <HardDrive className="w-3.5 h-3.5 text-[#14B8A6] shrink-0 mt-0.5" />
                <span>
                  {t(
                    `វីដេអូរយៈពេលវែង (${formatTime(totalDuration)} > 60 នាទី)៖ OPFS Disk Streaming ត្រូវបានបើក ដើម្បីរក្សាលំនឹង RAM ពេលនាំចេញ។`,
                    `Long timeline (${formatTime(totalDuration)} > 60m): OPFS Disk Streaming is enabled for stable export.`,
                  )}
                </span>
              </div>
            )}

            {isStorageInsufficient && resources?.availableBytes !== null && (
              <div className="flex items-start gap-2 bg-rose-950/50 border border-rose-900/60 rounded-xl p-3 text-xs text-rose-200">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>
                  {t(
                    `ទំហំផ្ទុកទំនេរមិនគ្រប់គ្រាន់ (${formatBytes(resources!.availableBytes!)} ទំនេរ · ត្រូវការ ~${formatBytes(resources!.estimatedOutputBytes)})។ សូមសម្អាតទំហំផ្ទុក ឬជ្រើស 720p។`,
                    `Insufficient storage (${formatBytes(resources!.availableBytes!)} free, ~${formatBytes(resources!.estimatedOutputBytes)} needed). Free space or choose 720p.`,
                  )}
                </span>
              </div>
            )}

            {showLowRamTip && !isOverDurationLimit && !isStorageInsufficient && (
              <div className="flex items-start gap-2 bg-amber-950/35 border border-amber-800/40 rounded-xl p-2.5 text-[11px] text-amber-200/90 leading-relaxed">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  {t(
                    'ឧបករណ៍ RAM ≤ 4GB៖ ប្រព័ន្ធបានបើក Streaming Disk ដើម្បីការពារការគាំង។ ប្រសិនបើចង់ឱ្យលឿនជាងមុន សម្រាប់វីដេអូវែង >10 នាទី អ្នកអាចជ្រើស 720p បាន។',
                    '≤ 4GB RAM detected: disk streaming is active for stability. You may optionally choose 720p for even faster long exports.',
                  )}
                </span>
              </div>
            )}
          </div>
        )}

        {exporting && progress && (
          <div className="space-y-2.5 bg-[#111922] border border-[#1E2A38] rounded-xl p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#E2E8F0] flex items-center gap-1.5 min-w-0 truncate">
                {paused || progress.phase === 'paused' ? (
                  <Pause className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                ) : (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#14B8A6] shrink-0" />
                )}
                <span className="truncate">{progress.message}</span>
              </span>
              <span className="font-mono-tabular text-[#5EEAD4] font-semibold shrink-0 ml-2">
                {progress.percent}%
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-[#17212C] overflow-hidden">
              <div
                className="h-full bg-[#14B8A6] transition-all duration-150"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-[#94A3B8] font-mono-tabular pt-1">
              <div className="flex items-center justify-between">
                <span>{t('រយៈពេលរួច', 'Elapsed')}:</span>
                <span className="text-[#E2E8F0]">
                  {formatTime(progress.elapsedSec || 0)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>{t('នៅសល់', 'ETA')}:</span>
                <span className="text-[#5EEAD4]">
                  {progress.etaSec !== null && progress.etaSec !== undefined
                    ? formatTime(progress.etaSec)
                    : '--:--'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>{t('ល្បឿន', 'Speed')}:</span>
                <span className="text-[#E2E8F0]">
                  {progress.speedFps && progress.speedFps > 0
                    ? `${progress.speedFps.toFixed(1)} fps (${(progress.speedMultiplier || 0).toFixed(2)}×)`
                    : '...'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>{t('ស៊ុម', 'Frame')}:</span>
                <span className="text-[#E2E8F0]">
                  {progress.currentFrame && progress.totalFrames
                    ? `${progress.currentFrame}/${progress.totalFrames}`
                    : '--'}
                </span>
              </div>
            </div>
            {progress.engineLabel && (
              <div className="text-[10px] text-[#64748B] truncate pt-0.5">
                {progress.engineLabel}
              </div>
            )}
            {progress.turboMetrics && (
              <div className="text-[10px] text-[#94A3B8] font-mono-tabular flex items-center justify-between pt-0.5 border-t border-[#1A2532]">
                <span>
                  {progress.turboMetrics.rendererMode === 'webgl2-gpu' ? 'WebGL2 GPU' : '2D'} ·{' '}
                  {progress.turboMetrics.hwDecodedFrames > 0 ? 'HW Decode' : 'Seek'}
                </span>
                <span>
                  {progress.turboMetrics.avgDecodeMs}ms / {progress.turboMetrics.avgRenderMs}ms / {progress.turboMetrics.avgEncodeMs}ms
                </span>
              </div>
            )}
          </div>
        )}

        {/* Export Completed Dialog Modal (Shown only on 100% success) */}
        {downloadUrl && !exporting && (
          <div className="space-y-4 pt-2">
            <div className="flex items-center gap-3 bg-[#111C26] border border-[#1E3042] rounded-xl p-3.5">
              <CheckCircle2 className="w-6 h-6 text-[#14B8A6] shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white">
                  {t('នាំចេញវីដេអូបានជោគជ័យ 100%!', 'Video Export Successful 100%!')}
                </h3>
                <p className="text-xs text-[#94A3B8]">
                  {resolutionDisplayLabel} · {videoCodec.toUpperCase()} · {fps} FPS · {downloadExt.toUpperCase()}
                  {downloadSizeBytes > 0 ? ` · ${formatBytes(downloadSizeBytes)}` : ''}
                </p>
                {engineUsed && (
                  <p className="text-[10px] text-[#5EEAD4] truncate mt-0.5">{engineUsed}</p>
                )}
                {finalMetrics && (
                  <p className="text-[10px] text-[#94A3B8] font-mono-tabular truncate mt-0.5">
                    Decode {finalMetrics.avgDecodeMs}ms · Render {finalMetrics.avgRenderMs}ms · Encode {finalMetrics.avgEncodeMs}ms · Skip {finalMetrics.staticFramesSkipped}
                  </p>
                )}
              </div>
            </div>

            <video
              src={downloadUrl}
              controls
              playsInline
              className="w-full max-h-48 rounded-xl bg-black border border-[#1E2A38]"
            />

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const a = document.createElement('a');
                  a.href = downloadUrl;
                  a.download = `minicut-${resolutionDisplayLabel}-${videoCodec}-${fps}fps-${Date.now()}.${downloadExt}`;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                }}
                className="min-h-[44px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-teal-950/40"
              >
                <Download className="w-4 h-4" />
                <span>{t('ទាញយក', 'Download')}</span>
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[44px] rounded-xl bg-[#16202B] hover:bg-[#1E2B3A] text-[#CBD5E1] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer border border-[#233244]"
              >
                <span>{t('បោះបង់ / ត្រឡប់', 'Cancel / Return')}</span>
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="space-y-1.5 bg-rose-950/50 border border-rose-900/50 rounded-xl p-3">
            <p className="text-xs text-rose-200 font-medium leading-relaxed">
              {errorMsg}
            </p>
            <p className="text-[11px] text-amber-300/90 leading-relaxed">
              {t(
                '💡 យោបល់៖ ការនាំចេញ 1080p រយៈពេលវែងត្រូវការទំហំផ្ទុកទំនេរគ្រប់គ្រាន់ និង Browser ធម្មតា (OPFS)។ ប្រសិនបើឧបករណ៍មាន RAM តិច សូមសាកល្បងជ្រើសរើស 720p ដោយមិនបាត់បង់ការកាត់តឡើយ។',
                '💡 Tip: Long 1080p export needs enough free storage and standard browser OPFS. Try 720p if your device has limited memory.',
              )}
            </p>
          </div>
        )}

        {activeTab === 'export' && !exporting && !downloadUrl && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={handleExport}
              disabled={
                exporting ||
                placements.length === 0 ||
                isOverDurationLimit ||
                isStorageInsufficient
              }
              className="w-full min-h-[44px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{t('ចាប់ផ្តើមនាំចេញ MP4 (Offline)', 'Start Export MP4 (Offline)')}</span>
            </button>

            {texts.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const srt = exportOverlaysToSrt(texts);
                    const blob = new Blob([`\uFEFF${srt}`], {
                      type: 'application/x-subrip;charset=utf-8',
                    });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `minicut-subtitles-${Date.now()}.srt`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                  }}
                  className="min-h-[36px] rounded-xl bg-[#151F29] hover:bg-[#1D2A37] border border-[#243242] text-[#CBD5E1] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[#5EEAD4]" />
                  <span>{t('នាំចេញ .SRT', 'Export .SRT')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const txt = exportOverlaysToTxt(texts, false);
                    const blob = new Blob([`\uFEFF${txt}`], {
                      type: 'text/plain;charset=utf-8',
                    });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `minicut-subtitles-${Date.now()}.txt`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                  }}
                  className="min-h-[36px] rounded-xl bg-[#151F29] hover:bg-[#1D2A37] border border-[#243242] text-[#CBD5E1] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[#5EEAD4]" />
                  <span>{t('នាំចេញ .TXT', 'Export .TXT')}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {exporting && (
          <div className={progress?.canPause ? 'grid grid-cols-2 gap-2.5' : ''}>
            {progress?.canPause && (
              <button
                type="button"
                onClick={handleTogglePause}
                className="w-full min-h-[42px] rounded-xl bg-[#1A2634] hover:bg-[#233244] border border-[#2B3D52] text-[#E2E8F0] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {paused ? (
                  <>
                    <Play className="w-3.5 h-3.5 text-[#14B8A6]" />
                    <span>{t('បន្តនាំចេញ', 'Resume Export')}</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5 text-amber-400" />
                    <span>{t('ផ្អាកបណ្ដោះអាសន្ន', 'Pause Export')}</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              className="w-full min-h-[42px] rounded-xl bg-[#16202B] hover:bg-[#1E2B3A] text-[#CBD5E1] text-xs font-medium cursor-pointer"
            >
              {t('បោះបង់ការនាំចេញ', 'Cancel Export')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
