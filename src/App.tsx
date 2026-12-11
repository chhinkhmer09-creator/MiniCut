import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FilePlus2,
  Languages,
  Loader2,
  Redo2,
  Undo2,
  Upload,
} from 'lucide-react';
import { AIPanel } from './components/AIPanel';
import { AudioPanel } from './components/AudioPanel';
import { CanvasPanel } from './components/CanvasPanel';
import { ClipPanel } from './components/ClipPanel';
import { ExportDialog } from './components/ExportDialog';
import { FilterPanel } from './components/FilterPanel';
import { Logo } from './components/Logo';
import { OverlayPanel } from './components/OverlayPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { Preview } from './components/Preview';
import { ShapeEffectsPanel } from './components/ShapeEffectsPanel';
import { StickerPanel } from './components/StickerPanel';
import { SubtitlePanel } from './components/SubtitlePanel';
import { TextEditor } from './components/TextEditor';
import { Timeline } from './components/Timeline';
import { Toolbar } from './components/Toolbar';
import { TransitionPanel } from './components/TransitionPanel';
import { VideoEffectsPanel } from './components/VideoEffectsPanel';
import {
  AspectRatioPreset,
  AudioClip,
  CanvasBackground,
  CustomFontAsset,
  CustomStickerAsset,
  MediaSource,
  OverlayItem,
  ProjectSnapshot,
  ShapeItem,
  TextOverlay,
  TimelineClip,
  ToolTab,
  TransitionType,
  VideoEffectItem,
} from './types/editor';
import {
  clearProjectFromIndexedDB,
  collectReferencedSourceIds,
  deleteCustomFontFromIndexedDB,
  deleteCustomStickerFromIndexedDB,
  loadCustomFontsFromIndexedDB,
  loadCustomStickersFromIndexedDB,
  loadProjectFromIndexedDB,
  saveCustomFontToIndexedDB,
  saveCustomStickerToIndexedDB,
  saveProjectToIndexedDB,
} from './utils/storage';
import {
  registerCustomFontBuffer,
  sanitizeFontFamilyName,
  validateFontFile,
} from './utils/khmerFonts';
import {
  buildTimelinePlacements,
  clamp,
  createTimeChannel,
  findPlacementAtTime,
} from './utils/time';
import {
  captureFreezeFrameSource,
  createId,
  DEFAULT_CHROMA_KEY,
  DEFAULT_FILTERS,
  loadMediaSource,
  validateMediaFile,
} from './utils/video';
import { warmFfmpegCache } from './utils/exporter';
import { useLocale } from './utils/i18n';
import {
  commitEditorHistory,
  commitInteractiveHistory,
  createEditorHistory,
  EditorHistoryState,
  MAX_HISTORY_STEPS,
  redoEditorHistory,
  undoEditorHistory,
} from './utils/history';
import {
  performDeleteSelected,
  performSmartSplit,
} from './utils/smartSplit';

const INITIAL_SNAPSHOT: ProjectSnapshot = {
  projectName: 'គម្រោងវីដេអូថ្មី',
  aspectRatio: '16:9',
  background: { mode: 'blur', color: '#050709' },
  clips: [],
  overlays: [],
  texts: [],
  audioClips: [],
  videoEffects: [],
  shapes: [],
  originalAudioVolume: 1,
  originalAudioMuted: false,
};

const MAX_HISTORY = MAX_HISTORY_STEPS;

