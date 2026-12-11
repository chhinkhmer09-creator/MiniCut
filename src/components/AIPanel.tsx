import React, { useEffect, useState } from 'react';
import {
  Captions,
  Clapperboard,
  Copy,
  Film,
  Hash,
  Languages,
  Loader2,
  Scissors,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ClipPlacement,
  MediaSource,
  TextOverlay,
} from '../types/editor';
import {
  base64WavToFile,
  detectSilentIntervals,
  extractAudioForAi,
} from '../utils/audioAnalysis';
import { useLocale } from '../utils/i18n';
import { formatTime } from '../utils/time';
import {
  createId,
  detectVideoSceneCuts,
  loadMediaSource,
  renderAiSceneImageSource,
} from '../utils/video';

type AiTab = 'captions' | 'tts' | 'translate' | 'script' | 'meta' | 'silence';

interface AIPanelProps {
  placements: ClipPlacement[];
  activePlacement: ClipPlacement | null;
  texts: TextOverlay[];
  currentTime: number;
  getCurrentTime?: () => number;
  totalDuration: number;
  onAddCaptions: (captions: TextOverlay[]) => void;
  onAddAudioFile: (file: File, startTime: number) => Promise<void>;
  onUpdateTextsBatch: (updates: Array<{ id: string; text: string }>) => void;
  onInsertAiVideoProject: (payload: {
    projectTitle: string;
    sceneSources: MediaSource[];
    captions: TextOverlay[];
    narrationClips: Array<{ source: MediaSource; startTime: number }>;
  }) => void;
  onApplySilenceCuts: (
    clipId: string,
    silencesToRemove: Array<{ start: number; end: number }>,
  ) => void;
  onApplySceneCuts: (clipId: string, sourceTimes: number[]) => void;
  onNotify: (msg: string, type?: 'info' | 'error') => void;
  onClose: () => void;
}

