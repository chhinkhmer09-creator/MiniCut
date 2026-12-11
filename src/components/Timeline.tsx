import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Captions,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Film,
  GripVertical,
  Layers,
  Maximize2,
  Mic,
  Music,
  Redo2,
  Scissors,
  Shapes,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AudioClip,
  ClipPlacement,
  MediaSource,
  OverlayItem,
  ShapeItem,
  TextOverlay,
  VideoEffectItem,
} from '../types/editor';
import {
  clamp,
  formatPreciseTime,
  formatTime,
  TimeChannel,
} from '../utils/time';
import {
  computeAudioTrimUpdate,
  computeMainClipTrimUpdate,
  computeSpanDragUpdate,
  MAX_IMAGE_CLIP_DURATION,
} from '../utils/timelineTrim';
import { useLocale } from '../utils/i18n';
import { resolveSmartSplitTarget } from '../utils/smartSplit';

function assignLanes<T extends { startTime: number; endTime: number }>(
  items: T[],
): { lanes: number[]; laneCount: number } {
  const laneEnds: number[] = [];
  const indexed = items.map((item, idx) => ({ item, idx }));
  indexed.sort((a, b) => a.item.startTime - b.item.startTime);
  const lanes = new Array<number>(items.length).fill(0);
  for (const { item, idx } of indexed) {
    let assigned = -1;
    for (let l = 0; l < laneEnds.length; l++) {
      if (item.startTime >= laneEnds[l] - 0.02) {
        assigned = l;
        laneEnds[l] = item.endTime;
        break;
      }
    }
    if (assigned === -1) {
      assigned = laneEnds.length;
      laneEnds.push(item.endTime);
    }
    lanes[idx] = assigned;
  }
  return { lanes, laneCount: Math.max(1, laneEnds.length) };
}

function isSubtitleText(tx: TextOverlay): boolean {
  return (
    tx.id.startsWith('sub_') ||
    tx.id.startsWith('srt_') ||
    Boolean(tx.subtitleStyleId)
  );
}

function isVoiceAudioClip(ac: AudioClip): boolean {
  return (
    /voice|narration|mic|សំឡេងបញ្ចូល|បញ្ចូលសំឡេង/i.test(ac.name) ||
    ac.id.startsWith('voice_')
  );
}

interface TimelineProps {
  compact?: boolean;
  onToggleCompact?: () => void;
  placements: ClipPlacement[];
  overlays: OverlayItem[];
  texts: TextOverlay[];
  audioClips: AudioClip[];
  videoEffects?: VideoEffectItem[];
  shapes?: ShapeItem[];
  sources: Record<string, MediaSource>;
  totalDuration: number;
  timeChannel: TimeChannel;
  selectedKind: 'clip' | 'overlay' | 'text' | 'audio' | 'effect' | 'shape';
  selectedClipId: string | null;
  selectedOverlayId: string | null;
  selectedTextId: string | null;
  selectedAudioId: string | null;
  selectedEffectId?: string | null;
  selectedShapeId?: string | null;
  canUndo?: boolean;
  canRedo?: boolean;
  canDelete?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onDeleteSelected?: () => void;
  onSeek: (t: number) => void;
  onSplit?: () => void;
  onSelectClip: (id: string) => void;
  onSelectOverlay: (id: string) => void;
  onSelectText: (id: string) => void;
  onSelectAudio: (id: string) => void;
  onSelectEffect?: (id: string) => void;
  onSelectShape?: (id: string) => void;
  onTrimClip: (
    clipId: string,
    trimStart: number,
    trimEnd: number,
    commit: boolean,
  ) => void;
  onReorderClips: (fromIndex: number, toIndex: number) => void;
  onUpdateOverlay: (
    id: string,
    patch: Partial<OverlayItem>,
    commit: boolean,
  ) => void;
  onUpdateText: (
    id: string,
    patch: Partial<TextOverlay>,
    commit: boolean,
  ) => void;
  onUpdateAudioClip: (
    id: string,
    patch: Partial<AudioClip>,
    commit: boolean,
  ) => void;
  onUpdateEffect?: (
    id: string,
    patch: Partial<VideoEffectItem>,
    commit: boolean,
  ) => void;
  onUpdateShape?: (
    id: string,
    patch: Partial<ShapeItem>,
    commit: boolean,
  ) => void;
}

const CenterCutLine: React.FC<{
  timeChannel: TimeChannel;
  centerX: number;
}> = ({ timeChannel, centerX }) => {
  const pillRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const update = (t: number) => {
      if (pillRef.current) {
        pillRef.current.textContent = formatTime(t);
      }
    };
    update(timeChannel.getTime());
    return timeChannel.subscribe(update);
  }, [timeChannel]);

  return (
    <div
      style={{ left: `${centerX}px` }}
      className="absolute top-0 bottom-0 z-30 pointer-events-none -translate-x-1/2 flex flex-col items-center"
    >
      <div
        ref={pillRef}
        className="px-1.5 py-0.5 rounded bg-white text-[#0A0D11] font-mono-tabular text-[10px] font-bold leading-none shadow-md whitespace-nowrap pointer-events-none"
      >
        {formatTime(timeChannel.getTime())}
      </div>
      <div className="w-[2px] flex-1 bg-white shadow-[0_0_8px_rgba(255,255,255,0.85)] pointer-events-none" />
    </div>
  );
};

