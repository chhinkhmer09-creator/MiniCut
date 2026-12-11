import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bookmark,
  Captions,
  Check,
  Copy,
  Download,
  Edit3,
  FileText,
  Languages,
  Loader2,
  Merge,
  Mic,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  Scissors,
  Square,
  Star,
  Trash2,
  Type as TypeIcon,
  Upload,
  X,
} from 'lucide-react';
import {
  AudioClip,
  ClipPlacement,
  CustomFontAsset,
  MediaSource,
  OverlayItem,
  TextAnimation,
  TextOverlay,
} from '../types/editor';
import {
  blobToAudioForAi,
  extractTimelineAudioForAi,
} from '../utils/audioAnalysis';
import { useLocale } from '../utils/i18n';
import {
  BUILTIN_KHMER_FONTS,
  KHMER_FONT_CATEGORIES,
  KhmerFontCategory,
} from '../utils/khmerFonts';
import {
  buildKhmerTextDomStyle,
  evaluateTextAnimation,
  splitKhmerGraphemes,
  splitKhmerWords,
  TEXT_ANIMATION_OPTIONS,
} from '../utils/khmerTypography';
import {
  exportOverlaysToSrt,
  exportOverlaysToTxt,
  parseSrtToOverlays,
  parseTxtToOverlays,
} from '../utils/srt';
import {
  CustomSavedSubtitleStyle,
  loadCustomSavedSubtitleStyles,
  loadFavoriteSubtitleStyleIds,
  saveCustomSavedSubtitleStyles,
  SUBTITLE_CATEGORIES,
  SUBTITLE_STYLES_CATALOG,
  SubtitleCategoryId,
  SubtitleStylePreset,
  toggleFavoriteSubtitleStyleId,
} from '../utils/subtitleStyles';
import { clamp, formatTime } from '../utils/time';
import { createId } from '../utils/video';

type SubtitleStudioTab = 'styles' | 'create' | 'edit' | 'animate';
type StyleFilter = 'all' | 'favorites' | 'saved' | SubtitleCategoryId;

interface DraftCue {
  id: string;
  startTime: number;
  endTime: number;
  text: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SubtitlePanelProps {
  placements: ClipPlacement[];
  overlays: OverlayItem[];
  audioClips: AudioClip[];
  sources: Record<string, MediaSource>;
  originalAudioVolume: number;
  originalAudioMuted: boolean;
  totalDuration: number;
  texts: TextOverlay[];
  selectedText: TextOverlay | null;
  customFonts: CustomFontAsset[];
  getCurrentTime: () => number;
  onSelectText: (id: string) => void;
  onAddCaptions: (captions: TextOverlay[]) => void;
  onAddManualSubtitle: (patch?: Partial<TextOverlay>, text?: string) => void;
  onUpdateText: (id: string, patch: Partial<TextOverlay>, commit: boolean) => void;
  onUpdateAllTexts: (patch: Partial<TextOverlay>, commit?: boolean) => void;
  onDuplicateText: (id: string) => void;
  onReplaceTexts: (nextTexts: TextOverlay[]) => void;
  onDeleteText: (id: string) => void;
  onClearAllTexts: () => void;
  onUploadFontFile: (file: File) => Promise<CustomFontAsset | null>;
  onDeleteCustomFont: (id: string) => void;
  onSeek: (t: number) => void;
  onStartPlay: () => void;
  onStopPlay: () => void;
  onLiveDraftChange: (draft: string | null) => void;
  onNotify: (msg: string, type?: 'info' | 'error') => void;
  onClose: () => void;
}

const SOLID_COLORS = [
  '#FFFFFF',
  '#FACC15',
  '#2DD4BF',
  '#FB7185',
  '#38BDF8',
  '#F97316',
  '#A855F7',
  '#000000',
];

const BG_COLOR_PRESETS = [
  { label: 'ថ្លា', value: 'transparent' },
  { label: 'ខ្មៅ 80%', value: 'rgba(10,13,17,0.8)' },
  { label: 'ងងឹត 92%', value: 'rgba(2,6,23,0.92)' },
  { label: 'ស 92%', value: 'rgba(255,255,255,0.92)' },
  { label: 'លឿង 92%', value: 'rgba(250,204,21,0.92)' },
  { label: 'ផ្កាឈូក 85%', value: 'rgba(190,24,93,0.85)' },
  { label: 'បៃតង 82%', value: 'rgba(15,118,110,0.82)' },
];

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([`\uFEFF${content}`], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function splitTextAtMidpoint(raw: string): [string, string] {
  const text = raw.trim();
  if (!text) return [raw, ''];
  const tokens = splitKhmerWords(text);
  if (tokens.length >= 2) {
    const halfChars = Math.floor(text.length / 2);
    let bestSplit = 1;
    let bestDiff = Infinity;
    let acc = 0;
    for (let i = 0; i < tokens.length - 1; i++) {
      acc += tokens[i].length;
      const diff = Math.abs(acc - halfChars);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestSplit = i + 1;
      }
    }
    const left = tokens.slice(0, bestSplit).join('').trim();
    const right = tokens.slice(bestSplit).join('').trim();
    if (left && right) return [left, right];
  }
  const clusters = splitKhmerGraphemes(text);
  if (clusters.length >= 2) {
    const mid = Math.ceil(clusters.length / 2);
    return [clusters.slice(0, mid).join('').trim(), clusters.slice(mid).join('').trim()];
  }
  return [text, ''];
}

export const SubtitlePanel: React.FC<SubtitlePanelProps> = ({
  placements,
  overlays,
  audioClips,
  sources,
  originalAudioVolume,
  originalAudioMuted,
  totalDuration,
  texts,
  selectedText,
  customFonts,
  getCurrentTime,
  onSelectText,
  onAddCaptions,
  onAddManualSubtitle,
  onUpdateText,
  onUpdateAllTexts,
  onDuplicateText,
  onReplaceTexts,
  onDeleteText,
  onClearAllTexts,
  onUploadFontFile,
  onDeleteCustomFont,
  onSeek,
  onStartPlay,
  onStopPlay,
  onLiveDraftChange,
  onNotify,
  onClose,
}) => {
  const { t } = useLocale();
  const [studioTab, setStudioTab] = useState<SubtitleStudioTab>('styles');
  const [lang, setLang] = useState<'km' | 'auto' | 'en'>('km');
  const [translateLang, setTranslateLang] = useState<'km' | 'en' | 'zh' | 'th'>('km');

  const [styleSearch, setStyleSearch] = useState('');
  const [styleFilter, setStyleFilter] = useState<StyleFilter>('all');
  const [activeStyleId, setActiveStyleId] = useState<string>(
    SUBTITLE_STYLES_CATALOG[0]?.id || '',
  );
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    loadFavoriteSubtitleStyleIds(),
  );
  const [customSavedStyles, setCustomSavedStyles] = useState<CustomSavedSubtitleStyle[]>(
    () => loadCustomSavedSubtitleStyles(),
  );