export const AIPanel: React.FC<AIPanelProps> = ({
  placements,
  activePlacement,
  texts,
  currentTime,
  getCurrentTime,
  totalDuration,
  onAddCaptions,
  onAddAudioFile,
  onUpdateTextsBatch,
  onInsertAiVideoProject,
  onApplySilenceCuts,
  onApplySceneCuts,
  onNotify,
  onClose,
}) => {
  const { t } = useLocale();
  const [tab, setTab] = useState<AiTab>('captions');
  const [busy, setBusy] = useState(false);
  const [sceneProgress, setSceneProgress] = useState(0);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const offlineCloudMessage = t(
    'មិនមានអ៊ីនធឺណិតទេ — មុខងារ AI លើពពកត្រូវការអ៊ីនធឺណិត ប៉ុន្តែការកាត់ត នាំចេញ MP4 កាត់ស្ងាត់ និងរកឈុតដំណើរការបានធម្មតា។',
    'Offline — cloud AI needs internet, while editing, MP4 export, silence removal, and scene detection work locally.',
  );

  const formatAiClientError = (err: unknown, fallbackKm: string): string => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return offlineCloudMessage;
    }
    const raw = err instanceof Error ? err.message : String(err ?? '');
    if (
      err instanceof TypeError ||
      /failed to fetch|networkerror|load failed|network request failed/i.test(raw)
    ) {
      return offlineCloudMessage;
    }
    return err instanceof Error && err.message ? err.message : fallbackKm;
  };

  const [capLang, setCapLang] = useState<'auto' | 'km' | 'en'>('km');
  const [ttsText, setTtsText] = useState('');
  const [ttsGender, setTtsGender] = useState<'female' | 'male'>('female');
  const [targetLang, setTargetLang] = useState<'km' | 'en' | 'zh' | 'th'>('en');
  const [topic, setTopic] = useState('');
  const [sceneCount, setSceneCount] = useState(4);
  const [scriptGender, setScriptGender] = useState<'female' | 'male'>('female');
  const [metaTopic, setMetaTopic] = useState('');
  const [metaResult, setMetaResult] = useState<{
    titleKm: string;
    titleEn: string;
    descriptionKm: string;
    hashtags: string[];
  } | null>(null);
  const [silenceSuggestion, setSilenceSuggestion] = useState<{
    clipId: string;
    summaryKm: string;
    silences: Array<{ start: number; end: number }>;
  } | null>(null);
  const [detectedScenes, setDetectedScenes] = useState<{
    clipId: string;
    cuts: Array<{ sourceTime: number; score: number }>;
  } | null>(null);

  const handleAutoCaptions = async () => {
    if (!navigator.onLine) {
      onNotify(offlineCloudMessage, 'error');
      return;
    }
    const target =
      activePlacement || placements.find((p) => p.source.kind === 'video');
    if (!target || target.source.kind !== 'video') {
      onNotify(t('សូមជ្រើសរើសកំណាត់វីដេអូដែលមានសំឡេងជាមុនសិន។', 'Select a video clip with audio first.'), 'error');
      return;
    }

    setBusy(true);
    try {
      const { base64, mimeType, durationSec, speechSegments } =
        await extractAudioForAi(target.source.file);
      const res = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType,
          durationSec,
          language: capLang,
          speechSegments,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('បរាជ័យក្នុងការបំប្លែងសំឡេង', 'Transcription failed'));

      const rawCaptions = (data.captions || []) as Array<{
        startTime: number;
        endTime: number;
        text: string;
      }>;

      if (rawCaptions.length === 0) {
        onNotify(t('មិនរកឃើញសំឡេងនិយាយនៅក្នុងវីដេអូនេះទេ។', 'No speech detected in this clip.'), 'error');
        return;
      }

      const mapped: TextOverlay[] = rawCaptions
        .filter((c) => c.text && c.text.trim())
        .map((c) => {
          const s =
            Math.max(0, c.startTime - target.clip.trimStart) / target.clip.speed;
          const e = Math.max(
            s + 0.4,
            (c.endTime - target.clip.trimStart) / target.clip.speed,
          );
          return {
            id: createId('cap'),
            text: c.text.trim(),
            x: 0.5,
            y: 0.84,
            scale: 1,
            rotation: 0,
            fontFamily: '"Noto Sans Khmer", sans-serif',
            fontSize: 38,
            color: '#FFFFFF',
            strokeColor: '#000000',
            strokeWidth: 2,
            shadowEnabled: true,
            bgEnabled: true,
            bgColor: 'rgba(10,13,17,0.72)',
            align: 'center',
            animation: 'pop',
            startTime: target.timelineStart + s,
            endTime: Math.min(target.timelineEnd, target.timelineStart + e),
          };
        });

      onAddCaptions(mapped);
      onNotify(t(`បានបង្កើតចំណងជើងចំនួន ${mapped.length} ជួរ!`, `Generated ${mapped.length} captions!`), 'info');
    } catch (err) {
      onNotify(
        formatAiClientError(err, t('មានបញ្ហាក្នុងការបង្កើតចំណងជើង។', 'Failed to generate captions.')),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateTts = async () => {
    if (!navigator.onLine) {
      onNotify(offlineCloudMessage, 'error');
      return;
    }
    if (!ttsText.trim()) {
      onNotify(t('សូមវាយអត្ថបទជាភាសាខ្មែរជាមុនសិន។', 'Please enter text for narration.'), 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: ttsText.trim(),
          voiceGender: ttsGender,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('បរាជ័យក្នុងការបង្កើតសំឡេង', 'TTS failed'));

      const wavFile = base64WavToFile(
        data.audioBase64,
        `សំឡេងAI_${ttsGender === 'male' ? 'ប្រុស' : 'ស្រី'}_${Date.now()}.wav`,
      );
      await onAddAudioFile(wavFile, getCurrentTime ? getCurrentTime() : currentTime);
      setTtsText('');
      onNotify(t('បានបង្កើត និងដាក់សំឡេង AI លើខ្សែពេលវេលា!', 'Added AI narration to timeline!'), 'info');
    } catch (err) {
      onNotify(
        formatAiClientError(err, t('មានបញ្ហាក្នុងការបង្កើតសំឡេង TTS។', 'TTS failed.')),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleTranslate = async () => {
    if (!navigator.onLine) {
      onNotify(offlineCloudMessage, 'error');
      return;
    }
    if (texts.length === 0) {
      onNotify(t('មិនទាន់មានចំណងជើងនៅលើស្រទាប់អក្សរសម្រាប់បកប្រែទេ។', 'No subtitles or text layers to translate.'), 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/ai/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          captions: texts.map((tItem) => ({ id: tItem.id, text: tItem.text })),
          targetLanguage: targetLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('បរាជ័យក្នុងការបកប្រែ', 'Translation failed'));

      const updates = (data.translations || []).map(
        (tr: { id: string; translatedText: string }) => ({
          id: tr.id,
          text: tr.translatedText,
        }),
      );
      onUpdateTextsBatch(updates);
      onNotify(t('បានបកប្រែចំណងជើងទាំងអស់ដោយជោគជ័យ!', 'Translated all captions!'), 'info');
    } catch (err) {
      onNotify(
        formatAiClientError(err, t('មានបញ្ហាក្នុងការបកប្រែចំណងជើង។', 'Translation failed.')),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleScriptToVideo = async () => {
    if (!navigator.onLine) {
      onNotify(offlineCloudMessage, 'error');
      return;
    }
    if (!topic.trim()) {
      onNotify(t('សូមបញ្ចូលប្រធានបទសម្រាប់ឱ្យ AI សរសេរស្គ្រីប និងបង្កើតវីដេអូ។', 'Please enter a video topic.'), 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/ai/script-to-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          sceneCount,
          voiceGender: scriptGender,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('បរាជ័យក្នុងការបង្កើតស្គ្រីប', 'Script generation failed'));

      const scenes = (data.scenes || []) as Array<{
        titleKm: string;
        captionKm: string;
        narrationKm: string;
        durationSec: number;
        bgFrom: string;
        bgTo: string;
        accentColor: string;
        emoji: string;
        audioBase64: string | null;
      }>;

      const sceneSources: MediaSource[] = [];
      const captions: TextOverlay[] = [];
      const narrationClips: Array<{ source: MediaSource; startTime: number }> = [];

      let cursor = 0;
      for (let i = 0; i < scenes.length; i++) {
        const sc = scenes[i];
        let audioSrc: MediaSource | null = null;
        let sceneDur = Math.max(3, sc.durationSec || 4);

        if (sc.audioBase64) {
          const wavFile = base64WavToFile(
            sc.audioBase64,
            `ឈុត_${i + 1}_${Date.now()}.wav`,
          );
          audioSrc = await loadMediaSource(wavFile);
          sceneDur = Math.max(sceneDur, audioSrc.duration + 0.3);
        }

        const imgSrc = await renderAiSceneImageSource({
          ...sc,
          durationSec: sceneDur,
        });
        sceneSources.push(imgSrc);

        captions.push({
          id: createId('cap'),
          text: sc.captionKm,
          x: 0.5,
          y: 0.84,
          scale: 1,
          rotation: 0,
          fontFamily: '"Noto Sans Khmer", sans-serif',
          fontSize: 36,
          color: '#FFFFFF',
          strokeColor: '#000000',
          strokeWidth: 1.5,
          shadowEnabled: true,
          bgEnabled: true,
          bgColor: 'rgba(10,13,17,0.7)',
          align: 'center',
          animation: 'slide',
          startTime: cursor,
          endTime: cursor + sceneDur,
        });

        if (audioSrc) {
          narrationClips.push({ source: audioSrc, startTime: cursor });
        }

        cursor += sceneDur;
      }

      onInsertAiVideoProject({
        projectTitle: data.projectTitle || topic.trim(),
        sceneSources,
        captions,
        narrationClips,
      });
      setTopic('');
      onNotify(t('បានបង្កើតឈុតវីដេអូ និងសំឡេង AI រួចរាល់!', 'Generated AI video storyboard & narration!'), 'info');
    } catch (err) {
      onNotify(
        formatAiClientError(err, t('មានបញ្ហាក្នុងការបង្កើតវីដេអូ AI។', 'AI video creation failed.')),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateTitleHashtags = async () => {
    if (!navigator.onLine) {
      onNotify(offlineCloudMessage, 'error');
      return;
    }
    const transcriptText = texts.map((x) => x.text).join(' ');
    const clipNames = placements.map((p) => p.source.name);
    if (!metaTopic.trim() && !transcriptText.trim() && clipNames.length === 0) {
      onNotify(
        t('សូមបញ្ចូលប្រធានបទ ឬនាំចូលវីដេអូជាមុនសិន។', 'Enter a topic or import a video first.'),
        'error',
      );
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/ai/title-hashtags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: metaTopic.trim(),
          transcript: transcriptText,
          clipNames,
          durationSec: totalDuration || 10,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('បរាជ័យក្នុងការបង្កើតចំណងជើង', 'Title generation failed'));
      setMetaResult({
        titleKm: data.titleKm || '',
        titleEn: data.titleEn || '',
        descriptionKm: data.descriptionKm || '',
        hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
      });
    } catch (err) {
      onNotify(
        formatAiClientError(err, t('មានបញ្ហាក្នុងការបង្កើតចំណងជើង និង Hashtags។', 'Title & hashtags failed.')),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const copyText = async (txt: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      onNotify(t('បានចម្លងរួចរាល់!', 'Copied to clipboard!'), 'info');
    } catch {
      onNotify(t('មិនអាចចម្លងបានទេ។', 'Could not copy text.'), 'error');
    }
  };

  const handleAnalyzeSilence = async () => {
    const target =
      activePlacement || placements.find((p) => p.source.kind === 'video');
    if (!target || target.source.kind !== 'video') {
      onNotify(t('សូមជ្រើសរើសកំណាត់វីដេអូដើម្បីវិភាគភាពស្ងាត់។', 'Select a video clip to analyze silence.'), 'error');
      return;
    }

    setBusy(true);
    try {
      const silences = await detectSilentIntervals(
        target.source.file,
        target.clip.trimStart,
        target.clip.trimEnd,
      );

      if (silences.length === 0) {
        setSilenceSuggestion({
          clipId: target.clip.id,
          summaryKm: t(
            'មិនមានចន្លោះស្ងាត់វែងគួរកាត់ចេញទេ វីដេអូរបស់អ្នកមានចង្វាក់ល្អស្រាប់ហើយ។',
            'No long silences detected — pacing looks tight!',
          ),
          silences: [],
        });
        return;
      }

      const buildLocalSuggestion = () => {
        const longSilences = silences.filter((s) => s.end - s.start >= 0.45);
        const chosen = longSilences.length > 0 ? longSilences : silences;
        return {
          clipId: target.clip.id,
          summaryKm: t(
            `បានវិភាគរលកសំឡេងក្នុងឧបករណ៍ផ្ទាល់៖ រកឃើញចន្លោះស្ងាត់ចំនួន ${chosen.length} កន្លែងដែលគួរកាត់ចេញ ដើម្បីឱ្យវីដេអូរលូនល្អ។`,
            `Analyzed waveform locally: found ${chosen.length} silent pauses to trim.`,
          ),
          silences: chosen,
        };
      };

      if (!navigator.onLine) {
        setSilenceSuggestion(buildLocalSuggestion());
        return;
      }

      try {
        const res = await fetch('/api/ai/suggest-cuts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            silences,
            clipDuration: target.timelineDuration,
            clipName: target.source.name,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Analysis failed');

        const indices = (data.recommendedIndices || []) as number[];
        const chosen =
          indices.length > 0
            ? indices.map((idx) => silences[idx]).filter(Boolean)
            : silences;

        setSilenceSuggestion({
          clipId: target.clip.id,
          summaryKm: data.summaryKm || t('បានវិភាគរួចរាល់។', 'Analysis complete.'),
          silences: chosen,
        });
      } catch {
        setSilenceSuggestion(buildLocalSuggestion());
      }
    } catch (err) {
      onNotify(
        formatAiClientError(err, t('មានបញ្ហាក្នុងការវិភាគភាពស្ងាត់។', 'Silence analysis failed.')),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDetectScenes = async () => {
    const target =
      activePlacement || placements.find((p) => p.source.kind === 'video');
    if (!target || target.source.kind !== 'video') {
      onNotify(t('សូមជ្រើសរើសកំណាត់វីដេអូដើម្បីរកការផ្លាស់ប្តូរឈុត។', 'Select a video clip for scene detection.'), 'error');
      return;
    }
    setBusy(true);
    setSceneProgress(0);
    setDetectedScenes(null);
    try {
      const cuts = await detectVideoSceneCuts(
        target.source,
        target.clip.trimStart,
        target.clip.trimEnd,
        setSceneProgress,
      );
      setDetectedScenes({ clipId: target.clip.id, cuts });
      if (cuts.length === 0) {
        onNotify(t('មិនមានការផ្លាស់ប្តូរឈុតធំដុំនៅក្នុងឃ្លីបនេះទេ។', 'No major scene cuts detected in this clip.'), 'info');
      } else {
        onNotify(t(`រកឃើញការផ្លាស់ប្តូរឈុត ${cuts.length} កន្លែង!`, `Detected ${cuts.length} scene changes!`), 'info');
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : t('បរាជ័យក្នុងការស្វែងរកឈុត។', 'Scene detection failed.'),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: AiTab; label: string; icon: React.ReactNode }> = [
    { id: 'captions', label: t('ចំណងជើង', 'Captions'), icon: <Captions className="w-3.5 h-3.5" /> },
    { id: 'tts', label: t('អានអត្ថបទ', 'Khmer TTS'), icon: <Volume2 className="w-3.5 h-3.5" /> },
    { id: 'translate', label: t('បកប្រែ', 'Translate'), icon: <Languages className="w-3.5 h-3.5" /> },
    { id: 'meta', label: t('ចំណងជើង & #', 'Title & #'), icon: <Hash className="w-3.5 h-3.5" /> },
    { id: 'script', label: t('ស្គ្រីប→វីដេអូ', 'Script→Video'), icon: <Clapperboard className="w-3.5 h-3.5" /> },
    { id: 'silence', label: t('កាត់/រកឈុត', 'Cuts & Scenes'), icon: <Scissors className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#5EEAD4]">
          {t('ជំនួយការ AI (Gemini)', 'AI Assistant (Gemini)')}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('បិទ', 'Close')}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#17212C] lg:hidden cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {!isOnline && (
        <div className="rounded-xl bg-[#131B24] border border-[#243447] px-3 py-2.5 flex items-start gap-2 text-[11px] text-[#CBD5E1] leading-relaxed">
          <WifiOff className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
          <span>{offlineCloudMessage}</span>
        </div>
      )}

      <div className="flex items-center gap-1 overflow-x-auto pb-1">
        {tabs.map((tabItem) => (
          <button
            key={tabItem.id}
            type="button"
            onClick={() => setTab(tabItem.id)}
            className={`min-h-[34px] px-2.5 rounded-xl text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              tab === tabItem.id
                ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1C2733]'
            }`}
          >
            {tabItem.icon}
            <span>{tabItem.label}</span>
          </button>
        ))}
      </div>

      {tab === 'captions' && (
        <div className="space-y-3">
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            {t(
              'បំប្លែងសំឡេងនិយាយក្នុងវីដេអូទៅជាអក្សរខ្មែរ ឬអង់គ្លេស ហើយដាក់លើស្រទាប់អក្សរដោយស្វ័យប្រវត្តិ (អាចកែសម្រួលបាន)។',
              'Transcribe spoken video audio into Khmer or English timed subtitles.',
            )}
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: 'auto' as const, label: t('ស្វ័យប្រវត្តិ', 'Auto') },
              { id: 'km' as const, label: t('ភាសាខ្មែរ', 'Khmer') },
              { id: 'en' as const, label: t('អង់គ្លេស', 'English') },
            ].map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setCapLang(l.id)}
                className={`min-h-[34px] rounded-xl text-xs cursor-pointer ${
                  capLang === l.id
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                    : 'bg-[#131B24] text-[#CBD5E1]'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={busy || placements.length === 0}
            onClick={handleAutoCaptions}
            className="w-full min-h-[42px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Captions className="w-4 h-4" />}
            <span>{busy ? t('កំពុងបំប្លែងសំឡេង...', 'Transcribing...') : t('បង្កើតចំណងជើងស្វ័យប្រវត្តិ', 'Generate AI Captions')}</span>
          </button>
        </div>
      )}

      {tab === 'tts' && (
        <div className="space-y-3">
          <textarea
            rows={3}
            value={ttsText}
            onChange={(e) => setTtsText(e.target.value)}
            placeholder={t('វាយអត្ថបទជាភាសាខ្មែរដើម្បីឱ្យ AI អាន...', 'Enter Khmer text for AI narration...')}
            className="w-full rounded-xl bg-[#121922] border border-[#223040] focus:border-[#14B8A6] focus:outline-none px-3 py-2 text-xs text-white placeholder-[#64748B] resize-none"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTtsGender('female')}
              className={`min-h-[36px] rounded-xl text-xs font-medium cursor-pointer ${
                ttsGender === 'female'
                  ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                  : 'bg-[#131B24] text-[#CBD5E1]'
              }`}
            >
              {t('សំឡេងស្រី', 'Female Voice')}
            </button>
            <button
              type="button"
              onClick={() => setTtsGender('male')}
              className={`min-h-[36px] rounded-xl text-xs font-medium cursor-pointer ${
                ttsGender === 'male'
                  ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                  : 'bg-[#131B24] text-[#CBD5E1]'
              }`}
            >
              {t('សំឡេងប្រុស', 'Male Voice')}
            </button>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleGenerateTts}
            className="w-full min-h-[42px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
            <span>{busy ? t('កំពុងបង្កើតសំឡេង...', 'Generating voice...') : t('បង្កើតសំឡេងដាក់លើវីដេអូ', 'Generate Khmer Narration')}</span>
          </button>
        </div>
      )}

      {tab === 'translate' && (
        <div className="space-y-3">
          <p className="text-xs text-[#94A3B8]">
            {t(
              `បកប្រែចំណងជើងទាំងអស់ (${texts.length} ជួរ) ទៅភាសាដែលអ្នកជ្រើសរើស។`,
              `Translate all ${texts.length} captions into your chosen language.`,
            )}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {[
              { id: 'km' as const, label: 'ខ្មែរ (Khmer)' },
              { id: 'en' as const, label: 'អង់គ្លេស (English)' },
              { id: 'zh' as const, label: 'ចិន (中文)' },
              { id: 'th' as const, label: 'ថៃ (ภาษาไทย)' },
            ].map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setTargetLang(l.id)}
                className={`min-h-[36px] rounded-xl text-xs cursor-pointer ${
                  targetLang === l.id
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                    : 'bg-[#131B24] text-[#CBD5E1]'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={busy || texts.length === 0}
            onClick={handleTranslate}
            className="w-full min-h-[42px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Languages className="w-4 h-4" />}
            <span>{busy ? t('កំពុងបកប្រែ...', 'Translating...') : t('បកប្រែចំណងជើង', 'Translate Captions')}</span>
          </button>
        </div>
      )}

      {tab === 'meta' && (
        <div className="space-y-3">
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            {t(
              'បង្កើតចំណងជើងវីដេអូ ការពិពណ៌នា និង Hashtags ដោយស្វ័យប្រវត្តិ (ប្រើសាប់ថៃថល ឬប្រធានបទ)។',
              'Generate viral Khmer & English video titles, description, and hashtags.',
            )}
          </p>
          <input
            type="text"
            value={metaTopic}
            onChange={(e) => setMetaTopic(e.target.value)}
            placeholder={t('ប្រធានបទវីដេអូ (ស្រេចចិត្ត)...', 'Video topic or keywords (optional)...')}
            className="w-full rounded-xl bg-[#121922] border border-[#223040] focus:border-[#14B8A6] focus:outline-none px-3 py-2 text-xs text-white placeholder-[#64748B]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={handleGenerateTitleHashtags}
            className="w-full min-h-[40px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Hash className="w-4 h-4" />}
            <span>{busy ? t('កំពុងបង្កើត...', 'Generating...') : t('បង្កើតចំណងជើង & Hashtags', 'Generate Title & Hashtags')}</span>
          </button>

          {metaResult && (
            <div className="rounded-xl bg-[#111821] border border-[#1E2B38] p-3 space-y-2.5 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[#94A3B8]">
                  <span>{t('ចំណងជើងខ្មែរ', 'Khmer Title')}</span>
                  <button type="button" onClick={() => copyText(metaResult.titleKm)} className="text-[#5EEAD4] flex items-center gap-1 cursor-pointer">
                    <Copy className="w-3 h-3" /> {t('ចម្លង', 'Copy')}
                  </button>
                </div>
                <p className="text-white font-medium">{metaResult.titleKm}</p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[#94A3B8]">
                  <span>{t('ចំណងជើងអង់គ្លេស', 'English Title')}</span>
                  <button type="button" onClick={() => copyText(metaResult.titleEn)} className="text-[#5EEAD4] flex items-center gap-1 cursor-pointer">
                    <Copy className="w-3 h-3" /> {t('ចម្លង', 'Copy')}
                  </button>
                </div>
                <p className="text-[#E2E8F0]">{metaResult.titleEn}</p>
              </div>
              {metaResult.descriptionKm && (
                <p className="text-[#94A3B8] leading-relaxed">{metaResult.descriptionKm}</p>
              )}
              {metaResult.hashtags.length > 0 && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[#94A3B8]">
                    <span>Hashtags</span>
                    <button type="button" onClick={() => copyText(metaResult.hashtags.join(' '))} className="text-[#5EEAD4] flex items-center gap-1 cursor-pointer">
                      <Copy className="w-3 h-3" /> {t('ចម្លងទាំងអស់', 'Copy All')}
                    </button>
                  </div>
                  <p className="text-[#5EEAD4] font-mono-tabular break-words">{metaResult.hashtags.join(' ')}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'script' && (
        <div className="space-y-3">
          <textarea
            rows={2}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={t('បញ្ចូលប្រធានបទ (ឧ. អត្ថប្រយោជន៍នៃការផឹកទឹកពេលព្រឹក)...', 'Enter topic to generate storyboard & voiceover...')}
            className="w-full rounded-xl bg-[#121922] border border-[#223040] focus:border-[#14B8A6] focus:outline-none px-3 py-2 text-xs text-white placeholder-[#64748B] resize-none"
          />
          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="space-y-1">
              <span className="text-[#94A3B8]">{t(`ចំនួនឈុត (${sceneCount})`, `Scenes (${sceneCount})`)}</span>
              <input
                type="range"
                min={3}
                max={5}
                value={sceneCount}
                onChange={(e) => setSceneCount(parseInt(e.target.value, 10))}
                className="studio-slider"
              />
            </label>
            <div className="flex items-end gap-1">
              <button
                type="button"
                onClick={() => setScriptGender('female')}
                className={`flex-1 min-h-[34px] rounded-lg text-[11px] cursor-pointer ${
                  scriptGender === 'female'
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                    : 'bg-[#131B24] text-[#CBD5E1]'
                }`}
              >
                {t('ស្រី', 'Female')}
              </button>
              <button
                type="button"
                onClick={() => setScriptGender('male')}
                className={`flex-1 min-h-[34px] rounded-lg text-[11px] cursor-pointer ${
                  scriptGender === 'male'
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                    : 'bg-[#131B24] text-[#CBD5E1]'
                }`}
              >
                {t('ប្រុស', 'Male')}
              </button>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleScriptToVideo}
            className="w-full min-h-[42px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clapperboard className="w-4 h-4" />}
            <span>{busy ? t('កំពុងបង្កើតឈុត និងសំឡេង...', 'Building scenes & audio...') : t('បង្កើតវីដេអូពីប្រធានបទ', 'Create Video from Topic')}</span>
          </button>
        </div>
      )}

      {tab === 'silence' && (
        <div className="space-y-3">
          {/* Silence removal */}
          <div className="space-y-2 rounded-xl bg-[#111821] border border-[#1E2B38] p-3">
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              {t(
                'វិភាគរលកសំឡេង ដើម្បីរកចន្លោះស្ងាត់វែងៗ និងកាត់ចេញ។',
                'Analyze audio waveform to detect and cut silent pauses.',
              )}
            </p>
            <button
              type="button"
              disabled={busy || placements.length === 0}
              onClick={handleAnalyzeSilence}
              className="w-full min-h-[38px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scissors className="w-4 h-4" />}
              <span>{t('ស្វែងរកចន្លោះស្ងាត់', 'Detect Silences')}</span>
            </button>

            {silenceSuggestion && (
              <div className="pt-2 space-y-2 border-t border-[#1E2B38]">
                <p className="text-xs text-[#E2E8F0] leading-relaxed">
                  {silenceSuggestion.summaryKm}
                </p>
                {silenceSuggestion.silences.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onApplySilenceCuts(
                        silenceSuggestion.clipId,
                        silenceSuggestion.silences,
                      );
                      setSilenceSuggestion(null);
                    }}
                    className="w-full min-h-[36px] rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-semibold cursor-pointer"
                  >
                    {t(
                      `អនុវត្តកាត់ចន្លោះស្ងាត់ (${silenceSuggestion.silences.length} កន្លែង)`,
                      `Remove ${silenceSuggestion.silences.length} Silent Gaps`,
                    )}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Visual Scene Detection */}
          <div className="space-y-2 rounded-xl bg-[#111821] border border-[#1E2B38] p-3">
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              {t(
                'ស្កេនស៊ុមវីដេអូ ដើម្បីរកចំណុចផ្លាស់ប្តូរឈុត និងបំបែកឃ្លីបស្វ័យប្រវត្តិ។',
                'Scan video frames to detect visual scene cuts and auto-split.',
              )}
            </p>
            <button
              type="button"
              disabled={busy || placements.length === 0}
              onClick={handleDetectScenes}
              className="w-full min-h-[38px] rounded-xl bg-[#132226] hover:bg-[#193036] border border-[#14B8A6]/40 text-[#5EEAD4] text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
            >
              <Film className="w-4 h-4" />
              <span>
                {busy && sceneProgress > 0
                  ? t(`កំពុងស្កេនឈុត... ${sceneProgress}%`, `Scanning scenes... ${sceneProgress}%`)
                  : t('ស្វែងរកការផ្លាស់ប្តូរឈុត (Scene Detect)', 'Detect Scene Cuts')}
              </span>
            </button>

            {detectedScenes && detectedScenes.cuts.length > 0 && (
              <div className="pt-2 space-y-2 border-t border-[#1E2B38]">
                <div className="flex flex-wrap gap-1.5">
                  {detectedScenes.cuts.map((c, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded bg-[#18222F] text-[10px] font-mono-tabular text-[#5EEAD4]"
                    >
                      {formatTime(c.sourceTime)}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onApplySceneCuts(
                      detectedScenes.clipId,
                      detectedScenes.cuts.map((c) => c.sourceTime),
                    );
                    setDetectedScenes(null);
                  }}
                  className="w-full min-h-[36px] rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-semibold cursor-pointer"
                >
                  {t(
                    `កាត់បំបែកតាម ${detectedScenes.cuts.length} ឈុតនេះ`,
                    `Split Clip at ${detectedScenes.cuts.length} Scene Cuts`,
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
