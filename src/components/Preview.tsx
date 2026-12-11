import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCw, Upload } from 'lucide-react';
import {
  AspectRatioPreset,
  AudioClip,
  CanvasBackground,
  ClipPlacement,
  MediaSource,
  OverlayItem,
  ShapeItem,
  TextOverlay,
  TimelineClip,
  VideoEffectItem,
} from '../types/editor';
import {
  drawShapeItemToCanvas,
  evaluateShapeAnimation,
} from '../utils/shapeEffects';
import {
  applyOpticalVideoEffectsToCanvas,
  combineCssFilters,
  computeEffectiveVisualSourceTime,
  evaluateActiveEffectsStage,
  renderVideoEffectsOverlayCanvas,
} from '../utils/videoEffects';
import {
  clamp,
  evaluateKeyframes,
  findPlacementAtTime,
  formatTime,
  getAspectRatioNumber,
  TimeChannel,
} from '../utils/time';
import {
  applyChromaKeyToContext,
  buildCssFilter,
} from '../utils/video';
import {
  buildKhmerTextDomStyle,
  evaluateTextAnimation,
} from '../utils/khmerTypography';
import {
  buildStickerDomFilter,
  evaluateStickerAnimation,
} from '../utils/stickerCatalog';
import { useLocale } from '../utils/i18n';
import { StickerSvg } from './StickerSvg';

interface PreviewProps {
  aspectRatio: AspectRatioPreset;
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
  timeChannel: TimeChannel;
  seekNonce: number;
  isPlaying: boolean;
  selectedKind: 'clip' | 'overlay' | 'text' | 'audio' | 'effect' | 'shape';
  selectedOverlayId: string | null;
  selectedTextId: string | null;
  selectedShapeId?: string | null;
  onTogglePlay: () => void;
  onStopPlayback: (finalTime: number) => void;
  onSeek?: (t: number) => void;
  liveCaptionDraft?: string | null;
  onSelectClip?: (id: string) => void;
  onSelectOverlay: (id: string) => void;
  onSelectText: (id: string) => void;
  onSelectShape?: (id: string) => void;
  onUpdateClip?: (id: string, patch: Partial<TimelineClip>, commit: boolean) => void;
  onUpdateOverlay: (id: string, patch: Partial<OverlayItem>, commit: boolean) => void;
  onUpdateText: (id: string, patch: Partial<TextOverlay>, commit: boolean) => void;
  onUpdateShape?: (id: string, patch: Partial<ShapeItem>, commit: boolean) => void;
  onImportMedia: () => void;
}