export const Timeline: React.FC<TimelineProps> = ({
  compact = false,
  onToggleCompact,
  placements,
  overlays,
  texts,
  audioClips,
  videoEffects = [],
  shapes = [],
  sources,
  totalDuration,
  timeChannel,
  selectedKind,
  selectedClipId,
  selectedOverlayId,
  selectedTextId,
  selectedAudioId,
  selectedEffectId = null,
  selectedShapeId = null,
  canUndo = false,
  canRedo = false,
  canDelete = false,
  onUndo,
  onRedo,
  onDeleteSelected,
  onSeek,
  onSplit,
  onSelectClip,
  onSelectOverlay,
  onSelectText,
  onSelectAudio,
  onSelectEffect,
  onSelectShape,
  onTrimClip,
  onReorderClips,
  onUpdateOverlay,
  onUpdateText,
  onUpdateAudioClip,
  onUpdateEffect,
  onUpdateShape,
}) => {
  const { t } = useLocale();
  const [pxPerSec, setPxPerSec] = useState(56);
  const [dragBadge, setDragBadge] = useState<string | null>(null);
  const [viewportW, setViewportW] = useState(360);
  const [mainClipVisualDrag, setMainClipVisualDrag] = useState<{
    clipId: string;
    offsetPx: number;
  } | null>(null);
  const [splitHint, setSplitHint] = useState<{
    ready: boolean;
    labelKm: string;
    labelEn: string;
  }>({ ready: false, labelKm: '', labelEn: '' });

  const hasAnyTimelineItems =
    placements.length > 0 ||
    audioClips.length > 0 ||
    overlays.length > 0 ||
    texts.length > 0 ||
    videoEffects.length > 0 ||
    shapes.length > 0;

  useEffect(() => {
    const computeHint = (curTime: number) => {
      const target = resolveSmartSplitTarget({
        snapshot: {
          projectName: '',
          aspectRatio: '16:9',
          background: { mode: 'blur', color: '#050709' },
          clips: placements.map((p) => p.clip),
          overlays,
          texts,
          audioClips,
          videoEffects,
          shapes,
          originalAudioVolume: 1,
          originalAudioMuted: false,
        },
        placements,
        playheadTime: curTime,
        selection: {
          kind: selectedKind,
          clipId: selectedClipId,
          overlayId: selectedOverlayId,
          textId: selectedTextId,
          audioId: selectedAudioId,
          effectId: selectedEffectId,
          shapeId: selectedShapeId,
        },
        sources,
      });
      const nextReady = Boolean(target);
      const nextKm = target?.labelKm || '';
      const nextEn = target?.labelEn || '';
      setSplitHint((prev) =>
        prev.ready === nextReady &&
        prev.labelKm === nextKm &&
        prev.labelEn === nextEn
          ? prev
          : { ready: nextReady, labelKm: nextKm, labelEn: nextEn },
      );
    };

    computeHint(timeChannel.getTime());
    return timeChannel.subscribe(computeHint);
  }, [
    audioClips,
    overlays,
    placements,
    selectedAudioId,
    selectedClipId,
    selectedEffectId,
    selectedKind,
    selectedOverlayId,
    selectedShapeId,
    selectedTextId,
    shapes,
    sources,
    texts,
    timeChannel,
    videoEffects,
  ]);

  const textItems = texts.filter((tx) => !isSubtitleText(tx));
  const subtitleItems = texts.filter((tx) => isSubtitleText(tx));
  const musicAudioItems = audioClips.filter((ac) => !isVoiceAudioClip(ac));
  const voiceAudioItems = audioClips.filter((ac) => isVoiceAudioClip(ac));

  const overlayLanes = assignLanes(overlays);
  const effectLanes = assignLanes(videoEffects);
  const shapeLanes = assignLanes(shapes);
  const textLanes = assignLanes(textItems);
  const subtitleLanes = assignLanes(subtitleItems);
  const musicAudioLanes = assignLanes(
    musicAudioItems.map((ac) => ({
      startTime: ac.startTime,
      endTime: ac.startTime + Math.max(0.2, ac.trimEnd - ac.trimStart),
    })),
  );
  const voiceAudioLanes = assignLanes(
    voiceAudioItems.map((ac) => ({
      startTime: ac.startTime,
      endTime: ac.startTime + Math.max(0.2, ac.trimEnd - ac.trimStart),
    })),
  );
  const SUB_LANE_H = 34;

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastProgrammaticScrollAtRef = useRef(0);
  const lastScrollLeftRef = useRef(0);
  const userInteractingRef = useRef(false);
  const userInteractTimerRef = useRef<number | null>(null);
  const mousePanRef = useRef<{
    startX: number;
    startY: number;
    startScrollLeft: number;
    startScrollTop: number;
    moved: boolean;
  } | null>(null);
  const touchGestureRef = useRef<{
    startX: number;
    startY: number;
  } | null>(null);
  const blockNextClickRef = useRef(false);

  const pinchRef = useRef<{
    startDist: number;
    startPxPerSec: number;
  } | null>(null);

  const trimDragRef = useRef<{
    clipId: string;
    edge: 'left' | 'right';
    startX: number;
    origStart: number;
    origEnd: number;
    timelineStart: number;
    maxDur: number;
    speed: number;
    isImage: boolean;
    lastStart: number;
    lastEnd: number;
    moved: boolean;
  } | null>(null);

  const mainClipDragRef = useRef<{
    clipId: string;
    currentIdx: number;
    startX: number;
    startY: number;
    startScrollTop: number;
    mode: 'pending' | 'move' | 'scrollY';
  } | null>(null);

  const spanDragRef = useRef<{
    kind: 'overlay' | 'text' | 'audio' | 'effect' | 'shape';
    id: string;
    mode: 'pending' | 'move' | 'scrollY' | 'left' | 'right';
    startX: number;
    startY: number;
    startScrollTop: number;
    moved: boolean;
    origStart: number;
    origEnd: number;
    origTrimStart?: number;
    origTrimEnd?: number;
    maxDur?: number;
  } | null>(null);

  const reorderDragRef = useRef<{
    idx: number;
    startX: number;
    currentIdx: number;
  } | null>(null);

  const markUserScroll = (keepMs = 350) => {
    userInteractingRef.current = true;
    lastProgrammaticScrollAtRef.current = 0;
    if (userInteractTimerRef.current) window.clearTimeout(userInteractTimerRef.current);
    userInteractTimerRef.current = window.setTimeout(() => {
      userInteractingRef.current = false;
    }, keepMs);
  };

  const scrollVerticalByPointer = (startScrollTop: number, dy: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
    el.scrollTop = clamp(startScrollTop - dy, 0, maxTop);
  };

  const centerX = Math.max(120, Math.floor(viewportW / 2));
  const contentSpanSec = Math.max(1, totalDuration);
  const innerWidthPx = Math.max(
    viewportW,
    centerX * 2 + contentSpanSec * pxPerSec,
  );
  const RULER_STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  const minZoomStep =
    pxPerSec >= 110 ? 0.5 : pxPerSec >= 56 ? 1 : pxPerSec >= 24 ? 2 : pxPerSec >= 10 ? 5 : 15;
  const desiredStepSec = Math.max(minZoomStep, (totalDuration + 2) / 180);
  const stepSec =
    RULER_STEPS.find((s) => s >= desiredStepSec) ??
    Math.ceil(desiredStepSec / 600) * 600;

  const ticks: number[] = [];
  for (let s = 0; s <= Math.ceil(totalDuration + 2); s += stepSec) {
    ticks.push(Number(s.toFixed(2)));
  }

  // Measure scroll viewport width so white cut line stays dead center
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const updateWidth = () => {
      if (el.clientWidth > 0) {
        setViewportW(el.clientWidth);
      }
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  const syncScrollToTime = (t: number) => {
    const el = scrollRef.current;
    if (
      !el ||
      trimDragRef.current ||
      spanDragRef.current ||
      mainClipDragRef.current?.mode === 'move'
    ) {
      return;
    }
    const targetLeft = clamp(t, 0, Math.max(0, totalDuration)) * pxPerSec;
    if (Math.abs(el.scrollLeft - targetLeft) < 0.75) return;
    lastProgrammaticScrollAtRef.current = performance.now();
    lastScrollLeftRef.current = targetLeft;
    el.scrollLeft = targetLeft;
  };

  // Keep centered cut line anchored when zooming or duration changes
  useLayoutEffect(() => {
    syncScrollToTime(timeChannel.getTime());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pxPerSec, viewportW, totalDuration]);

  // Follow playback & external seeks (Preview swipe / frame step / Split)
  useEffect(() => {
    syncScrollToTime(timeChannel.getTime());
    return timeChannel.subscribe((t) => {
      const el = scrollRef.current;
      if (
        !el ||
        userInteractingRef.current ||
        trimDragRef.current ||
        spanDragRef.current ||
        mainClipDragRef.current?.mode === 'move'
      ) {
        return;
      }
      const targetLeft = clamp(t, 0, Math.max(0, totalDuration)) * pxPerSec;
      if (Math.abs(el.scrollLeft - targetLeft) > 1.5) {
        syncScrollToTime(t);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pxPerSec, timeChannel, totalDuration]);

  const handleContainerScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const horizDelta = Math.abs(el.scrollLeft - lastScrollLeftRef.current);
    lastScrollLeftRef.current = el.scrollLeft;

    // Pure vertical scroll (scrollTop change only) must not trigger seek or pause playback
    if (horizDelta < 0.75) {
      return;
    }

    if (totalDuration <= 0) return;
    if (
      !userInteractingRef.current &&
      performance.now() - lastProgrammaticScrollAtRef.current < 140
    ) {
      return;
    }
    if (userInteractingRef.current) {
      markUserScroll(300);
    }
    const maxScroll = Math.max(0, totalDuration * pxPerSec);
    const t = clamp(
      Math.min(el.scrollLeft, maxScroll) / pxPerSec,
      0,
      Math.max(0, totalDuration),
    );
    onSeek(t);
  };

  // Mouse click-and-drag anywhere on empty timeline surface to pan both horizontally & vertically
  const onTrackMouseDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !scrollRef.current) return;
    mousePanRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startScrollLeft: scrollRef.current.scrollLeft,
      startScrollTop: scrollRef.current.scrollTop,
      moved: false,
    };
  };

  const onTrackMouseMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const m = mousePanRef.current;
    if (!m || !scrollRef.current) return;
    if ((e.buttons & 1) === 0) {
      mousePanRef.current = null;
      return;
    }
    const dx = e.clientX - m.startX;
    const dy = e.clientY - m.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      m.moved = true;
    }
    if (m.moved) {
      if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) > 2) {
        markUserScroll(400);
      }
      if (Math.abs(dx) > 2) {
        scrollRef.current.scrollLeft = clamp(
          m.startScrollLeft - dx,
          0,
          Math.max(0, totalDuration * pxPerSec),
        );
      }
      if (Math.abs(dy) > 2) {
        scrollVerticalByPointer(m.startScrollTop, dy);
      }
    }
  };

  const onTrackMouseUp = () => {
    if (mousePanRef.current?.moved) {
      blockNextClickRef.current = true;
      window.setTimeout(() => {
        blockNextClickRef.current = false;
      }, 60);
    }
    mousePanRef.current = null;
  };

  useEffect(() => {
    const clearPan = () => {
      mousePanRef.current = null;
    };
    window.addEventListener('pointerup', clearPan);
    window.addEventListener('pointercancel', clearPan);
    return () => {
      window.removeEventListener('pointerup', clearPan);
      window.removeEventListener('pointercancel', clearPan);
    };
  }, []);

  // Touch gestures: 1-finger kinetic native vertical/horizontal scroll + 2-finger pinch zoom
  const onTimelineTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 1) {
      touchGestureRef.current = {
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
      };
      return;
    }
    if (e.touches.length !== 2) return;
    markUserScroll(600);
    const t1 = e.touches[0];
    const t2 = e.touches[1];
    const dist = Math.max(20, Math.abs(t2.clientX - t1.clientX));
    pinchRef.current = {
      startDist: dist,
      startPxPerSec: pxPerSec,
    };
  };

  const onTimelineTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 1 && touchGestureRef.current) {
      const dx = Math.abs(e.touches[0].clientX - touchGestureRef.current.startX);
      const dy = Math.abs(e.touches[0].clientY - touchGestureRef.current.startY);
      if (dx > 4 && dx >= dy) {
        markUserScroll(450);
      }
      return;
    }
    const p = pinchRef.current;
    if (!p || e.touches.length !== 2) return;
    markUserScroll(600);
    const t1 = e.touches[0];
    const t2 = e.touches[1];
    const dist = Math.max(20, Math.abs(t2.clientX - t1.clientX));
    const nextPx = clamp(Math.round(p.startPxPerSec * (dist / p.startDist)), 4, 220);
    if (nextPx !== pxPerSec) {
      setPxPerSec(nextPx);
    }
  };

  const onTimelineTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 0) {
      touchGestureRef.current = null;
    }
    if (e.touches.length < 2) {
      pinchRef.current = null;
    }
  };

  const onTimelineWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 12 : -12;
      setPxPerSec((prev) => clamp(prev + delta, 4, 220));
      return;
    }
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      markUserScroll(300);
    }
  };

  // Always-visible touch-friendly trim handles on Left & Right edges of clips/items
  const renderTrimEdges = (
    selected: boolean,
    onLeftDown: (e: React.PointerEvent<HTMLDivElement>) => void,
    onLeftMove: (e: React.PointerEvent<HTMLDivElement>) => void,
    onLeftUp: (e: React.PointerEvent<HTMLDivElement>) => void,
    onRightDown: (e: React.PointerEvent<HTMLDivElement>) => void,
    onRightMove: (e: React.PointerEvent<HTMLDivElement>) => void,
    onRightUp: (e: React.PointerEvent<HTMLDivElement>) => void,
  ) => (
    <>
      <div
        data-trim-handle="left"
        role="slider"
        aria-label={t('កាត់គែមឆ្វេង', 'Trim start handle')}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={onLeftDown}
        onPointerMove={onLeftMove}
        onPointerUp={onLeftUp}
        onPointerCancel={onLeftUp}
        className={`absolute left-0 top-0 bottom-0 flex items-center justify-center cursor-ew-resize touch-none z-20 before:content-[''] before:absolute before:-inset-y-1.5 before:-left-2 before:-right-2 ${
          selected
            ? 'w-4 bg-white text-[#0A0D11] shadow-sm'
            : 'w-2.5 bg-white/20 hover:bg-white/45 text-white/80'
        }`}
      >
        <div
          className={`w-[2px] rounded-full ${
            selected ? 'h-4 bg-[#0A0D11]/80' : 'h-3 bg-white/85'
          }`}
        />
      </div>
      <div
        data-trim-handle="right"
        role="slider"
        aria-label={t('កាត់គែមស្តាំ', 'Trim end handle')}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={onRightDown}
        onPointerMove={onRightMove}
        onPointerUp={onRightUp}
        onPointerCancel={onRightUp}
        className={`absolute right-0 top-0 bottom-0 flex items-center justify-center cursor-ew-resize touch-none z-20 before:content-[''] before:absolute before:-inset-y-1.5 before:-left-2 before:-right-2 ${
          selected
            ? 'w-4 bg-white text-[#0A0D11] shadow-sm'
            : 'w-2.5 bg-white/20 hover:bg-white/45 text-white/80'
        }`}
      >
        <div
          className={`w-[2px] rounded-full ${
            selected ? 'h-4 bg-[#0A0D11]/80' : 'h-3 bg-white/85'
          }`}
        />
      </div>
    </>
  );

  const stepFrame = (dir: -1 | 1) => {
    if (totalDuration <= 0) return;
    const next = clamp(timeChannel.getTime() + dir * (1 / 30), 0, totalDuration);
    onSeek(next);
  };

  // Shared 1-finger touch + pointer move/scroll disambiguation helper for span tracks
  const startSpanMovePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    kind: 'overlay' | 'text' | 'audio' | 'effect' | 'shape',
    id: string,
    origStart: number,
    origEnd: number,
    extra?: { origTrimStart?: number; origTrimEnd?: number; maxDur?: number },
  ) => {
    e.stopPropagation();
    spanDragRef.current = {
      kind,
      id,
      mode: 'pending',
      startX: e.clientX,
      startY: e.clientY,
      startScrollTop: scrollRef.current?.scrollTop ?? 0,
      moved: false,
      origStart,
      origEnd,
      ...extra,
    };
  };

  const startSpanTrimPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    kind: 'overlay' | 'text' | 'audio' | 'effect' | 'shape',
    id: string,
    mode: 'left' | 'right',
    origStart: number,
    origEnd: number,
    selectFn: () => void,
    extra?: { origTrimStart?: number; origTrimEnd?: number; maxDur?: number },
  ) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    selectFn();
    spanDragRef.current = {
      kind,
      id,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startScrollTop: scrollRef.current?.scrollTop ?? 0,
      moved: false,
      origStart,
      origEnd,
      ...extra,
    };
    const dur = Math.max(0.2, origEnd - origStart);
    setDragBadge(
      `${mode === 'left' ? formatPreciseTime(origStart) : formatPreciseTime(origEnd)} · ${t('រយៈពេល', 'Dur')} ${formatPreciseTime(dur)}`,
    );
  };

  const handleSpanMovePointerMove = (
    e: React.PointerEvent<HTMLDivElement>,
    kind: 'overlay' | 'text' | 'audio' | 'effect' | 'shape',
    id: string,
    onApplySpan: (res: { startTime: number; endTime: number; durationSec: number }) => void,
  ) => {
    const d = spanDragRef.current;
    if (!d || d.kind !== kind || d.id !== id) return;
    if (d.mode === 'left' || d.mode === 'right') return;

    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;

    if (d.mode === 'pending') {
      if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx) * 1.35) {
        d.mode = 'scrollY';
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        scrollVerticalByPointer(d.startScrollTop, dy);
        return;
      }
      if (Math.abs(dx) > 4 && Math.abs(dx) >= Math.abs(dy)) {
        d.mode = 'move';
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      } else {
        return;
      }
    }

    if (d.mode === 'scrollY') {
      scrollVerticalByPointer(d.startScrollTop, dy);
      return;
    }

    if (d.mode === 'move') {
      d.moved = true;
      const res = computeSpanDragUpdate({
        mode: 'move',
        deltaPx: dx,
        pxPerSec,
        origStart: d.origStart,
        origEnd: d.origEnd,
      });
      onApplySpan(res);
      setDragBadge(
        `${formatPreciseTime(res.startTime)} - ${formatPreciseTime(res.endTime)} · ${t('រយៈពេល', 'Dur')} ${formatPreciseTime(res.durationSec)}`,
      );
    }
  };

  const finishSpanPointer = (
    e: React.PointerEvent<HTMLDivElement>,
    id: string,
    onCommit: () => void,
  ) => {
    const d = spanDragRef.current;
    if (!d || d.id !== id) return;
    e.stopPropagation();
    if (d.mode === 'move' || d.mode === 'left' || d.mode === 'right' || d.mode === 'scrollY') {
      blockNextClickRef.current = true;
      window.setTimeout(() => {
        blockNextClickRef.current = false;
      }, 60);
    }
    if (d.moved && (d.mode === 'move' || d.mode === 'left' || d.mode === 'right')) {
      onCommit();
    }
    spanDragRef.current = null;
    setDragBadge(null);
  };

  const renderTextTrackRow = (
    trackItems: TextOverlay[],
    laneInfo: { lanes: number[]; laneCount: number },
    label: string,
    icon: React.ReactNode,
    labelColorClass: string,
    bgClass: string,
    selectedItemClass: string,
    idleItemClass: string,
  ) => (
    <div
      style={{ height: `${Math.max(40, laneInfo.laneCount * SUB_LANE_H + 6)}px` }}
      className={`relative border-b border-[#161E28] ${bgClass}`}
    >
      <div className={`sticky left-1.5 top-1 z-20 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/55 text-[9px] pointer-events-none ${labelColorClass}`}>
        {icon}
        <span>{label}</span>
      </div>

      {trackItems.map((tx, txIdx) => {
        const isSel = selectedKind === 'text' && selectedTextId === tx.id;
        const left = centerX + tx.startTime * pxPerSec;
        const width = Math.max(36, (tx.endTime - tx.startTime) * pxPerSec);
        const lane = laneInfo.lanes[txIdx] || 0;
        const topPx = lane * SUB_LANE_H + 3;
        return (
          <div
            key={tx.id}
            onClick={(e) => {
              e.stopPropagation();
              if (!blockNextClickRef.current) onSelectText(tx.id);
            }}
            onPointerDown={(e) => {
              if (!isSel) return;
              startSpanMovePointerDown(e, 'text', tx.id, tx.startTime, tx.endTime);
            }}
            onPointerMove={(e) =>
              handleSpanMovePointerMove(e, 'text', tx.id, (res) => {
                onUpdateText(
                  tx.id,
                  { startTime: res.startTime, endTime: res.endTime },
                  false,
                );
              })
            }
            onPointerUp={(e) =>
              finishSpanPointer(e, tx.id, () => onUpdateText(tx.id, {}, true))
            }
            onPointerCancel={(e) =>
              finishSpanPointer(e, tx.id, () => onUpdateText(tx.id, {}, true))
            }
            style={{
              left: `${left}px`,
              width: `${width}px`,
              top: `${topPx}px`,
              height: `${SUB_LANE_H - 4}px`,
            }}
            className={`absolute rounded-md px-4 flex items-center text-[10px] font-medium truncate overflow-hidden ${
              isSel ? `${selectedItemClass} touch-none` : idleItemClass
            }`}
          >
            <span className="truncate pointer-events-none">{tx.text}</span>
            {renderTrimEdges(
              isSel,
              (e) =>
                startSpanTrimPointerDown(
                  e,
                  'text',
                  tx.id,
                  'left',
                  tx.startTime,
                  tx.endTime,
                  () => onSelectText(tx.id),
                ),
              (e) => {
                const d = spanDragRef.current;
                if (!d || d.id !== tx.id || d.mode !== 'left') return;
                d.moved = true;
                const res = computeSpanDragUpdate({
                  mode: 'left',
                  deltaPx: e.clientX - d.startX,
                  pxPerSec,
                  origStart: d.origStart,
                  origEnd: d.origEnd,
                });
                onUpdateText(tx.id, { startTime: res.startTime }, false);
                onSeek(res.startTime + 0.01);
                setDragBadge(
                  `${t('ចាប់ផ្តើម', 'Start')} ${formatPreciseTime(res.startTime)} · ${t('រយៈពេល', 'Dur')} ${formatPreciseTime(res.durationSec)}`,
                );
              },
              (e) =>
                finishSpanPointer(e, tx.id, () => onUpdateText(tx.id, {}, true)),
              (e) =>
                startSpanTrimPointerDown(
                  e,
                  'text',
                  tx.id,
                  'right',
                  tx.startTime,
                  tx.endTime,
                  () => onSelectText(tx.id),
                ),
              (e) => {
                const d = spanDragRef.current;
                if (!d || d.id !== tx.id || d.mode !== 'right') return;
                d.moved = true;
                const res = computeSpanDragUpdate({
                  mode: 'right',
                  deltaPx: e.clientX - d.startX,
                  pxPerSec,
                  origStart: d.origStart,
                  origEnd: d.origEnd,
                });
                onUpdateText(tx.id, { endTime: res.endTime }, false);
                onSeek(Math.max(res.startTime, res.endTime - 0.02));
                setDragBadge(
                  `${t('បញ្ចប់', 'End')} ${formatPreciseTime(res.endTime)} · ${t('រយៈពេល', 'Dur')} ${formatPreciseTime(res.durationSec)}`,
                );
              },
              (e) =>
                finishSpanPointer(e, tx.id, () => onUpdateText(tx.id, {}, true)),
            )}
          </div>
        );
      })}
    </div>
  );

  const renderAudioTrackRow = (
    trackClips: AudioClip[],
    laneInfo: { lanes: number[]; laneCount: number },
    label: string,
    icon: React.ReactNode,
    labelColorClass: string,
    bgClass: string,
    selectedItemClass: string,
    idleItemClass: string,
  ) => (
    <div
      style={{ height: `${Math.max(40, laneInfo.laneCount * SUB_LANE_H + 6)}px` }}
      className={`relative border-b border-[#161E28] ${bgClass}`}
    >
      <div className={`sticky left-1.5 top-1 z-20 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/55 text-[9px] pointer-events-none ${labelColorClass}`}>
        {icon}
        <span>{label}</span>
      </div>

      {trackClips.map((ac, acIdx) => {
        const isSel = selectedKind === 'audio' && selectedAudioId === ac.id;
        const left = centerX + ac.startTime * pxPerSec;
        const dur = Math.max(0.2, ac.trimEnd - ac.trimStart);
        const width = Math.max(36, dur * pxPerSec);
        const maxDur = sources[ac.sourceId]?.duration || ac.trimEnd;
        const lane = laneInfo.lanes[acIdx] || 0;
        const topPx = lane * SUB_LANE_H + 3;

        return (
          <div
            key={ac.id}
            onClick={(e) => {
              e.stopPropagation();
              if (!blockNextClickRef.current) onSelectAudio(ac.id);
            }}
            onPointerDown={(e) => {
              if (!isSel) return;
              startSpanMovePointerDown(
                e,
                'audio',
                ac.id,
                ac.startTime,
                ac.startTime + dur,
                {
                  origTrimStart: ac.trimStart,
                  origTrimEnd: ac.trimEnd,
                  maxDur,
                },
              );
            }}
            onPointerMove={(e) => {
              const d = spanDragRef.current;
              if (!d || d.kind !== 'audio' || d.id !== ac.id) return;
              if (d.mode === 'left' || d.mode === 'right') return;
              const dx = e.clientX - d.startX;
              const dy = e.clientY - d.startY;
              if (d.mode === 'pending') {
                if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx) * 1.35) {
                  d.mode = 'scrollY';
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  scrollVerticalByPointer(d.startScrollTop, dy);
                  return;
                }
                if (Math.abs(dx) > 4 && Math.abs(dx) >= Math.abs(dy)) {
                  d.mode = 'move';
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                } else {
                  return;
                }
              }
              if (d.mode === 'scrollY') {
                scrollVerticalByPointer(d.startScrollTop, dy);
                return;
              }
              if (d.mode === 'move') {
                d.moved = true;
                const res = computeAudioTrimUpdate({
                  mode: 'move',
                  deltaPx: dx,
                  pxPerSec,
                  origStartTime: d.origStart,
                  origTrimStart: d.origTrimStart ?? 0,
                  origTrimEnd: d.origTrimEnd ?? dur,
                  maxDur: d.maxDur ?? dur,
                });
                onUpdateAudioClip(ac.id, { startTime: res.startTime }, false);
                setDragBadge(
                  `${formatPreciseTime(res.startTime)} - ${formatPreciseTime(res.startTime + res.durationSec)}`,
                );
              }
            }}
            onPointerUp={(e) =>
              finishSpanPointer(e, ac.id, () =>
                onUpdateAudioClip(ac.id, {}, true),
              )
            }
            onPointerCancel={(e) =>
              finishSpanPointer(e, ac.id, () =>
                onUpdateAudioClip(ac.id, {}, true),
              )
            }
            style={{
              left: `${left}px`,
              width: `${width}px`,
              top: `${topPx}px`,
              height: `${SUB_LANE_H - 4}px`,
            }}
            className={`absolute rounded-md px-4 flex items-center text-[10px] font-medium truncate overflow-hidden ${
              isSel ? `${selectedItemClass} touch-none` : idleItemClass
            }`}
          >
            <span className="truncate pointer-events-none">{ac.name}</span>
            {renderTrimEdges(
              isSel,
              (e) =>
                startSpanTrimPointerDown(
                  e,
                  'audio',
                  ac.id,
                  'left',
                  ac.startTime,
                  ac.startTime + dur,
                  () => onSelectAudio(ac.id),
                  {
                    origTrimStart: ac.trimStart,
                    origTrimEnd: ac.trimEnd,
                    maxDur,
                  },
                ),
              (e) => {
                const d = spanDragRef.current;
                if (!d || d.id !== ac.id || d.mode !== 'left') return;
                d.moved = true;
                const res = computeAudioTrimUpdate({
                  mode: 'left',
                  deltaPx: e.clientX - d.startX,
                  pxPerSec,
                  origStartTime: d.origStart,
                  origTrimStart: d.origTrimStart ?? 0,
                  origTrimEnd: d.origTrimEnd ?? dur,
                  maxDur: d.maxDur ?? dur,
                });
                onUpdateAudioClip(
                  ac.id,
                  { startTime: res.startTime, trimStart: res.trimStart },
                  false,
                );
                onSeek(res.startTime + 0.01);
                setDragBadge(
                  `${t('រយៈពេល', 'Dur')} ${formatPreciseTime(res.durationSec)}`,
                );
              },
              (e) =>
                finishSpanPointer(e, ac.id, () =>
                  onUpdateAudioClip(ac.id, {}, true),
                ),
              (e) =>
                startSpanTrimPointerDown(
                  e,
                  'audio',
                  ac.id,
                  'right',
                  ac.startTime,
                  ac.startTime + dur,
                  () => onSelectAudio(ac.id),
                  {
                    origTrimStart: ac.trimStart,
                    origTrimEnd: ac.trimEnd,
                    maxDur,
                  },
                ),
              (e) => {
                const d = spanDragRef.current;
                if (!d || d.id !== ac.id || d.mode !== 'right') return;
                d.moved = true;
                const res = computeAudioTrimUpdate({
                  mode: 'right',
                  deltaPx: e.clientX - d.startX,
                  pxPerSec,
                  origStartTime: d.origStart,
                  origTrimStart: d.origTrimStart ?? 0,
                  origTrimEnd: d.origTrimEnd ?? dur,
                  maxDur: d.maxDur ?? dur,
                });
                onUpdateAudioClip(ac.id, { trimEnd: res.trimEnd }, false);
                onSeek(Math.max(res.startTime, res.startTime + res.durationSec - 0.02));
                setDragBadge(
                  `${t('រយៈពេល', 'Dur')} ${formatPreciseTime(res.durationSec)}`,
                );
              },
              (e) =>
                finishSpanPointer(e, ac.id, () =>
                  onUpdateAudioClip(ac.id, {}, true),
                ),
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <section
      aria-label={t('ខ្សែពេលវេលា', 'Timeline')}
      className="bg-[#0B0F14] border-t border-[#1B2430] flex flex-col shrink-0"
    >
      {/* Timeline Action Bar — Android touch friendly */}
      <div className="flex items-center justify-between px-2.5 sm:px-3 py-1.5 border-b border-[#161E28] text-xs gap-2 overflow-x-auto">
        <span className="hidden md:inline text-[#94A3B8] truncate text-[11px]">
          {dragBadge ? (
            <span className="text-[#5EEAD4] font-mono-tabular font-semibold">
              {dragBadge}
            </span>
          ) : (
            t(
              'ដាក់ខ្សែលេងរួចចុច ញែក · អូសគែមដើម្បីកាត់/ពង្រីក',
              'Place playhead & tap Split · Drag edges to trim',
            )
          )}
        </span>

        {dragBadge && (
          <span className="md:hidden text-[#5EEAD4] font-mono-tabular font-semibold text-[11px] shrink-0">
            {dragBadge}
          </span>
        )}

        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          {onSplit && (
            <button
              type="button"
              disabled={!hasAnyTimelineItems}
              onClick={onSplit}
              aria-label={t('ញែក Clip នៅត្រង់ខ្សែលេង', 'Smart Split at playhead')}
              className={`min-h-[34px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-35 cursor-pointer shrink-0 ${
                splitHint.ready
                  ? 'bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] shadow-sm shadow-[#14B8A6]/30'
                  : 'bg-[#16212C] hover:bg-[#1D2B38] text-[#CBD5E1] border border-[#243242]'
              }`}
            >
              <Scissors className="w-3.5 h-3.5 shrink-0" />
              <span>{t('ញែក', 'Split')}</span>
              {splitHint.ready && (
                <span className="hidden sm:inline text-[10px] font-semibold opacity-85">
                  · {t(splitHint.labelKm, splitHint.labelEn)}
                </span>
              )}
            </button>
          )}

          {onDeleteSelected && (
            <button
              type="button"
              disabled={!canDelete}
              onClick={onDeleteSelected}
              aria-label={t('លុបផ្នែកដែលបានជ្រើស', 'Delete selected segment')}
              className="min-h-[34px] px-2.5 rounded-xl bg-[#1A1318] hover:bg-rose-950/70 border border-rose-900/40 text-rose-300 text-[11px] font-semibold flex items-center gap-1 disabled:opacity-30 active:scale-95 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('លុប', 'Delete')}</span>
            </button>
          )}

          {onUndo && (
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              aria-label={t('ត្រឡប់ក្រោយ', 'Undo')}
              className="w-8.5 h-[34px] rounded-xl bg-[#131B24] hover:bg-[#1B2633] text-[#CBD5E1] flex items-center justify-center disabled:opacity-30 active:scale-95 cursor-pointer shrink-0"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
          )}

          {onRedo && (
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              aria-label={t('ទៅមុខវិញ', 'Redo')}
              className="w-8.5 h-[34px] rounded-xl bg-[#131B24] hover:bg-[#1B2633] text-[#CBD5E1] flex items-center justify-center disabled:opacity-30 active:scale-95 cursor-pointer shrink-0"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            aria-label={t('ថយក្រោយ ១ ស៊ុម', 'Previous frame')}
            disabled={totalDuration <= 0}
            onClick={() => stepFrame(-1)}
            className="w-8 h-[34px] rounded-xl bg-[#131B24] hover:bg-[#1B2633] text-[#CBD5E1] flex items-center justify-center disabled:opacity-35 cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label={t('ទៅមុខ ១ ស៊ុម', 'Next frame')}
            disabled={totalDuration <= 0}
            onClick={() => stepFrame(1)}
            className="w-8 h-[34px] rounded-xl bg-[#131B24] hover:bg-[#1B2633] text-[#CBD5E1] flex items-center justify-center disabled:opacity-35 cursor-pointer shrink-0"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            aria-label={t('បង្រួម', 'Zoom out')}
            onClick={() =>
              setPxPerSec((p) => clamp(p - (p <= 24 ? 4 : 16), 4, 220))
            }
            className="w-8 h-[34px] rounded-xl bg-[#131B24] hover:bg-[#1B2633] text-[#CBD5E1] flex items-center justify-center cursor-pointer shrink-0"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label={t('ពង្រីក', 'Zoom in')}
            onClick={() =>
              setPxPerSec((p) => clamp(p + (p < 20 ? 4 : 16), 4, 220))
            }
            className="w-8 h-[34px] rounded-xl bg-[#131B24] hover:bg-[#1B2633] text-[#CBD5E1] flex items-center justify-center cursor-pointer shrink-0"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          {totalDuration > 15 && (
            <button
              type="button"
              aria-label={t('បង្ហាញសមទំហំ', 'Fit timeline')}
              title={t('បង្ហាញសមទំហំ', 'Fit timeline')}
              onClick={() =>
                setPxPerSec(
                  clamp(
                    Math.floor((viewportW * 0.78) / Math.max(1, totalDuration)),
                    4,
                    220,
                  ),
                )
              }
              className="w-8 h-[34px] rounded-xl bg-[#131B24] hover:bg-[#1B2633] text-[#CBD5E1] flex items-center justify-center cursor-pointer shrink-0"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}

          {onToggleCompact && (
            <button
              type="button"
              aria-label={compact ? t('បង្ហាញខ្សែពេលវេលា', 'Expand timeline') : t('បង្រួមខ្សែពេលវេលា', 'Collapse timeline')}
              onClick={onToggleCompact}
              className="w-8 h-[34px] rounded-xl bg-[#131B24] hover:bg-[#1B2633] text-[#5EEAD4] flex items-center justify-center cursor-pointer shrink-0"
            >
              {compact ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Multi-Track Vertical + Horizontal Scrollable Timeline */}
      <div className="relative">
        <div
          ref={scrollRef}
          data-testid="timeline-scroll-container"
          onScroll={handleContainerScroll}
          onPointerDown={onTrackMouseDown}
          onPointerMove={onTrackMouseMove}
          onPointerUp={onTrackMouseUp}
          onPointerCancel={onTrackMouseUp}
          onTouchStart={onTimelineTouchStart}
          onTouchMove={onTimelineTouchMove}
          onTouchEnd={onTimelineTouchEnd}
          onTouchCancel={onTimelineTouchEnd}
          onWheel={onTimelineWheel}
          className={`timeline-scroll-container relative select-none ${
            compact
              ? 'min-h-[120px] max-h-[24dvh] lg:max-h-[236px]'
              : 'min-h-[172px] max-h-[32dvh] sm:max-h-[34dvh] lg:max-h-[276px]'
          }`}
        >
          <div style={{ width: `${innerWidthPx}px` }} className="relative pb-3">
            {/* Ruler (sticky top while scrolling tracks vertically) */}
            <div className="sticky top-0 z-20 h-6 bg-[#0F151D] border-b border-[#1B2430] relative">
              {ticks.map((sec) => (
                <div
                  key={sec}
                  style={{ left: `${centerX + sec * pxPerSec}px` }}
                  className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                >
                  <span className="font-mono-tabular text-[10px] text-[#64748B] pl-1">
                    {formatTime(sec)}
                  </span>
                  <div className="w-px h-1.5 bg-[#2A394A]" />
                </div>
              ))}
            </div>

            {/* 1. Main Video & Image Track */}
            <div className="relative h-13 border-b border-[#161E28] bg-[#0D131A]">
              <div className="sticky left-1.5 top-1 z-20 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/55 text-[9px] text-[#5EEAD4] pointer-events-none">
                <Film className="w-2.5 h-2.5" />
                <span>{t('វីដេអូមេ', 'Video')}</span>
              </div>

              {placements.map((p, idx) => {
                const isSel =
                  selectedKind === 'clip' && selectedClipId === p.clip.id;
                const isImage = p.source.kind === 'image';
                const left = centerX + p.timelineStart * pxPerSec;
                const width = Math.max(36, p.timelineDuration * pxPerSec);
                const maxDur = isImage ? MAX_IMAGE_CLIP_DURATION : p.source.duration;
                const visualOffset =
                  mainClipVisualDrag?.clipId === p.clip.id
                    ? mainClipVisualDrag.offsetPx
                    : 0;

                const startMainTrim = (
                  e: React.PointerEvent<HTMLDivElement>,
                  edge: 'left' | 'right',
                ) => {
                  e.stopPropagation();
                  e.preventDefault();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  onSelectClip(p.clip.id);
                  trimDragRef.current = {
                    clipId: p.clip.id,
                    edge,
                    startX: e.clientX,
                    origStart: p.clip.trimStart,
                    origEnd: p.clip.trimEnd,
                    timelineStart: p.timelineStart,
                    maxDur,
                    speed: p.clip.speed,
                    isImage,
                    lastStart: p.clip.trimStart,
                    lastEnd: p.clip.trimEnd,
                    moved: false,
                  };
                  setDragBadge(
                    `${edge === 'left' ? t('ចាប់ផ្តើម', 'Start') : t('បញ្ចប់', 'End')} ${formatPreciseTime(edge === 'left' ? p.clip.trimStart : p.clip.trimEnd)} · ${t('រយៈពេល', 'Dur')} ${formatPreciseTime(p.timelineDuration)}`,
                  );
                };

                const moveMainTrim = (
                  e: React.PointerEvent<HTMLDivElement>,
                  edge: 'left' | 'right',
                ) => {
                  const d = trimDragRef.current;
                  if (!d || d.clipId !== p.clip.id || d.edge !== edge) return;
                  d.moved = true;
                  const res = computeMainClipTrimUpdate({
                    edge,
                    deltaPx: e.clientX - d.startX,
                    pxPerSec,
                    origStart: d.origStart,
                    origEnd: d.origEnd,
                    speed: d.speed,
                    maxDur: d.maxDur,
                    isImage: d.isImage,
                  });
                  d.lastStart = res.trimStart;
                  d.lastEnd = res.trimEnd;
                  onTrimClip(d.clipId, res.trimStart, res.trimEnd, false);
                  if (edge === 'left') {
                    onSeek(d.timelineStart + 0.01);
                    setDragBadge(
                      `${t('ចាប់ផ្តើម', 'Start')} ${formatPreciseTime(res.trimStart)} · ${t('រយៈពេល', 'Dur')} ${formatPreciseTime(res.timelineDuration)}`,
                    );
                  } else {
                    onSeek(
                      Math.max(
                        d.timelineStart,
                        d.timelineStart + res.timelineDuration - 0.02,
                      ),
                    );
                    setDragBadge(
                      `${t('បញ្ចប់', 'End')} ${formatPreciseTime(res.trimEnd)} · ${t('រយៈពេល', 'Dur')} ${formatPreciseTime(res.timelineDuration)}`,
                    );
                  }
                };

                const endMainTrim = (e: React.PointerEvent<HTMLDivElement>) => {
                  const d = trimDragRef.current;
                  if (!d || d.clipId !== p.clip.id) return;
                  e.stopPropagation();
                  if (d.moved) {
                    onTrimClip(d.clipId, d.lastStart, d.lastEnd, true);
                  }
                  blockNextClickRef.current = true;
                  window.setTimeout(() => {
                    blockNextClickRef.current = false;
                  }, 60);
                  trimDragRef.current = null;
                  setDragBadge(null);
                };

                return (
                  <div
                    key={p.clip.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!blockNextClickRef.current) {
                        onSelectClip(p.clip.id);
                      }
                    }}
                    onPointerDown={(e) => {
                      if (!isSel) return;
                      e.stopPropagation();
                      mainClipDragRef.current = {
                        clipId: p.clip.id,
                        currentIdx: idx,
                        startX: e.clientX,
                        startY: e.clientY,
                        startScrollTop: scrollRef.current?.scrollTop ?? 0,
                        mode: 'pending',
                      };
                    }}
                    onPointerMove={(e) => {
                      const d = mainClipDragRef.current;
                      if (!d || d.clipId !== p.clip.id) return;
                      const dx = e.clientX - d.startX;
                      const dy = e.clientY - d.startY;
                      if (d.mode === 'pending') {
                        if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx) * 1.35) {
                          d.mode = 'scrollY';
                          try {
                            e.currentTarget.setPointerCapture(e.pointerId);
                          } catch {
                            // ignore
                          }
                          scrollVerticalByPointer(d.startScrollTop, dy);
                          return;
                        }
                        if (Math.abs(dx) > 5 && Math.abs(dx) >= Math.abs(dy)) {
                          d.mode = 'move';
                          try {
                            e.currentTarget.setPointerCapture(e.pointerId);
                          } catch {
                            // ignore
                          }
                        } else {
                          return;
                        }
                      }
                      if (d.mode === 'scrollY') {
                        scrollVerticalByPointer(d.startScrollTop, dy);
                        return;
                      }
                      if (d.mode === 'move') {
                        if (placements.length <= 1) {
                          setMainClipVisualDrag({
                            clipId: p.clip.id,
                            offsetPx: clamp(dx * 0.25, -18, 18),
                          });
                          setDragBadge(
                            t(
                              'ឃ្លីប #1 · អូសគែមឆ្វេង/ស្តាំដើម្បីកាត់ ឬពង្រីករយៈពេល',
                              'Clip #1 · Drag edges to trim or extend',
                            ),
                          );
                          return;
                        }
                        const rightNeighbor = placements[d.currentIdx + 1];
                        const leftNeighbor = placements[d.currentIdx - 1];
                        const rightThresh = rightNeighbor
                          ? clamp(
                              Math.round(rightNeighbor.timelineDuration * pxPerSec * 0.5),
                              44,
                              76,
                            )
                          : 56;
                        const leftThresh = leftNeighbor
                          ? clamp(
                              Math.round(leftNeighbor.timelineDuration * pxPerSec * 0.5),
                              44,
                              76,
                            )
                          : 56;

                        if (dx > rightThresh && d.currentIdx < placements.length - 1) {
                          onReorderClips(d.currentIdx, d.currentIdx + 1);
                          d.currentIdx += 1;
                          d.startX = e.clientX;
                          setMainClipVisualDrag({ clipId: p.clip.id, offsetPx: 0 });
                          setDragBadge(
                            `${t('ផ្លាស់ទីទៅទីតាំង', 'Moved to')} #${d.currentIdx + 1}`,
                          );
                        } else if (dx < -leftThresh && d.currentIdx > 0) {
                          onReorderClips(d.currentIdx, d.currentIdx - 1);
                          d.currentIdx -= 1;
                          d.startX = e.clientX;
                          setMainClipVisualDrag({ clipId: p.clip.id, offsetPx: 0 });
                          setDragBadge(
                            `${t('ផ្លាស់ទីទៅទីតាំង', 'Moved to')} #${d.currentIdx + 1}`,
                          );
                        } else {
                          setMainClipVisualDrag({
                            clipId: p.clip.id,
                            offsetPx: clamp(dx, -90, 90),
                          });
                          setDragBadge(
                            `${t('ផ្លាស់ទីឃ្លីប', 'Move clip')} #${d.currentIdx + 1}`,
                          );
                        }
                      }
                    }}
                    onPointerUp={(e) => {
                      const d = mainClipDragRef.current;
                      if (!d || d.clipId !== p.clip.id) return;
                      e.stopPropagation();
                      if (d.mode === 'move' || d.mode === 'scrollY') {
                        blockNextClickRef.current = true;
                        window.setTimeout(() => {
                          blockNextClickRef.current = false;
                        }, 60);
                      }
                      mainClipDragRef.current = null;
                      setMainClipVisualDrag(null);
                      setDragBadge(null);
                    }}
                    onPointerCancel={() => {
                      mainClipDragRef.current = null;
                      setMainClipVisualDrag(null);
                      setDragBadge(null);
                    }}
                    style={{
                      left: `${left}px`,
                      width: `${width}px`,
                      transform:
                        visualOffset !== 0
                          ? `translateX(${visualOffset}px)`
                          : undefined,
                    }}
                    className={`absolute top-1 bottom-1 rounded-lg overflow-hidden cursor-grab active:cursor-grabbing ${
                      isSel
                        ? 'ring-2 ring-white z-10 touch-none'
                        : 'border border-[#263445] touch-pan-y'
                    } bg-[#16222E]`}
                  >
                    {p.source.thumbnailUrl && (
                      <div
                        className="absolute inset-0 opacity-50 bg-repeat-x bg-center pointer-events-none"
                        style={{
                          backgroundImage: `url(${p.source.thumbnailUrl})`,
                          backgroundSize: 'auto 100%',
                        }}
                      />
                    )}
                    <div className="relative z-0 h-full px-5 flex items-center justify-between gap-1 pointer-events-none">
                      <span className="text-[10px] font-medium text-white truncate drop-shadow">
                        {p.source.name}
                      </span>
                      <span className="text-[9px] font-mono-tabular text-white/80 bg-black/45 px-1 rounded shrink-0">
                        {formatPreciseTime(p.timelineDuration)}
                      </span>
                      {isSel && placements.length > 1 && (
                        <span
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            try {
                              e.currentTarget.setPointerCapture(e.pointerId);
                            } catch {
                              // ignore
                            }
                            reorderDragRef.current = {
                              idx,
                              startX: e.clientX,
                              currentIdx: idx,
                            };
                            setDragBadge(`ផ្លាស់ទីឃ្លីប #${idx + 1}`);
                          }}
                          onPointerMove={(e) => {
                            const r = reorderDragRef.current;
                            if (!r) return;
                            const dx = e.clientX - r.startX;
                            if (dx > 52 && r.currentIdx < placements.length - 1) {
                              onReorderClips(r.currentIdx, r.currentIdx + 1);
                              r.currentIdx += 1;
                              r.startX = e.clientX;
                              setDragBadge(`ផ្លាស់ទីទៅទីតាំង #${r.currentIdx + 1}`);
                            } else if (dx < -52 && r.currentIdx > 0) {
                              onReorderClips(r.currentIdx, r.currentIdx - 1);
                              r.currentIdx -= 1;
                              r.startX = e.clientX;
                              setDragBadge(`ផ្លាស់ទីទៅទីតាំង #${r.currentIdx + 1}`);
                            }
                          }}
                          onPointerUp={() => {
                            reorderDragRef.current = null;
                            setDragBadge(null);
                          }}
                          onPointerCancel={() => {
                            reorderDragRef.current = null;
                            setDragBadge(null);
                          }}
                          className="pointer-events-auto p-0.5 rounded bg-black/55 text-white/95 cursor-grab touch-none"
                          title="អូសប្តូរលំដាប់"
                        >
                          <GripVertical className="w-3 h-3" />
                        </span>
                      )}
                    </div>

                    {renderTrimEdges(
                      isSel,
                      (e) => startMainTrim(e, 'left'),
                      (e) => moveMainTrim(e, 'left'),
                      endMainTrim,
                      (e) => startMainTrim(e, 'right'),
                      (e) => moveMainTrim(e, 'right'),
                      endMainTrim,
                    )}
                  </div>
                );
              })}
            </div>

            {/* 2. Multi-lane Overlay / PiP Images & Stickers Track */}
            <div
              style={{ height: `${Math.max(40, overlayLanes.laneCount * SUB_LANE_H + 6)}px` }}
              className="relative border-b border-[#161E28] bg-[#0B1216]"
            >
              <div className="sticky left-1.5 top-1 z-20 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/55 text-[9px] text-[#5EEAD4] pointer-events-none">
                <Layers className="w-2.5 h-2.5" />
                <span>{t('ត្រួតគ្នា / រូបភាព / ស្ទីកគ័រ', 'Overlay / Image')}</span>
              </div>

              {overlays.map((ov, ovIdx) => {
                const isSel =
                  selectedKind === 'overlay' && selectedOverlayId === ov.id;
                const left = centerX + ov.startTime * pxPerSec;
                const width = Math.max(36, (ov.endTime - ov.startTime) * pxPerSec);
                const lane = overlayLanes.lanes[ovIdx] || 0;
                const topPx = lane * SUB_LANE_H + 3;
                return (
                  <div
                    key={ov.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!blockNextClickRef.current) onSelectOverlay(ov.id);
                    }}
                    onPointerDown={(e) => {
                      if (!isSel) return;
                      startSpanMovePointerDown(e, 'overlay', ov.id, ov.startTime, ov.endTime);
                    }}
                    onPointerMove={(e) =>
                      handleSpanMovePointerMove(e, 'overlay', ov.id, (res) => {
                        onUpdateOverlay(
                          ov.id,
                          { startTime: res.startTime, endTime: res.endTime },
                          false,
                        );
                      })
                    }
                    onPointerUp={(e) =>
                      finishSpanPointer(e, ov.id, () => onUpdateOverlay(ov.id, {}, true))
                    }
                    onPointerCancel={(e) =>
                      finishSpanPointer(e, ov.id, () => onUpdateOverlay(ov.id, {}, true))
                    }
                    style={{
                      left: `${left}px`,
                      width: `${width}px`,
                      top: `${topPx}px`,
                      height: `${SUB_LANE_H - 4}px`,
                    }}
                    className={`absolute rounded-md px-4 flex items-center text-[10px] font-medium truncate overflow-hidden ${
                      isSel
                        ? 'bg-[#14B8A6] text-[#042F2E] ring-1 ring-white z-10 cursor-grab touch-none'
                        : 'bg-[#123938] text-[#CCFBF1] border border-[#1E5654] cursor-pointer'
                    }`}
                  >
                    <span className="truncate pointer-events-none">{ov.label}</span>
                    {renderTrimEdges(
                      isSel,
                      (e) =>
                        startSpanTrimPointerDown(
                          e,
                          'overlay',
                          ov.id,
                          'left',
                          ov.startTime,
                          ov.endTime,
                          () => onSelectOverlay(ov.id),
                        ),
                      (e) => {
                        const d = spanDragRef.current;
                        if (!d || d.id !== ov.id || d.mode !== 'left') return;
                        d.moved = true;
                        const res = computeSpanDragUpdate({
                          mode: 'left',
                          deltaPx: e.clientX - d.startX,
                          pxPerSec,
                          origStart: d.origStart,
                          origEnd: d.origEnd,
                        });
                        onUpdateOverlay(ov.id, { startTime: res.startTime }, false);
                        onSeek(res.startTime + 0.01);
                        setDragBadge(
                          `${t('ចាប់ផ្តើម', 'Start')} ${formatPreciseTime(res.startTime)} · ${t('រយៈពេល', 'Dur')} ${formatPreciseTime(res.durationSec)}`,
                        );
                      },
                      (e) =>
                        finishSpanPointer(e, ov.id, () => onUpdateOverlay(ov.id, {}, true)),
                      (e) =>
                        startSpanTrimPointerDown(
                          e,
                          'overlay',
                          ov.id,
                          'right',
                          ov.startTime,
                          ov.endTime,
                          () => onSelectOverlay(ov.id),
                        ),
                      (e) => {
                        const d = spanDragRef.current;
                        if (!d || d.id !== ov.id || d.mode !== 'right') return;
                        d.moved = true;
                        const res = computeSpanDragUpdate({
                          mode: 'right',
                          deltaPx: e.clientX - d.startX,
                          pxPerSec,
                          origStart: d.origStart,
                          origEnd: d.origEnd,
                        });
                        onUpdateOverlay(ov.id, { endTime: res.endTime }, false);
                        onSeek(Math.max(res.startTime, res.endTime - 0.02));
                        setDragBadge(
                          `${t('បញ្ចប់', 'End')} ${formatPreciseTime(res.endTime)} · ${t('រយៈពេល', 'Dur')} ${formatPreciseTime(res.durationSec)}`,
                        );
                      },
                      (e) =>
                        finishSpanPointer(e, ov.id, () => onUpdateOverlay(ov.id, {}, true)),
                    )}
                  </div>
                );
              })}
            </div>

            {/* 3. Multi-lane Video Effects Track */}
            <div
              style={{ height: `${Math.max(40, effectLanes.laneCount * SUB_LANE_H + 6)}px` }}
              className="relative border-b border-[#161E28] bg-[#110D1B]"
            >
              <div className="sticky left-1.5 top-1 z-20 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/55 text-[9px] text-violet-300 pointer-events-none">
                <Sparkles className="w-2.5 h-2.5" />
                <span>{t('បែបផែន', 'Effects')}</span>
              </div>

              {videoEffects.map((eff, effIdx) => {
                const isSel = selectedKind === 'effect' && selectedEffectId === eff.id;
                const left = centerX + eff.startTime * pxPerSec;
                const width = Math.max(36, (eff.endTime - eff.startTime) * pxPerSec);
                const lane = effectLanes.lanes[effIdx] || 0;
                const topPx = lane * SUB_LANE_H + 3;
                return (
                  <div
                    key={eff.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!blockNextClickRef.current) onSelectEffect?.(eff.id);
                    }}
                    onPointerDown={(e) => {
                      if (!isSel || !onUpdateEffect) return;
                      startSpanMovePointerDown(e, 'effect', eff.id, eff.startTime, eff.endTime);
                    }}
                    onPointerMove={(e) => {
                      if (!onUpdateEffect) return;
                      handleSpanMovePointerMove(e, 'effect', eff.id, (res) => {
                        onUpdateEffect(
                          eff.id,
                          { startTime: res.startTime, endTime: res.endTime },
                          false,
                        );
                      });
                    }}
                    onPointerUp={(e) =>
                      finishSpanPointer(e, eff.id, () => onUpdateEffect?.(eff.id, {}, true))
                    }
                    onPointerCancel={(e) =>
                      finishSpanPointer(e, eff.id, () => onUpdateEffect?.(eff.id, {}, true))
                    }
                    style={{
                      left: `${left}px`,
                      width: `${width}px`,
                      top: `${topPx}px`,
                      height: `${SUB_LANE_H - 4}px`,
                    }}
                    className={`absolute rounded-md px-4 flex items-center text-[10px] font-medium truncate overflow-hidden ${
                      isSel
                        ? 'bg-violet-400 text-[#190933] ring-1 ring-white z-10 cursor-grab touch-none'
                        : 'bg-[#261844] text-violet-200 border border-[#44297A] cursor-pointer'
                    }`}
                  >
                    <span className="truncate pointer-events-none">{eff.nameKm}</span>
                    {renderTrimEdges(
                      isSel,
                      (e) =>
                        startSpanTrimPointerDown(
                          e,
                          'effect',
                          eff.id,
                          'left',
                          eff.startTime,
                          eff.endTime,
                          () => onSelectEffect?.(eff.id),
                        ),
                      (e) => {
                        const d = spanDragRef.current;
                        if (!d || d.id !== eff.id || d.mode !== 'left' || !onUpdateEffect) return;
                        d.moved = true;
                        const res = computeSpanDragUpdate({
                          mode: 'left',
                          deltaPx: e.clientX - d.startX,
                          pxPerSec,
                          origStart: d.origStart,
                          origEnd: d.origEnd,
                        });
                        onUpdateEffect(eff.id, { startTime: res.startTime }, false);
                        onSeek(res.startTime + 0.01);
                        setDragBadge(
                          `${t('រយៈពេល', 'Dur')} ${formatPreciseTime(res.durationSec)}`,
                        );
                      },
                      (e) =>
                        finishSpanPointer(e, eff.id, () => onUpdateEffect?.(eff.id, {}, true)),
                      (e) =>
                        startSpanTrimPointerDown(
                          e,
                          'effect',
                          eff.id,
                          'right',
                          eff.startTime,
                          eff.endTime,
                          () => onSelectEffect?.(eff.id),
                        ),
                      (e) => {
                        const d = spanDragRef.current;
                        if (!d || d.id !== eff.id || d.mode !== 'right' || !onUpdateEffect) return;
                        d.moved = true;
                        const res = computeSpanDragUpdate({
                          mode: 'right',
                          deltaPx: e.clientX - d.startX,
                          pxPerSec,
                          origStart: d.origStart,
                          origEnd: d.origEnd,
                        });
                        onUpdateEffect(eff.id, { endTime: res.endTime }, false);
                        onSeek(Math.max(res.startTime, res.endTime - 0.02));
                        setDragBadge(
                          `${t('រយៈពេល', 'Dur')} ${formatPreciseTime(res.durationSec)}`,
                        );
                      },
                      (e) =>
                        finishSpanPointer(e, eff.id, () => onUpdateEffect?.(eff.id, {}, true)),
                    )}
                  </div>
                );
              })}
            </div>

            {/* 4. Multi-lane Shape Effects Track */}
            <div
              style={{ height: `${Math.max(40, shapeLanes.laneCount * SUB_LANE_H + 6)}px` }}
              className="relative border-b border-[#161E28] bg-[#0B151D]"
            >
              <div className="sticky left-1.5 top-1 z-20 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/55 text-[9px] text-cyan-300 pointer-events-none">
                <Shapes className="w-2.5 h-2.5" />
                <span>{t('រូបរាង', 'Shapes')}</span>
              </div>

              {shapes.map((sh, shIdx) => {
                const isSel = selectedKind === 'shape' && selectedShapeId === sh.id;
                const left = centerX + sh.startTime * pxPerSec;
                const width = Math.max(36, (sh.endTime - sh.startTime) * pxPerSec);
                const lane = shapeLanes.lanes[shIdx] || 0;
                const topPx = lane * SUB_LANE_H + 3;
                return (
                  <div
                    key={sh.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!blockNextClickRef.current) onSelectShape?.(sh.id);
                    }}
                    onPointerDown={(e) => {
                      if (!isSel || !onUpdateShape) return;
                      startSpanMovePointerDown(e, 'shape', sh.id, sh.startTime, sh.endTime);
                    }}
                    onPointerMove={(e) => {
                      if (!onUpdateShape) return;
                      handleSpanMovePointerMove(e, 'shape', sh.id, (res) => {
                        onUpdateShape(
                          sh.id,
                          { startTime: res.startTime, endTime: res.endTime },
                          false,
                        );
                      });
                    }}
                    onPointerUp={(e) =>
                      finishSpanPointer(e, sh.id, () => onUpdateShape?.(sh.id, {}, true))
                    }
                    onPointerCancel={(e) =>
                      finishSpanPointer(e, sh.id, () => onUpdateShape?.(sh.id, {}, true))
                    }
                    style={{
                      left: `${left}px`,
                      width: `${width}px`,
                      top: `${topPx}px`,
                      height: `${SUB_LANE_H - 4}px`,
                    }}
                    className={`absolute rounded-md px-4 flex items-center text-[10px] font-medium truncate overflow-hidden ${
                      isSel
                        ? 'bg-cyan-400 text-[#04232E] ring-1 ring-white z-10 cursor-grab touch-none'
                        : 'bg-[#122D3A] text-cyan-200 border border-[#1E4F63] cursor-pointer'
                    }`}
                  >
                    <span className="truncate pointer-events-none">{sh.nameKm}</span>
                    {renderTrimEdges(
                      isSel,
                      (e) =>
                        startSpanTrimPointerDown(
                          e,
                          'shape',
                          sh.id,
                          'left',
                          sh.startTime,
                          sh.endTime,
                          () => onSelectShape?.(sh.id),
                        ),
                      (e) => {
                        const d = spanDragRef.current;
                        if (!d || d.id !== sh.id || d.mode !== 'left' || !onUpdateShape) return;
                        d.moved = true;
                        const res = computeSpanDragUpdate({
                          mode: 'left',
                          deltaPx: e.clientX - d.startX,
                          pxPerSec,
                          origStart: d.origStart,
                          origEnd: d.origEnd,
                        });
                        onUpdateShape(sh.id, { startTime: res.startTime }, false);
                        onSeek(res.startTime + 0.01);
                        setDragBadge(
                          `${t('រយៈពេល', 'Dur')} ${formatPreciseTime(res.durationSec)}`,
                        );
                      },
                      (e) =>
                        finishSpanPointer(e, sh.id, () => onUpdateShape?.(sh.id, {}, true)),
                      (e) =>
                        startSpanTrimPointerDown(
                          e,
                          'shape',
                          sh.id,
                          'right',
                          sh.startTime,
                          sh.endTime,
                          () => onSelectShape?.(sh.id),
                        ),
                      (e) => {
                        const d = spanDragRef.current;
                        if (!d || d.id !== sh.id || d.mode !== 'right' || !onUpdateShape) return;
                        d.moved = true;
                        const res = computeSpanDragUpdate({
                          mode: 'right',
                          deltaPx: e.clientX - d.startX,
                          pxPerSec,
                          origStart: d.origStart,
                          origEnd: d.origEnd,
                        });
                        onUpdateShape(sh.id, { endTime: res.endTime }, false);
                        onSeek(Math.max(res.startTime, res.endTime - 0.02));
                        setDragBadge(
                          `${t('រយៈពេល', 'Dur')} ${formatPreciseTime(res.durationSec)}`,
                        );
                      },
                      (e) =>
                        finishSpanPointer(e, sh.id, () => onUpdateShape?.(sh.id, {}, true)),
                    )}
                  </div>
                );
              })}
            </div>

            {/* 5. Multi-lane Text Track */}
            {renderTextTrackRow(
              textItems,
              textLanes,
              t('អក្សរ', 'Text'),
              <Type className="w-2.5 h-2.5" />,
              'text-amber-300',
              'bg-[#0D1118]',
              'bg-amber-400 text-[#1F1702] ring-1 ring-white z-10 cursor-grab',
              'bg-[#2C2412] text-amber-200 border border-[#4D3D1A] cursor-pointer',
            )}

            {/* 6. Multi-lane Subtitle Track */}
            {renderTextTrackRow(
              subtitleItems,
              subtitleLanes,
              t('សាប់ថៃថល', 'Subtitle'),
              <Captions className="w-2.5 h-2.5" />,
              'text-emerald-300',
              'bg-[#0A1311]',
              'bg-emerald-400 text-[#042419] ring-1 ring-white z-10 cursor-grab',
              'bg-[#112A22] text-emerald-200 border border-[#1E4F3E] cursor-pointer',
            )}

            {/* 7. Multi-lane Music / Audio Track */}
            {renderAudioTrackRow(
              musicAudioItems,
              musicAudioLanes,
              t('ភ្លេង & សំឡេង', 'Music & Audio'),
              <Music className="w-2.5 h-2.5" />,
              'text-sky-300',
              'bg-[#0B1017]',
              'bg-sky-400 text-[#051B26] ring-1 ring-white z-10 cursor-grab',
              'bg-[#12263A] text-sky-200 border border-[#1E4163] cursor-pointer',
            )}

            {/* 8. Multi-lane Voice-over / Narration Track */}
            {renderAudioTrackRow(
              voiceAudioItems,
              voiceAudioLanes,
              t('សំឡេងបញ្ចូល', 'Voice'),
              <Mic className="w-2.5 h-2.5" />,
              'text-rose-300',
              'bg-[#130C12]',
              'bg-rose-400 text-[#260611] ring-1 ring-white z-10 cursor-grab',
              'bg-[#331623] text-rose-200 border border-[#5C243D] cursor-pointer',
            )}
          </div>
        </div>

        {/* Fixed Center White Cut Line (pointer-events-none so it never blocks vertical/horizontal scroll or trim handles) */}
        <CenterCutLine timeChannel={timeChannel} centerX={centerX} />
      </div>
    </section>
  );
};