export default function App() {
  const { locale, toggleLocale, t } = useLocale();
  const [history, setHistory] = useState<EditorHistoryState>(() =>
    createEditorHistory(INITIAL_SNAPSHOT),
  );
  const historyRef = useRef<EditorHistoryState>(history);
  historyRef.current = history;
  const snapshot = history.present;
  const past = history.past;
  const future = history.future;
  const [sources, setSources] = useState<Record<string, MediaSource>>({});

  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [selectedAudioId, setSelectedAudioId] = useState<string | null>(null);
  const [selectedEffectId, setSelectedEffectId] = useState<string | null>(null);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [selectedKind, setSelectedKind] = useState<'clip' | 'overlay' | 'text' | 'audio' | 'effect' | 'shape'>('clip');
  const [activeTool, setActiveTool] = useState<ToolTab>(null);
  const [expandTimelineOnMobile, setExpandTimelineOnMobile] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const [seekNonce, setSeekNonce] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const timeChannel = useMemo(() => createTimeChannel(0), []);
  const getLiveTime = useCallback(() => timeChannel.getTime(), [timeChannel]);

  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [showNewProjectConfirm, setShowNewProjectConfirm] = useState(false);
  const [liveCaptionDraft, setLiveCaptionDraft] = useState<string | null>(null);
  const [customFonts, setCustomFonts] = useState<CustomFontAsset[]>([]);
  const [customStickers, setCustomStickers] = useState<CustomStickerAsset[]>([]);
  const [toast, setToast] = useState<{ msg: string; type: 'info' | 'error' } | null>(null);

  const snapshotRef = useRef<ProjectSnapshot>(snapshot);
  snapshotRef.current = snapshot;
  const sourcesRef = useRef<Record<string, MediaSource>>(sources);
  sourcesRef.current = sources;
  const interactiveBeforeRef = useRef<ProjectSnapshot | null>(null);
  const hasRestoredDbRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setExpandTimelineOnMobile(false);
  }, [activeTool]);

  const notify = useCallback((msg: string, type: 'info' | 'error' = 'info') => {
    setToast({ msg, type });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3600);
  }, []);

  // Load saved project and custom fonts from IndexedDB on startup
  useEffect(() => {
    let active = true;
    loadProjectFromIndexedDB()
      .then((restored) => {
        if (!active) return;
        if (restored) {
          const restoredState = createEditorHistory({
            ...INITIAL_SNAPSHOT,
            ...restored.snapshot,
            videoEffects: restored.snapshot.videoEffects || [],
            shapes: restored.snapshot.shapes || [],
          });
          historyRef.current = restoredState;
          setHistory(restoredState);
          setSources(restored.sources);
          if (restored.snapshot.clips[0]) {
            setSelectedClipId(restored.snapshot.clips[0].id);
          }
        }
      })
      .finally(() => {
        hasRestoredDbRef.current = true;
      });

    loadCustomFontsFromIndexedDB().then((fonts) => {
      if (!active || fonts.length === 0) return;
      setCustomFonts(fonts);
    });

    loadCustomStickersFromIndexedDB().then((stickers) => {
      if (!active || stickers.length === 0) return;
      setCustomStickers(stickers);
    });

    return () => {
      active = false;
    };
  }, []);

  // Warm FFmpeg core into CacheStorage & IndexedDB quietly so offline export works immediately
  useEffect(() => {
    const timer = window.setTimeout(() => {
      warmFfmpegCache();
    }, 450);
    return () => window.clearTimeout(timer);
  }, []);

  // Revoke all remaining ObjectURLs on unmount
  useEffect(() => {
    return () => {
      Object.values(sourcesRef.current).forEach((src) => {
        try {
          URL.revokeObjectURL(src.url);
        } catch {
          // ignore
        }
      });
    };
  }, []);

  // Safely prune unreferenced media sources (not used in past, present, or future undo/redo snapshots)
  useEffect(() => {
    if (!hasRestoredDbRef.current || isPlaying || isExportOpen || isImporting) return;
    const timer = window.setTimeout(() => {
      const keepIds = collectReferencedSourceIds([...past, snapshot, ...future]);
      const orphanIds = Object.keys(sources).filter((id) => !keepIds.has(id));
      if (orphanIds.length === 0) return;
      setSources((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const id of orphanIds) {
          const src = next[id];
          if (src) {
            try {
              URL.revokeObjectURL(src.url);
            } catch {
              // ignore
            }
            delete next[id];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [future, isExportOpen, isImporting, isPlaying, past, snapshot, sources]);

  // Auto-save project debounced to IndexedDB (deferred while playing to avoid disk I/O audio/video stutters)
  useEffect(() => {
    if (!hasRestoredDbRef.current || isPlaying) return;
    const timer = window.setTimeout(() => {
      const keepIds = collectReferencedSourceIds([...past, snapshot, ...future]);
      saveProjectToIndexedDB(snapshot, sources, keepIds);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [future, isPlaying, past, snapshot, sources]);

  const commitChange = useCallback(
    (updater: (prev: ProjectSnapshot) => ProjectSnapshot) => {
      interactiveBeforeRef.current = null;
      const cur = historyRef.current;
      const next = updater(cur.present);
      if (next === cur.present) return;
      const nextHistory = commitEditorHistory(cur, next, MAX_HISTORY);
      historyRef.current = nextHistory;
      setHistory(nextHistory);
    },
    [],
  );

  const updateInteractive = useCallback(
    (updater: (prev: ProjectSnapshot) => ProjectSnapshot, commit: boolean) => {
      const cur = historyRef.current;
      if (!interactiveBeforeRef.current) {
        interactiveBeforeRef.current = cur.present;
      }
      const next = updater(cur.present);
      const nextHistory = commit
        ? commitInteractiveHistory(
            cur,
            interactiveBeforeRef.current,
            next,
            MAX_HISTORY,
          )
        : { ...cur, present: next };
      if (commit) {
        interactiveBeforeRef.current = null;
      }
      historyRef.current = nextHistory;
      setHistory(nextHistory);
    },
    [],
  );

  const handleUndo = useCallback(() => {
    interactiveBeforeRef.current = null;
    const nextHistory = undoEditorHistory(historyRef.current, MAX_HISTORY);
    if (nextHistory === historyRef.current) return;
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    notify(t('បានត្រឡប់ក្រោយ', 'Undid last edit'), 'info');
  }, [notify, t]);

  const handleRedo = useCallback(() => {
    interactiveBeforeRef.current = null;
    const nextHistory = redoEditorHistory(historyRef.current, MAX_HISTORY);
    if (nextHistory === historyRef.current) return;
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    notify(t('បានទៅមុខវិញ', 'Redid edit'), 'info');
  }, [notify, t]);

  // Keep selections valid after Undo, Redo, or Delete
  useEffect(() => {
    if (selectedClipId && !snapshot.clips.some((c) => c.id === selectedClipId)) {
      setSelectedClipId(snapshot.clips[0]?.id ?? null);
    }
    if (selectedAudioId && !snapshot.audioClips.some((a) => a.id === selectedAudioId)) {
      setSelectedAudioId(null);
    }
    if (selectedOverlayId && !snapshot.overlays.some((o) => o.id === selectedOverlayId)) {
      setSelectedOverlayId(null);
    }
    if (selectedTextId && !snapshot.texts.some((tx) => tx.id === selectedTextId)) {
      setSelectedTextId(null);
    }
    if (
      selectedEffectId &&
      !(snapshot.videoEffects || []).some((ef) => ef.id === selectedEffectId)
    ) {
      setSelectedEffectId(null);
    }
    if (
      selectedShapeId &&
      !(snapshot.shapes || []).some((sh) => sh.id === selectedShapeId)
    ) {
      setSelectedShapeId(null);
    }
  }, [
    selectedAudioId,
    selectedClipId,
    selectedEffectId,
    selectedOverlayId,
    selectedShapeId,
    selectedTextId,
    snapshot,
  ]);

  const { placements, totalDuration } = useMemo(
    () => buildTimelinePlacements(snapshot.clips, sources),
    [snapshot.clips, sources],
  );

  const activePlacement = useMemo(() => {
    const sel = placements.find((p) => p.clip.id === selectedClipId);
    if (sel) return sel;
    return findPlacementAtTime(placements, getLiveTime());
  }, [getLiveTime, placements, selectedClipId]);

  const selectedOverlay = useMemo(
    () => snapshot.overlays.find((o) => o.id === selectedOverlayId) || null,
    [selectedOverlayId, snapshot.overlays],
  );

  const stickerOverlays = useMemo(
    () => snapshot.overlays.filter((o) => o.kind === 'sticker'),
    [snapshot.overlays],
  );

  const selectedSticker = useMemo(
    () => (selectedOverlay?.kind === 'sticker' ? selectedOverlay : null),
    [selectedOverlay],
  );

  const selectedText = useMemo(
    () => snapshot.texts.find((t) => t.id === selectedTextId) || null,
    [selectedTextId, snapshot.texts],
  );

  const selectedEffect = useMemo(
    () => (snapshot.videoEffects || []).find((e) => e.id === selectedEffectId) || null,
    [selectedEffectId, snapshot.videoEffects],
  );

  const selectedShape = useMemo(
    () => (snapshot.shapes || []).find((s) => s.id === selectedShapeId) || null,
    [selectedShapeId, snapshot.shapes],
  );

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  useEffect(() => {
    const cur = timeChannel.getTime();
    if (cur > totalDuration) {
      timeChannel.setTime(Math.max(0, totalDuration));
      setSeekNonce((n) => n + 1);
    }
  }, [timeChannel, totalDuration]);

  const handleSeek = useCallback(
    (t: number) => {
      const clamped = clamp(t, 0, Math.max(0, totalDuration));
      timeChannel.setTime(clamped);
      if (isPlayingRef.current) {
        setIsPlaying(false);
        setSeekNonce((n) => n + 1);
      }
    },
    [timeChannel, totalDuration],
  );

  const handleTogglePlay = useCallback(() => {
    if (totalDuration <= 0) return;
    if (!isPlaying && timeChannel.getTime() >= totalDuration - 0.03) {
      timeChannel.setTime(0);
      setSeekNonce((n) => n + 1);
      setIsPlaying(true);
    } else {
      setIsPlaying((p) => !p);
    }
  }, [isPlaying, timeChannel, totalDuration]);

  const handleStopPlayback = useCallback(
    (finalTime: number) => {
      setIsPlaying(false);
      timeChannel.setTime(finalTime);
      setSeekNonce((n) => n + 1);
    },
    [timeChannel],
  );

  const handleImportFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const rawFiles = Array.from(files);
    const validFiles: File[] = [];
    for (const file of rawFiles) {
      const check = validateMediaFile(file);
      if (!check.valid) {
        notify(check.error || t('ទម្រង់ឯកសារមិនគាំទ្រទេ។', 'Unsupported file format.'), 'error');
      } else {
        validFiles.push(file);
      }
    }
    if (validFiles.length === 0) return;

    setIsImporting(true);
    try {
      const settled = await Promise.allSettled(
        validFiles.map((file) => loadMediaSource(file)),
      );
      const probedList: MediaSource[] = [];
      const failedMsgs: string[] = [];
      for (const res of settled) {
        if (res.status === 'fulfilled') {
          probedList.push(res.value);
        } else {
          failedMsgs.push(
            res.reason instanceof Error
              ? res.reason.message
              : t('មានបញ្ហាក្នុងការនាំចូលឯកសារ។', 'Failed to import media file.'),
          );
        }
      }

      if (probedList.length === 0) {
        notify(
          failedMsgs[0] || t('មានបញ្ហាក្នុងការនាំចូលឯកសារ។', 'Failed to import media file.'),
          'error',
        );
        return;
      }

      const addedSources: Record<string, MediaSource> = {};
      const newClips: TimelineClip[] = [];
      const newAudio: AudioClip[] = [];
      let firstClipId: string | null = null;
      const liveTime = getLiveTime();

      for (const src of probedList) {
        addedSources[src.id] = src;

        if (src.kind === 'audio') {
          newAudio.push({
            id: createId('aud'),
            sourceId: src.id,
            name: src.name,
            startTime: liveTime,
            trimStart: 0,
            trimEnd: src.duration,
            volume: 0.9,
            muted: false,
          });
        } else {
          const clip: TimelineClip = {
            id: createId('clip'),
            sourceId: src.id,
            trimStart: 0,
            trimEnd: src.duration,
            speed: 1,
            reversed: false,
            volume: 1,
            muted: false,
            filters: { ...DEFAULT_FILTERS },
            effect: 'none',
            transitionIn: 'none',
            transitionDuration: 0.5,
            keyframes: [],
          };
          if (!firstClipId) firstClipId = clip.id;
          newClips.push(clip);
        }
      }

      setSources((prev) => ({ ...prev, ...addedSources }));
      commitChange((prev) => ({
        ...prev,
        clips: [...prev.clips, ...newClips],
        audioClips: [...prev.audioClips, ...newAudio],
      }));

      if (firstClipId) {
        setSelectedKind('clip');
        setSelectedClipId(firstClipId);
      } else if (newAudio[0]) {
        setSelectedKind('audio');
        setSelectedAudioId(newAudio[0].id);
      }
      if (failedMsgs.length > 0) {
        notify(
          t(
            `បាននាំចូល ${probedList.length} ឯកសារ (${failedMsgs.length} បរាជ័យ: ${failedMsgs[0]})`,
            `Imported ${probedList.length} file(s) (${failedMsgs.length} failed: ${failedMsgs[0]})`,
          ),
          'error',
        );
      } else {
        notify('បាននាំចូលឯកសារដោយជោគជ័យ!', 'info');
      }
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'មានបញ្ហាក្នុងការនាំចូលឯកសារ។',
        'error',
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleSplitAtPlayhead = useCallback(() => {
    const livePos = getLiveTime();
    const res = performSmartSplit({
      snapshot: historyRef.current.present,
      sources: sourcesRef.current,
      placements,
      playheadTime: livePos,
      selection: {
        kind: selectedKind,
        clipId: selectedClipId,
        overlayId: selectedOverlayId,
        textId: selectedTextId,
        audioId: selectedAudioId,
        effectId: selectedEffectId,
        shapeId: selectedShapeId,
      },
      idFactory: createId,
    });

    if (!res.ok) {
      notify(
        res.reason === 'too-close-to-edge'
          ? t(
              'ខ្សែលេងនៅជិតគែមពេក — សូមរំកិលចូលកណ្តាលបន្តិចដើម្បីញែក។',
              'Playhead is too close to the edge — move slightly inward to split.',
            )
          : t(
              'សូមដាក់ខ្សែលេងលើវីដេអូ សំឡេង រូបភាព ឬអក្សរ ដើម្បីញែក។',
              'Place playhead over a video, audio, image, or text clip to split.',
            ),
        'error',
      );
      return;
    }

    commitChange(() => res.snapshot);

    if (res.nextSelection) {
      const { kind, id } = res.nextSelection;
      setSelectedKind(kind);
      if (kind === 'clip') setSelectedClipId(id);
      else if (kind === 'audio') setSelectedAudioId(id);
      else if (kind === 'overlay') setSelectedOverlayId(id);
      else if (kind === 'text') setSelectedTextId(id);
      else if (kind === 'effect') setSelectedEffectId(id);
      else if (kind === 'shape') setSelectedShapeId(id);
    }

    const msgMap = {
      clip: t('បានញែកឃ្លីបជាពីរផ្នែក!', 'Clip split into two segments!'),
      audio: t('បានញែកបទចម្រៀង/សំឡេងជាពីរផ្នែក!', 'Audio split into two segments!'),
      overlay: t('បានញែកស្រទាប់ត្រួតគ្នាជាពីរផ្នែក!', 'Overlay layer split in two!'),
      text: t('បានញែកស្រទាប់អក្សរជាពីរផ្នែក!', 'Text layer split in two!'),
      effect: t('បានញែកបែបផែនជាពីរផ្នែក!', 'Effect split in two!'),
      shape: t('បានញែករូបរាងជាពីរផ្នែក!', 'Shape layer split in two!'),
    };
    notify(msgMap[res.targetKind || 'clip'], 'info');
  }, [
    commitChange,
    getLiveTime,
    notify,
    placements,
    selectedAudioId,
    selectedClipId,
    selectedEffectId,
    selectedKind,
    selectedOverlayId,
    selectedShapeId,
    selectedTextId,
    t,
  ]);

  const activeClipIndex = useMemo(() => {
    if (!activePlacement) return -1;
    return snapshot.clips.findIndex((c) => c.id === activePlacement.clip.id);
  }, [activePlacement, snapshot.clips]);

  const canMergeNext = useMemo(() => {
    if (activeClipIndex < 0 || activeClipIndex >= snapshot.clips.length - 1) {
      return false;
    }
    const cur = snapshot.clips[activeClipIndex];
    const next = snapshot.clips[activeClipIndex + 1];
    return (
      cur.sourceId === next.sourceId &&
      !cur.reversed &&
      !next.reversed &&
      Math.abs(next.trimStart - cur.trimEnd) <= 0.25
    );
  }, [activeClipIndex, snapshot.clips]);

  const handleMergeNextClip = useCallback(() => {
    if (!canMergeNext || activeClipIndex < 0) return;
    const cur = snapshot.clips[activeClipIndex];
    const next = snapshot.clips[activeClipIndex + 1];
    const merged: TimelineClip = {
      ...cur,
      trimEnd: Math.max(cur.trimEnd, next.trimEnd),
    };
    commitChange((prev) => ({
      ...prev,
      clips: prev.clips
        .filter((c) => c.id !== next.id)
        .map((c) => (c.id === cur.id ? merged : c)),
    }));
    notify(t('បានបញ្ចូលឃ្លីបទាំងពីរជាមួយគ្នា!', 'Merged adjacent clips!'), 'info');
  }, [activeClipIndex, canMergeNext, commitChange, notify, snapshot.clips, t]);

  const handleDeleteSelected = useCallback(() => {
    const res = performDeleteSelected({
      snapshot: historyRef.current.present,
      selection: {
        kind: selectedKind,
        clipId: selectedClipId,
        overlayId: selectedOverlayId,
        textId: selectedTextId,
        audioId: selectedAudioId,
        effectId: selectedEffectId,
        shapeId: selectedShapeId,
      },
      fallbackClipId: activePlacement?.clip.id ?? null,
    });
    if (!res.deletedKind) return;

    commitChange(() => res.snapshot);

    if (res.deletedKind === 'overlay') {
      setSelectedOverlayId(null);
      notify(t('បានលុបស្រទាប់ត្រួតគ្នា!', 'Overlay deleted!'), 'info');
    } else if (res.deletedKind === 'text') {
      setSelectedTextId(null);
      notify(t('បានលុបអក្សរ!', 'Text deleted!'), 'info');
    } else if (res.deletedKind === 'audio') {
      setSelectedAudioId(null);
      notify(t('បានលុបសំឡេង!', 'Audio deleted!'), 'info');
    } else if (res.deletedKind === 'effect') {
      setSelectedEffectId(null);
      notify(t('បានលុបបែបផែនវីដេអូ!', 'Effect deleted!'), 'info');
    } else if (res.deletedKind === 'shape') {
      setSelectedShapeId(null);
      notify(t('បានលុបរូបរាង!', 'Shape deleted!'), 'info');
    } else {
      setSelectedClipId(null);
      notify(t('បានលុបឃ្លីប!', 'Clip deleted!'), 'info');
    }
  }, [
    activePlacement,
    commitChange,
    notify,
    selectedAudioId,
    selectedClipId,
    selectedEffectId,
    selectedKind,
    selectedOverlayId,
    selectedShapeId,
    selectedTextId,
    t,
  ]);

  // Keyboard shortcuts: Space (Play/Pause), S (Smart Split), Ctrl/Cmd+Z (Undo), Ctrl/Cmd+Shift+Z or Ctrl+Y (Redo), Delete/Backspace
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (!mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSplitAtPlayhead();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelected();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    handleDeleteSelected,
    handleRedo,
    handleSplitAtPlayhead,
    handleTogglePlay,
    handleUndo,
  ]);

  const canDelete = Boolean(
    (selectedKind === 'overlay' && selectedOverlayId) ||
      (selectedKind === 'text' && selectedTextId) ||
      (selectedKind === 'audio' && selectedAudioId) ||
      (selectedKind === 'effect' && selectedEffectId) ||
      (selectedKind === 'shape' && selectedShapeId) ||
      selectedClipId ||
      activePlacement,
  );

  const hasAnyTimelineItems = Boolean(
    placements.length > 0 ||
      snapshot.audioClips.length > 0 ||
      snapshot.overlays.length > 0 ||
      snapshot.texts.length > 0 ||
      (snapshot.videoEffects || []).length > 0 ||
      (snapshot.shapes || []).length > 0,
  );

  const handleAddOverlayFile = async (file: File) => {
    try {
      const src = await loadMediaSource(file);
      setSources((prev) => ({ ...prev, [src.id]: src }));
      const t = getLiveTime();
      const ov: OverlayItem = {
        id: createId('ov'),
        kind: 'media',
        sourceId: src.id,
        label: src.name,
        startTime: t,
        endTime: t + Math.min(6, Math.max(2, src.duration)),
        x: 0.5,
        y: 0.5,
        scale: 1,
        rotation: 0,
        flipX: false,
        opacity: 1,
        blendMode: 'normal',
        chromaKey: { ...DEFAULT_CHROMA_KEY },
        keyframes: [],
      };
      commitChange((prev) => ({ ...prev, overlays: [...prev.overlays, ov] }));
      setSelectedKind('overlay');
      setSelectedOverlayId(ov.id);
      setActiveTool('overlay');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'មិនអាចបន្ថែមស្រទាប់ត្រួតគ្នាបានទេ។', 'error');
    }
  };

  const handleAddText = (
    initialPatch?: Partial<TextOverlay>,
    sampleText?: string,
  ) => {
    const tNow = getLiveTime();
    const defaultEnd = Math.max(
      tNow + 3.5,
      Math.min(totalDuration || tNow + 4, tNow + 4.5),
    );
    const tx: TextOverlay = {
      id: createId('txt'),
      text: sampleText ?? initialPatch?.text ?? 'សួស្តី MiniCut',
      x: 0.5,
      y: 0.78,
      scale: 1,
      rotation: 0,
      fontFamily: '"Noto Sans Khmer", sans-serif',
      fontSize: 48,
      fontWeight: 700,
      color: '#FFFFFF',
      gradientEnabled: false,
      gradientFrom: '#FDE047',
      gradientTo: '#F97316',
      gradientAngle: 90,
      strokeColor: '#000000',
      strokeWidth: 2,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.85)',
      shadowBlur: 10,
      glowEnabled: false,
      glowColor: '#22D3EE',
      glowBlur: 16,
      depth3d: 0,
      depth3dColor: '#1E293B',
      opacity: 1,
      letterSpacing: 0,
      lineHeight: 1.48,
      bgEnabled: true,
      bgColor: 'rgba(10,13,17,0.72)',
      align: 'center',
      animation: 'fade',
      animationDuration: 0.55,
      karaokeColor: '#FACC15',
      startTime: tNow,
      endTime: defaultEnd,
      ...initialPatch,
    };
    commitChange((prev) => ({ ...prev, texts: [...prev.texts, tx] }));
    setSelectedKind('text');
    setSelectedTextId(tx.id);
    setActiveTool('text');
  };

  const handleAddManualSubtitle = (
    initialPatch?: Partial<TextOverlay>,
    sampleText?: string,
  ) => {
    const tNow = getLiveTime();
    const defaultEnd = Math.max(
      tNow + 3.0,
      Math.min(totalDuration || tNow + 3.5, tNow + 3.8),
    );
    const sub: TextOverlay = {
      id: createId('sub'),
      text: sampleText ?? initialPatch?.text ?? 'សួស្តីកម្ពុជា MiniCut',
      x: 0.5,
      y: 0.83,
      scale: 1,
      rotation: 0,
      fontFamily: '"Noto Sans Khmer", sans-serif',
      fontSize: 40,
      fontWeight: 700,
      color: '#FFFFFF',
      strokeColor: '#000000',
      strokeWidth: 2,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.85)',
      shadowBlur: 10,
      bgEnabled: true,
      bgColor: 'rgba(10,13,17,0.78)',
      bgRadius: 10,
      boxWidth: 86,
      boxPaddingY: 10,
      maxLines: 2,
      align: 'center',
      animation: 'pop',
      animationDuration: 0.5,
      karaokeColor: '#FACC15',
      startTime: tNow,
      endTime: defaultEnd,
      ...initialPatch,
    };
    commitChange((prev) => ({ ...prev, texts: [...prev.texts, sub] }));
    setSelectedKind('text');
    setSelectedTextId(sub.id);
    setActiveTool('captions');
  };

  const handleDuplicateText = (id: string) => {
    const found = snapshot.texts.find((item) => item.id === id);
    if (!found) return;
    const copy: TextOverlay = {
      ...found,
      id: createId('txt'),
      y: clamp(found.y + 0.08, 0.08, 0.92),
    };
    commitChange((prev) => ({ ...prev, texts: [...prev.texts, copy] }));
    setSelectedKind('text');
    setSelectedTextId(copy.id);
    notify(t('បានចម្លងស្រទាប់អក្សរ!', 'Duplicated text layer!'), 'info');
  };

  const handleUploadFontFile = async (file: File): Promise<CustomFontAsset | null> => {
    const check = validateFontFile(file);
    if (!check.valid) {
      notify(check.error || t('ទម្រង់ពុម្ពអក្សរមិនគាំទ្រទេ។', 'Unsupported font file.'), 'error');
      return null;
    }
    try {
      const buffer = await file.arrayBuffer();
      const baseFamily = sanitizeFontFamilyName(file.name);
      const uniqueSuffix = Math.random().toString(36).slice(2, 6);
      const family = `${baseFamily}_${uniqueSuffix}`;
      await registerCustomFontBuffer(family, buffer);
      const asset: CustomFontAsset = {
        id: createId('font'),
        name: file.name.replace(/\.(ttf|otf|woff2?)$/i, ''),
        family,
        fileName: file.name,
        createdAt: Date.now(),
      };
      await saveCustomFontToIndexedDB(asset, buffer);
      setCustomFonts((prev) => [asset, ...prev]);
      notify(
        t(`បានបន្ថែមពុម្ពអក្សរ «${asset.name}»!`, `Added font "${asset.name}"!`),
        'info',
      );
      return asset;
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : t('មិនអាចផ្ទុកឯកសារពុម្ពអក្សរនេះបានទេ។', 'Could not load font file.'),
        'error',
      );
      return null;
    }
  };

  const handleDeleteCustomFont = (id: string) => {
    setCustomFonts((prev) => prev.filter((f) => f.id !== id));
    deleteCustomFontFromIndexedDB(id).catch(() => {});
    notify(t('បានលុបពុម្ពអក្សរផ្ទាល់ខ្លួន!', 'Removed custom font!'), 'info');
  };

  const handleNewProject = async () => {
    setIsPlaying(false);
    Object.values(sourcesRef.current).forEach((s) => URL.revokeObjectURL(s.url));
    setSources({});
    const resetHistory = createEditorHistory(INITIAL_SNAPSHOT);
    historyRef.current = resetHistory;
    setHistory(resetHistory);
    setSelectedClipId(null);
    setSelectedOverlayId(null);
    setSelectedTextId(null);
    setSelectedAudioId(null);
    setSelectedEffectId(null);
    setSelectedShapeId(null);
    setSelectedKind('clip');
    setActiveTool(null);
    setLiveCaptionDraft(null);
    timeChannel.setTime(0);
    setSeekNonce((n) => n + 1);
    setShowNewProjectConfirm(false);
    await clearProjectFromIndexedDB();
    notify('បានបង្កើតគម្រោងថ្មី!', 'info');
  };

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setIsDraggingOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDraggingOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingOver(false);
        if (e.dataTransfer?.files?.length) {
          handleImportFiles(e.dataTransfer.files);
        }
      }}
      className="relative h-[100dvh] w-full bg-[#0A0D11] text-[#EEF2F6] flex flex-col overflow-hidden"
    >
      <input
        ref={mediaInputRef}
        type="file"
        accept="video/*,image/*,audio/*,.mp4,.mov,.webm,.mkv,.avi,.mp3,.wav,.m4a"
        multiple
        onChange={(e) => {
          handleImportFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {isDraggingOver && (
        <div className="pointer-events-none fixed inset-0 z-50 bg-[#0A0D11]/85 border-2 border-dashed border-[#14B8A6] flex flex-col items-center justify-center gap-3">
          <Upload className="w-10 h-10 text-[#14B8A6] animate-bounce" />
          <p className="text-sm font-semibold text-white">
            {t('ទម្លាក់ឯកសារវីដេអូ រូបភាព ឬសំឡេងនៅទីនេះ', 'Drop video, image, or audio files here')}
          </p>
        </div>
      )}

      {/* Top Bar */}
      <header className="h-13 px-3 sm:px-5 bg-[#0C1016] border-b border-[#1B2430] flex items-center justify-between gap-2 sm:gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Logo className="w-8 h-8 shrink-0" />
          <span className="text-sm sm:text-base font-bold tracking-tight text-white whitespace-nowrap">
            MiniCut
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleLocale}
            aria-label={t('ប្តូរភាសា', 'Switch language')}
            className="h-9 px-2.5 rounded-xl bg-[#131B24] hover:bg-[#1B2633] text-[#5EEAD4] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5" />
            <span>{locale === 'km' ? 'EN' : 'ខ្មែរ'}</span>
          </button>
          <button
            type="button"
            disabled={past.length === 0}
            onClick={handleUndo}
            aria-label={t('ត្រឡប់ក្រោយ', 'Undo')}
            className="w-9 h-9 rounded-xl bg-[#131B24] hover:bg-[#1B2633] text-[#CBD5E1] flex items-center justify-center disabled:opacity-35 cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={handleRedo}
            aria-label={t('ទៅមុខវិញ', 'Redo')}
            className="w-9 h-9 rounded-xl bg-[#131B24] hover:bg-[#1B2633] text-[#CBD5E1] flex items-center justify-center disabled:opacity-35 cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowNewProjectConfirm(true)}
            aria-label={t('គម្រោងថ្មី', 'New Project')}
            className="w-9 h-9 rounded-xl bg-[#131B24] hover:bg-[#1B2633] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" />
          </button>
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => setIsExportOpen(true)}
            disabled={placements.length === 0}
            className="min-h-[38px] px-3 sm:px-3.5 rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{t('នាំចេញ MP4', 'Export MP4')}</span>
          </button>
        </div>
      </header>

      {/* Main Workspace (Preview guaranteed visible above mobile inspector) */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        <div className="flex-1 min-h-[30dvh] lg:min-h-0 flex flex-col overflow-hidden">
          <Preview
            aspectRatio={snapshot.aspectRatio}
            background={snapshot.background}
            placements={placements}
            overlays={snapshot.overlays}
            texts={snapshot.texts}
            audioClips={snapshot.audioClips}
            videoEffects={snapshot.videoEffects || []}
            shapes={snapshot.shapes || []}
            sources={sources}
            originalAudioVolume={snapshot.originalAudioVolume}
            originalAudioMuted={snapshot.originalAudioMuted}
            totalDuration={totalDuration}
            timeChannel={timeChannel}
            seekNonce={seekNonce}
            isPlaying={isPlaying}
            selectedKind={selectedKind}
            selectedOverlayId={selectedOverlayId}
            selectedTextId={selectedTextId}
            selectedShapeId={selectedShapeId}
            onTogglePlay={handleTogglePlay}
            onStopPlayback={handleStopPlayback}
            onSeek={handleSeek}
            liveCaptionDraft={liveCaptionDraft}
            onSelectClip={(id) => {
              setSelectedKind('clip');
              setSelectedClipId(id);
            }}
            onSelectOverlay={(id) => {
              setSelectedKind('overlay');
              setSelectedOverlayId(id);
              const found = snapshotRef.current.overlays.find((o) => o.id === id);
              setActiveTool(found?.kind === 'sticker' ? 'sticker' : 'overlay');
            }}
            onSelectText={(id) => {
              setSelectedKind('text');
              setSelectedTextId(id);
              const found = snapshotRef.current.texts.find((tx) => tx.id === id);
              const isSub =
                id.startsWith('sub_') ||
                id.startsWith('srt_') ||
                Boolean(found?.subtitleStyleId);
              setActiveTool((cur) => {
                if (cur === 'captions' || cur === 'text') return cur;
                return isSub ? 'captions' : 'text';
              });
            }}
            onSelectShape={(id) => {
              setSelectedKind('shape');
              setSelectedShapeId(id);
              setActiveTool('shapes');
            }}
            onUpdateClip={(id, patch, commit) =>
              updateInteractive(
                (prev) => ({
                  ...prev,
                  clips: prev.clips.map((c) =>
                    c.id === id ? { ...c, ...patch } : c,
                  ),
                }),
                commit,
              )
            }
            onUpdateOverlay={(id, patch, commit) =>
              updateInteractive(
                (prev) => ({
                  ...prev,
                  overlays: prev.overlays.map((o) =>
                    o.id === id ? { ...o, ...patch } : o,
                  ),
                }),
                commit,
              )
            }
            onUpdateText={(id, patch, commit) =>
              updateInteractive(
                (prev) => ({
                  ...prev,
                  texts: prev.texts.map((t) =>
                    t.id === id ? { ...t, ...patch } : t,
                  ),
                }),
                commit,
              )
            }
            onUpdateShape={(id, patch, commit) =>
              updateInteractive(
                (prev) => ({
                  ...prev,
                  shapes: (prev.shapes || []).map((s) =>
                    s.id === id ? { ...s, ...patch } : s,
                  ),
                }),
                commit,
              )
            }
            onImportMedia={() => mediaInputRef.current?.click()}
          />
        </div>

        {/* Active Tool Inspector Sidebar / Non-Occluding Mobile Drawer */}
        {activeTool && (
          <aside
            className={`bg-[#0E141B] border-t lg:border-t-0 lg:border-l border-[#1B2430] ${
              activeTool === 'text' ||
              activeTool === 'sticker' ||
              activeTool === 'shapes' ||
              activeTool === 'captions' ||
              activeTool === 'effects'
                ? 'lg:w-96 xl:w-[420px]'
                : 'lg:w-80 xl:w-88'
            } shrink-0 max-h-[30dvh] lg:max-h-none overflow-y-auto p-3.5 sm:p-4`}
          >
            {activeTool === 'clip' && (
              <ClipPanel
                placement={activePlacement}
                canMergeNext={canMergeNext}
                currentTime={getLiveTime()}
                getCurrentTime={getLiveTime}
                onUpdateClip={(id, patch, commit) =>
                  updateInteractive(
                    (prev) => ({
                      ...prev,
                      clips: prev.clips.map((c) =>
                        c.id === id ? { ...c, ...patch } : c,
                      ),
                    }),
                    commit,
                  )
                }
                onSplit={handleSplitAtPlayhead}
                onMergeNext={handleMergeNextClip}
                onDuplicate={() => {
                  if (!activePlacement) return;
                  const copy: TimelineClip = {
                    ...activePlacement.clip,
                    id: createId('clip'),
                  };
                  commitChange((prev) => ({
                    ...prev,
                    clips: [...prev.clips, copy],
                  }));
                  setSelectedClipId(copy.id);
                }}
                onDelete={handleDeleteSelected}
                onFreezeFrame={async () => {
                  if (!activePlacement) return;
                  try {
                    const localT = clamp(
                      getLiveTime() - activePlacement.timelineStart,
                      0,
                      activePlacement.timelineDuration,
                    );
                    const srcTime =
                      activePlacement.clip.trimStart +
                      localT * activePlacement.clip.speed;
                    const imgSrc = await captureFreezeFrameSource(
                      activePlacement.source,
                      srcTime,
                    );
                    setSources((prev) => ({ ...prev, [imgSrc.id]: imgSrc }));
                    const freezeClip: TimelineClip = {
                      id: createId('clip'),
                      sourceId: imgSrc.id,
                      trimStart: 0,
                      trimEnd: 3,
                      speed: 1,
                      reversed: false,
                      volume: 1,
                      muted: false,
                      filters: { ...DEFAULT_FILTERS },
                      effect: 'none',
                      transitionIn: 'none',
                      transitionDuration: 0.4,
                      keyframes: [],
                    };
                    commitChange((prev) => ({
                      ...prev,
                      clips: [...prev.clips, freezeClip],
                    }));
                    notify('បានបង្កើតស៊ុមបង្កក 3 វិនាទី!', 'info');
                  } catch (err) {
                    notify(
                      err instanceof Error
                        ? err.message
                        : 'មិនអាចបង្កើតរូបភាពបង្កកបានទេ។',
                      'error',
                    );
                  }
                }}
                onAddKeyframe={() => {
                  if (!activePlacement) return;
                  const relT = Math.max(
                    0,
                    getLiveTime() - activePlacement.timelineStart,
                  );
                  commitChange((prev) => ({
                    ...prev,
                    clips: prev.clips.map((c) =>
                      c.id === activePlacement.clip.id
                        ? {
                            ...c,
                            keyframes: [
                              ...c.keyframes,
                              {
                                id: createId('kf'),
                                time: relT,
                                x: 0.5,
                                y: 0.5,
                                scale: 1,
                                rotation: 0,
                                opacity: 1,
                              },
                            ],
                          }
                        : c,
                    ),
                  }));
                  notify('បានបន្ថែមស៊ុមគន្លឹះ!', 'info');
                }}
                onClearKeyframes={() => {
                  if (!activePlacement) return;
                  commitChange((prev) => ({
                    ...prev,
                    clips: prev.clips.map((c) =>
                      c.id === activePlacement.clip.id
                        ? { ...c, keyframes: [] }
                        : c,
                    ),
                  }));
                }}
                onClose={() => setActiveTool(null)}
              />
            )}

            {activeTool === 'overlay' && (
              <OverlayPanel
                overlay={selectedOverlay}
                onAddOverlayFile={handleAddOverlayFile}
                onUpdateOverlay={(id, patch, commit) =>
                  updateInteractive(
                    (prev) => ({
                      ...prev,
                      overlays: prev.overlays.map((o) =>
                        o.id === id ? { ...o, ...patch } : o,
                      ),
                    }),
                    commit,
                  )
                }
                onDuplicateOverlay={(id) => {
                  const found = snapshot.overlays.find((o) => o.id === id);
                  if (!found) return;
                  const copy: OverlayItem = {
                    ...found,
                    id: createId('ov'),
                    x: clamp(found.x + 0.05, 0.05, 0.95),
                    y: clamp(found.y + 0.05, 0.05, 0.95),
                  };
                  commitChange((prev) => ({
                    ...prev,
                    overlays: [...prev.overlays, copy],
                  }));
                  setSelectedOverlayId(copy.id);
                }}
                onDeleteOverlay={(id) => {
                  commitChange((prev) => ({
                    ...prev,
                    overlays: prev.overlays.filter((o) => o.id !== id),
                  }));
                  setSelectedOverlayId(null);
                }}
                onAddKeyframe={(id) => {
                  const ov = snapshot.overlays.find((o) => o.id === id);
                  if (!ov) return;
                  const relT = Math.max(0, getLiveTime() - ov.startTime);
                  commitChange((prev) => ({
                    ...prev,
                    overlays: prev.overlays.map((o) =>
                      o.id === id
                        ? {
                            ...o,
                            keyframes: [
                              ...o.keyframes,
                              {
                                id: createId('kf'),
                                time: relT,
                                x: o.x,
                                y: o.y,
                                scale: o.scale,
                                rotation: o.rotation,
                                opacity: o.opacity,
                              },
                            ],
                          }
                        : o,
                    ),
                  }));
                  notify('បានបន្ថែមស៊ុមគន្លឹះត្រួតគ្នា!', 'info');
                }}
                onClose={() => setActiveTool(null)}
              />
            )}

            {activeTool === 'text' && (
              <TextEditor
                texts={snapshot.texts}
                selectedText={selectedText}
                customFonts={customFonts}
                totalDuration={totalDuration}
                onSelectText={(id) => {
                  setSelectedKind('text');
                  setSelectedTextId(id);
                }}
                onSeek={handleSeek}
                onAddText={handleAddText}
                onUpdateText={(id, patch, commit) =>
                  updateInteractive(
                    (prev) => ({
                      ...prev,
                      texts: prev.texts.map((t) =>
                        t.id === id ? { ...t, ...patch } : t,
                      ),
                    }),
                    commit,
                  )
                }
                onDuplicateText={handleDuplicateText}
                onDeleteText={(id) => {
                  commitChange((prev) => ({
                    ...prev,
                    texts: prev.texts.filter((t) => t.id !== id),
                  }));
                  setSelectedTextId(null);
                }}
                onUploadFontFile={handleUploadFontFile}
                onDeleteCustomFont={handleDeleteCustomFont}
                onNotify={notify}
                onClose={() => setActiveTool(null)}
              />
            )}

            {activeTool === 'captions' && (
              <SubtitlePanel
                placements={placements}
                overlays={snapshot.overlays}
                audioClips={snapshot.audioClips}
                sources={sources}
                originalAudioVolume={snapshot.originalAudioVolume}
                originalAudioMuted={snapshot.originalAudioMuted}
                totalDuration={totalDuration}
                texts={snapshot.texts}
                selectedText={selectedText}
                customFonts={customFonts}
                getCurrentTime={getLiveTime}
                onSelectText={(id) => {
                  setSelectedKind('text');
                  setSelectedTextId(id);
                }}
                onAddCaptions={(caps) => {
                  commitChange((prev) => ({
                    ...prev,
                    texts: [...prev.texts, ...caps],
                  }));
                }}
                onAddManualSubtitle={handleAddManualSubtitle}
                onUpdateText={(id, patch, commit) =>
                  updateInteractive(
                    (prev) => ({
                      ...prev,
                      texts: prev.texts.map((t) =>
                        t.id === id ? { ...t, ...patch } : t,
                      ),
                    }),
                    commit,
                  )
                }
                onUpdateAllTexts={(patch, commit = true) => {
                  updateInteractive(
                    (prev) => ({
                      ...prev,
                      texts: prev.texts.map((t) => ({ ...t, ...patch })),
                    }),
                    commit,
                  );
                }}
                onDuplicateText={handleDuplicateText}
                onReplaceTexts={(nextTexts) => {
                  commitChange((prev) => ({ ...prev, texts: nextTexts }));
                }}
                onDeleteText={(id) => {
                  commitChange((prev) => ({
                    ...prev,
                    texts: prev.texts.filter((t) => t.id !== id),
                  }));
                  if (selectedTextId === id) setSelectedTextId(null);
                }}
                onClearAllTexts={() => {
                  commitChange((prev) => ({ ...prev, texts: [] }));
                  setSelectedTextId(null);
                }}
                onUploadFontFile={handleUploadFontFile}
                onDeleteCustomFont={handleDeleteCustomFont}
                onSeek={handleSeek}
                onStartPlay={() => {
                  if (totalDuration > 0 && !isPlaying) handleTogglePlay();
                }}
                onStopPlay={() => {
                  if (isPlaying) setIsPlaying(false);
                }}
                onLiveDraftChange={setLiveCaptionDraft}
                onNotify={notify}
                onClose={() => setActiveTool(null)}
              />
            )}

            {activeTool === 'sticker' && (
              <StickerPanel
                stickerOverlays={stickerOverlays}
                selectedSticker={selectedSticker}
                customStickers={customStickers}
                totalDuration={totalDuration}
                onSelectStickerLayer={(id) => {
                  setSelectedKind('overlay');
                  setSelectedOverlayId(id);
                }}
                onSeek={handleSeek}
                onAddBuiltinSticker={(stickerId, label) => {
                  const tNow = getLiveTime();
                  const st: OverlayItem = {
                    id: createId('st'),
                    kind: 'sticker',
                    stickerId,
                    label,
                    startTime: tNow,
                    endTime: Math.max(
                      tNow + 3,
                      Math.min(totalDuration || tNow + 3, tNow + 3.5),
                    ),
                    x: 0.5,
                    y: 0.5,
                    scale: 1,
                    rotation: 0,
                    opacity: 1,
                    blendMode: 'normal',
                    chromaKey: { ...DEFAULT_CHROMA_KEY },
                    shadowEnabled: false,
                    shadowColor: '#000000',
                    shadowBlur: 12,
                    strokeEnabled: false,
                    strokeColor: '#FFFFFF',
                    strokeWidth: 3,
                    animation: 'bounce',
                    animationDuration: 0.6,
                    keyframes: [],
                  };
                  commitChange((prev) => ({
                    ...prev,
                    overlays: [...prev.overlays, st],
                  }));
                  setSelectedKind('overlay');
                  setSelectedOverlayId(st.id);
                }}
                onAddCustomStickerOverlay={(asset) => {
                  const tNow = getLiveTime();
                  const st: OverlayItem = {
                    id: createId('st'),
                    kind: 'sticker',
                    customStickerId: asset.id,
                    customStickerUrl: asset.dataUrl,
                    label: asset.name,
                    startTime: tNow,
                    endTime: Math.max(
                      tNow + 3,
                      Math.min(totalDuration || tNow + 3, tNow + 3.5),
                    ),
                    x: 0.5,
                    y: 0.5,
                    scale: 1,
                    rotation: 0,
                    opacity: 1,
                    blendMode: 'normal',
                    chromaKey: { ...DEFAULT_CHROMA_KEY },
                    shadowEnabled: false,
                    shadowColor: '#000000',
                    shadowBlur: 12,
                    strokeEnabled: false,
                    strokeColor: '#FFFFFF',
                    strokeWidth: 3,
                    animation: 'bounce',
                    animationDuration: 0.6,
                    keyframes: [],
                  };
                  commitChange((prev) => ({
                    ...prev,
                    overlays: [...prev.overlays, st],
                  }));
                  setSelectedKind('overlay');
                  setSelectedOverlayId(st.id);
                  notify(t(`បានបន្ថែមស្ទីកគ័រ «${asset.name}»!`, `Added sticker "${asset.name}"!`), 'info');
                }}
                onUploadPngSticker={async (file) => {
                  if (!file.type.startsWith('image/')) {
                    notify(t('សូមជ្រើសរើសឯកសាររូបភាព PNG/WebP/SVG។', 'Select an image file (PNG/WebP/SVG).'), 'error');
                    return null;
                  }
                  try {
                    const dataUrl = await new Promise<string>((resolve, reject) => {
                      const reader = new FileReader();
                      reader.onload = () => resolve(String(reader.result || ''));
                      reader.onerror = () => reject(new Error('មិនអាចអានឯកសាររូបភាពបានទេ។'));
                      reader.readAsDataURL(file);
                    });
                    const asset: CustomStickerAsset = {
                      id: createId('cst'),
                      name: file.name.replace(/\.[^/.]+$/, '').slice(0, 36) || 'ស្ទីកគ័រ PNG',
                      dataUrl,
                      mimeType: file.type || 'image/png',
                      createdAt: Date.now(),
                    };
                    await saveCustomStickerToIndexedDB(asset);
                    setCustomStickers((prev) => [asset, ...prev]);

                    const tNow = getLiveTime();
                    const st: OverlayItem = {
                      id: createId('st'),
                      kind: 'sticker',
                      customStickerId: asset.id,
                      customStickerUrl: asset.dataUrl,
                      label: asset.name,
                      startTime: tNow,
                      endTime: Math.max(
                        tNow + 3,
                        Math.min(totalDuration || tNow + 3, tNow + 3.5),
                      ),
                      x: 0.5,
                      y: 0.5,
                      scale: 1,
                      rotation: 0,
                      opacity: 1,
                      blendMode: 'normal',
                      chromaKey: { ...DEFAULT_CHROMA_KEY },
                      shadowEnabled: false,
                      shadowColor: '#000000',
                      shadowBlur: 12,
                      strokeEnabled: false,
                      strokeColor: '#FFFFFF',
                      strokeWidth: 3,
                      animation: 'bounce',
                      animationDuration: 0.6,
                      keyframes: [],
                    };
                    commitChange((prev) => ({
                      ...prev,
                      overlays: [...prev.overlays, st],
                    }));
                    setSelectedKind('overlay');
                    setSelectedOverlayId(st.id);
                    notify(t(`បានបញ្ចូលស្ទីកគ័រ «${asset.name}»!`, `Uploaded sticker "${asset.name}"!`), 'info');
                    return asset;
                  } catch (err) {
                    notify(
                      err instanceof Error ? err.message : t('មិនអាចបញ្ចូលស្ទីកគ័របានទេ។', 'Upload failed.'),
                      'error',
                    );
                    return null;
                  }
                }}
                onSaveCustomStickerAsset={async (asset) => {
                  await saveCustomStickerToIndexedDB(asset);
                  setCustomStickers((prev) => [asset, ...prev]);
                  notify(t(`បានរក្សាទុក «${asset.name}» ក្នុងស្ទីកគ័ររបស់ខ្ញុំ!`, `Saved "${asset.name}" to My Stickers!`), 'info');
                }}
                onDeleteCustomStickerAsset={(id) => {
                  setCustomStickers((prev) => prev.filter((c) => c.id !== id));
                  deleteCustomStickerFromIndexedDB(id).catch(() => {});
                  notify(t('បានលុបស្ទីកគ័រផ្ទាល់ខ្លួន!', 'Removed custom sticker!'), 'info');
                }}
                onUpdateSticker={(id, patch, commit) =>
                  updateInteractive(
                    (prev) => ({
                      ...prev,
                      overlays: prev.overlays.map((o) =>
                        o.id === id ? { ...o, ...patch } : o,
                      ),
                    }),
                    commit,
                  )
                }
                onDuplicateSticker={(id) => {
                  const found = snapshot.overlays.find((o) => o.id === id);
                  if (!found) return;
                  const copy: OverlayItem = {
                    ...found,
                    id: createId('st'),
                    x: clamp(found.x + 0.06, 0.08, 0.92),
                    y: clamp(found.y + 0.06, 0.08, 0.92),
                  };
                  commitChange((prev) => ({
                    ...prev,
                    overlays: [...prev.overlays, copy],
                  }));
                  setSelectedKind('overlay');
                  setSelectedOverlayId(copy.id);
                  notify(t('បានចម្លងស្ទីកគ័រ!', 'Duplicated sticker!'), 'info');
                }}
                onDeleteSticker={(id) => {
                  commitChange((prev) => ({
                    ...prev,
                    overlays: prev.overlays.filter((o) => o.id !== id),
                  }));
                  if (selectedOverlayId === id) setSelectedOverlayId(null);
                  notify(t('បានលុបស្ទីកគ័រ!', 'Deleted sticker!'), 'info');
                }}
                onNotify={notify}
                onClose={() => setActiveTool(null)}
              />
            )}

            {activeTool === 'shapes' && (
              <ShapeEffectsPanel
                shapes={snapshot.shapes || []}
                selectedShape={selectedShape}
                sources={sources}
                activePlacement={activePlacement}
                totalDuration={totalDuration}
                getCurrentTime={getLiveTime}
                onSelectShape={(id) => {
                  setSelectedKind('shape');
                  setSelectedShapeId(id);
                }}
                onAddShape={(sh: ShapeItem) => {
                  commitChange((prev) => ({
                    ...prev,
                    shapes: [...(prev.shapes || []), sh],
                  }));
                  setSelectedKind('shape');
                  setSelectedShapeId(sh.id);
                }}
                onUpdateShape={(id, patch, commit) =>
                  updateInteractive(
                    (prev) => ({
                      ...prev,
                      shapes: (prev.shapes || []).map((s) =>
                        s.id === id ? { ...s, ...patch } : s,
                      ),
                    }),
                    commit,
                  )
                }
                onDuplicateShape={(id) => {
                  const found = (snapshot.shapes || []).find((s) => s.id === id);
                  if (!found) return;
                  const copy: ShapeItem = {
                    ...found,
                    id: createId('shp'),
                    x: clamp(found.x + 0.06, 0.08, 0.92),
                    y: clamp(found.y + 0.06, 0.08, 0.92),
                  };
                  commitChange((prev) => ({
                    ...prev,
                    shapes: [...(prev.shapes || []), copy],
                  }));
                  setSelectedKind('shape');
                  setSelectedShapeId(copy.id);
                  notify(t('បានចម្លងរូបរាង!', 'Duplicated shape layer!'), 'info');
                }}
                onDeleteShape={(id) => {
                  commitChange((prev) => ({
                    ...prev,
                    shapes: (prev.shapes || []).filter((s) => s.id !== id),
                  }));
                  if (selectedShapeId === id) setSelectedShapeId(null);
                  notify(t('បានលុបរូបរាង!', 'Deleted shape layer!'), 'info');
                }}
                onUploadMaskImage={async (file) => {
                  const check = validateMediaFile(file);
                  if (!check.valid || !file.type.startsWith('image/')) {
                    notify(
                      check.error ||
                        t('សូមជ្រើសរើសឯកសាររូបភាព PNG/JPG/WebP។', 'Select PNG/JPG/WebP image.'),
                      'error',
                    );
                    return null;
                  }
                  try {
                    const src = await loadMediaSource(file);
                    setSources((prev) => ({ ...prev, [src.id]: src }));
                    return { sourceId: src.id, url: src.url };
                  } catch (err) {
                    notify(
                      err instanceof Error
                        ? err.message
                        : t('មិនអាចផ្ទុករូបភាព Mask បានទេ។', 'Mask image load failed.'),
                      'error',
                    );
                    return null;
                  }
                }}
                onSeek={handleSeek}
                onNotify={notify}
                onClose={() => setActiveTool(null)}
              />
            )}

            {activeTool === 'filter' && (
              <FilterPanel
                filters={activePlacement?.clip.filters || DEFAULT_FILTERS}
                disabled={!activePlacement}
                onChange={(next, commit) => {
                  if (!activePlacement) return;
                  updateInteractive(
                    (prev) => ({
                      ...prev,
                      clips: prev.clips.map((c) =>
                        c.id === activePlacement.clip.id
                          ? { ...c, filters: next }
                          : c,
                      ),
                    }),
                    commit,
                  );
                }}
                onClose={() => setActiveTool(null)}
              />
            )}

            {activeTool === 'effects' && (
              <VideoEffectsPanel
                videoEffects={snapshot.videoEffects || []}
                selectedEffect={selectedEffect}
                activePlacement={activePlacement}
                totalDuration={totalDuration}
                getCurrentTime={getLiveTime}
                onSelectEffect={(id) => {
                  setSelectedKind('effect');
                  setSelectedEffectId(id);
                }}
                onAddEffect={(eff: VideoEffectItem) => {
                  commitChange((prev) => ({
                    ...prev,
                    videoEffects: [...(prev.videoEffects || []), eff],
                  }));
                  setSelectedKind('effect');
                  setSelectedEffectId(eff.id);
                }}
                onUpdateEffect={(id, patch, commit) =>
                  updateInteractive(
                    (prev) => ({
                      ...prev,
                      videoEffects: (prev.videoEffects || []).map((e) =>
                        e.id === id ? { ...e, ...patch } : e,
                      ),
                    }),
                    commit,
                  )
                }
                onDuplicateEffect={(id) => {
                  const found = (snapshot.videoEffects || []).find((e) => e.id === id);
                  if (!found) return;
                  const copy: VideoEffectItem = {
                    ...found,
                    id: createId('fx'),
                  };
                  commitChange((prev) => ({
                    ...prev,
                    videoEffects: [...(prev.videoEffects || []), copy],
                  }));
                  setSelectedKind('effect');
                  setSelectedEffectId(copy.id);
                  notify(t('បានចម្លងបែបផែន!', 'Duplicated effect layer!'), 'info');
                }}
                onDeleteEffect={(id) => {
                  commitChange((prev) => ({
                    ...prev,
                    videoEffects: (prev.videoEffects || []).filter((e) => e.id !== id),
                  }));
                  if (selectedEffectId === id) setSelectedEffectId(null);
                  notify(t('បានលុបបែបផែន!', 'Deleted effect layer!'), 'info');
                }}
                onSeek={handleSeek}
                onNotify={notify}
                onClose={() => setActiveTool(null)}
              />
            )}

            {activeTool === 'transition' && (
              <TransitionPanel
                transition={activePlacement?.clip.transitionIn || 'none'}
                duration={activePlacement?.clip.transitionDuration || 0.5}
                disabled={!activePlacement}
                onChange={(type: TransitionType, duration: number, commit) => {
                  if (!activePlacement) return;
                  updateInteractive(
                    (prev) => ({
                      ...prev,
                      clips: prev.clips.map((c) =>
                        c.id === activePlacement.clip.id
                          ? {
                              ...c,
                              transitionIn: type,
                              transitionDuration: duration,
                            }
                          : c,
                      ),
                    }),
                    commit,
                  );
                }}
                onClose={() => setActiveTool(null)}
              />
            )}

            {activeTool === 'audio' && (
              <AudioPanel
                originalVolume={snapshot.originalAudioVolume}
                originalMuted={snapshot.originalAudioMuted}
                audioClips={snapshot.audioClips}
                selectedAudioId={selectedAudioId}
                getCurrentTime={getLiveTime}
                onStartPlay={() => {
                  if (totalDuration > 0 && !isPlaying) handleTogglePlay();
                }}
                onStopPlay={() => {
                  if (isPlaying) setIsPlaying(false);
                }}
                onChangeOriginalAudio={(volume, muted, commit) =>
                  updateInteractive(
                    (prev) => ({
                      ...prev,
                      originalAudioVolume: volume,
                      originalAudioMuted: muted,
                    }),
                    commit,
                  )
                }
                onAddAudioFile={async (file, customStartTime) => {
                  setIsImporting(true);
                  try {
                    const src = await loadMediaSource(file);
                    setSources((prev) => ({ ...prev, [src.id]: src }));
                    const ac: AudioClip = {
                      id: createId('aud'),
                      sourceId: src.id,
                      name: src.name,
                      startTime:
                        typeof customStartTime === 'number'
                          ? customStartTime
                          : getLiveTime(),
                      trimStart: 0,
                      trimEnd: src.duration,
                      volume: 0.9,
                      muted: false,
                    };
                    commitChange((prev) => ({
                      ...prev,
                      audioClips: [...prev.audioClips, ac],
                    }));
                    setSelectedKind('audio');
                    setSelectedAudioId(ac.id);
                    notify(
                      t('បានបញ្ចូលបទភ្លេងដោយជោគជ័យ!', 'Audio track imported smoothly!'),
                      'info',
                    );
                  } catch (err) {
                    notify(
                      err instanceof Error
                        ? err.message
                        : t('មិនអាចបន្ថែមឯកសារសំឡេងបានទេ។', 'Could not add audio file.'),
                      'error',
                    );
                  } finally {
                    setIsImporting(false);
                  }
                }}
                onUpdateAudioClip={(id, patch, commit) =>
                  updateInteractive(
                    (prev) => ({
                      ...prev,
                      audioClips: prev.audioClips.map((a) =>
                        a.id === id ? { ...a, ...patch } : a,
                      ),
                    }),
                    commit,
                  )
                }
                onDeleteAudioClip={(id) => {
                  commitChange((prev) => ({
                    ...prev,
                    audioClips: prev.audioClips.filter((a) => a.id !== id),
                  }));
                  setSelectedAudioId(null);
                }}
                onSplitAudio={handleSplitAtPlayhead}
                onDuplicateAudio={(id) => {
                  const found = snapshot.audioClips.find((a) => a.id === id);
                  if (!found) return;
                  const copy: AudioClip = {
                    ...found,
                    id: createId('aud'),
                    startTime: found.startTime + (found.trimEnd - found.trimStart) + 0.2,
                  };
                  commitChange((prev) => ({
                    ...prev,
                    audioClips: [...prev.audioClips, copy],
                  }));
                  setSelectedKind('audio');
                  setSelectedAudioId(copy.id);
                  notify(t('បានចម្លងបទភ្លេង!', 'Duplicated audio clip!'), 'info');
                }}
                onNotify={notify}
                onClose={() => setActiveTool(null)}
              />
            )}

            {activeTool === 'canvas' && (
              <CanvasPanel
                aspectRatio={snapshot.aspectRatio}
                background={snapshot.background}
                onChangeAspectRatio={(ar: AspectRatioPreset) =>
                  commitChange((prev) => ({ ...prev, aspectRatio: ar }))
                }
                onChangeBackground={(bg: CanvasBackground) =>
                  commitChange((prev) => ({ ...prev, background: bg }))
                }
                onClose={() => setActiveTool(null)}
              />
            )}

            {activeTool === 'ai' && (
              <AIPanel
                placements={placements}
                activePlacement={activePlacement}
                texts={snapshot.texts}
                currentTime={getLiveTime()}
                getCurrentTime={getLiveTime}
                totalDuration={totalDuration}
                onAddCaptions={(caps) => {
                  commitChange((prev) => ({
                    ...prev,
                    texts: [...prev.texts, ...caps],
                  }));
                }}
                onAddAudioFile={async (file, startTime) => {
                  const src = await loadMediaSource(file);
                  setSources((prev) => ({ ...prev, [src.id]: src }));
                  const ac: AudioClip = {
                    id: createId('aud'),
                    sourceId: src.id,
                    name: src.name,
                    startTime,
                    trimStart: 0,
                    trimEnd: src.duration,
                    volume: 1,
                    muted: false,
                  };
                  commitChange((prev) => ({
                    ...prev,
                    audioClips: [...prev.audioClips, ac],
                  }));
                }}
                onUpdateTextsBatch={(updates) => {
                  const map = new Map(updates.map((u) => [u.id, u.text]));
                  commitChange((prev) => ({
                    ...prev,
                    texts: prev.texts.map((t) =>
                      map.has(t.id) ? { ...t, text: map.get(t.id)! } : t,
                    ),
                  }));
                }}
                onInsertAiVideoProject={({
                  projectTitle,
                  sceneSources,
                  captions,
                  narrationClips,
                }) => {
                  const newSources: Record<string, MediaSource> = {};
                  const newClips: TimelineClip[] = [];
                  const newAudio: AudioClip[] = [];

                  for (const s of sceneSources) {
                    newSources[s.id] = s;
                    newClips.push({
                      id: createId('clip'),
                      sourceId: s.id,
                      trimStart: 0,
                      trimEnd: s.duration,
                      speed: 1,
                      reversed: false,
                      volume: 1,
                      muted: false,
                      filters: { ...DEFAULT_FILTERS },
                      effect: 'none',
                      transitionIn: 'fade',
                      transitionDuration: 0.4,
                      keyframes: [],
                    });
                  }
                  for (const n of narrationClips) {
                    newSources[n.source.id] = n.source;
                    newAudio.push({
                      id: createId('aud'),
                      sourceId: n.source.id,
                      name: n.source.name,
                      startTime: n.startTime,
                      trimStart: 0,
                      trimEnd: n.source.duration,
                      volume: 1,
                      muted: false,
                    });
                  }
                  setSources((prev) => ({ ...prev, ...newSources }));
                  commitChange((prev) => ({
                    ...prev,
                    projectName: projectTitle,
                    aspectRatio: '9:16',
                    clips: [...prev.clips, ...newClips],
                    texts: [...prev.texts, ...captions],
                    audioClips: [...prev.audioClips, ...newAudio],
                  }));
                }}
                onApplySilenceCuts={(clipId, silences) => {
                  const clip = snapshot.clips.find((c) => c.id === clipId);
                  if (!clip) return;
                  const sorted = [...silences].sort((a, b) => a.start - b.start);
                  const pieces: TimelineClip[] = [];
                  let cursor = clip.trimStart;
                  for (const s of sorted) {
                    if (s.start > cursor + 0.15) {
                      pieces.push({
                        ...clip,
                        id: createId('clip'),
                        trimStart: cursor,
                        trimEnd: s.start,
                      });
                    }
                    cursor = Math.max(cursor, s.end);
                  }
                  if (clip.trimEnd > cursor + 0.15) {
                    pieces.push({
                      ...clip,
                      id: createId('clip'),
                      trimStart: cursor,
                      trimEnd: clip.trimEnd,
                    });
                  }
                  if (pieces.length > 0) {
                    commitChange((prev) => ({
                      ...prev,
                      clips: prev.clips.flatMap((c) =>
                        c.id === clipId ? pieces : [c],
                      ),
                    }));
                    notify(`បានកាត់ចន្លោះស្ងាត់ចំនួន ${sorted.length} កន្លែង!`, 'info');
                  }
                }}
                onApplySceneCuts={(clipId, sourceTimes) => {
                  const clip = snapshot.clips.find((c) => c.id === clipId);
                  if (!clip || sourceTimes.length === 0) return;
                  const cuts = Array.from(
                    new Set(
                      sourceTimes
                        .filter(
                          (st) => st > clip.trimStart + 0.15 && st < clip.trimEnd - 0.15,
                        )
                        .sort((a, b) => a - b),
                    ),
                  );
                  if (cuts.length === 0) return;
                  const points = [clip.trimStart, ...cuts, clip.trimEnd];
                  const pieces: TimelineClip[] = [];
                  for (let i = 0; i < points.length - 1; i++) {
                    if (points[i + 1] - points[i] > 0.1) {
                      pieces.push({
                        ...clip,
                        id: i === 0 ? clip.id : createId('clip'),
                        trimStart: points[i],
                        trimEnd: points[i + 1],
                      });
                    }
                  }
                  if (pieces.length > 1) {
                    commitChange((prev) => ({
                      ...prev,
                      clips: prev.clips.flatMap((c) =>
                        c.id === clipId ? pieces : [c],
                      ),
                    }));
                    notify(
                      t(
                        `បានបំបែកឃ្លីបជា ${pieces.length} ឈុត!`,
                        `Split clip into ${pieces.length} scenes!`,
                      ),
                      'info',
                    );
                  }
                }}
                onNotify={notify}
                onClose={() => setActiveTool(null)}
              />
            )}
          </aside>
        )}
      </main>

      {/* Multi-track Timeline */}
      <Timeline
        compact={Boolean(activeTool) && !expandTimelineOnMobile}
        onToggleCompact={() => setExpandTimelineOnMobile((v) => !v)}
        placements={placements}
        overlays={snapshot.overlays}
        texts={snapshot.texts}
        audioClips={snapshot.audioClips}
        videoEffects={snapshot.videoEffects || []}
        shapes={snapshot.shapes || []}
        sources={sources}
        totalDuration={totalDuration}
        timeChannel={timeChannel}
        selectedKind={selectedKind}
        selectedClipId={selectedClipId}
        selectedOverlayId={selectedOverlayId}
        selectedTextId={selectedTextId}
        selectedAudioId={selectedAudioId}
        selectedEffectId={selectedEffectId}
        selectedShapeId={selectedShapeId}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        canDelete={canDelete}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onDeleteSelected={handleDeleteSelected}
        onSeek={handleSeek}
        onSplit={handleSplitAtPlayhead}
        onSelectClip={(id) => {
          setSelectedKind('clip');
          setSelectedClipId(id);
        }}
        onSelectOverlay={(id) => {
          setSelectedKind('overlay');
          setSelectedOverlayId(id);
          const found = snapshotRef.current.overlays.find((o) => o.id === id);
          setActiveTool(found?.kind === 'sticker' ? 'sticker' : 'overlay');
        }}
        onSelectText={(id) => {
          setSelectedKind('text');
          setSelectedTextId(id);
          const found = snapshotRef.current.texts.find((tx) => tx.id === id);
          const isSub =
            id.startsWith('sub_') ||
            id.startsWith('srt_') ||
            Boolean(found?.subtitleStyleId);
          setActiveTool((cur) => {
            if (cur === 'captions' || cur === 'text') return cur;
            return isSub ? 'captions' : 'text';
          });
        }}
        onSelectAudio={(id) => {
          setSelectedKind('audio');
          setSelectedAudioId(id);
          setActiveTool('audio');
        }}
        onSelectEffect={(id) => {
          setSelectedKind('effect');
          setSelectedEffectId(id);
          setActiveTool('effects');
        }}
        onSelectShape={(id) => {
          setSelectedKind('shape');
          setSelectedShapeId(id);
          setActiveTool('shapes');
        }}
        onTrimClip={(clipId, trimStart, trimEnd, commit) =>
          updateInteractive(
            (prev) => ({
              ...prev,
              clips: prev.clips.map((c) =>
                c.id === clipId ? { ...c, trimStart, trimEnd } : c,
              ),
            }),
            commit,
          )
        }
        onReorderClips={(fromIdx, toIdx) => {
          if (fromIdx === toIdx) return;
          commitChange((prev) => {
            if (
              fromIdx < 0 ||
              toIdx < 0 ||
              fromIdx >= prev.clips.length ||
              toIdx >= prev.clips.length
            ) {
              return prev;
            }
            const copy = [...prev.clips];
            const [moved] = copy.splice(fromIdx, 1);
            if (!moved) return prev;
            copy.splice(toIdx, 0, moved);
            return { ...prev, clips: copy };
          });
        }}
        onUpdateOverlay={(id, patch, commit) =>
          updateInteractive(
            (prev) => ({
              ...prev,
              overlays: prev.overlays.map((o) =>
                o.id === id ? { ...o, ...patch } : o,
              ),
            }),
            commit,
          )
        }
        onUpdateText={(id, patch, commit) =>
          updateInteractive(
            (prev) => ({
              ...prev,
              texts: prev.texts.map((t) =>
                t.id === id ? { ...t, ...patch } : t,
              ),
            }),
            commit,
          )
        }
        onUpdateAudioClip={(id, patch, commit) =>
          updateInteractive(
            (prev) => ({
              ...prev,
              audioClips: prev.audioClips.map((a) =>
                a.id === id ? { ...a, ...patch } : a,
              ),
            }),
            commit,
          )
        }
        onUpdateEffect={(id, patch, commit) =>
          updateInteractive(
            (prev) => ({
              ...prev,
              videoEffects: (prev.videoEffects || []).map((e) =>
                e.id === id ? { ...e, ...patch } : e,
              ),
            }),
            commit,
          )
        }
        onUpdateShape={(id, patch, commit) =>
          updateInteractive(
            (prev) => ({
              ...prev,
              shapes: (prev.shapes || []).map((s) =>
                s.id === id ? { ...s, ...patch } : s,
              ),
            }),
            commit,
          )
        }
      />

      {/* Bottom Toolbar */}
      <Toolbar
        activeTool={activeTool}
        hasClips={hasAnyTimelineItems}
        canDelete={canDelete}
        onSelectTool={setActiveTool}
        onAddMedia={() => mediaInputRef.current?.click()}
        onSplit={handleSplitAtPlayhead}
        onDelete={handleDeleteSelected}
      />

      <ExportDialog
        open={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        onBeforeExport={() => saveProjectToIndexedDB(snapshotRef.current, sourcesRef.current)}
        aspectRatio={snapshot.aspectRatio}
        onChangeAspectRatio={(ratio: AspectRatioPreset) =>
          commitChange((prev) => ({ ...prev, aspectRatio: ratio }))
        }
        background={snapshot.background}
        placements={placements}
        overlays={snapshot.overlays}
        texts={snapshot.texts}
        audioClips={snapshot.audioClips}
        videoEffects={snapshot.videoEffects || []}
        shapes={snapshot.shapes || []}
        sources={sources}
        originalAudioVolume={snapshot.originalAudioVolume}
        originalAudioMuted={snapshot.originalAudioMuted}
        totalDuration={totalDuration}
      />

      {/* New Project Confirmation Modal */}
      {showNewProjectConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm bg-[#0E141B] border border-[#1E2A38] rounded-2xl p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-semibold text-white">
              {t('បង្កើតគម្រោងថ្មី?', 'Create New Project?')}
            </h3>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              {t(
                'គម្រោងបច្ចុប្បន្ននឹងត្រូវសម្អាតចេញ ដើម្បីចាប់ផ្តើមគម្រោងវីដេអូថ្មី។',
                'This clears the current timeline to start a fresh project.',
              )}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewProjectConfirm(false)}
                className="min-h-[38px] px-4 rounded-xl bg-[#16202B] text-[#CBD5E1] text-xs font-medium cursor-pointer"
              >
                {t('បោះបង់', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleNewProject}
                className="min-h-[38px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
              >
                {t('បង្កើតថ្មី', 'Reset & Start')}
              </button>
            </div>
          </div>
        </div>
      )}

      {isImporting && (
        <div className="fixed inset-0 z-40 bg-black/55 flex items-center justify-center">
          <div className="bg-[#0E141B] border border-[#1E2A38] rounded-2xl px-5 py-4 flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-[#14B8A6]" />
            <span className="text-sm text-white">{t('កំពុងផ្ទុកឯកសារ...', 'Loading media files...')}</span>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`fixed bottom-16 left-1/2 -translate-x-1/2 z-50 max-w-sm w-[calc(100%-24px)] px-4 py-2.5 rounded-xl border text-xs font-medium text-center shadow-xl pointer-events-none ${
            toast.type === 'error'
              ? 'bg-rose-950/90 border-rose-800 text-rose-100'
              : 'bg-[#0F1E22]/95 border-[#14B8A6]/40 text-[#CCFBF1]'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