const ChromaVideoOverlay: React.FC<{
  overlay: OverlayItem;
  srcUrl: string;
  playTime: number;
  isPlaying: boolean;
}> = ({ overlay, srcUrl, playTime, isPlaying }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playPendingRef = useRef(false);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const localT = (overlay.trimStart || 0) + Math.max(0, playTime - overlay.startTime);
    if (isPlaying) {
      if (Math.abs(v.currentTime - localT) > 0.5 && !v.seeking && v.readyState >= 2) {
        try {
          v.currentTime = localT;
        } catch {
          // ignore
        }
      }
      if (v.paused && v.readyState >= 2 && !playPendingRef.current) {
        playPendingRef.current = true;
        v.play()
          .catch(() => {})
          .finally(() => {
            playPendingRef.current = false;
          });
      }
    } else {
      playPendingRef.current = false;
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - localT) > 0.04 && !v.seeking) {
        try {
          v.currentTime = localT;
        } catch {
          // ignore
        }
      }
    }
  }, [isPlaying, overlay.startTime, overlay.trimStart, playTime]);

  const drawFrame = useCallback(() => {
    const v = videoRef.current;
    const c = canvasRef.current;
    if (v && c && v.readyState >= 2 && v.videoWidth > 0) {
      const w = 240;
      const h = Math.max(2, Math.round((v.videoHeight / v.videoWidth) * w));
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        try {
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(v, 0, 0, w, h);
          applyChromaKeyToContext(ctx, w, h, overlay.chromaKey);
        } catch {
          // ignore transient frame read errors
        }
      }
    }
  }, [overlay.chromaKey]);

  useEffect(() => {
    drawFrame();
    if (!isPlaying) return;
    let raf = 0;
    const loop = () => {
      drawFrame();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [drawFrame, isPlaying]);

  return (
    <>
      <video
        ref={videoRef}
        src={srcUrl}
        muted
        playsInline
        preload="auto"
        onLoadedData={drawFrame}
        onSeeked={drawFrame}
        className="hidden"
      />
      <canvas ref={canvasRef} className="w-full h-full object-contain pointer-events-none" />
    </>
  );
};

export const Preview: React.FC<PreviewProps> = ({
  aspectRatio,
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
  timeChannel,
  seekNonce,
  isPlaying,
  selectedKind,
  selectedOverlayId,
  selectedTextId,
  selectedShapeId = null,
  onTogglePlay,
  onStopPlayback,
  onSeek,
  liveCaptionDraft,
  onSelectClip,
  onSelectOverlay,
  onSelectText,
  onSelectShape,
  onUpdateClip,
  onUpdateOverlay,
  onUpdateText,
  onUpdateShape,
  onImportMedia,
}) => {
  const { t } = useLocale();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoARef = useRef<HTMLVideoElement | null>(null);
  const videoBRef = useRef<HTMLVideoElement | null>(null);
  const stageImageRef = useRef<HTMLImageElement | null>(null);
  const effectsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const shapesCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const shapeMaskImgsRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [maskLoadTick, setMaskLoadTick] = useState(0);
  const effectsScratchRef = useRef<{
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
  } | null>(null);
  const effectsWorkScratchRef = useRef<{
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
  } | null>(null);
  const timeTextRef = useRef<HTMLSpanElement | null>(null);
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const webAudioCtxRef = useRef<AudioContext | null>(null);
  const decodedAudioBufsRef = useRef<Map<string, AudioBuffer>>(new Map());
  const failedDecodeIdsRef = useRef<Set<string>>(new Set());
  const decodeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const queuedDecodeIdsRef = useRef<Set<string>>(new Set());
  const audioPlayPendingRef = useRef<Set<string>>(new Set());
  const audioLastSeekMsRef = useRef<Map<string, number>>(new Map());
  const fallbackRunIdsRef = useRef<Set<string>>(new Set());
  const audioNodesRef = useRef<
    Map<
      string,
      {
        src: AudioBufferSourceNode;
        gain: GainNode;
        startedCtxTime: number;
        startedOffset: number;
        rate: number;
        pitch: number;
        lastVol: number;
        sourceId: string;
      }
    >
  >(new Map());
  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;
  const overlayVideoElsRef = useRef<Map<string, HTMLVideoElement>>(new Map());

  const [activeSlot, setActiveSlot] = useState<'A' | 'B'>('A');
  const activeSlotRef = useRef<'A' | 'B'>('A');
  const activeClipIdRef = useRef<string | null>(null);
  const [activeClipId, setActiveClipId] = useState<string | null>(() => {
    const first = findPlacementAtTime(placements, timeChannel.getTime());
    return first?.clip.id || null;
  });

  const [renderTime, setRenderTime] = useState(() => timeChannel.getTime());
  const [stageWidth, setStageWidth] = useState(480);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    setStageWidth(el.clientWidth || 480);
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setStageWidth(entry.contentRect.width);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [aspectRatio]);

  const placementsRef = useRef(placements);
  placementsRef.current = placements;
  const overlaysRef = useRef(overlays);
  overlaysRef.current = overlays;
  const textsRef = useRef(texts);
  textsRef.current = texts;
  const audioClipsRef = useRef(audioClips);
  audioClipsRef.current = audioClips;
  const videoEffectsRef = useRef(videoEffects);
  videoEffectsRef.current = videoEffects;
  const shapesRef = useRef(shapes);
  shapesRef.current = shapes;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const originalAudioRef = useRef({
    volume: originalAudioVolume,
    muted: originalAudioMuted,
  });
  originalAudioRef.current = {
    volume: originalAudioVolume,
    muted: originalAudioMuted,
  };
  const lastReverseSeekRef = useRef(0);
  const playPendingRef = useRef(false);
  const pendingSeekRef = useRef<{ A: number | null; B: number | null }>({
    A: null,
    B: null,
  });

  const getActiveVideoEl = useCallback(
    () => (activeSlotRef.current === 'A' ? videoARef.current : videoBRef.current),
    [],
  );

  const computeFadeMultiplier = (
    localT: number,
    clipDur: number,
    fadeIn = 0,
    fadeOut = 0,
  ) => {
    let mult = 1;
    if (fadeIn > 0.02 && localT < fadeIn) {
      mult *= clamp(localT / fadeIn, 0, 1);
    }
    const rem = clipDur - localT;
    if (fadeOut > 0.02 && rem < fadeOut) {
      mult *= clamp(rem / fadeOut, 0, 1);
    }
    return clamp(mult, 0, 1);
  };

  const ensureAudioContext = useCallback((): AudioContext | null => {
    if (!webAudioCtxRef.current && typeof window !== 'undefined') {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (Ctx) {
        try {
          webAudioCtxRef.current = new Ctx({ latencyHint: 'playback' });
        } catch {
          webAudioCtxRef.current = new Ctx();
        }
      }
    }
    const ctx = webAudioCtxRef.current;
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }, []);

  const stopWebAudioNode = useCallback((id: string, immediate = true) => {
    const active = audioNodesRef.current.get(id);
    if (!active) return;
    audioNodesRef.current.delete(id);
    const ctx = webAudioCtxRef.current;
    try {
      if (!immediate && ctx && ctx.state === 'running') {
        const now = ctx.currentTime;
        active.gain.gain.cancelScheduledValues(now);
        active.gain.gain.setTargetAtTime(0, now, 0.005);
        active.src.onended = () => {
          try {
            active.src.disconnect();
            active.gain.disconnect();
          } catch {
            // ignore
          }
        };
        active.src.stop(now + 0.03);
      } else {
        active.src.onended = null;
        active.src.stop();
        active.src.disconnect();
        active.gain.disconnect();
      }
    } catch {
      try {
        active.src.disconnect();
        active.gain.disconnect();
      } catch {
        // ignore
      }
    }
  }, []);

  const syncAudioElements = useCallback(
    (t: number, playing: boolean) => {
      const nowMs = performance.now();
      const totalClips = audioClipsRef.current.length;
      audioClipsRef.current.forEach((ac) => {
        const el = audioElsRef.current.get(ac.id);
        const clipDur = Math.max(0.1, ac.trimEnd - ac.trimStart);
        const localT = t - ac.startTime;
        const active = playing && localT >= 0 && localT < clipDur;
        const nearPlayhead = localT >= -6 && localT <= clipDur + 3;
        const srcUrl = sourcesRef.current[ac.sourceId]?.url;

        if (!active) {
          stopWebAudioNode(ac.id, !playing);
          fallbackRunIdsRef.current.delete(ac.id);
          if (el) {
            if (!el.paused) el.pause();
            if (nearPlayhead) {
              if (srcUrl && el.dataset.attached !== '1') {
                el.dataset.attached = '1';
                el.preload = 'auto';
                el.src = srcUrl;
              } else if (el.preload !== 'auto') {
                el.preload = 'auto';
              }
              // Pre-seek while paused so pressing Play starts instantly with zero buffering glitch
              if (!playing && el.readyState >= 1 && !el.seeking) {
                const preloadPos = clamp(
                  ac.trimStart + clamp(localT, 0, clipDur),
                  0,
                  ac.trimEnd,
                );
                if (Math.abs(el.currentTime - preloadPos) > 0.25) {
                  try {
                    el.currentTime = preloadPos;
                  } catch {
                    // ignore
                  }
                }
              }
            } else if (totalClips > 6 && el.dataset.attached === '1' && (localT < -14 || localT > clipDur + 8)) {
              // Unload distant audio decoders when a song is split into many clips to prevent OOM
              el.dataset.attached = '0';
              el.removeAttribute('src');
              el.load();
            }
          }
          return;
        }

        const fadeMult = computeFadeMultiplier(
          localT,
          clipDur,
          ac.fadeIn,
          ac.fadeOut,
        );
        const rawVol = ac.muted ? 0 : clamp(ac.volume * fadeMult, 0, 1);
        const finalVol = Number.isFinite(rawVol) ? rawVol : 0;
        const desiredPitch = clamp(ac.pitch || 0, -12, 12);
        const rate = Math.pow(2, desiredPitch / 12);
        const buf = decodedAudioBufsRef.current.get(ac.sourceId);

        // Primary path: sample-accurate Web Audio AudioBufferSourceNode (for short clips within PCM budget)
        if (buf && buf.duration > 0.03 && !fallbackRunIdsRef.current.has(ac.id)) {
          if (el && !el.paused) el.pause();
          const ctx = ensureAudioContext();
          if (!ctx) return;

          // Wait briefly until AudioContext resumes on first gesture before locking startedCtxTime
          if (ctx.state === 'suspended') return;

          const expectedOffset = clamp(
            ac.trimStart + localT,
            0,
            Math.max(0, buf.duration - 0.02),
          );
          if (!Number.isFinite(expectedOffset) || expectedOffset >= buf.duration - 0.005) {
            return;
          }
          const running = audioNodesRef.current.get(ac.id);

          if (running && running.sourceId === ac.sourceId) {
            const elapsedCtx = Math.max(0, ctx.currentTime - running.startedCtxTime);
            const actualOffset = running.startedOffset + elapsedCtx * running.rate;
            const drift = Math.abs(actualOffset - expectedOffset);

            // Tolerate minor video-element frame step jitter (up to 280ms) without re-seeking audio
            if (drift <= 0.28) {
              try {
                if (Math.abs(running.lastVol - finalVol) > 0.004) {
                  running.gain.gain.cancelScheduledValues(ctx.currentTime);
                  running.gain.gain.setTargetAtTime(finalVol, ctx.currentTime, 0.015);
                  running.lastVol = finalVol;
                }
                if (running.pitch !== desiredPitch) {
                  running.src.detune.cancelScheduledValues(ctx.currentTime);
                  running.src.detune.setTargetAtTime(desiredPitch * 100, ctx.currentTime, 0.015);
                  running.pitch = desiredPitch;
                  running.rate = rate;
                  running.startedOffset = actualOffset;
                  running.startedCtxTime = ctx.currentTime;
                }
              } catch {
                // ignore AudioParam glitch
              }
              return;
            }
            stopWebAudioNode(ac.id, true);
          } else if (running) {
            stopWebAudioNode(ac.id, true);
          }

          try {
            const srcNode = ctx.createBufferSource();
            srcNode.buffer = buf;
            if (desiredPitch !== 0) {
              srcNode.detune.value = desiredPitch * 100;
            }
            const gainNode = ctx.createGain();
            gainNode.gain.setValueAtTime(finalVol, ctx.currentTime);
            srcNode.connect(gainNode);
            gainNode.connect(ctx.destination);

            const remTimeline = Math.max(0.02, clipDur - localT);
            const remBuffer = Math.max(0.02, buf.duration - expectedOffset);
            const playDur = Math.min(remTimeline * rate, remBuffer);
            if (!Number.isFinite(playDur) || playDur <= 0.01) {
              srcNode.disconnect();
              gainNode.disconnect();
              return;
            }
            const entry = {
              src: srcNode,
              gain: gainNode,
              startedCtxTime: ctx.currentTime,
              startedOffset: expectedOffset,
              rate,
              pitch: desiredPitch,
              lastVol: finalVol,
              sourceId: ac.sourceId,
            };
            srcNode.onended = () => {
              if (audioNodesRef.current.get(ac.id) === entry) {
                audioNodesRef.current.delete(ac.id);
              }
              try {
                srcNode.disconnect();
                gainNode.disconnect();
              } catch {
                // ignore
              }
            };
            audioNodesRef.current.set(ac.id, entry);
            srcNode.start(0, expectedOffset, playDur);
          } catch {
            stopWebAudioNode(ac.id, true);
          }
          return;
        }

        // Low-RAM streaming fallback path for songs & long audio files
        if (!el) return;
        if (srcUrl && el.dataset.attached !== '1') {
          el.dataset.attached = '1';
          el.preload = 'auto';
          el.src = srcUrl;
        }
        fallbackRunIdsRef.current.add(ac.id);
        el.muted = ac.muted || finalVol <= 0.001;
        el.volume = finalVol;

        const target = clamp(ac.trimStart + localT, 0, ac.trimEnd);
        const lastSeek = audioLastSeekMsRef.current.get(ac.id) || 0;
        if (
          Math.abs(el.currentTime - target) > 0.45 &&
          !el.seeking &&
          el.readyState >= 1 &&
          nowMs - lastSeek > 450
        ) {
          audioLastSeekMsRef.current.set(ac.id, nowMs);
          try {
            el.currentTime = target;
          } catch {
            // ignore
          }
        }
        if (
          el.paused &&
          el.readyState >= 2 &&
          !audioPlayPendingRef.current.has(ac.id)
        ) {
          audioPlayPendingRef.current.add(ac.id);
          el.play()
            .catch(() => {})
            .finally(() => {
              audioPlayPendingRef.current.delete(ac.id);
            });
        }
      });
    },
    [ensureAudioContext, stopWebAudioNode],
  );

  // Ensure the active clip's video element is loaded, switched, and preloading the next clip
  const prepareClipSlot = useCallback(
    (placement: ClipPlacement | null, t: number, forceSeek: boolean) => {
      const list = placementsRef.current;
      const nextClipId = placement?.clip.id || null;

      if (nextClipId !== activeClipIdRef.current) {
        const currentSlot = activeSlotRef.current;
        const standbySlot = currentSlot === 'A' ? 'B' : 'A';
        const standbyEl =
          standbySlot === 'A' ? videoARef.current : videoBRef.current;
        const currentEl =
          currentSlot === 'A' ? videoARef.current : videoBRef.current;

        if (
          placement &&
          placement.source.kind === 'video' &&
          standbyEl &&
          standbyEl.dataset.src === placement.source.url
        ) {
          if (currentEl && !currentEl.paused) currentEl.pause();
          activeSlotRef.current = standbySlot;
          setActiveSlot(standbySlot);
        }

        activeClipIdRef.current = nextClipId;
        setActiveClipId(nextClipId);

        // Preload upcoming clip into standby slot (only if it's a different video URL so we don't duplicate hardware decoders)
        const idx = list.findIndex((p) => p.clip.id === nextClipId);
        const upcoming = idx >= 0 ? list[idx + 1] : null;
        const nextStandbySlot = activeSlotRef.current === 'A' ? 'B' : 'A';
        const nextStandbyEl =
          nextStandbySlot === 'A' ? videoARef.current : videoBRef.current;
        if (
          nextStandbyEl &&
          upcoming &&
          upcoming.source.kind === 'video' &&
          upcoming.source.url !== placement?.source.url &&
          nextStandbyEl.dataset.src !== upcoming.source.url
        ) {
          nextStandbyEl.dataset.src = upcoming.source.url;
          nextStandbyEl.src = upcoming.source.url;
          nextStandbyEl.preload = 'auto';
          pendingSeekRef.current[nextStandbySlot] = upcoming.clip.trimStart;
          nextStandbyEl.load();
        } else if (
          nextStandbyEl &&
          nextStandbyEl.dataset.src &&
          (!upcoming || upcoming.source.url === placement?.source.url)
        ) {
          const stillUsed = list.some(
            (p) => p.source.url === nextStandbyEl.dataset.src,
          );
          if (!stillUsed) {
            nextStandbyEl.pause();
            delete nextStandbyEl.dataset.src;
            nextStandbyEl.removeAttribute('src');
            nextStandbyEl.load();
          }
        }
      }

      if (!placement || placement.source.kind !== 'video') {
        videoARef.current?.pause();
        videoBRef.current?.pause();
        return;
      }

      const activeSlotKey = activeSlotRef.current;
      const activeEl = getActiveVideoEl();
      const otherEl =
        activeSlotKey === 'A' ? videoBRef.current : videoARef.current;
      if (otherEl && !otherEl.paused) otherEl.pause();
      if (!activeEl) return;

      const activeEffectsAtT = videoEffectsRef.current.filter(
        (e) => t >= e.startTime && t <= e.endTime,
      );
      const effStage = evaluateActiveEffectsStage(activeEffectsAtT, t);
      const localT = clamp(t - placement.timelineStart, 0, placement.timelineDuration);
      const targetSrc =
        activeEffectsAtT.length > 0
          ? computeEffectiveVisualSourceTime(placement, t, activeEffectsAtT)
          : clamp(
              placement.clip.reversed
                ? placement.clip.trimEnd - localT * placement.clip.speed
                : placement.clip.trimStart + localT * placement.clip.speed,
              placement.clip.trimStart,
              placement.clip.trimEnd,
            );

      if (activeEl.dataset.src !== placement.source.url) {
        activeEl.dataset.src = placement.source.url;
        activeEl.src = placement.source.url;
        activeEl.preload = 'auto';
        pendingSeekRef.current[activeSlotKey] = targetSrc;
        activeEl.load();
      }

      const { volume: origVol, muted: origMuted } = originalAudioRef.current;
      const shouldMute =
        origMuted ||
        placement.clip.muted ||
        origVol <= 0 ||
        placement.clip.volume <= 0 ||
        placement.clip.reversed;
      if (activeEl.muted !== shouldMute) activeEl.muted = shouldMute;
      const clipFadeMult = computeFadeMultiplier(
        localT,
        placement.timelineDuration,
        placement.clip.fadeIn,
        placement.clip.fadeOut,
      );
      const targetVol = clamp(placement.clip.volume * origVol * clipFadeMult, 0, 1);
      if (Math.abs(activeEl.volume - targetVol) > 0.01) {
        activeEl.volume = targetVol;
      }

      const desiredRate = clamp(
        placement.clip.speed * effStage.playbackSpeedMult,
        0.25,
        4,
      );
      if (Math.abs(activeEl.playbackRate - desiredRate) > 0.01) {
        try {
          activeEl.playbackRate = desiredRate;
        } catch {
          // ignore unsupported browser playbackRate
        }
      }

      if (forceSeek) {
        if (activeEl.readyState < 1) {
          pendingSeekRef.current[activeSlotKey] = targetSrc;
        } else if (!activeEl.seeking && Math.abs(activeEl.currentTime - targetSrc) > 0.04) {
          pendingSeekRef.current[activeSlotKey] = null;
          try {
            activeEl.currentTime = targetSrc;
          } catch {
            // ignore
          }
        }
      }
    },
    [getActiveVideoEl],
  );

  // Subscribe to TimeChannel for timecode text & conditional overlay updates (NEVER force-seeks active playing video!)
  useEffect(() => {
    const updateTimeText = (t: number) => {
      if (timeTextRef.current) {
        timeTextRef.current.textContent = formatTime(t);
      }
    };
    updateTimeText(timeChannel.getTime());

    let lastOverlaySync = 0;
    return timeChannel.subscribe((t) => {
      updateTimeText(t);

      // Only seek when paused or reversed
      const placement = findPlacementAtTime(placementsRef.current, t);
      if (!isPlayingRef.current) {
        prepareClipSlot(placement, t, true);
        overlaysRef.current.forEach((ov) => {
          if (ov.kind !== 'media' || ov.chromaKey.enabled) return;
          const ovEl = overlayVideoElsRef.current.get(ov.id);
          if (!ovEl) return;
          if (!ovEl.paused) ovEl.pause();
          const ovLocalT = (ov.trimStart || 0) + Math.max(0, t - ov.startTime);
          if (Math.abs(ovEl.currentTime - ovLocalT) > 0.05 && !ovEl.seeking && ovEl.readyState >= 1) {
            try {
              ovEl.currentTime = ovLocalT;
            } catch {
              // ignore
            }
          }
        });
      } else if (placement?.clip.reversed) {
        const activeEl = getActiveVideoEl();
        const now = performance.now();
        if (activeEl && !activeEl.paused) activeEl.pause();
        if (now - lastReverseSeekRef.current > 65) {
          lastReverseSeekRef.current = now;
          prepareClipSlot(placement, t, true);
        }
      }

      const hasDynamicReactLayers =
        overlaysRef.current.length > 0 ||
        textsRef.current.length > 0 ||
        videoEffectsRef.current.length > 0 ||
        shapesRef.current.length > 0 ||
        placementsRef.current.some(
          (p) =>
            p.clip.transitionIn !== 'none' ||
            p.clip.effect !== 'none' ||
            p.clip.keyframes.length > 0,
        );

      const now = performance.now();
      if (
        !isPlayingRef.current ||
        (hasDynamicReactLayers && now - lastOverlaySync > 16)
      ) {
        lastOverlaySync = now;
        setRenderTime(t);
      }
    });
  }, [getActiveVideoEl, prepareClipSlot, timeChannel]);

  // Sync on clips change, seekNonce, audio change, or pause
  useEffect(() => {
    const t = timeChannel.getTime();
    setRenderTime(t);
    const placement = findPlacementAtTime(placements, t);
    prepareClipSlot(placement, t, !isPlaying);
    if (!isPlaying) {
      videoARef.current?.pause();
      videoBRef.current?.pause();
      overlayVideoElsRef.current.forEach((v, ovId) => {
        v.pause();
        const ov = overlaysRef.current.find((o) => o.id === ovId);
        if (ov) {
          const ovLocalT = (ov.trimStart || 0) + Math.max(0, t - ov.startTime);
          if (Math.abs(v.currentTime - ovLocalT) > 0.05 && !v.seeking && v.readyState >= 1) {
            try {
              v.currentTime = ovLocalT;
            } catch {
              // ignore
            }
          }
        }
      });
      syncAudioElements(t, false);
    }
  }, [
    isPlaying,
    originalAudioMuted,
    originalAudioVolume,
    placements,
    prepareClipSlot,
    seekNonce,
    syncAudioElements,
    timeChannel,
  ]);

  // Manage background audio <audio> fallbacks & sequentially pre-decode audio tracks into Web Audio buffers
  useEffect(() => {
    const map = audioElsRef.current;
    const validIds = new Set(audioClips.map((a) => a.id));
    const validSourceIds = new Set(audioClips.map((a) => a.sourceId));

    for (const [id, el] of map.entries()) {
      if (!validIds.has(id)) {
        el.pause();
        el.removeAttribute('src');
        el.load();
        map.delete(id);
        audioPlayPendingRef.current.delete(id);
        audioLastSeekMsRef.current.delete(id);
        fallbackRunIdsRef.current.delete(id);
        stopWebAudioNode(id, true);
      }
    }

    // Release decoded PCM buffers for deleted audio tracks to keep mobile RAM low
    for (const srcId of decodedAudioBufsRef.current.keys()) {
      if (!validSourceIds.has(srcId)) {
        decodedAudioBufsRef.current.delete(srcId);
        failedDecodeIdsRef.current.delete(srcId);
      }
    }

    const MAX_PREDECODE_BYTES = 12 * 1024 * 1024;
    const MAX_PREDECODE_DURATION_SEC = 90;
    const MAX_TOTAL_PCM_BYTES = 28 * 1024 * 1024;
    const tCur = timeChannel.getTime();
    const attachAllImmediately = audioClips.length <= 6;

    const getCurrentPcmBytes = () => {
      let bytes = 0;
      decodedAudioBufsRef.current.forEach((b) => {
        bytes += b.length * b.numberOfChannels * 4;
      });
      return bytes;
    };

    for (const ac of audioClips) {
      const src = sources[ac.sourceId];
      if (!src) continue;
      if (!map.has(ac.id)) {
        const audio = new Audio();
        const dur = Math.max(0.1, ac.trimEnd - ac.trimStart);
        const localT = tCur - ac.startTime;
        const shouldAttach = attachAllImmediately || (localT >= -6 && localT <= dur + 3);
        audio.preload = shouldAttach ? 'auto' : 'none';
        if (shouldAttach) {
          audio.dataset.attached = '1';
          audio.src = src.url;
        } else {
          audio.dataset.attached = '0';
        }
        map.set(ac.id, audio);
      }

      const wantsPitch = typeof ac.pitch === 'number' && ac.pitch !== 0;
      const canDecodeSafely =
        src.file.size <= MAX_PREDECODE_BYTES &&
        src.duration <= MAX_PREDECODE_DURATION_SEC;

      if (
        (canDecodeSafely || (wantsPitch && src.file.size <= MAX_PREDECODE_BYTES && src.duration <= 180)) &&
        !decodedAudioBufsRef.current.has(src.id) &&
        !failedDecodeIdsRef.current.has(src.id) &&
        !queuedDecodeIdsRef.current.has(src.id)
      ) {
        queuedDecodeIdsRef.current.add(src.id);
        const targetSrc = src;
        decodeQueueRef.current = decodeQueueRef.current
          .then(async () => {
            await new Promise<void>((r) => window.setTimeout(r, 24));
            if (
              decodedAudioBufsRef.current.has(targetSrc.id) ||
              failedDecodeIdsRef.current.has(targetSrc.id)
            ) {
              return;
            }
            if (getCurrentPcmBytes() >= MAX_TOTAL_PCM_BYTES) {
              return;
            }
            const ctx = ensureAudioContext();
            if (!ctx) return;
            const arr = await targetSrc.file.arrayBuffer();
            const buf = await ctx.decodeAudioData(arr);
            const pcmBytes = buf.length * buf.numberOfChannels * 4;
            if (getCurrentPcmBytes() + pcmBytes <= MAX_TOTAL_PCM_BYTES) {
              decodedAudioBufsRef.current.set(targetSrc.id, buf);
            }
          })
          .catch(() => {
            failedDecodeIdsRef.current.add(targetSrc.id);
          })
          .finally(() => {
            queuedDecodeIdsRef.current.delete(targetSrc.id);
          });
      }
    }
  }, [audioClips, ensureAudioContext, sources, stopWebAudioNode, timeChannel]);

  // Unlock AudioContext on user pointer/key gesture so delayed music tracks never stall on mobile
  useEffect(() => {
    const unlock = () => {
      const ctx = webAudioCtxRef.current;
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    return () => {
      audioElsRef.current.forEach((el) => {
        el.pause();
        el.removeAttribute('src');
        el.load();
      });
      audioElsRef.current.clear();
      audioPlayPendingRef.current.clear();
      audioLastSeekMsRef.current.clear();
      fallbackRunIdsRef.current.clear();
      Array.from(audioNodesRef.current.keys()).forEach((id) =>
        stopWebAudioNode(id, true),
      );
      decodedAudioBufsRef.current.clear();
      webAudioCtxRef.current?.close().catch(() => {});
    };
  }, [stopWebAudioNode]);

  // Video-clock-driven 60fps playback loop (zero seek-fighting!)
  useEffect(() => {
    if (!isPlaying) {
      playPendingRef.current = false;
      return;
    }

    if (audioClipsRef.current.length > 0) {
      ensureAudioContext();
    }

    let rafId = 0;
    let lastTs = performance.now();

    const startInitialClip = () => {
      const cur = timeChannel.getTime();
      const placement = findPlacementAtTime(placementsRef.current, cur);
      prepareClipSlot(placement, cur, true);
      if (placement && placement.source.kind === 'video' && !placement.clip.reversed) {
        const el = getActiveVideoEl();
        if (el && el.paused && !playPendingRef.current) {
          playPendingRef.current = true;
          el.play()
            .catch(() => {})
            .finally(() => {
              playPendingRef.current = false;
            });
        }
      }
      syncAudioElements(cur, true);
    };

    startInitialClip();

    const tick = (now: number) => {
      try {
        const dt = Math.min(0.08, Math.max(0, (now - lastTs) / 1000));
        lastTs = now;

        const list = placementsRef.current;
        const curRaw = timeChannel.getTime();
        const cur = Number.isFinite(curRaw) ? curRaw : 0;
        const placement = findPlacementAtTime(list, cur);

        if (!placement || totalDuration <= 0) {
          onStopPlayback(cur);
          return;
        }

        let next = cur;
        const activeEffectsAtCur = videoEffectsRef.current.filter(
          (e) => cur >= e.startTime && cur <= e.endTime,
        );
        const curEffectStage = evaluateActiveEffectsStage(activeEffectsAtCur, cur);
        const hasEffectSpeedOrFreeze =
          curEffectStage.freezeTargetTimelineTime !== null ||
          Math.abs(curEffectStage.playbackSpeedMult - 1) > 0.02;

        if (placement.source.kind === 'image' || placement.clip.reversed) {
          next = cur + dt;
        } else {
          const activeEl = getActiveVideoEl();
          if (activeEl) {
            if (activeEl.dataset.src !== placement.source.url) {
              prepareClipSlot(placement, cur, true);
            }

            if (curEffectStage.freezeTargetTimelineTime !== null) {
              if (!activeEl.paused) activeEl.pause();
              next = cur + dt;
            } else if (activeEl.error) {
              // Recover cleanly if a video element fails mid-stream instead of locking playhead forever
              next = cur + dt;
            } else {
              const desiredRate = clamp(
                placement.clip.speed * curEffectStage.playbackSpeedMult,
                0.25,
                4,
              );
              if (Math.abs(activeEl.playbackRate - desiredRate) > 0.02) {
                try {
                  activeEl.playbackRate = desiredRate;
                } catch {
                  // ignore unsupported browser playbackRate
                }
              }

              if (activeEl.paused && activeEl.readyState >= 2 && !playPendingRef.current) {
                playPendingRef.current = true;
                activeEl
                  .play()
                  .catch(() => {})
                  .finally(() => {
                    playPendingRef.current = false;
                  });
              }

              if (hasEffectSpeedOrFreeze) {
                // Keep timeline & external audio advancing at 1x while video plays at slow/fast effect speed
                next = cur + dt;
              } else if (!activeEl.paused && !activeEl.seeking && activeEl.readyState >= 2) {
                const videoTimelineTime =
                  placement.timelineStart +
                  (activeEl.currentTime - placement.clip.trimStart) /
                    Math.max(0.1, placement.clip.speed);
                next = Number.isFinite(videoTimelineTime)
                  ? Math.max(cur, videoTimelineTime)
                  : cur + dt;

                // Check if current clip finished trimming window
                if (activeEl.ended || next >= placement.timelineEnd - 0.015) {
                  const curIdx = list.findIndex((p) => p.clip.id === placement.clip.id);
                  const nextClip = curIdx >= 0 ? list[curIdx + 1] : null;
                  if (nextClip) {
                    next = placement.timelineEnd + 0.002;
                    prepareClipSlot(nextClip, next, true);
                    const nextEl = getActiveVideoEl();
                    if (
                      nextEl &&
                      nextClip.source.kind === 'video' &&
                      !nextClip.clip.reversed &&
                      nextEl.readyState >= 2 &&
                      !playPendingRef.current
                    ) {
                      playPendingRef.current = true;
                      nextEl
                        .play()
                        .catch(() => {})
                        .finally(() => {
                          playPendingRef.current = false;
                        });
                    }
                  } else {
                    next = totalDuration;
                  }
                }
              } else {
                // Video still buffering/starting: wait without racing playhead ahead!
                next = cur;
              }
            }
          }
        }

        // Sync regular overlay videos smoothly without aggressive seeks
        overlaysRef.current.forEach((ov) => {
          if (ov.kind !== 'media' || ov.chromaKey.enabled) return;
          const ovEl = overlayVideoElsRef.current.get(ov.id);
          if (!ovEl) return;
          const active = next >= ov.startTime && next <= ov.endTime;
          const ovLocalT = (ov.trimStart || 0) + Math.max(0, next - ov.startTime);
          if (active) {
            if (Math.abs(ovEl.currentTime - ovLocalT) > 0.55 && !ovEl.seeking && ovEl.readyState >= 2) {
              try {
                ovEl.currentTime = ovLocalT;
              } catch {
                // ignore
              }
            }
            if (ovEl.paused && ovEl.readyState >= 2) ovEl.play().catch(() => {});
          } else if (!ovEl.paused) {
            ovEl.pause();
          }
        });

        if (next >= totalDuration - 0.005) {
          timeChannel.setTime(totalDuration);
          syncAudioElements(totalDuration, false);
          onStopPlayback(totalDuration);
          return;
        }

        if (next !== cur) {
          timeChannel.setTime(next);
        }
        syncAudioElements(next, true);
        rafId = requestAnimationFrame(tick);
      } catch {
        onStopPlayback(timeChannel.getTime());
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    getActiveVideoEl,
    isPlaying,
    onStopPlayback,
    prepareClipSlot,
    syncAudioElements,
    timeChannel,
    totalDuration,
  ]);

  const currentPlacement = useMemo(
    () =>
      placements.find((p) => p.clip.id === activeClipId) ||
      findPlacementAtTime(placements, renderTime),
    [activeClipId, placements, renderTime],
  );

  // Drag / Resize / Rotate + 2-Finger Pinch & Twist + 1-Finger Video Scrubbing
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; y: boolean }>({
    x: false,
    y: false,
  });
  const [stageScrubTime, setStageScrubTime] = useState<number | null>(null);

  const stagePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const activeGestureTargetRef = useRef<{
    kind: 'clip' | 'overlay' | 'text' | 'shape';
    id: string;
    mode: 'move' | 'resize' | 'rotate' | 'pinch' | 'scrub';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origScale: number;
    origRot: number;
    centerX: number;
    centerY: number;
    startDist: number;
    startAngle: number;
    startPlayTime: number;
    moved: boolean;
  } | null>(null);

  const getTargetTransform = useCallback(
    (kind: 'clip' | 'overlay' | 'text' | 'shape', id: string) => {
      if (kind === 'overlay') {
        const ov = overlays.find((o) => o.id === id);
        if (ov) return { x: ov.x, y: ov.y, scale: ov.scale, rotation: ov.rotation };
      } else if (kind === 'text') {
        const tx = texts.find((t) => t.id === id);
        if (tx) return { x: tx.x, y: tx.y, scale: tx.scale, rotation: tx.rotation };
      } else if (kind === 'shape') {
        const sh = shapes.find((s) => s.id === id);
        if (sh) return { x: sh.x, y: sh.y, scale: sh.scale, rotation: sh.rotation };
      } else if (kind === 'clip') {
        const cl = placements.find((p) => p.clip.id === id)?.clip;
        if (cl) {
          return {
            x: cl.x ?? 0.5,
            y: cl.y ?? 0.5,
            scale: cl.scale ?? 1,
            rotation: cl.rotation ?? 0,
          };
        }
      }
      return { x: 0.5, y: 0.5, scale: 1, rotation: 0 };
    },
    [overlays, placements, shapes, texts],
  );

  const applyTransformPatch = useCallback(
    (
      kind: 'clip' | 'overlay' | 'text' | 'shape',
      id: string,
      patch: { x?: number; y?: number; scale?: number; rotation?: number },
      commit: boolean,
    ) => {
      if (kind === 'overlay') {
        onUpdateOverlay(id, patch, commit);
      } else if (kind === 'text') {
        onUpdateText(id, patch, commit);
      } else if (kind === 'shape') {
        onUpdateShape?.(id, patch, commit);
      } else if (kind === 'clip') {
        onUpdateClip?.(id, patch, commit);
      }
    },
    [onUpdateClip, onUpdateOverlay, onUpdateShape, onUpdateText],
  );

  const startItemGesture = (
    e: React.PointerEvent<HTMLElement>,
    kind: 'clip' | 'overlay' | 'text' | 'shape',
    mode: 'move' | 'resize' | 'rotate' | 'scrub',
    item: { id: string; x: number; y: number; scale: number; rotation: number },
  ) => {
    e.stopPropagation();
    const stage = stageRef.current;
    if (!stage) return;

    stagePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }

    if (kind === 'overlay') onSelectOverlay(item.id);
    else if (kind === 'text') onSelectText(item.id);
    else if (kind === 'shape') onSelectShape?.(item.id);
    else if (kind === 'clip') onSelectClip?.(item.id);

    const rect = stage.getBoundingClientRect();
    const pts = Array.from(stagePointersRef.current.values());

    if (pts.length >= 2) {
      setStageScrubTime(null);
      const [p1, p2] = pts;
      const curTarget = activeGestureTargetRef.current;
      const tKind = curTarget ? curTarget.kind : kind;
      const tId = curTarget ? curTarget.id : item.id;
      const base = getTargetTransform(tKind, tId);
      activeGestureTargetRef.current = {
        kind: tKind,
        id: tId,
        mode: 'pinch',
        startX: (p1.x + p2.x) / 2,
        startY: (p1.y + p2.y) / 2,
        origX: base.x,
        origY: base.y,
        origScale: base.scale,
        origRot: base.rotation,
        centerX: rect.left + base.x * rect.width,
        centerY: rect.top + base.y * rect.height,
        startDist: Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
        startAngle: Math.atan2(p2.y - p1.y, p2.x - p1.x),
        startPlayTime: timeChannel.getTime(),
        moved: true,
      };
      return;
    }

    const centerX = rect.left + item.x * rect.width;
    const centerY = rect.top + item.y * rect.height;
    activeGestureTargetRef.current = {
      kind,
      id: item.id,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origX: item.x,
      origY: item.y,
      origScale: item.scale,
      origRot: item.rotation,
      centerX,
      centerY,
      startDist: Math.max(10, Math.hypot(e.clientX - centerX, e.clientY - centerY)),
      startAngle: Math.atan2(e.clientY - centerY, e.clientX - centerX),
      startPlayTime: timeChannel.getTime(),
      moved: false,
    };
  };

  const onStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!currentPlacement) return;
    const clip = currentPlacement.clip;
    const cx = clip.x ?? 0.5;
    const cy = clip.y ?? 0.5;
    const cs = clip.scale ?? 1;
    const cr = clip.rotation ?? 0;
    const isDefaultCentered =
      Math.abs(cx - 0.5) < 0.02 &&
      Math.abs(cy - 0.5) < 0.02 &&
      Math.abs(cs - 1) < 0.02 &&
      Math.abs(cr) < 1;

    startItemGesture(
      e,
      'clip',
      isDefaultCentered && onSeek ? 'scrub' : 'move',
      {
        id: clip.id,
        x: cx,
        y: cy,
        scale: cs,
        rotation: cr,
      },
    );
  };

  const onStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stagePointersRef.current.has(e.pointerId)) {
      stagePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    const d = activeGestureTargetRef.current;
    if (!d) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const pts = Array.from(stagePointersRef.current.values());

    if (d.mode === 'scrub' && pts.length === 1) {
      const dx = e.clientX - d.startX;
      if (Math.abs(dx) > 4) {
        d.moved = true;
      }
      if (!d.moved || !onSeek || totalDuration <= 0) return;
      const span = clamp(totalDuration * 0.45, 3, 12);
      const targetT = clamp(
        d.startPlayTime + (dx / Math.max(120, rect.width)) * span,
        0,
        totalDuration,
      );
      setStageScrubTime(targetT);
      onSeek(targetT);
      return;
    }

    let patch: { x?: number; y?: number; scale?: number; rotation?: number } = {};
    let guideX = false;
    let guideY = false;

    if (pts.length >= 2 || d.mode === 'pinch') {
      if (pts.length < 2) return;
      const [p1, p2] = pts;
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const dist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);

      let nx = clamp(d.origX + (midX - d.startX) / rect.width, 0.02, 0.98);
      let ny = clamp(d.origY + (midY - d.startY) / rect.height, 0.02, 0.98);
      if (Math.abs(nx - 0.5) < 0.015) {
        nx = 0.5;
        guideX = true;
      }
      if (Math.abs(ny - 0.5) < 0.015) {
        ny = 0.5;
        guideY = true;
      }

      let deg = Math.round(d.origRot + ((ang - d.startAngle) * 180) / Math.PI);
      for (const snapDeg of [-180, -90, 0, 90, 180]) {
        if (Math.abs(deg - snapDeg) <= 3) {
          deg = snapDeg;
          break;
        }
      }

      patch = {
        x: nx,
        y: ny,
        scale: clamp(Number((d.origScale * (dist / d.startDist)).toFixed(2)), 0.25, 4),
        rotation: deg,
      };
      d.moved = true;
    } else if (d.mode === 'move') {
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 3) {
        d.moved = true;
      }
      if (!d.moved) return;
      let nx = clamp(d.origX + (e.clientX - d.startX) / rect.width, 0.02, 0.98);
      let ny = clamp(d.origY + (e.clientY - d.startY) / rect.height, 0.02, 0.98);
      if (Math.abs(nx - 0.5) < 0.015) {
        nx = 0.5;
        guideX = true;
      }
      if (Math.abs(ny - 0.5) < 0.015) {
        ny = 0.5;
        guideY = true;
      }
      patch = { x: nx, y: ny };
    } else if (d.mode === 'resize') {
      const dist = Math.hypot(e.clientX - d.centerX, e.clientY - d.centerY);
      d.moved = true;
      patch = {
        scale: clamp(Number((d.origScale * (dist / d.startDist)).toFixed(2)), 0.2, 4),
      };
    } else if (d.mode === 'rotate') {
      const ang = Math.atan2(e.clientY - d.centerY, e.clientX - d.centerX);
      let deg = Math.round(d.origRot + ((ang - d.startAngle) * 180) / Math.PI);
      for (const snapDeg of [-180, -90, 0, 90, 180]) {
        if (Math.abs(deg - snapDeg) <= 3) {
          deg = snapDeg;
          break;
        }
      }
      d.moved = true;
      patch = { rotation: deg };
    }

    setSnapGuides((prev) =>
      prev.x === guideX && prev.y === guideY ? prev : { x: guideX, y: guideY },
    );
    applyTransformPatch(d.kind, d.id, patch, false);
  };

  const onStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    stagePointersRef.current.delete(e.pointerId);
    const d = activeGestureTargetRef.current;
    if (!d) return;

    if (stagePointersRef.current.size === 1) {
      // Transition smoothly from 2-finger pinch back to 1-finger move
      const remaining = Array.from(stagePointersRef.current.values())[0];
      const base = getTargetTransform(d.kind, d.id);
      activeGestureTargetRef.current = {
        ...d,
        mode: 'move',
        startX: remaining.x,
        startY: remaining.y,
        origX: base.x,
        origY: base.y,
        origScale: base.scale,
        origRot: base.rotation,
      };
      return;
    }

    if (stagePointersRef.current.size === 0) {
      if (d.moved && d.mode !== 'scrub') {
        applyTransformPatch(d.kind, d.id, {}, true);
      }
      activeGestureTargetRef.current = null;
      setStageScrubTime(null);
      setSnapGuides({ x: false, y: false });
    }
  };

  const ratioNum = getAspectRatioNumber(aspectRatio);
  const activeOverlays = overlays.filter(
    (o) => renderTime >= o.startTime && renderTime <= o.endTime,
  );
  const activeTexts = texts.filter(
    (t) => renderTime >= t.startTime && renderTime <= t.endTime,
  );
  const activeShapes = useMemo(
    () =>
      shapes.filter(
        (sh) => renderTime >= sh.startTime && renderTime <= sh.endTime,
      ),
    [renderTime, shapes],
  );
  const activeVideoEffects = useMemo(
    () =>
      videoEffects.filter(
        (e) => renderTime >= e.startTime && renderTime <= e.endTime,
      ),
    [renderTime, videoEffects],
  );
  const effectsStage = useMemo(
    () => evaluateActiveEffectsStage(activeVideoEffects, renderTime),
    [activeVideoEffects, renderTime],
  );

  let clipCssFilter = 'none';
  let clipTransform: string | undefined;
  let clipOpacity = 1;
  let vignetteStrength = 0;

  if (currentPlacement) {
    const { clip } = currentPlacement;
    const localT = renderTime - currentPlacement.timelineStart;
    clipCssFilter = buildCssFilter(clip.filters);
    if (clip.effect === 'blur') {
      clipCssFilter = clipCssFilter === 'none' ? 'blur(4px)' : `${clipCssFilter} blur(4px)`;
    }
    if (clip.effect === 'glitch' && Math.sin(localT * 36) > 0.6) {
      clipCssFilter =
        clipCssFilter === 'none'
          ? 'saturate(1.6) contrast(1.2)'
          : `${clipCssFilter} saturate(1.6) contrast(1.2)`;
    }
    clipCssFilter = combineCssFilters(clipCssFilter, effectsStage.cssFilter);

    let tx = effectsStage.txPct;
    const ty = effectsStage.tyPct;
    let scale = effectsStage.scaleMult;
    if (clip.transitionIn !== 'none' && localT < clip.transitionDuration) {
      const p = clamp(localT / Math.max(0.05, clip.transitionDuration), 0, 1);
      if (clip.transitionIn === 'fade') clipOpacity = p;
      else if (clip.transitionIn === 'slide') tx += (1 - p) * 24;
      else if (clip.transitionIn === 'zoom') scale *= 0.8 + 0.2 * p;
    }

    const kf = evaluateKeyframes(clip.keyframes, localT, {
      x: clip.x ?? 0.5,
      y: clip.y ?? 0.5,
      scale: clip.scale ?? 1,
      rotation: clip.rotation ?? 0,
      opacity: 1,
    });
    clipOpacity *= kf.opacity * effectsStage.opacityMult;
    if (clip.effect === 'zoomPulse') {
      scale *= 1 + Math.sin(localT * 4) * 0.045;
    }

    const mirrorX =
      (clip.effect === 'mirror' ? -1 : 1) *
      (clip.flipX ? -1 : 1) *
      (effectsStage.flipX ? -1 : 1);
    const scaleYFlip = clip.flipY ? -1 : 1;
    const offX = (kf.x - 0.5) * 100 + tx;
    const offY = (kf.y - 0.5) * 100 + ty;
    const finalRot = kf.rotation + effectsStage.rotateDeg;
    if (
      offX !== 0 ||
      offY !== 0 ||
      finalRot !== 0 ||
      scale * kf.scale * mirrorX !== 1 ||
      scale * kf.scale * scaleYFlip !== 1
    ) {
      clipTransform = `translate(${offX}%, ${offY}%) rotate(${finalRot}deg) scale(${scale * kf.scale * mirrorX}, ${scale * kf.scale * scaleYFlip})`;
    }
    vignetteStrength = clip.filters.vignette;
  }

  const clipCropPath = currentPlacement
    ? (() => {
        const localT = renderTime - currentPlacement.timelineStart;
        let transitionWipeRightPct = 0;
        if (
          currentPlacement.clip.transitionIn === 'wipe' &&
          localT < currentPlacement.clip.transitionDuration
        ) {
          const p = clamp(
            localT / Math.max(0.05, currentPlacement.clip.transitionDuration),
            0,
            1,
          );
          transitionWipeRightPct = Math.round((1 - p) * 100);
        }
        const ct = Math.round((currentPlacement.clip.cropTop ?? 0) * 100);
        const cr = Math.max(
          Math.round((currentPlacement.clip.cropRight ?? 0) * 100),
          Math.round(effectsStage.wipeInsetRightPct),
          transitionWipeRightPct,
        );
        const cb = Math.round((currentPlacement.clip.cropBottom ?? 0) * 100);
        const cl = Math.round((currentPlacement.clip.cropLeft ?? 0) * 100);
        return ct > 0 || cr > 0 || cb > 0 || cl > 0
          ? `inset(${ct}% ${cr}% ${cb}% ${cl}%)`
          : undefined;
      })()
    : undefined;

  // Real-time Canvas 2D renderer for all 100 video effects (optical + atmospheric + particles)
  useEffect(() => {
    const canvas = effectsCanvasRef.current;
    if (!canvas) return;
    const cw = clamp(Math.round(stageWidth), 200, 640);
    const ch = Math.max(120, Math.round(cw / Math.max(0.25, ratioNum)));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, cw, ch);

    if (activeVideoEffects.length === 0) return;

    if (effectsStage.opticalEffects.length > 0 && currentPlacement) {
      try {
        if (!effectsScratchRef.current) {
          const sc = document.createElement('canvas');
          const sctx = sc.getContext('2d');
          if (sctx) effectsScratchRef.current = { canvas: sc, ctx: sctx };
        }
        if (!effectsWorkScratchRef.current) {
          const wc = document.createElement('canvas');
          const wctx = wc.getContext('2d');
          if (wctx) effectsWorkScratchRef.current = { canvas: wc, ctx: wctx };
        }
        const scratch = effectsScratchRef.current;
        if (scratch) {
          scratch.canvas.width = cw;
          scratch.canvas.height = ch;
          const sctx = scratch.ctx;
          sctx.fillStyle =
            background.mode === 'color' ? background.color : '#050709';
          sctx.fillRect(0, 0, cw, ch);

          let drawable: HTMLVideoElement | HTMLImageElement | null = null;
          let dw = currentPlacement.source.width || cw;
          let dh = currentPlacement.source.height || ch;
          if (currentPlacement.source.kind === 'video') {
            const vid = getActiveVideoEl();
            if (vid && vid.readyState >= 2) {
              drawable = vid;
              dw = vid.videoWidth || dw;
              dh = vid.videoHeight || dh;
            }
          } else if (stageImageRef.current && stageImageRef.current.complete) {
            drawable = stageImageRef.current;
            dw = stageImageRef.current.naturalWidth || dw;
            dh = stageImageRef.current.naturalHeight || dh;
          }

          if (drawable) {
            const fit = Math.min(cw / Math.max(1, dw), ch / Math.max(1, dh));
            const drawW = dw * fit;
            const drawH = dh * fit;
            sctx.save();
            if (clipCssFilter !== 'none' && 'filter' in sctx) {
              sctx.filter = clipCssFilter;
            }
            sctx.drawImage(
              drawable,
              (cw - drawW) / 2,
              (ch - drawH) / 2,
              drawW,
              drawH,
            );
            sctx.restore();

            ctx.drawImage(scratch.canvas, 0, 0, cw, ch);
            applyOpticalVideoEffectsToCanvas(
              ctx,
              scratch.canvas,
              cw,
              ch,
              activeVideoEffects,
              renderTime,
              effectsWorkScratchRef.current || undefined,
            );
          }
        }
      } catch {
        // Never allow optical canvas read failure to break playback
      }
    }

    renderVideoEffectsOverlayCanvas(
      ctx,
      cw,
      ch,
      activeVideoEffects,
      renderTime,
      cw / 1080,
    );
  }, [
    activeVideoEffects,
    background.color,
    background.mode,
    clipCssFilter,
    currentPlacement,
    effectsStage.opticalEffects.length,
    getActiveVideoEl,
    ratioNum,
    renderTime,
    stageWidth,
  ]);

  // Real-time Canvas 2D renderer for 100 Shape Effects & Shape Mask Images
  useEffect(() => {
    const canvas = shapesCanvasRef.current;
    if (!canvas) return;
    const cw = clamp(Math.round(stageWidth), 200, 720);
    const ch = Math.max(120, Math.round(cw / Math.max(0.25, ratioNum)));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, cw, ch);

    if (activeShapes.length === 0) return;

    for (const sh of activeShapes) {
      try {
        const resolvedUrl =
          (sh.shapeMaskSourceId ? sources[sh.shapeMaskSourceId]?.url : undefined) ||
          sh.shapeMaskUrl;
        let readyMask: HTMLImageElement | null = null;
        if (resolvedUrl) {
          let cached = shapeMaskImgsRef.current.get(resolvedUrl);
          if (!cached) {
            cached = new Image();
            cached.onload = () => setMaskLoadTick((n) => n + 1);
            cached.src = resolvedUrl;
            shapeMaskImgsRef.current.set(resolvedUrl, cached);
          }
          if (cached.complete && cached.naturalWidth > 0) {
            readyMask = cached;
          }
        }
        drawShapeItemToCanvas(ctx, sh, {
          width: cw,
          height: ch,
          scaleFactor: cw / 1080,
          t: renderTime,
          maskImage: readyMask,
        });
      } catch {
        // Never allow shape canvas errors to crash playback
      }
    }
  }, [activeShapes, maskLoadTick, ratioNum, renderTime, sources, stageWidth]);

  const blurPosterUrl =
    currentPlacement?.source.kind === 'image'
      ? currentPlacement.source.url
      : currentPlacement?.source.thumbnailUrl || '';

  return (
    <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-3 pt-1.5 pb-1">
      <div className="relative flex-1 min-h-0 w-full flex items-center justify-center">
        <div
          ref={stageRef}
          onPointerDown={onStagePointerDown}
          onPointerMove={onStagePointerMove}
          onPointerUp={onStagePointerUp}
          onPointerCancel={onStagePointerUp}
          style={{
            aspectRatio: `${ratioNum}`,
            backgroundColor:
              background.mode === 'color' ? background.color : '#050709',
          }}
          className="relative max-h-full max-w-full h-full rounded-xl overflow-hidden border border-[#1E2A38] shadow-2xl select-none touch-none"
        >
          {background.mode === 'blur' && blurPosterUrl && (
            <img
              src={blurPosterUrl}
              alt=""
              className="absolute inset-0 w-full h-full object-cover blur-2xl brightness-50 scale-110 pointer-events-none"
            />
          )}

          {currentPlacement ? (
            <div
              style={{
                filter: clipCssFilter === 'none' ? undefined : clipCssFilter,
                transform: clipTransform,
                clipPath: clipCropPath,
                opacity: clipOpacity === 1 ? undefined : clipOpacity,
              }}
              className="absolute inset-0 flex items-center justify-center pointer-events-none"
            >
              <video
                ref={videoARef}
                playsInline
                onLoadedMetadata={() => {
                  const target = pendingSeekRef.current.A;
                  if (target !== null && videoARef.current) {
                    pendingSeekRef.current.A = null;
                    try {
                      videoARef.current.currentTime = target;
                    } catch {
                      // ignore
                    }
                  }
                }}
                onCanPlay={() => {
                  if (
                    isPlayingRef.current &&
                    activeSlotRef.current === 'A' &&
                    videoARef.current?.paused &&
                    !playPendingRef.current
                  ) {
                    playPendingRef.current = true;
                    videoARef.current
                      .play()
                      .catch(() => {})
                      .finally(() => {
                        playPendingRef.current = false;
                      });
                  }
                }}
                className={`absolute inset-0 w-full h-full object-contain ${
                  currentPlacement.source.kind === 'video' && activeSlot === 'A'
                    ? 'opacity-100'
                    : 'opacity-0 pointer-events-none'
                }`}
              />
              <video
                ref={videoBRef}
                playsInline
                onLoadedMetadata={() => {
                  const target = pendingSeekRef.current.B;
                  if (target !== null && videoBRef.current) {
                    pendingSeekRef.current.B = null;
                    try {
                      videoBRef.current.currentTime = target;
                    } catch {
                      // ignore
                    }
                  }
                }}
                onCanPlay={() => {
                  if (
                    isPlayingRef.current &&
                    activeSlotRef.current === 'B' &&
                    videoBRef.current?.paused &&
                    !playPendingRef.current
                  ) {
                    playPendingRef.current = true;
                    videoBRef.current
                      .play()
                      .catch(() => {})
                      .finally(() => {
                        playPendingRef.current = false;
                      });
                  }
                }}
                className={`absolute inset-0 w-full h-full object-contain ${
                  currentPlacement.source.kind === 'video' && activeSlot === 'B'
                    ? 'opacity-100'
                    : 'opacity-0 pointer-events-none'
                }`}
              />
              {currentPlacement.source.kind === 'image' && (
                <img
                  ref={stageImageRef}
                  src={currentPlacement.source.url}
                  alt={currentPlacement.source.name}
                  className="w-full h-full object-contain"
                />
              )}
            </div>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center">
              <button
                type="button"
                onClick={onImportMedia}
                className="min-h-[46px] px-5 rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs sm:text-sm font-semibold flex items-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>{t('នាំចូលវីដេអូ ឬរូបភាព', 'Import Video or Image')}</span>
              </button>
              <p className="text-[11px] text-[#94A3B8]">
                {t(
                  'ចុច ឬអូសទម្លាក់ឯកសារ MP4, MOV, WebM, រូបភាព',
                  'Click or drag & drop MP4, MOV, WebM, or images',
                )}
              </p>
            </div>
          )}

          {vignetteStrength > 0 && (
            <div
              style={{
                background: `radial-gradient(circle, transparent 42%, rgba(0,0,0,${(vignetteStrength / 100) * 0.78}) 100%)`,
              }}
              className="absolute inset-0 pointer-events-none"
            />
          )}

          <canvas
            ref={effectsCanvasRef}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />

          {activeOverlays.map((ov) => {
            const localT = Math.max(0, renderTime - ov.startTime);
            const kf = evaluateKeyframes(ov.keyframes, localT, {
              x: ov.x,
              y: ov.y,
              scale: ov.scale,
              rotation: ov.rotation,
              opacity: ov.opacity,
            });
            const previewScale = clamp(stageWidth / 1080, 0.25, 1.4);
            const anim = evaluateStickerAnimation(ov, localT, previewScale);
            const stickerFilter = buildStickerDomFilter(
              ov,
              previewScale,
              anim.brightnessBoost,
            );
            const isSel = selectedKind === 'overlay' && selectedOverlayId === ov.id;
            const src = ov.sourceId ? sources[ov.sourceId] : null;
            const stickerDim = Math.round(240 * previewScale);

            return (
              <div
                key={ov.id}
                onPointerDown={(e) => startItemGesture(e, 'overlay', 'move', ov)}
                style={{
                  left: `${kf.x * 100}%`,
                  top: `${kf.y * 100}%`,
                  opacity: clamp(kf.opacity * anim.opacity, 0, 1),
                  mixBlendMode:
                    ov.blendMode === 'normal' ? 'normal' : ov.blendMode,
                  transform: `translate(calc(-50% + ${anim.offsetX}px), calc(-50% + ${anim.offsetY}px)) rotate(${kf.rotation + anim.rotationOffset}deg) scale(${kf.scale * anim.scale * (ov.flipX ? -1 : 1)}, ${kf.scale * anim.scale})`,
                  ...(ov.kind === 'sticker'
                    ? { width: stickerDim, height: stickerDim }
                    : {}),
                }}
                className={`absolute ${
                  ov.kind === 'sticker' ? '' : 'w-[42%] aspect-square'
                } flex items-center justify-center touch-none cursor-grab active:cursor-grabbing ${
                  isSel ? 'ring-2 ring-[#2DD4BF] rounded-lg' : ''
                }`}
              >
                {ov.kind === 'sticker' ? (
                  <div
                    style={{
                      width: stickerDim,
                      height: stickerDim,
                      filter: stickerFilter,
                    }}
                    className="flex items-center justify-center pointer-events-none"
                  >
                    <StickerSvg
                      stickerId={ov.stickerId || 'star'}
                      customUrl={ov.customStickerUrl}
                      className="w-full h-full pointer-events-none"
                    />
                  </div>
                ) : src?.kind === 'image' ? (
                  <img
                    src={src.url}
                    alt={ov.label}
                    style={{ filter: stickerFilter }}
                    className="w-full h-full object-contain pointer-events-none"
                  />
                ) : src?.kind === 'video' ? (
                  ov.chromaKey.enabled ? (
                    <ChromaVideoOverlay
                      overlay={ov}
                      srcUrl={src.url}
                      playTime={renderTime}
                      isPlaying={isPlaying}
                    />
                  ) : (
                    <video
                      ref={(el) => {
                        if (el) overlayVideoElsRef.current.set(ov.id, el);
                        else overlayVideoElsRef.current.delete(ov.id);
                      }}
                      src={src.url}
                      muted
                      playsInline
                      preload="auto"
                      className="w-full h-full object-contain pointer-events-none"
                    />
                  )
                ) : null}

                {isSel && (
                  <>
                    <button
                      type="button"
                      aria-label="បង្វិល"
                      onPointerDown={(e) =>
                        startItemGesture(e, 'overlay', 'rotate', ov)
                      }
                      className="absolute -top-7 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-[#14B8A6] text-[#042F2E] flex items-center justify-center cursor-grab touch-none"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="ប្ដូរទំហំ"
                      onPointerDown={(e) =>
                        startItemGesture(e, 'overlay', 'resize', ov)
                      }
                      className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-white border-2 border-[#0A0D11] cursor-nwse-resize touch-none"
                    />
                  </>
                )}
              </div>
            );
          })}

          <canvas
            ref={shapesCanvasRef}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />

          {activeShapes.map((sh) => {
            const previewScale = clamp(stageWidth / 1080, 0.25, 1.4);
            const localT = Math.max(0, renderTime - sh.startTime);
            const totalDur = Math.max(0.2, sh.endTime - sh.startTime);
            const anim = evaluateShapeAnimation(sh, localT, totalDur, previewScale);
            const boxDim = Math.round(260 * previewScale);
            const isSel = selectedKind === 'shape' && selectedShapeId === sh.id;
            return (
              <div
                key={sh.id}
                onPointerDown={(e) => startItemGesture(e, 'shape', 'move', sh)}
                style={{
                  left: `${sh.x * 100}%`,
                  top: `${sh.y * 100}%`,
                  width: boxDim,
                  height: boxDim,
                  transform: `translate(calc(-50% + ${anim.offsetX}px), calc(-50% + ${anim.offsetY}px)) rotate(${sh.rotation + anim.rotationOffset}deg) scale(${sh.scale * anim.scaleMult})`,
                }}
                className={`absolute touch-none cursor-grab active:cursor-grabbing ${
                  isSel ? 'ring-2 ring-[#2DD4BF] rounded-lg' : ''
                }`}
              >
                {isSel && (
                  <>
                    <button
                      type="button"
                      aria-label="បង្វិល"
                      onPointerDown={(e) =>
                        startItemGesture(e, 'shape', 'rotate', sh)
                      }
                      className="absolute -top-7 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-[#14B8A6] text-[#042F2E] flex items-center justify-center cursor-grab touch-none"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="ប្ដូរទំហំ"
                      onPointerDown={(e) =>
                        startItemGesture(e, 'shape', 'resize', sh)
                      }
                      className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-white border-2 border-[#0A0D11] cursor-nwse-resize touch-none"
                    />
                  </>
                )}
              </div>
            );
          })}

          {activeTexts.map((tx) => {
            const localT = Math.max(0, renderTime - tx.startTime);
            const kf = evaluateKeyframes(tx.keyframes, localT, {
              x: tx.x,
              y: tx.y,
              scale: tx.scale,
              rotation: tx.rotation,
              opacity: 1,
            });

            const previewScale = clamp(stageWidth / 1080, 0.25, 1.4);
            const anim = evaluateTextAnimation(tx, localT, previewScale);
            const { wrapperStyle, fillStyle, karaokeFillStyle } =
              buildKhmerTextDomStyle(tx, previewScale);
            const isSel = selectedKind === 'text' && selectedTextId === tx.id;
            const karaokePct =
              anim.karaokeRatio !== null
                ? clamp(Math.round(anim.karaokeRatio * 100), 0, 100)
                : null;
            const activeRange = anim.activeWordCharRange;

            return (
              <div
                key={tx.id}
                onPointerDown={(e) => startItemGesture(e, 'text', 'move', tx)}
                style={{
                  left: `${kf.x * 100}%`,
                  top: `${kf.y * 100}%`,
                  opacity: clamp(kf.opacity * anim.opacity, 0, 1),
                  ...wrapperStyle,
                  transform: `translate(calc(-50% + ${anim.offsetX}px), calc(-50% + ${anim.offsetY}px)) rotate(${kf.rotation + anim.rotationOffset}deg) scale(${kf.scale * anim.scale})`,
                }}
                className={`absolute whitespace-pre-wrap touch-none cursor-grab active:cursor-grabbing ${
                  isSel ? 'ring-2 ring-[#2DD4BF]' : ''
                }`}
              >
                <div className="relative">
                  {activeRange ? (
                    <span style={fillStyle} className="block whitespace-pre-wrap">
                      <span>{anim.displayText.slice(0, activeRange[0])}</span>
                      <span
                        style={{
                          color: tx.karaokeColor || '#FACC15',
                          WebkitTextFillColor: tx.karaokeColor || '#FACC15',
                        }}
                      >
                        {anim.displayText.slice(activeRange[0], activeRange[1])}
                      </span>
                      <span>{anim.displayText.slice(activeRange[1])}</span>
                    </span>
                  ) : (
                    <span style={fillStyle} className="block whitespace-pre-wrap">
                      {anim.displayText}
                    </span>
                  )}
                  {karaokePct !== null && (
                    <span
                      aria-hidden="true"
                      style={{
                        ...karaokeFillStyle,
                        clipPath: `inset(0 ${100 - karaokePct}% 0 0)`,
                      }}
                      className="block whitespace-pre-wrap absolute inset-0 pointer-events-none"
                    >
                      {anim.displayText}
                    </span>
                  )}
                </div>
                {isSel && (
                  <>
                    <button
                      type="button"
                      aria-label={t('បង្វិល', 'Rotate')}
                      onPointerDown={(e) =>
                        startItemGesture(e, 'text', 'rotate', tx)
                      }
                      className="absolute -top-7 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-[#14B8A6] text-[#042F2E] flex items-center justify-center cursor-grab touch-none"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={t('ប្ដូរទំហំ', 'Resize')}
                      onPointerDown={(e) =>
                        startItemGesture(e, 'text', 'resize', tx)
                      }
                      className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-white border-2 border-[#0A0D11] cursor-nwse-resize touch-none"
                    />
                  </>
                )}
              </div>
            );
          })}

          {liveCaptionDraft && (
            <div
              style={{ fontFamily: '"Noto Sans Khmer", sans-serif' }}
              className="absolute bottom-[14%] left-1/2 -translate-x-1/2 z-30 max-w-[86%] px-3 py-1.5 rounded-xl bg-black/80 border border-[#14B8A6]/70 text-[#5EEAD4] text-sm font-semibold text-center whitespace-pre-wrap pointer-events-none shadow-lg"
            >
              {liveCaptionDraft}
            </div>
          )}

          {snapGuides.x && (
            <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[1px] bg-[#2DD4BF]/80 pointer-events-none" />
          )}
          {snapGuides.y && (
            <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[1px] bg-[#2DD4BF]/80 pointer-events-none" />
          )}

          {stageScrubTime !== null && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full bg-black/75 border border-white/15 text-white font-mono-tabular text-xs font-semibold flex items-center gap-1.5 pointer-events-none backdrop-blur-sm">
              <span className="text-[#5EEAD4]">◀</span>
              <span>{formatTime(stageScrubTime)}</span>
              <span className="text-white/40">/</span>
              <span className="text-white/70">{formatTime(totalDuration)}</span>
              <span className="text-[#5EEAD4]">▶</span>
            </div>
          )}
        </div>
      </div>

      <div className="w-full max-w-md flex items-center justify-between gap-3 pt-1.5 pb-1 px-1">
        <div className="font-mono-tabular text-xs text-[#CBD5E1]">
          <span ref={timeTextRef} className="text-white font-semibold">
            {formatTime(renderTime)}
          </span>
          <span className="text-[#475569] mx-1">/</span>
          <span className="text-[#94A3B8]">{formatTime(totalDuration)}</span>
        </div>

        <button
          type="button"
          onClick={onTogglePlay}
          disabled={totalDuration <= 0}
          aria-label={isPlaying ? 'ផ្អាក' : 'ចាក់'}
          className="min-w-[44px] min-h-[40px] px-4 rounded-full bg-[#131C26] hover:bg-[#1B2736] border border-[#243242] text-white flex items-center justify-center disabled:opacity-40 cursor-pointer"
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-white" />
          ) : (
            <Play className="w-4 h-4 fill-white ml-0.5" />
          )}
        </button>

        <span className="font-mono-tabular text-[11px] text-[#94A3B8]">
          {aspectRatio}
        </span>
      </div>
    </div>
  );
};