  const [editTarget, setEditTarget] = useState<'selected' | 'all'>('all');
  const [fontCat, setFontCat] = useState<KhmerFontCategory>('all');
  const [fontSearch, setFontSearch] = useState('');
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewLocalT, setPreviewLocalT] = useState(1.2);
  const [includeTxtTimestamps, setIncludeTxtTimestamps] = useState(false);

  const [busy, setBusy] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [listening, setListening] = useState(false);
  const [pendingDrafts, setPendingDrafts] = useState<DraftCue[] | null>(null);

  const importFileRef = useRef<HTMLInputElement | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechCountRef = useRef(0);
  const phraseStartTimeRef = useRef(0);
  const micStartTimeRef = useRef(0);
  const wantListeningRef = useRef(false);

  const activeStylePreset: SubtitleStylePreset = useMemo(() => {
    return (
      SUBTITLE_STYLES_CATALOG.find((s) => s.id === activeStyleId) ||
      SUBTITLE_STYLES_CATALOG[0]
    );
  }, [activeStyleId]);

  const activeCustomPreset = useMemo(
    () => customSavedStyles.find((s) => s.id === activeStyleId) || null,
    [activeStyleId, customSavedStyles],
  );

  // Sync edit target automatically when user clicks a cue
  useEffect(() => {
    if (selectedText) {
      setEditTarget('selected');
    } else if (texts.length > 0) {
      setEditTarget('all');
    }
  }, [selectedText?.id, texts.length]);

  // Animate the live specimen preview box when previewPlaying is active
  useEffect(() => {
    if (!previewPlaying) {
      setPreviewLocalT(1.3);
      return;
    }
    let rafId = 0;
    const startMs = performance.now();
    const tick = (now: number) => {
      const elapsed = ((now - startMs) / 1000) % 2.8;
      setPreviewLocalT(elapsed);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [previewPlaying]);

  const currentWorkingPatch = useMemo<Partial<TextOverlay>>(() => {
    if (editTarget === 'selected' && selectedText) {
      return selectedText;
    }
    if (activeCustomPreset) {
      return activeCustomPreset.patch;
    }
    if (texts.length > 0 && !activeStyleId) {
      return texts[0];
    }
    return activeStylePreset.patch;
  }, [activeCustomPreset, activeStyleId, activeStylePreset, editTarget, selectedText, texts]);

  const specimenOverlay = useMemo<TextOverlay>(() => {
    const patch =
      activeCustomPreset?.patch ||
      activeStylePreset?.patch ||
      {};
    const base: TextOverlay = {
      id: 'subtitle-specimen',
      text:
        (editTarget === 'selected' && selectedText?.text) ||
        activeCustomPreset?.sampleKm ||
        activeStylePreset?.sampleKm ||
        'សួស្តីកម្ពុជា · ស្ទូឌីយោសាប់ថៃថល MiniCut',
      x: 0.5,
      y: 0.83,
      scale: 1,
      rotation: 0,
      fontFamily: '"Noto Sans Khmer", sans-serif',
      fontSize: 40,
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
      glowColor: '#2DD4BF',
      glowBlur: 18,
      depth3d: 0,
      depth3dColor: '#0F172A',
      opacity: 1,
      letterSpacing: 0,
      lineHeight: 1.48,
      bgEnabled: true,
      bgColor: 'rgba(10,13,17,0.75)',
      bgRadius: 10,
      boxWidth: 88,
      boxPaddingY: 10,
      maxLines: 2,
      align: 'center',
      animation: 'pop',
      animationDuration: 0.5,
      karaokeColor: '#FACC15',
      startTime: 0,
      endTime: 2.8,
      ...(selectedText && editTarget === 'selected' ? selectedText : patch),
    };
    return base;
  }, [activeCustomPreset, activeStylePreset, editTarget, selectedText]);

  const makeCaptionItem = (
    text: string,
    startTime: number,
    endTime: number,
    customPatch?: Partial<TextOverlay>,
  ): TextOverlay => {
    const stylePatch = customPatch || activeCustomPreset?.patch || activeStylePreset.patch;
    return {
      id: createId('sub'),
      text: text.trim(),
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
      bgEnabled: true,
      bgColor: 'rgba(10,13,17,0.76)',
      bgRadius: 10,
      boxWidth: 86,
      boxPaddingY: 10,
      maxLines: 2,
      align: 'center',
      animation: 'pop',
      animationDuration: 0.5,
      karaokeColor: '#FACC15',
      ...stylePatch,
      startTime: Math.max(0, startTime),
      endTime: Math.max(startTime + 0.35, endTime),
    };
  };

  const applyPropertyPatch = (patch: Partial<TextOverlay>, commit = true) => {
    if (editTarget === 'selected' && selectedText) {
      onUpdateText(selectedText.id, patch, commit);
      return;
    }
    if (texts.length > 0) {
      onUpdateAllTexts(patch, commit);
      return;
    }
    // No subtitles on timeline yet: create one automatically so user sees live feedback
    onAddManualSubtitle({ ...activeStylePreset.patch, ...patch }, activeStylePreset.sampleKm);
  };

  const commitActiveSlider = () => {
    if (texts.length === 0) return;
    applyPropertyPatch({}, true);
  };

  const handleUseStylePreset = (presetPatch: Partial<TextOverlay>, sampleKm: string, styleId: string) => {
    setActiveStyleId(styleId);
    const cleanPatch: Partial<TextOverlay> = {
      fontFamily: presetPatch.fontFamily ?? '"Noto Sans Khmer", sans-serif',
      fontSize: presetPatch.fontSize ?? 40,
      fontWeight: presetPatch.fontWeight ?? 700,
      color: presetPatch.color ?? '#FFFFFF',
      gradientEnabled: presetPatch.gradientEnabled ?? false,
      gradientFrom: presetPatch.gradientFrom,
      gradientTo: presetPatch.gradientTo,
      gradientAngle: presetPatch.gradientAngle,
      strokeColor: presetPatch.strokeColor ?? '#000000',
      strokeWidth: presetPatch.strokeWidth ?? 0,
      shadowEnabled: presetPatch.shadowEnabled ?? false,
      shadowColor: presetPatch.shadowColor,
      shadowBlur: presetPatch.shadowBlur,
      glowEnabled: presetPatch.glowEnabled ?? false,
      glowColor: presetPatch.glowColor,
      glowBlur: presetPatch.glowBlur,
      depth3d: presetPatch.depth3d ?? 0,
      depth3dColor: presetPatch.depth3dColor,
      bgEnabled: presetPatch.bgEnabled ?? false,
      bgColor: presetPatch.bgColor ?? 'transparent',
      bgRadius: presetPatch.bgRadius ?? 10,
      boxWidth: presetPatch.boxWidth ?? 86,
      boxPaddingY: presetPatch.boxPaddingY ?? 10,
      maxLines: presetPatch.maxLines ?? 2,
      letterSpacing: presetPatch.letterSpacing ?? 0,
      lineHeight: presetPatch.lineHeight ?? 1.48,
      animation: presetPatch.animation ?? 'pop',
      karaokeColor: presetPatch.karaokeColor ?? '#FACC15',
      subtitleStyleId: styleId,
    };

    if (editTarget === 'selected' && selectedText) {
      onUpdateText(selectedText.id, cleanPatch, true);
      onNotify(t('បានអនុវត្តស្ទាយលើសាប់ថៃថលជ្រើស!', 'Applied style to selected subtitle!'), 'info');
    } else if (texts.length > 0) {
      onUpdateAllTexts(cleanPatch);
      onNotify(t('បានអនុវត្តស្ទាយលើសាប់ថៃថលទាំងអស់!', 'Applied style to all subtitles!'), 'info');
    } else {
      onAddManualSubtitle(cleanPatch, sampleKm);
      onNotify(t('បានបន្ថែមសាប់ថៃថលថ្មីជាមួយស្ទាយនេះ!', 'Added subtitle with this style!'), 'info');
    }
  };

  const handleToggleFavorite = (id: string) => {
    setFavoriteIds((prev) => {
      const wasFav = prev.includes(id);
      const next = toggleFavoriteSubtitleStyleId(prev, id);
      onNotify(
        wasFav
          ? t('បានដកចេញពីស្ទាយដែលចូលចិត្ត', 'Removed from favorites')
          : t('បានរក្សាទុកស្ទាយដែលចូលចិត្ត ★', 'Saved to favorite styles ★'),
        'info',
      );
      return next;
    });
  };

  const handleSaveCustomStyle = () => {
    const source = specimenOverlay;
    const newPreset: CustomSavedSubtitleStyle = {
      id: createId('substyle'),
      name: t(
        `ស្ទាយផ្ទាល់ខ្លួន #${customSavedStyles.length + 1}`,
        `Custom Style #${customSavedStyles.length + 1}`,
      ),
      sampleKm: source.text.slice(0, 48) || 'សួស្តីកម្ពុជា MiniCut',
      createdAt: Date.now(),
      patch: {
        fontFamily: source.fontFamily,
        fontSize: source.fontSize,
        fontWeight: source.fontWeight,
        color: source.color,
        gradientEnabled: source.gradientEnabled,
        gradientFrom: source.gradientFrom,
        gradientTo: source.gradientTo,
        gradientAngle: source.gradientAngle,
        strokeColor: source.strokeColor,
        strokeWidth: source.strokeWidth,
        shadowEnabled: source.shadowEnabled,
        shadowColor: source.shadowColor,
        shadowBlur: source.shadowBlur,
        glowEnabled: source.glowEnabled,
        glowColor: source.glowColor,
        glowBlur: source.glowBlur,
        depth3d: source.depth3d,
        depth3dColor: source.depth3dColor,
        bgEnabled: source.bgEnabled,
        bgColor: source.bgColor,
        bgRadius: source.bgRadius,
        boxWidth: source.boxWidth,
        boxPaddingY: source.boxPaddingY,
        maxLines: source.maxLines,
        letterSpacing: source.letterSpacing,
        lineHeight: source.lineHeight,
        animation: source.animation,
        karaokeColor: source.karaokeColor,
      },
    };
    const next = [newPreset, ...customSavedStyles];
    setCustomSavedStyles(next);
    saveCustomSavedSubtitleStyles(next);
    setActiveStyleId(newPreset.id);
    onNotify(t('បានរក្សាទុកស្ទាយដែលចូលចិត្តផ្ទាល់ខ្លួន!', 'Saved your custom favorite style!'), 'info');
  };

  const stopMicResources = () => {
    wantListeningRef.current = false;
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    recRef.current = null;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    onLiveDraftChange(null);
    setListening(false);
  };

  useEffect(() => {
    return () => {
      wantListeningRef.current = false;
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      onLiveDraftChange(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAutoCaptionsFromVideo = async () => {
    if (!navigator.onLine) {
      onNotify(
        t(
          'ការបម្លែងសំឡេងវីដេអូទៅជាសាប់ថៃថលស្វ័យប្រវត្តិត្រូវការភ្ជាប់អ៊ីនធឺណិត។',
          'Auto captions require an internet connection.',
        ),
        'error',
      );
      return;
    }
    if (placements.length === 0 || totalDuration <= 0) {
      onNotify(t('សូមនាំចូលវីដេអូជាមុនសិន។', 'Please import a video first.'), 'error');
      return;
    }

    setBusy(true);
    try {
      const extracted = await extractTimelineAudioForAi({
        totalDuration,
        placements,
        overlays,
        audioClips,
        sources,
        originalAudioVolume,
        originalAudioMuted,
      });

      if (!extracted) {
        onNotify(
          t(
            'វីដេអូនេះមិនមានសំឡេងនិយាយទេ — សូមសាកល្បងប៊ូតុង «និយាយផ្ទាល់តាមមីក្រូហ្វូន»!',
            'No speech audio found in this video — try Live Microphone!',
          ),
          'error',
        );
        return;
      }

      const res = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: extracted.base64,
          mimeType: extracted.mimeType,
          durationSec: extracted.durationSec,
          language: lang,
          speechSegments: extracted.speechSegments,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || t('បរាជ័យក្នុងការបង្កើតសាប់ថៃថល', 'Failed to generate captions'),
        );
      }

      const rawCaptions = (data.captions || []) as Array<{
        startTime: number;
        endTime: number;
        text: string;
      }>;

      if (rawCaptions.length === 0) {
        onNotify(
          t('មិនរកឃើញសំឡេងនិយាយក្នុងវីដេអូនេះទេ។', 'No speech detected in this video.'),
          'error',
        );
        return;
      }

      const drafts: DraftCue[] = rawCaptions
        .filter((c) => c.text && c.text.trim())
        .map((c) => {
          const s = clamp(c.startTime, 0, Math.max(0, totalDuration - 0.25));
          const e = clamp(c.endTime, s + 0.3, totalDuration);
          return {
            id: createId('draft'),
            startTime: Number(s.toFixed(2)),
            endTime: Number(e.toFixed(2)),
            text: c.text.trim(),
          };
        });

      setPendingDrafts(drafts);
      onNotify(
        t(
          `បង្កើតបាន ${drafts.length} ឃ្លា — សូមពិនិត្យ និងកែប្រែមុនរក្សាទុកដាក់លើវីដេអូ!`,
          `Generated ${drafts.length} draft cues — review & edit before saving!`,
        ),
        'info',
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : t('មានបញ្ហាក្នុងការបង្កើតសាប់ថៃថល។', 'Subtitle generation failed.'),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDraftsToTimeline = () => {
    if (!pendingDrafts || pendingDrafts.length === 0) return;
    const mapped = pendingDrafts
      .filter((d) => d.text.trim())
      .map((d) => makeCaptionItem(d.text, d.startTime, d.endTime));
    if (mapped.length === 0) return;
    onAddCaptions(mapped);
    onSelectText(mapped[0].id);
    setPendingDrafts(null);
    onNotify(
      t(
        `បានរក្សាទុកសាប់ថៃថល ${mapped.length} ឃ្លាដាក់លើវីដេអូរួចរាល់!`,
        `Saved ${mapped.length} subtitles onto the timeline!`,
      ),
      'info',
    );
  };

  const handleTranslateSubtitles = async () => {
    if (!navigator.onLine) {
      onNotify(
        t('ការបកប្រែសាប់ថៃថលត្រូវការភ្ជាប់អ៊ីនធឺណិត។', 'Translation requires internet connection.'),
        'error',
      );
      return;
    }
    const sourceRows =
      pendingDrafts && pendingDrafts.length > 0
        ? pendingDrafts.map((d) => ({ id: d.id, text: d.text }))
        : texts.map((tx) => ({ id: tx.id, text: tx.text }));

    if (sourceRows.length === 0) {
      onNotify(
        t('សូមបង្កើត ឬបន្ថែមសាប់ថៃថលជាមុនសិន មុននឹងបកប្រែ។', 'Add or generate subtitles before translating.'),
        'error',
      );
      return;
    }

    setTranslating(true);
    try {
      const res = await fetch('/api/ai/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          captions: sourceRows,
          targetLanguage: translateLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('ការបកប្រែបរាជ័យ', 'Translation failed'));
      }
      const translated = (
        data.translations ||
        data.captions ||
        []
      ) as Array<{ id: string; translatedText?: string; text?: string }>;
      const map = new Map<string, string>();
      for (const item of translated) {
        const nextText = item.translatedText ?? item.text;
        if (item.id && typeof nextText === 'string' && nextText.length > 0) {
          map.set(item.id, nextText);
        }
      }

      if (pendingDrafts && pendingDrafts.length > 0) {
        setPendingDrafts((prev) =>
          prev
            ? prev.map((d) => (map.has(d.id) ? { ...d, text: map.get(d.id)! } : d))
            : null,
        );
      } else {
        onReplaceTexts(
          texts.map((tx) => (map.has(tx.id) ? { ...tx, text: map.get(tx.id)! } : tx)),
        );
      }
      onNotify(
        t(`បានបកប្រែសាប់ថៃថល ${translated.length} ឃ្លាដោយជោគជ័យ!`, `Translated ${translated.length} subtitles!`),
        'info',
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : t('មានបញ្ហាក្នុងការបកប្រែ។', 'Translation error.'),
        'error',
      );
    } finally {
      setTranslating(false);
    }
  };

  const handleToggleLiveMic = async () => {
    if (listening) {
      onStopPlay();
      stopMicResources();
      return;
    }

    wantListeningRef.current = true;
    const startT = getCurrentTime();
    micStartTimeRef.current = startT;
    phraseStartTimeRef.current = startT;
    speechCountRef.current = 0;
    chunksRef.current = [];

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    let stream: MediaStream | null = null;
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
      }
    } catch {
      if (!SpeechRec) {
        wantListeningRef.current = false;
        onNotify(
          t('មិនអាចបើកមីក្រូហ្វូនបានទេ។ សូមអនុញ្ញាតសិទ្ធិមីក្រូហ្វូន។', 'Microphone permission denied.'),
          'error',
        );
        return;
      }
    }

    if (stream && typeof MediaRecorder !== 'undefined') {
      try {
        const rec = new MediaRecorder(stream);
        rec.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        rec.onstop = async () => {
          const blobs = chunksRef.current;
          chunksRef.current = [];
          if (speechCountRef.current > 0 || blobs.length === 0 || !navigator.onLine) {
            return;
          }
          setBusy(true);
          try {
            const fullBlob = new Blob(blobs, { type: blobs[0]?.type || 'audio/webm' });
            const audioData = await blobToAudioForAi(fullBlob);
            const res = await fetch('/api/ai/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                audioBase64: audioData.base64,
                mimeType: audioData.mimeType,
                durationSec: audioData.durationSec,
                language: lang === 'en' ? 'en' : 'km',
                speechSegments: audioData.speechSegments,
              }),
            });
            const data = await res.json();
            if (res.ok && Array.isArray(data.captions) && data.captions.length > 0) {
              const offset = micStartTimeRef.current;
              const items = (
                data.captions as Array<{ startTime: number; endTime: number; text: string }>
              )
                .filter((c) => c.text && c.text.trim())
                .map((c) => {
                  const s = offset + c.startTime;
                  const rawE = Math.max(s + 0.35, offset + c.endTime);
                  const e =
                    totalDuration > 0 && s < totalDuration
                      ? Math.min(totalDuration, rawE)
                      : rawE;
                  return makeCaptionItem(c.text, s, e);
                });
              if (items.length > 0) {
                onAddCaptions(items);
                onNotify(
                  t(`បានបន្ថែមសាប់ថៃថលពីសំឡេងនិយាយ ${items.length} ឃ្លា!`, `Added ${items.length} speech captions!`),
                  'info',
                );
              }
            }
          } catch {
            // ignore fallback transcription error
          } finally {
            setBusy(false);
          }
        };
        recorderRef.current = rec;
        rec.start(250);
      } catch {
        // ignore MediaRecorder errors
      }
    }

    if (SpeechRec) {
      const sr = new SpeechRec();
      sr.lang = lang === 'en' ? 'en-US' : 'km-KH';
      sr.continuous = true;
      sr.interimResults = true;

      sr.onresult = (ev) => {
        let interimText = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const r = ev.results[i];
          const txt = r[0]?.transcript?.trim() || '';
          if (!txt) continue;
          if (r.isFinal) {
            const nowT = Math.max(phraseStartTimeRef.current + 0.45, getCurrentTime());
            const item = makeCaptionItem(txt, phraseStartTimeRef.current, nowT);
            onAddCaptions([item]);
            speechCountRef.current += 1;
            phraseStartTimeRef.current = nowT;
          } else {
            if (!interimText) {
              phraseStartTimeRef.current = Math.max(
                phraseStartTimeRef.current,
                getCurrentTime() - 0.15,
              );
            }
            interimText += (interimText ? ' ' : '') + txt;
          }
        }
        onLiveDraftChange(interimText || null);
      };

      sr.onerror = () => {
        onLiveDraftChange(null);
      };

      sr.onend = () => {
        onLiveDraftChange(null);
        if (wantListeningRef.current && recRef.current === sr) {
          window.setTimeout(() => {
            if (!wantListeningRef.current || recRef.current !== sr) return;
            try {
              sr.start();
            } catch {
              // ignore restart error
            }
          }, 120);
        }
      };

      try {
        sr.start();
        recRef.current = sr;
      } catch {
        // ignore
      }
    }

    setListening(true);
    if (totalDuration > 0) {
      onStartPlay();
    }
    onNotify(
      t('សូមនិយាយជាភាសាខ្មែរ — សាប់ថៃថលនឹងលោតឡើងតាមសំឡេង!', 'Speak into your mic — captions will appear live!'),
      'info',
    );
  };

  const handleImportSrtOrTxt = async (file: File) => {
    try {
      const content = await file.text();
      const lower = file.name.toLowerCase();
      const baseStyle = activeCustomPreset?.patch || activeStylePreset.patch;
      const parsed =
        lower.endsWith('.srt')
          ? parseSrtToOverlays(content, baseStyle)
          : parseTxtToOverlays(content, totalDuration, baseStyle);

      if (parsed.length === 0) {
        onNotify(
          t('ឯកសារមិនមានទិន្នន័យសាប់ថៃថលត្រឹមត្រូវទេ។', 'No valid subtitle lines found in this file.'),
          'error',
        );
        return;
      }
      onAddCaptions(parsed);
      onSelectText(parsed[0].id);
      onNotify(
        t(`បាននាំចូលសាប់ថៃថលចំនួន ${parsed.length} ឃ្លា!`, `Imported ${parsed.length} subtitles!`),
        'info',
      );
    } catch {
      onNotify(t('មិនអាចអានឯកសារសាប់ថៃថលបានទេ។', 'Could not read subtitle file.'), 'error');
    }
  };

  const handleExportSrt = () => {
    if (texts.length === 0) {
      onNotify(t('មិនទាន់មានសាប់ថៃថលសម្រាប់នាំចេញ .srt ទេ។', 'No subtitles to export.'), 'error');
      return;
    }
    downloadTextFile(
      `minicut-subtitles-${Date.now()}.srt`,
      exportOverlaysToSrt(texts),
      'application/x-subrip;charset=utf-8',
    );
    onNotify(t('បាននាំចេញឯកសារ .srt រួចរាល់!', 'Exported .srt subtitle file!'), 'info');
  };

  const handleExportTxt = () => {
    if (texts.length === 0) {
      onNotify(t('មិនទាន់មានសាប់ថៃថលសម្រាប់នាំចេញ .txt ទេ។', 'No subtitles to export.'), 'error');
      return;
    }
    downloadTextFile(
      `minicut-subtitles-${Date.now()}.txt`,
      exportOverlaysToTxt(texts, includeTxtTimestamps),
      'text/plain;charset=utf-8',
    );
    onNotify(t('បាននាំចេញឯកសារ .txt រួចរាល់!', 'Exported .txt subtitle file!'), 'info');
  };

  const handleSplitTimelineCue = (cueId: string) => {
    const idx = texts.findIndex((item) => item.id === cueId);
    if (idx === -1) return;
    const cue = texts[idx];
    const [leftText, rightText] = splitTextAtMidpoint(cue.text);
    const dur = Math.max(0.4, cue.endTime - cue.startTime);
    const mid = Number((cue.startTime + dur / 2).toFixed(2));
    if (mid <= cue.startTime + 0.15 || cue.endTime <= mid + 0.15) {
      onNotify(t('ឃ្លានេះខ្លីពេកមិនអាចបំបែកបានទេ។', 'Cue is too short to split.'), 'error');
      return;
    }
    const left: TextOverlay = {
      ...cue,
      text: leftText || cue.text,
      endTime: mid,
    };
    const right: TextOverlay = {
      ...cue,
      id: createId('sub'),
      text: rightText || cue.text,
      startTime: mid,
    };
    const next = [...texts];
    next.splice(idx, 1, left, right);
    onReplaceTexts(next);
    onSelectText(right.id);
    onNotify(t('បានបំបែកឃ្លាសាប់ថៃថលជាពីរ!', 'Split subtitle phrase into two!'), 'info');
  };

  const handleMergeTimelineCueWithNext = (cueId: string) => {
    const sorted = [...texts].sort((a, b) => a.startTime - b.startTime);
    const sIdx = sorted.findIndex((item) => item.id === cueId);
    if (sIdx === -1 || sIdx >= sorted.length - 1) {
      onNotify(t('មិនមានឃ្លាបន្ទាប់ដើម្បីបញ្ចូលគ្នាទេ។', 'No next subtitle phrase to merge with.'), 'error');
      return;
    }
    const cur = sorted[sIdx];
    const nxt = sorted[sIdx + 1];
    const merged: TextOverlay = {
      ...cur,
      text: `${cur.text.trim()} ${nxt.text.trim()}`.trim(),
      startTime: Math.min(cur.startTime, nxt.startTime),
      endTime: Math.max(cur.endTime, nxt.endTime),
    };
    const nextList = texts
      .filter((item) => item.id !== nxt.id)
      .map((item) => (item.id === cur.id ? merged : item));
    onReplaceTexts(nextList);
    onSelectText(merged.id);
    onNotify(t('បានបញ្ចូលឃ្លាទាំងពីរជាមួយគ្នា!', 'Merged subtitle phrases!'), 'info');
  };

  const handleSplitDraft = (draftId: string) => {
    setPendingDrafts((prev) => {
      if (!prev) return prev;
      const idx = prev.findIndex((d) => d.id === draftId);
      if (idx === -1) return prev;
      const d = prev[idx];
      const [lTxt, rTxt] = splitTextAtMidpoint(d.text);
      const mid = Number(((d.startTime + d.endTime) / 2).toFixed(2));
      if (mid <= d.startTime + 0.15 || d.endTime <= mid + 0.15) return prev;
      const copy = [...prev];
      copy.splice(
        idx,
        1,
        { ...d, text: lTxt || d.text, endTime: mid },
        { id: createId('draft'), startTime: mid, endTime: d.endTime, text: rTxt || d.text },
      );
      return copy;
    });
  };

  const handleMergeDraftWithNext = (draftId: string) => {
    setPendingDrafts((prev) => {
      if (!prev) return prev;
      const idx = prev.findIndex((d) => d.id === draftId);
      if (idx === -1 || idx >= prev.length - 1) return prev;
      const cur = prev[idx];
      const nxt = prev[idx + 1];
      const copy = [...prev];
      copy.splice(idx, 2, {
        ...cur,
        text: `${cur.text.trim()} ${nxt.text.trim()}`.trim(),
        endTime: Math.max(cur.endTime, nxt.endTime),
      });
      return copy;
    });
  };

  const filteredStyles = useMemo(() => {
    const q = styleSearch.trim().toLowerCase();
    return SUBTITLE_STYLES_CATALOG.filter((style) => {
      if (styleFilter === 'favorites' && !favoriteIds.includes(style.id)) return false;
      if (
        styleFilter !== 'all' &&
        styleFilter !== 'favorites' &&
        styleFilter !== 'saved' &&
        style.categoryId !== styleFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        style.keywords.toLowerCase().includes(q) ||
        style.sampleKm.toLowerCase().includes(q) ||
        style.nameKm.toLowerCase().includes(q) ||
        style.nameEn.toLowerCase().includes(q)
      );
    });
  }, [favoriteIds, styleFilter, styleSearch]);

  const filteredCustomFonts = useMemo(() => {
    const q = fontSearch.trim().toLowerCase();
    if (fontCat !== 'all' && fontCat !== 'custom') return [];
    return customFonts.filter((f) => !q || f.name.toLowerCase().includes(q));
  }, [customFonts, fontCat, fontSearch]);

  const filteredBuiltinFonts = useMemo(() => {
    if (fontCat === 'custom') return [];
    const q = fontSearch.trim().toLowerCase();
    return BUILTIN_KHMER_FONTS.filter((f) => {
      if (fontCat !== 'all' && f.category !== fontCat) return false;
      if (!q) return true;
      return f.nameKm.toLowerCase().includes(q) || f.nameEn.toLowerCase().includes(q);
    });
  }, [fontCat, fontSearch]);

  const sortedTexts = useMemo(
    () => [...texts].sort((a, b) => a.startTime - b.startTime),
    [texts],
  );

  // Compute live specimen preview rendering
  const specimenAnim = evaluateTextAnimation(
    specimenOverlay,
    previewPlaying ? previewLocalT : Math.max(1.2, specimenOverlay.animationDuration ?? 0.6),
    0.44,
  );
  const specimenStyles = buildKhmerTextDomStyle(specimenOverlay, 0.44);
  const specimenIsFav = favoriteIds.includes(activeStyleId);

  const curFontSize = currentWorkingPatch.fontSize ?? 40;
  const curFontWeight = currentWorkingPatch.fontWeight ?? 700;
  const curPosX = currentWorkingPatch.x ?? 0.5;
  const curPosY = currentWorkingPatch.y ?? 0.83;
  const curOpacity = currentWorkingPatch.opacity ?? 1;
  const curStrokeW = currentWorkingPatch.strokeWidth ?? 0;
  const curStrokeCol = currentWorkingPatch.strokeColor ?? '#000000';
  const curColor = currentWorkingPatch.color ?? '#FFFFFF';
  const curGradOn = Boolean(currentWorkingPatch.gradientEnabled);
  const curGradFrom = currentWorkingPatch.gradientFrom ?? '#FDE047';
  const curGradTo = currentWorkingPatch.gradientTo ?? '#F97316';
  const curGradAngle = currentWorkingPatch.gradientAngle ?? 90;
  const curShadowOn = Boolean(currentWorkingPatch.shadowEnabled);
  const curShadowCol = currentWorkingPatch.shadowColor ?? 'rgba(0,0,0,0.85)';
  const curShadowBlur = currentWorkingPatch.shadowBlur ?? 10;
  const curGlowOn = Boolean(currentWorkingPatch.glowEnabled);
  const curGlowCol = currentWorkingPatch.glowColor ?? '#2DD4BF';
  const curGlowBlur = currentWorkingPatch.glowBlur ?? 18;
  const curDepth3d = currentWorkingPatch.depth3d ?? 0;
  const curDepth3dCol = currentWorkingPatch.depth3dColor ?? '#0F172A';
  const curBgOn = Boolean(currentWorkingPatch.bgEnabled);
  const curBgColor = currentWorkingPatch.bgColor ?? 'rgba(10,13,17,0.78)';
  const curBgRadius = currentWorkingPatch.bgRadius ?? 10;
  const curBoxWidth = currentWorkingPatch.boxWidth ?? 86;
  const curBoxPaddingY = currentWorkingPatch.boxPaddingY ?? 10;
  const curMaxLines = currentWorkingPatch.maxLines ?? 2;
  const curLetterSpacing = currentWorkingPatch.letterSpacing ?? 0;
  const curLineHeight = currentWorkingPatch.lineHeight ?? 1.48;
  const curAlign = currentWorkingPatch.align ?? 'center';
  const curAnim = currentWorkingPatch.animation ?? 'pop';
  const curAnimDur = currentWorkingPatch.animationDuration ?? 0.5;
  const curKaraokeCol = currentWorkingPatch.karaokeColor ?? '#FACC15';

  const renderSpecimenText = () => {
    const txt = specimenAnim.displayText || 'សួស្តីកម្ពុជា';
    if (specimenAnim.activeWordCharRange) {
      const [ws, we] = specimenAnim.activeWordCharRange;
      const before = txt.slice(0, ws);
      const word = txt.slice(ws, we);
      const after = txt.slice(we);
      return (
        <span style={specimenStyles.fillStyle}>
          {before}
          <span
            style={{
              color: specimenOverlay.karaokeColor || '#FACC15',
              WebkitTextFillColor: specimenOverlay.karaokeColor || '#FACC15',
              textShadow: '0 0 10px rgba(250,204,21,0.7)',
            }}
          >
            {word}
          </span>
          {after}
        </span>
      );
    }
    if (specimenAnim.karaokeRatio !== null) {
      const pct = Math.round(specimenAnim.karaokeRatio * 100);
      return (
        <span className="relative inline-block">
          <span style={specimenStyles.fillStyle}>{txt}</span>
          <span
            aria-hidden="true"
            style={{
              ...specimenStyles.karaokeFillStyle,
              position: 'absolute',
              inset: 0,
              clipPath: `inset(0 ${100 - pct}% 0 0)`,
              pointerEvents: 'none',
            }}
          >
            {txt}
          </span>
        </span>
      );
    }
    return <span style={specimenStyles.fillStyle}>{txt}</span>;
  };

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Captions className="w-4 h-4 text-[#14B8A6] shrink-0" />
          <h3 className="text-sm font-semibold text-[#5EEAD4] truncate">
            {t('ស្ទូឌីយោសាប់ថៃថល ១០០ ស្ទាយ', 'Subtitle Studio (100 Styles)')}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('បិទ', 'Close')}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#94A3B8] hover:text-white lg:hidden cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Live Specimen Box & Primary Action Bar */}
      <div className="rounded-xl border border-[#1E2A38] bg-[#070B10] p-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-[#CBD5E1] font-medium truncate">
            {activeCustomPreset
              ? activeCustomPreset.name
              : t(activeStylePreset.nameKm, activeStylePreset.nameEn)}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setPreviewPlaying((v) => !v)}
              className={`h-7 px-2 rounded-lg text-[10px] font-medium flex items-center gap-1 cursor-pointer ${
                previewPlaying
                  ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                  : 'bg-[#131B24] text-[#CBD5E1] hover:text-white'
              }`}
            >
              {previewPlaying ? (
                <Pause className="w-3 h-3" />
              ) : (
                <Play className="w-3 h-3" />
              )}
              <span>{t('មើលគំរូ', 'Preview')}</span>
            </button>
            <button
              type="button"
              onClick={() => handleToggleFavorite(activeStyleId)}
              title={t('រក្សាទុកស្ទាយដែលចូលចិត្ត', 'Save favorite style')}
              className={`h-7 px-2 rounded-lg text-[10px] font-medium flex items-center gap-1 cursor-pointer ${
                specimenIsFav
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-400/50'
                  : 'bg-[#131B24] text-[#94A3B8] hover:text-amber-200'
              }`}
            >
              <Star className={`w-3 h-3 ${specimenIsFav ? 'fill-amber-300' : ''}`} />
              <span className="hidden sm:inline">{t('ចូលចិត្ត', 'Fav')}</span>
            </button>
          </div>
        </div>

        {/* Live Rendered Specimen Box */}
        <div className="relative min-h-[76px] rounded-lg bg-gradient-to-b from-[#0E1722] via-[#131F2C] to-[#0A1017] border border-[#192432] flex items-center justify-center px-3 py-2 overflow-hidden">
          <div
            style={{
              ...specimenStyles.wrapperStyle,
              opacity: specimenAnim.opacity,
              transform: `translate(${specimenAnim.offsetX}px, ${specimenAnim.offsetY}px) scale(${specimenAnim.scale}) rotate(${specimenAnim.rotationOffset}deg)`,
            }}
            className="text-center break-words"
          >
            {renderSpecimenText()}
          </div>
        </div>

        {/* Required Primary Buttons: «ប្រើស្ទាយនេះ» | «កែសម្រួល» | «រក្សាទុកស្ទាយដែលចូលចិត្ត» */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() =>
              handleUseStylePreset(
                activeCustomPreset ? activeCustomPreset.patch : activeStylePreset.patch,
                activeCustomPreset ? activeCustomPreset.sampleKm : activeStylePreset.sampleKm,
                activeStyleId,
              )
            }
            className="min-h-[34px] px-2 rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t('ប្រើស្ទាយនេះ', 'Use Style')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (texts.length === 0) {
                onAddManualSubtitle(
                  activeCustomPreset ? activeCustomPreset.patch : activeStylePreset.patch,
                  activeStylePreset.sampleKm,
                );
              }
              setStudioTab('edit');
            }}
            className="min-h-[34px] px-2 rounded-lg bg-[#131B24] hover:bg-[#1B2734] border border-[#243242] text-[#E2E8F0] text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5 text-[#5EEAD4] shrink-0" />
            <span className="truncate">{t('កែសម្រួល', 'Edit')}</span>
          </button>
          <button
            type="button"
            onClick={handleSaveCustomStyle}
            className="min-h-[34px] px-2 rounded-lg bg-[#131B24] hover:bg-[#1B2734] border border-[#243242] text-amber-200 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
          >
            <Bookmark className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="truncate">{t('រក្សាទុកស្ទាយ', 'Save Style')}</span>
          </button>
        </div>
      </div>

      {/* 4-Tab Studio Switcher */}
      <div className="grid grid-cols-4 gap-1 bg-[#0A0F15] p-1 rounded-xl border border-[#1B2430]">
        {(
          [
            { id: 'styles' as const, label: t('ស្ទាយ ១០០', '100 Styles') },
            { id: 'create' as const, label: t('បង្កើត & AI', 'Auto & SRT') },
            { id: 'edit' as const, label: t('កែ & ពុម្ព', 'Edit & Font') },
            { id: 'animate' as const, label: t('ចលនា & ម៉ោង', 'Motion') },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStudioTab(tab.id)}
            className={`min-h-[32px] px-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
              studioTab === tab.id
                ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ============================================================
          TAB 1: 100 SUBTITLE STYLES GALLERY (10 Categories x 10)
          ============================================================ */}
      {studioTab === 'styles' && (
        <div className="space-y-2.5">
          {/* Style Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={styleSearch}
              onChange={(e) => setStyleSearch(e.target.value)}
              placeholder={t('ស្វែងរកស្ទាយសាប់ថៃថល ១០០ ម៉ូដ...', 'Search 100 subtitle styles...')}
              className="w-full rounded-xl bg-[#0A0F15] border border-[#1E2A38] focus:border-[#14B8A6] focus:outline-none pl-8 pr-7 py-1.5 text-xs text-white"
            />
            {styleSearch && (
              <button
                type="button"
                onClick={() => setStyleSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* 10 Categories + All + Favorites + Saved */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setStyleFilter('all')}
              className={`shrink-0 h-7 px-2.5 rounded-lg text-[11px] cursor-pointer ${
                styleFilter === 'all'
                  ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                  : 'bg-[#131B24] text-[#CBD5E1]'
              }`}
            >
              {t('ទាំងអស់ (១០០)', 'All (100)')}
            </button>
            <button
              type="button"
              onClick={() => setStyleFilter('favorites')}
              className={`shrink-0 h-7 px-2.5 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer ${
                styleFilter === 'favorites'
                  ? 'bg-amber-400 text-[#1F1500] font-semibold'
                  : 'bg-[#131B24] text-amber-200'
              }`}
            >
              <Star className="w-3 h-3 fill-current" />
              <span>{t(`ចូលចិត្ត (${favoriteIds.length})`, `Fav (${favoriteIds.length})`)}</span>
            </button>
            {customSavedStyles.length > 0 && (
              <button
                type="button"
                onClick={() => setStyleFilter('saved')}
                className={`shrink-0 h-7 px-2.5 rounded-lg text-[11px] cursor-pointer ${
                  styleFilter === 'saved'
                    ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                    : 'bg-[#131B24] text-[#5EEAD4]'
                }`}
              >
                {t(`ផ្ទាល់ខ្លួន (${customSavedStyles.length})`, `Saved (${customSavedStyles.length})`)}
              </button>
            )}
            {SUBTITLE_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setStyleFilter(cat.id)}
                className={`shrink-0 h-7 px-2.5 rounded-lg text-[11px] cursor-pointer ${
                  styleFilter === cat.id
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6] font-semibold'
                    : 'bg-[#131B24] text-[#CBD5E1]'
                }`}
              >
                {cat.num}. {t(cat.nameKm, cat.nameEn)}
              </button>
            ))}
          </div>

          {/* Saved Custom Styles List (when Saved filter active) */}
          {styleFilter === 'saved' && (
            <div className="grid grid-cols-2 gap-1.5 max-h-[320px] overflow-y-auto pr-0.5">
              {customSavedStyles.map((cs) => {
                const miniTx: TextOverlay = {
                  ...specimenOverlay,
                  ...cs.patch,
                  text: cs.sampleKm,
                };
                const { wrapperStyle, fillStyle } = buildKhmerTextDomStyle(miniTx, 0.28);
                const selected = activeStyleId === cs.id;
                return (
                  <div
                    key={cs.id}
                    className={`rounded-xl bg-[#0A0F15] border p-2 flex flex-col gap-1.5 ${
                      selected ? 'border-[#14B8A6] ring-1 ring-[#14B8A6]/40' : 'border-[#1E2A38]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleUseStylePreset(cs.patch, cs.sampleKm, cs.id)}
                      className="min-h-[44px] rounded-lg bg-[#111923] flex items-center justify-center px-1.5 py-1 overflow-hidden cursor-pointer"
                    >
                      <span style={wrapperStyle}>
                        <span style={fillStyle}>{cs.sampleKm}</span>
                      </span>
                    </button>
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="text-[#CBD5E1] truncate">{cs.name}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = customSavedStyles.filter((x) => x.id !== cs.id);
                          setCustomSavedStyles(next);
                          saveCustomSavedSubtitleStyles(next);
                        }}
                        className="text-rose-300 hover:text-rose-200 cursor-pointer"
                        aria-label="Delete saved style"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 100 Built-in Style Grid */}
          {styleFilter !== 'saved' && (
            <>
              <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                <span>
                  {t(
                    `បង្ហាញ ${filteredStyles.length} ស្ទាយ`,
                    `Showing ${filteredStyles.length} styles`,
                  )}
                </span>
                <span className="text-[10px]">
                  {t('ចុចដើម្បីមើល & ប្រើ', 'Tap to preview & apply')}
                </span>
              </div>

              {filteredStyles.length === 0 ? (
                <div className="rounded-xl bg-[#0A0F15] border border-[#1B2430] p-4 text-center text-xs text-[#94A3B8]">
                  {styleFilter === 'favorites'
                    ? t('មិនទាន់មានស្ទាយដែលចូលចិត្តទេ — ចុចរូបផ្កាយ ★ ដើម្បីរក្សាទុក!', 'No favorite styles yet — tap ★ to save!')
                    : t('រកមិនឃើញស្ទាយត្រូវនឹងពាក្យស្វែងរកទេ។', 'No styles match your search.')}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5 max-h-[340px] overflow-y-auto pr-0.5">
                  {filteredStyles.map((style) => {
                    const miniTx: TextOverlay = {
                      ...specimenOverlay,
                      ...style.patch,
                      text: style.sampleKm,
                    };
                    const { wrapperStyle, fillStyle } = buildKhmerTextDomStyle(miniTx, 0.27);
                    const isSelected = activeStyleId === style.id;
                    const isFav = favoriteIds.includes(style.id);

                    return (
                      <div
                        key={style.id}
                        className={`rounded-xl bg-[#0B1016] border p-1.5 flex flex-col gap-1 transition-colors ${
                          isSelected
                            ? 'border-[#14B8A6] ring-1 ring-[#14B8A6]/45'
                            : 'border-[#1B2430] hover:border-[#2B3B4E]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleUseStylePreset(style.patch, style.sampleKm, style.id)}
                          className="min-h-[46px] rounded-lg bg-[#101822] flex items-center justify-center px-1.5 py-1 overflow-hidden cursor-pointer"
                        >
                          <div style={wrapperStyle} className="truncate max-w-full">
                            <span style={fillStyle} className="whitespace-nowrap">
                              {style.sampleKm}
                            </span>
                          </div>
                        </button>
                        <div className="flex items-center justify-between gap-1 px-0.5">
                          <button
                            type="button"
                            onClick={() => setActiveStyleId(style.id)}
                            className="text-[10px] text-[#CBD5E1] hover:text-white truncate text-left flex-1 cursor-pointer"
                          >
                            {t(style.nameKm, style.nameEn)}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleFavorite(style.id)}
                            aria-label={t('ចូលចិត្ត', 'Favorite')}
                            className="p-0.5 text-[#94A3B8] hover:text-amber-300 cursor-pointer shrink-0"
                          >
                            <Star
                              className={`w-3 h-3 ${
                                isFav ? 'fill-amber-300 text-amber-300' : ''
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ============================================================
          TAB 2: AUTO CAPTIONS, DRAFT REVIEW, TRANSLATE, SRT/TXT & CUE LIST
          ============================================================ */}
      {studioTab === 'create' && (
        <div className="space-y-3">
          {/* Recognition Language */}
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: 'km' as const, label: t('ភាសាខ្មែរ', 'Khmer') },
              { id: 'auto' as const, label: t('ស្វ័យប្រវត្តិ', 'Auto') },
              { id: 'en' as const, label: t('អង់គ្លេស', 'English') },
            ].map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setLang(l.id)}
                className={`min-h-[32px] rounded-xl text-xs cursor-pointer ${
                  lang === l.id
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6] font-semibold'
                    : 'bg-[#131B24] text-[#CBD5E1]'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>

          {/* Primary Actions: Auto Captions + Live Mic + Manual Add */}
          <div className="space-y-1.5">
            <button
              type="button"
              disabled={busy || listening || placements.length === 0}
              onClick={handleAutoCaptionsFromVideo}
              className="w-full min-h-[40px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Captions className="w-4 h-4" />
              )}
              <span>
                {busy
                  ? t('កំពុងស្ដាប់ និងបង្កើតសាប់ថៃថល...', 'Listening & generating captions...')
                  : t('បង្កើតសាប់ថៃថលពីសំឡេងវីដេអូ', 'Auto Captions from Video')}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={handleToggleLiveMic}
                className={`min-h-[36px] px-2 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  listening
                    ? 'bg-rose-600 hover:bg-rose-500 text-white animate-pulse'
                    : 'bg-[#131B24] hover:bg-[#1B2734] text-[#5EEAD4] border border-[#1E3B3E]'
                }`}
              >
                {listening ? (
                  <>
                    <Square className="w-3 h-3 fill-white" />
                    <span className="truncate">{t('ឈប់និយាយ', 'Stop Mic')}</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    <span className="truncate">{t('និយាយតាមមីក្រូហ្វូន', 'Live Mic')}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  onAddManualSubtitle(
                    activeCustomPreset ? activeCustomPreset.patch : activeStylePreset.patch,
                    activeStylePreset.sampleKm,
                  )
                }
                className="min-h-[36px] px-2 rounded-xl bg-[#131B24] hover:bg-[#1B2734] border border-[#223040] text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#14B8A6]" />
                <span className="truncate">{t('+ បន្ថែមសាប់ថៃថល', '+ Add Subtitle')}</span>
              </button>
            </div>
          </div>

          {/* Pending Draft Review Queue (Edit Before Saving) */}
          {pendingDrafts && pendingDrafts.length > 0 && (
            <div className="rounded-xl bg-[#0D1A21] border border-[#14B8A6]/50 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#5EEAD4]">
                  {t(
                    `ពិនិត្យ & កែប្រែមុនរក្សាទុក (${pendingDrafts.length} ឃ្លា)`,
                    `Review Drafts Before Saving (${pendingDrafts.length})`,
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setPendingDrafts(null)}
                  className="text-[11px] text-rose-300 hover:text-rose-200 cursor-pointer"
                >
                  {t('បោះបង់', 'Discard')}
                </button>
              </div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                {pendingDrafts.map((d, idx) => (
                  <div
                    key={d.id}
                    className="rounded-lg bg-[#0A1016] border border-[#1E2D3B] p-1.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="font-mono-tabular text-[#5EEAD4]">
                        {formatTime(d.startTime)} → {formatTime(d.endTime)}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSplitDraft(d.id)}
                          title={t('បំបែកឃ្លា', 'Split phrase')}
                          className="px-1.5 py-0.5 rounded bg-[#14202B] text-[#CBD5E1] hover:text-white cursor-pointer"
                        >
                          {t('បំបែក', 'Split')}
                        </button>
                        {idx < pendingDrafts.length - 1 && (
                          <button
                            type="button"
                            onClick={() => handleMergeDraftWithNext(d.id)}
                            title={t('បញ្ចូលជាមួយឃ្លាបន្ទាប់', 'Merge next')}
                            className="px-1.5 py-0.5 rounded bg-[#14202B] text-[#CBD5E1] hover:text-white cursor-pointer"
                          >
                            {t('បញ្ចូល', 'Merge')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDrafts((prev) =>
                              prev ? prev.filter((item) => item.id !== d.id) : prev,
                            )
                          }
                          className="p-0.5 text-rose-300 hover:text-rose-200 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={d.text}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPendingDrafts((prev) =>
                          prev
                            ? prev.map((item) =>
                                item.id === d.id ? { ...item, text: val } : item,
                              )
                            : prev,
                        );
                      }}
                      className="w-full rounded bg-[#070B10] border border-[#223040] focus:border-[#14B8A6] focus:outline-none px-2 py-1 text-xs text-white"
                    />
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={handleSaveDraftsToTimeline}
                className="w-full min-h-[36px] rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-bold cursor-pointer"
              >
                {t('រក្សាទុកដាក់លើវីដេអូ', 'Save Subtitles to Video')}
              </button>
            </div>
          )}

          {/* AI Translate Subtitles (Real Gemini /api/ai/translate) */}
          <div className="rounded-xl bg-[#0B1016] border border-[#1B2430] p-2.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#CBD5E1] font-medium flex items-center gap-1.5">
                <Languages className="w-3.5 h-3.5 text-[#14B8A6]" />
                <span>{t('បកប្រែសាប់ថៃថលទៅជា', 'AI Translate Subtitles')}</span>
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { id: 'km' as const, label: t('ខ្មែរ', 'Khmer') },
                  { id: 'en' as const, label: 'EN' },
                  { id: 'zh' as const, label: '中文' },
                  { id: 'th' as const, label: 'ไทย' },
                ] as const
              ).map((tl) => (
                <button
                  key={tl.id}
                  type="button"
                  onClick={() => setTranslateLang(tl.id)}
                  className={`min-h-[30px] rounded-lg text-[11px] cursor-pointer ${
                    translateLang === tl.id
                      ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6] font-semibold'
                      : 'bg-[#131B24] text-[#CBD5E1]'
                  }`}
                >
                  {tl.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={translating || (texts.length === 0 && !pendingDrafts?.length)}
              onClick={handleTranslateSubtitles}
              className="w-full min-h-[34px] rounded-lg bg-[#152230] hover:bg-[#1D2E40] border border-[#26384B] text-[#E2E8F0] text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
            >
              {translating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#14B8A6]" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-[#5EEAD4]" />
              )}
              <span>
                {translating
                  ? t('កំពុងបកប្រែ...', 'Translating...')
                  : t('បកប្រែសាប់ថៃថលឥឡូវ', 'Translate Subtitles Now')}
              </span>
            </button>
          </div>

          {/* Import / Export .SRT & .TXT */}
          <div className="rounded-xl bg-[#0B1016] border border-[#1B2430] p-2.5 space-y-2">
            <input
              ref={importFileRef}
              type="file"
              accept=".srt,.txt,text/plain"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) handleImportSrtOrTxt(f);
              }}
              className="hidden"
            />
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => importFileRef.current?.click()}
                className="min-h-[34px] px-1.5 rounded-lg bg-[#131B24] hover:bg-[#1B2734] border border-[#223040] text-[#CBD5E1] text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer"
              >
                <Upload className="w-3 h-3 text-[#5EEAD4]" />
                <span>{t('នាំចូល SRT/TXT', 'Import')}</span>
              </button>
              <button
                type="button"
                disabled={texts.length === 0}
                onClick={handleExportSrt}
                className="min-h-[34px] px-1.5 rounded-lg bg-[#131B24] hover:bg-[#1B2734] border border-[#223040] text-[#CBD5E1] text-[10px] font-medium flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-3 h-3 text-[#5EEAD4]" />
                <span>{t('នាំចេញ .SRT', 'Export .SRT')}</span>
              </button>
              <button
                type="button"
                disabled={texts.length === 0}
                onClick={handleExportTxt}
                className="min-h-[34px] px-1.5 rounded-lg bg-[#131B24] hover:bg-[#1B2734] border border-[#223040] text-[#CBD5E1] text-[10px] font-medium flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                <FileText className="w-3 h-3 text-[#5EEAD4]" />
                <span>{t('នាំចេញ .TXT', 'Export .TXT')}</span>
              </button>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-[#94A3B8] cursor-pointer">
              <input
                type="checkbox"
                checked={includeTxtTimestamps}
                onChange={(e) => setIncludeTxtTimestamps(e.target.checked)}
                className="accent-[#14B8A6]"
              />
              <span>{t('រួមបញ្ចូលម៉ោងក្នុងឯកសារ .TXT', 'Include timestamps in .TXT export')}</span>
            </label>
          </div>

          {/* Timed Subtitle List with Split, Merge, S-/S+/E-/E+, Duplicate, Delete */}
          {sortedTexts.length > 0 && (
            <div className="space-y-2 pt-1 border-t border-[#1B2430]">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#CBD5E1] font-medium">
                  {t(`បញ្ជីសាប់ថៃថល (${sortedTexts.length})`, `Subtitles (${sortedTexts.length})`)}
                </span>
                <button
                  type="button"
                  onClick={onClearAllTexts}
                  className="text-[11px] text-rose-300 hover:text-rose-200 cursor-pointer"
                >
                  {t('លុបទាំងអស់', 'Clear all')}
                </button>
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                {sortedTexts.map((tx, sIdx) => {
                  const isSel = selectedText?.id === tx.id;
                  return (
                    <div
                      key={tx.id}
                      onClick={() => onSelectText(tx.id)}
                      className={`rounded-xl bg-[#121922] border p-2 space-y-1.5 cursor-pointer ${
                        isSel ? 'border-[#14B8A6] ring-1 ring-[#14B8A6]/40' : 'border-[#1E2A38]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectText(tx.id);
                            onSeek(tx.startTime + 0.02);
                          }}
                          className="font-mono-tabular text-[10px] text-[#5EEAD4] hover:underline cursor-pointer"
                        >
                          {formatTime(tx.startTime)} → {formatTime(tx.endTime)}
                        </button>
                        <div className="flex items-center gap-0.5 flex-wrap justify-end">
                          <button
                            type="button"
                            title={t('ចាប់ផ្តើមមុន -0.1s', 'Start -0.1s')}
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateText(
                                tx.id,
                                { startTime: clamp(Number((tx.startTime - 0.1).toFixed(2)), 0, tx.endTime - 0.2) },
                                true,
                              );
                            }}
                            className="px-1 py-0.5 rounded bg-[#18222F] text-[9px] font-mono-tabular text-[#CBD5E1] hover:text-white cursor-pointer"
                          >
                            S-
                          </button>
                          <button
                            type="button"
                            title={t('ចាប់ផ្តើមក្រោយ +0.1s', 'Start +0.1s')}
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateText(
                                tx.id,
                                { startTime: clamp(Number((tx.startTime + 0.1).toFixed(2)), 0, tx.endTime - 0.2) },
                                true,
                              );
                            }}
                            className="px-1 py-0.5 rounded bg-[#18222F] text-[9px] font-mono-tabular text-[#CBD5E1] hover:text-white cursor-pointer"
                          >
                            S+
                          </button>
                          <button
                            type="button"
                            title={t('បញ្ចប់មុន -0.1s', 'End -0.1s')}
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateText(
                                tx.id,
                                { endTime: Math.max(tx.startTime + 0.2, Number((tx.endTime - 0.1).toFixed(2))) },
                                true,
                              );
                            }}
                            className="px-1 py-0.5 rounded bg-[#18222F] text-[9px] font-mono-tabular text-[#CBD5E1] hover:text-white cursor-pointer"
                          >
                            E-
                          </button>
                          <button
                            type="button"
                            title={t('បញ្ចប់ក្រោយ +0.1s', 'End +0.1s')}
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateText(
                                tx.id,
                                { endTime: Math.max(tx.startTime + 0.2, Number((tx.endTime + 0.1).toFixed(2))) },
                                true,
                              );
                            }}
                            className="px-1 py-0.5 rounded bg-[#18222F] text-[9px] font-mono-tabular text-[#CBD5E1] hover:text-white cursor-pointer"
                          >
                            E+
                          </button>
                          <button
                            type="button"
                            title={t('បំបែកឃ្លា', 'Split phrase')}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSplitTimelineCue(tx.id);
                            }}
                            className="p-1 rounded bg-[#18222F] text-[#CBD5E1] hover:text-white cursor-pointer"
                          >
                            <Scissors className="w-2.5 h-2.5" />
                          </button>
                          {sIdx < sortedTexts.length - 1 && (
                            <button
                              type="button"
                              title={t('បញ្ចូលជាមួយឃ្លាបន្ទាប់', 'Merge with next')}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMergeTimelineCueWithNext(tx.id);
                              }}
                              className="p-1 rounded bg-[#18222F] text-[#CBD5E1] hover:text-white cursor-pointer"
                            >
                              <Merge className="w-2.5 h-2.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            title={t('ចម្លង', 'Duplicate')}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDuplicateText(tx.id);
                            }}
                            className="p-1 rounded bg-[#18222F] text-[#CBD5E1] hover:text-white cursor-pointer"
                          >
                            <Copy className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={t('លុបសាប់ថៃថល', 'Delete subtitle')}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteText(tx.id);
                            }}
                            className="p-1 rounded text-rose-300 hover:bg-rose-950/60 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={tx.text}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => onUpdateText(tx.id, { text: e.target.value }, true)}
                        className="w-full rounded-lg bg-[#0B1016] border border-[#223040] focus:border-[#14B8A6] focus:outline-none px-2 py-1 text-xs text-white"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================
          TAB 3: FULL SUBTITLE EDITOR & KHMER FONT LIBRARY
          ============================================================ */}
      {studioTab === 'edit' && (
        <div className="space-y-3">
          {/* Edit Target Switch */}
          {texts.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!selectedText}
                onClick={() => setEditTarget('selected')}
                className={`min-h-[30px] rounded-lg text-[11px] font-medium disabled:opacity-40 cursor-pointer ${
                  editTarget === 'selected' && selectedText
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                    : 'bg-[#131B24] text-[#94A3B8]'
                }`}
              >
                {t('កែស្រទាប់ជ្រើស', 'Selected Cue')}
              </button>
              <button
                type="button"
                onClick={() => setEditTarget('all')}
                className={`min-h-[30px] rounded-lg text-[11px] font-medium cursor-pointer ${
                  editTarget === 'all' || !selectedText
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                    : 'bg-[#131B24] text-[#94A3B8]'
                }`}
              >
                {t(`សាប់ថៃថលទាំងអស់ (${texts.length})`, `Apply to All (${texts.length})`)}
              </button>
            </div>
          )}

          {/* Selected Subtitle Text Input */}
          {selectedText && editTarget === 'selected' && (
            <div className="space-y-1">
              <span className="text-[11px] text-[#94A3B8]">{t('អត្ថបទសាប់ថៃថល', 'Subtitle Text')}</span>
              <textarea
                rows={2}
                value={selectedText.text}
                onChange={(e) => onUpdateText(selectedText.id, { text: e.target.value }, true)}
                className="w-full rounded-xl bg-[#0A0F15] border border-[#223040] focus:border-[#14B8A6] focus:outline-none px-2.5 py-2 text-xs text-white"
              />
            </div>
          )}

          {/* Khmer Font Library + Device TTF/OTF Upload */}
          <div className="rounded-xl bg-[#0B1016] border border-[#1B2430] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#CBD5E1] flex items-center gap-1.5">
                <TypeIcon className="w-3.5 h-3.5 text-[#14B8A6]" />
                <span>{t('បណ្ណាល័យពុម្ពអក្សរខ្មែរ', 'Khmer Font Library')}</span>
              </span>
              <input
                ref={fontInputRef}
                type="file"
                accept=".ttf,.otf,.woff,.woff2"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  const asset = await onUploadFontFile(f);
                  if (asset) {
                    applyPropertyPatch({ fontFamily: `"${asset.family}", "Noto Sans Khmer", sans-serif` });
                  }
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fontInputRef.current?.click()}
                className="h-7 px-2 rounded-lg bg-[#143638] hover:bg-[#19474A] text-[#5EEAD4] text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                <span>{t('+ ផ្ទុក .TTF/.OTF', '+ Upload Font')}</span>
              </button>
            </div>

            <div className="flex gap-1 overflow-x-auto pb-0.5 no-scrollbar">
              {KHMER_FONT_CATEGORIES.map((fc) => (
                <button
                  key={fc.id}
                  type="button"
                  onClick={() => setFontCat(fc.id)}
                  className={`shrink-0 h-6 px-2 rounded-md text-[10px] cursor-pointer ${
                    fontCat === fc.id
                      ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                      : 'bg-[#131B24] text-[#94A3B8]'
                  }`}
                >
                  {t(fc.km, fc.en)}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={fontSearch}
              onChange={(e) => setFontSearch(e.target.value)}
              placeholder={t('ស្វែងរកពុម្ពអក្សរ...', 'Search Khmer font...')}
              className="w-full rounded-lg bg-[#070B10] border border-[#1E2A38] px-2.5 py-1 text-[11px] text-white focus:border-[#14B8A6] focus:outline-none"
            />

            <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
              {filteredCustomFonts.map((cf) => {
                const active = currentWorkingPatch.fontFamily?.includes(cf.family);
                return (
                  <div
                    key={cf.id}
                    className={`rounded-lg px-2 py-1.5 flex items-center justify-between gap-2 border ${
                      active ? 'bg-[#112A2E] border-[#14B8A6]' : 'bg-[#0F161F] border-[#1B2430]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        applyPropertyPatch({
                          fontFamily: `"${cf.family}", "Noto Sans Khmer", sans-serif`,
                        })
                      }
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <div className="text-[10px] text-[#5EEAD4] truncate">{cf.name}</div>
                      <div
                        style={{ fontFamily: `"${cf.family}", "Noto Sans Khmer", sans-serif` }}
                        className="text-xs text-white truncate"
                      >
                        សួស្តីកម្ពុជា · ញ្ញ ត្ត ស្ដ្រី
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCustomFont(cf.id)}
                      className="p-1 text-rose-300 hover:text-rose-200 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}

              {filteredBuiltinFonts.map((f) => {
                const active = currentWorkingPatch.fontFamily === f.family;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() =>
                      applyPropertyPatch({ fontFamily: f.family, fontWeight: f.defaultWeight })
                    }
                    className={`w-full rounded-lg px-2 py-1.5 text-left border flex items-center justify-between gap-2 cursor-pointer ${
                      active ? 'bg-[#112A2E] border-[#14B8A6]' : 'bg-[#0F161F] border-[#1B2430] hover:border-[#2C3C50]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] text-[#94A3B8] truncate">
                        {t(f.nameKm, f.nameEn)}
                      </div>
                      <div
                        style={{ fontFamily: f.family, fontWeight: f.defaultWeight }}
                        className="text-xs text-white truncate"
                      >
                        សួស្តីកម្ពុជា · ខ្ញុំស្រឡាញ់ ញ្ញ ត្ត ស្ដ្រី
                      </div>
                    </div>
                    {active && <Check className="w-3.5 h-3.5 text-[#14B8A6] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Size, Weight, Opacity, Letter Spacing, Line Height */}
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <label className="space-y-1">
              <div className="flex justify-between">
                <span className="text-[#94A3B8]">{t('ទំហំអក្សរ', 'Size')}</span>
                <span className="font-mono-tabular text-[#5EEAD4]">{curFontSize}px</span>
              </div>
              <input
                type="range"
                min={22}
                max={76}
                value={curFontSize}
                onChange={(e) => applyPropertyPatch({ fontSize: Number(e.target.value) }, false)}
                onPointerUp={commitActiveSlider}
                onPointerCancel={commitActiveSlider}
                className="studio-slider"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between">
                <span className="text-[#94A3B8]">{t('ភាពច្បាស់ (Opacity)', 'Opacity')}</span>
                <span className="font-mono-tabular text-[#5EEAD4]">
                  {Math.round(curOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={15}
                max={100}
                value={Math.round(curOpacity * 100)}
                onChange={(e) => applyPropertyPatch({ opacity: Number(e.target.value) / 100 }, false)}
                onPointerUp={commitActiveSlider}
                onPointerCancel={commitActiveSlider}
                className="studio-slider"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between">
                <span className="text-[#94A3B8]">{t('ទីតាំងបញ្ឈរ (Y)', 'Height Y')}</span>
                <span className="font-mono-tabular text-[#5EEAD4]">{Math.round(curPosY * 100)}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={92}
                value={Math.round(curPosY * 100)}
                onChange={(e) => applyPropertyPatch({ y: Number(e.target.value) / 100 }, false)}
                onPointerUp={commitActiveSlider}
                onPointerCancel={commitActiveSlider}
                className="studio-slider"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between">
                <span className="text-[#94A3B8]">{t('ទីតាំងផ្តេក (X)', 'Pos X')}</span>
                <span className="font-mono-tabular text-[#5EEAD4]">{Math.round(curPosX * 100)}%</span>
              </div>
              <input
                type="range"
                min={12}
                max={88}
                value={Math.round(curPosX * 100)}
                onChange={(e) => applyPropertyPatch({ x: Number(e.target.value) / 100 }, false)}
                onPointerUp={commitActiveSlider}
                onPointerCancel={commitActiveSlider}
                className="studio-slider"
              />
            </label>
          </div>

          {/* Font Weight & Alignment & Max Lines */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="space-y-1">
              <span className="text-[11px] text-[#94A3B8]">{t('កម្រាស់អក្សរ', 'Weight')}</span>
              <div className="grid grid-cols-4 gap-1">
                {[400, 600, 700, 900].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => applyPropertyPatch({ fontWeight: w })}
                    className={`h-7 rounded-lg font-mono-tabular text-[10px] cursor-pointer ${
                      curFontWeight === w
                        ? 'bg-[#14B8A6] text-[#042F2E] font-bold'
                        : 'bg-[#131B24] text-[#CBD5E1]'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] text-[#94A3B8]">{t('តម្រឹមអក្សរ', 'Align')}</span>
              <div className="grid grid-cols-3 gap-1">
                {[
                  { id: 'left' as const, Icon: AlignLeft },
                  { id: 'center' as const, Icon: AlignCenter },
                  { id: 'right' as const, Icon: AlignRight },
                ].map(({ id, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => applyPropertyPatch({ align: id })}
                    className={`h-7 rounded-lg flex items-center justify-center cursor-pointer ${
                      curAlign === id
                        ? 'bg-[#14B8A6] text-[#042F2E]'
                        : 'bg-[#131B24] text-[#CBD5E1]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Max Lines & Box Width / Box Vertical Height */}
          <div className="rounded-xl bg-[#0B1016] border border-[#1B2430] p-2.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#94A3B8]">{t('ចំនួនបន្ទាត់អតិបរមា', 'Max Lines')}</span>
              <div className="grid grid-cols-4 gap-1">
                {[
                  { v: 0, l: t('ស្វ័យ', 'Auto') },
                  { v: 1, l: '1' },
                  { v: 2, l: '2' },
                  { v: 3, l: '3' },
                ].map((ml) => (
                  <button
                    key={ml.v}
                    type="button"
                    onClick={() => applyPropertyPatch({ maxLines: ml.v })}
                    className={`h-6 px-2 rounded-md text-[10px] font-mono-tabular cursor-pointer ${
                      curMaxLines === ml.v
                        ? 'bg-[#14B8A6] text-[#042F2E] font-bold'
                        : 'bg-[#131B24] text-[#CBD5E1]'
                    }`}
                  >
                    {ml.l}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#94A3B8]">{t('ទទឹងប្រអប់', 'Box Width')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">{curBoxWidth}%</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={96}
                  value={curBoxWidth}
                  onChange={(e) => applyPropertyPatch({ boxWidth: Number(e.target.value) }, false)}
                  onPointerUp={commitActiveSlider}
                  onPointerCancel={commitActiveSlider}
                  className="studio-slider"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#94A3B8]">{t('កម្ពស់ប្រអប់', 'Box Pad Y')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">{curBoxPaddingY}px</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={28}
                  value={curBoxPaddingY}
                  onChange={(e) => applyPropertyPatch({ boxPaddingY: Number(e.target.value) }, false)}
                  onPointerUp={commitActiveSlider}
                  onPointerCancel={commitActiveSlider}
                  className="studio-slider"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#94A3B8]">{t('គម្លាតតួអក្សរ', 'Letter Space')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">{curLetterSpacing}px</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={6}
                  step={0.5}
                  value={curLetterSpacing}
                  onChange={(e) => applyPropertyPatch({ letterSpacing: Number(e.target.value) }, false)}
                  onPointerUp={commitActiveSlider}
                  onPointerCancel={commitActiveSlider}
                  className="studio-slider"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#94A3B8]">{t('គម្លាតបន្ទាត់', 'Line Height')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">{curLineHeight.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={1.15}
                  max={2.2}
                  step={0.05}
                  value={curLineHeight}
                  onChange={(e) => applyPropertyPatch({ lineHeight: Number(e.target.value) }, false)}
                  onPointerUp={commitActiveSlider}
                  onPointerCancel={commitActiveSlider}
                  className="studio-slider"
                />
              </label>
            </div>
          </div>

          {/* Colors & Gradient */}
          <div className="rounded-xl bg-[#0B1016] border border-[#1B2430] p-2.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#CBD5E1] font-medium">{t('ពណ៌អក្សរ & ពណ៌ជម្រាល', 'Color & Gradient')}</span>
              <label className="flex items-center gap-1.5 text-[11px] text-[#5EEAD4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={curGradOn}
                  onChange={(e) => applyPropertyPatch({ gradientEnabled: e.target.checked })}
                  className="accent-[#14B8A6]"
                />
                <span>{t('ពណ៌ជម្រាល', 'Gradient')}</span>
              </label>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {SOLID_COLORS.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => applyPropertyPatch({ color: col, gradientEnabled: false })}
                  style={{ backgroundColor: col }}
                  className={`w-6 h-6 rounded-full border cursor-pointer ${
                    !curGradOn && curColor.toLowerCase() === col.toLowerCase()
                      ? 'border-[#14B8A6] ring-2 ring-[#14B8A6]/50'
                      : 'border-[#334155]'
                  }`}
                />
              ))}
              <input
                type="color"
                value={curColor.startsWith('#') ? curColor : '#FFFFFF'}
                onChange={(e) => applyPropertyPatch({ color: e.target.value, gradientEnabled: false })}
                className="w-7 h-6 rounded bg-transparent cursor-pointer"
              />
            </div>

            {curGradOn && (
              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-[#1B2430]">
                <label className="flex items-center justify-between gap-1">
                  <span className="text-[10px] text-[#94A3B8]">{t('ពណ៌ទី១', 'From')}</span>
                  <input
                    type="color"
                    value={curGradFrom}
                    onChange={(e) => applyPropertyPatch({ gradientFrom: e.target.value })}
                    className="w-7 h-6 rounded bg-transparent cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between gap-1">
                  <span className="text-[10px] text-[#94A3B8]">{t('ពណ៌ទី២', 'To')}</span>
                  <input
                    type="color"
                    value={curGradTo}
                    onChange={(e) => applyPropertyPatch({ gradientTo: e.target.value })}
                    className="w-7 h-6 rounded bg-transparent cursor-pointer"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#94A3B8] block">{curGradAngle}°</span>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    value={curGradAngle}
                    onChange={(e) => applyPropertyPatch({ gradientAngle: Number(e.target.value) }, false)}
                    onPointerUp={commitActiveSlider}
                    onPointerCancel={commitActiveSlider}
                    className="studio-slider"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Stroke, Shadow, Glow, 3D Depth */}
          <div className="rounded-xl bg-[#0B1016] border border-[#1B2430] p-2.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#CBD5E1]">{t('ស៊ុមព័ទ្ធ (Stroke)', 'Outline Stroke')}</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={curStrokeCol.startsWith('#') ? curStrokeCol : '#000000'}
                  onChange={(e) => applyPropertyPatch({ strokeColor: e.target.value })}
                  className="w-6 h-5 rounded bg-transparent cursor-pointer"
                />
                <span className="font-mono-tabular text-[11px] text-[#5EEAD4] w-8 text-right">
                  {curStrokeW}px
                </span>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={8}
              step={0.5}
              value={curStrokeW}
              onChange={(e) => applyPropertyPatch({ strokeWidth: Number(e.target.value) }, false)}
              onPointerUp={commitActiveSlider}
              onPointerCancel={commitActiveSlider}
              className="studio-slider"
            />

            <div className="grid grid-cols-3 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() =>
                  applyPropertyPatch({
                    shadowEnabled: !curShadowOn,
                    shadowColor: curShadowCol,
                    shadowBlur: curShadowBlur,
                  })
                }
                className={`h-7 rounded-lg text-[10px] font-medium cursor-pointer ${
                  curShadowOn
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                    : 'bg-[#131B24] text-[#94A3B8]'
                }`}
              >
                {t('ស្រមោល', 'Shadow')}
              </button>
              <button
                type="button"
                onClick={() =>
                  applyPropertyPatch({
                    glowEnabled: !curGlowOn,
                    glowColor: curGlowCol,
                    glowBlur: curGlowBlur,
                  })
                }
                className={`h-7 rounded-lg text-[10px] font-medium cursor-pointer ${
                  curGlowOn
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                    : 'bg-[#131B24] text-[#94A3B8]'
                }`}
              >
                {t('ពន្លឺ Neon', 'Glow')}
              </button>
              <button
                type="button"
                onClick={() =>
                  applyPropertyPatch({
                    depth3d: curDepth3d > 0 ? 0 : 4,
                    depth3dColor: curDepth3dCol,
                  })
                }
                className={`h-7 rounded-lg text-[10px] font-medium cursor-pointer ${
                  curDepth3d > 0
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                    : 'bg-[#131B24] text-[#94A3B8]'
                }`}
              >
                {t('ជម្រៅ 3D', '3D Depth')}
              </button>
            </div>

            {curGlowOn && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[10px] text-[#94A3B8]">{t('ពណ៌ពន្លឺ Glow', 'Glow Color')}</span>
                <div className="flex items-center gap-2 flex-1 max-w-[160px]">
                  <input
                    type="color"
                    value={curGlowCol.startsWith('#') ? curGlowCol : '#2DD4BF'}
                    onChange={(e) => applyPropertyPatch({ glowColor: e.target.value })}
                    className="w-6 h-5 rounded bg-transparent cursor-pointer"
                  />
                  <input
                    type="range"
                    min={6}
                    max={36}
                    value={curGlowBlur}
                    onChange={(e) => applyPropertyPatch({ glowBlur: Number(e.target.value) }, false)}
                    onPointerUp={commitActiveSlider}
                    onPointerCancel={commitActiveSlider}
                    className="studio-slider"
                  />
                </div>
              </div>
            )}

            {curDepth3d > 0 && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[10px] text-[#94A3B8]">{t('ជម្រៅ 3D', '3D Depth')}</span>
                <div className="flex items-center gap-2 flex-1 max-w-[160px]">
                  <input
                    type="color"
                    value={curDepth3dCol.startsWith('#') ? curDepth3dCol : '#0F172A'}
                    onChange={(e) => applyPropertyPatch({ depth3dColor: e.target.value })}
                    className="w-6 h-5 rounded bg-transparent cursor-pointer"
                  />
                  <input
                    type="range"
                    min={1}
                    max={10}
                    value={curDepth3d}
                    onChange={(e) => applyPropertyPatch({ depth3d: Number(e.target.value) }, false)}
                    onPointerUp={commitActiveSlider}
                    onPointerCancel={commitActiveSlider}
                    className="studio-slider"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Background Box (Transparent or Colored + Corner Radius) */}
          <div className="rounded-xl bg-[#0B1016] border border-[#1B2430] p-2.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#CBD5E1]">{t('ផ្ទៃខាងក្រោយ (Box)', 'Background Box')}</span>
              <label className="flex items-center gap-1.5 text-[11px] text-[#5EEAD4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={curBgOn}
                  onChange={(e) =>
                    applyPropertyPatch({
                      bgEnabled: e.target.checked,
                      bgColor:
                        e.target.checked && curBgColor === 'transparent'
                          ? 'rgba(10,13,17,0.82)'
                          : curBgColor,
                    })
                  }
                  className="accent-[#14B8A6]"
                />
                <span>{curBgOn ? t('បើក', 'On') : t('បិទ (ថ្លា)', 'Off')}</span>
              </label>
            </div>

            <div className="flex gap-1 overflow-x-auto pb-0.5 no-scrollbar">
              {BG_COLOR_PRESETS.map((bp) => (
                <button
                  key={bp.label}
                  type="button"
                  onClick={() =>
                    applyPropertyPatch({
                      bgEnabled: bp.value !== 'transparent',
                      bgColor: bp.value,
                    })
                  }
                  className={`shrink-0 h-6 px-2 rounded-md text-[10px] border cursor-pointer ${
                    (bp.value === 'transparent' && !curBgOn) ||
                    (curBgOn && curBgColor === bp.value)
                      ? 'border-[#14B8A6] bg-[#143638] text-[#5EEAD4]'
                      : 'border-[#243242] bg-[#131B24] text-[#CBD5E1]'
                  }`}
                >
                  {bp.label}
                </button>
              ))}
            </div>

            {curBgOn && (
              <label className="space-y-1 block">
                <div className="flex justify-between">
                  <span className="text-[11px] text-[#94A3B8]">{t('កោងជ្រុងប្រអប់', 'Box Radius')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">{curBgRadius}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={32}
                  value={curBgRadius}
                  onChange={(e) => applyPropertyPatch({ bgRadius: Number(e.target.value) }, false)}
                  onPointerUp={commitActiveSlider}
                  onPointerCancel={commitActiveSlider}
                  className="studio-slider"
                />
              </label>
            )}
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 4: ANIMATION & TIMELINE SYNC CONTROLS
          ============================================================ */}
      {studioTab === 'animate' && (
        <div className="space-y-3">
          {texts.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!selectedText}
                onClick={() => setEditTarget('selected')}
                className={`min-h-[30px] rounded-lg text-[11px] font-medium disabled:opacity-40 cursor-pointer ${
                  editTarget === 'selected' && selectedText
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                    : 'bg-[#131B24] text-[#94A3B8]'
                }`}
              >
                {t('ស្រទាប់ជ្រើស', 'Selected Cue')}
              </button>
              <button
                type="button"
                onClick={() => setEditTarget('all')}
                className={`min-h-[30px] rounded-lg text-[11px] font-medium cursor-pointer ${
                  editTarget === 'all' || !selectedText
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                    : 'bg-[#131B24] text-[#94A3B8]'
                }`}
              >
                {t(`សាប់ថៃថលទាំងអស់ (${texts.length})`, `All Subtitles (${texts.length})`)}
              </button>
            </div>
          )}

          {/* 14 Animations Grid */}
          <div className="space-y-1.5">
            <span className="text-xs text-[#CBD5E1] font-medium">
              {t('ចលនាសាប់ថៃថល (១៤ ម៉ូដ)', 'Subtitle Animations')}
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {TEXT_ANIMATION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    applyPropertyPatch({ animation: opt.id as TextAnimation });
                    setPreviewPlaying(true);
                  }}
                  className={`min-h-[34px] px-2 rounded-lg text-[11px] text-left flex items-center justify-between cursor-pointer ${
                    curAnim === opt.id
                      ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                      : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1B2634]'
                  }`}
                >
                  <span className="truncate">{t(opt.km, opt.en)}</span>
                  {curAnim === opt.id && <Check className="w-3 h-3 shrink-0" />}
                </button>
              ))}
            </div>
          </div>

          {/* Animation Duration & Highlight/Karaoke Color */}
          <div className="rounded-xl bg-[#0B1016] border border-[#1B2430] p-2.5 space-y-2.5 text-xs">
            <label className="space-y-1 block">
              <div className="flex justify-between">
                <span className="text-[#94A3B8]">{t('ល្បឿនចលនា (វិនាទី)', 'Animation Duration')}</span>
                <span className="font-mono-tabular text-[#5EEAD4]">{curAnimDur.toFixed(2)}s</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={2.2}
                step={0.05}
                value={curAnimDur}
                onChange={(e) => applyPropertyPatch({ animationDuration: Number(e.target.value) }, false)}
                onPointerUp={commitActiveSlider}
                onPointerCancel={commitActiveSlider}
                className="studio-slider"
              />
            </label>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[#94A3B8]">{t('ពណ៌រំលេច Karaoke / Word', 'Word Highlight Color')}</span>
              <div className="flex items-center gap-1.5">
                {['#FACC15', '#5EEAD4', '#FB7185', '#38BDF8', '#A3E635'].map((hc) => (
                  <button
                    key={hc}
                    type="button"
                    onClick={() => applyPropertyPatch({ karaokeColor: hc })}
                    style={{ backgroundColor: hc }}
                    className={`w-5 h-5 rounded-full border cursor-pointer ${
                      curKaraokeCol.toLowerCase() === hc.toLowerCase()
                        ? 'border-white ring-1 ring-white'
                        : 'border-[#334155]'
                    }`}
                  />
                ))}
                <input
                  type="color"
                  value={curKaraokeCol}
                  onChange={(e) => applyPropertyPatch({ karaokeColor: e.target.value })}
                  className="w-6 h-5 rounded bg-transparent cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Selected Subtitle Timeline Timing Controls */}
          {selectedText && (
            <div className="rounded-xl bg-[#0B1016] border border-[#1B2430] p-2.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#CBD5E1] font-medium">{t('ម៉ោងលើ Timeline', 'Cue Timing')}</span>
                <button
                  type="button"
                  onClick={() => onSeek(selectedText.startTime + 0.02)}
                  className="font-mono-tabular text-[11px] text-[#5EEAD4] hover:underline cursor-pointer"
                >
                  {formatTime(selectedText.startTime)} → {formatTime(selectedText.endTime)}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSplitTimelineCue(selectedText.id)}
                  className="min-h-[32px] rounded-lg bg-[#131B24] hover:bg-[#1B2734] text-[#CBD5E1] text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Scissors className="w-3.5 h-3.5 text-[#5EEAD4]" />
                  <span>{t('បំបែកឃ្លានេះ', 'Split Cue')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleMergeTimelineCueWithNext(selectedText.id)}
                  className="min-h-[32px] rounded-lg bg-[#131B24] hover:bg-[#1B2734] text-[#CBD5E1] text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Merge className="w-3.5 h-3.5 text-[#5EEAD4]" />
                  <span>{t('បញ្ចូលឃ្លាបន្ទាប់', 'Merge Next')}</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onDuplicateText(selectedText.id)}
                  className="min-h-[32px] rounded-lg bg-[#131B24] hover:bg-[#1B2734] text-[#CBD5E1] text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-[#5EEAD4]" />
                  <span>{t('ចម្លងឃ្លា', 'Duplicate')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteText(selectedText.id)}
                  className="min-h-[32px] rounded-lg bg-rose-950/50 hover:bg-rose-900/60 text-rose-200 text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('លុបឃ្លា', 'Delete')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
