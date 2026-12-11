import React, { useEffect, useRef, useState } from 'react';
import { Copy, Mic, Music, Scissors, Square, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { AudioClip } from '../types/editor';
import { useLocale } from '../utils/i18n';

interface AudioPanelProps {
  originalVolume: number;
  originalMuted: boolean;
  audioClips: AudioClip[];
  selectedAudioId: string | null;
  getCurrentTime?: () => number;
  onStartPlay?: () => void;
  onStopPlay?: () => void;
  onChangeOriginalAudio: (volume: number, muted: boolean, commit: boolean) => void;
  onAddAudioFile: (file: File, customStartTime?: number) => Promise<void> | void;
  onUpdateAudioClip: (id: string, patch: Partial<AudioClip>, commit: boolean) => void;
  onDeleteAudioClip: (id: string) => void;
  onSplitAudio?: () => void;
  onDuplicateAudio?: (id: string) => void;
  onNotify?: (msg: string, type?: 'info' | 'error') => void;
  onClose: () => void;
}

export const AudioPanel: React.FC<AudioPanelProps> = ({
  originalVolume,
  originalMuted,
  audioClips,
  selectedAudioId,
  getCurrentTime,
  onStartPlay,
  onStopPlay,
  onChangeOriginalAudio,
  onAddAudioFile,
  onUpdateAudioClip,
  onDeleteAudioClip,
  onSplitAudio,
  onDuplicateAudio,
  onNotify,
  onClose,
}) => {
  const { t } = useLocale();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startTimeRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  const selectedAudio =
    audioClips.find((a) => a.id === selectedAudioId) || audioClips[0] || null;

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  const handleToggleVoiceOver = async () => {
    if (recording) {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      onStopPlay?.();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
      setRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onNotify?.(
        t(
          'កម្មវិធីរុករកនេះមិនគាំទ្រការថតសំឡេងមីក្រូហ្វូនទេ។',
          'Microphone recording is not supported in this browser.',
        ),
        'error',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recStart = getCurrentTime ? getCurrentTime() : 0;
      startTimeRef.current = recStart;

      const mimeCandidate = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const rec = mimeCandidate
        ? new MediaRecorder(stream, { mimeType: mimeCandidate })
        : new MediaRecorder(stream);

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      rec.onstop = async () => {
        const blobs = chunksRef.current;
        chunksRef.current = [];
        if (blobs.length === 0) return;
        const mime = rec.mimeType || blobs[0]?.type || 'audio/webm';
        const ext = mime.includes('mp4') ? 'm4a' : 'webm';
        const file = new File(
          blobs,
          `VoiceOver_${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.${ext}`,
          { type: mime },
        );
        await onAddAudioFile(file, startTimeRef.current);
        onNotify?.(
          t('បានបញ្ចូលសំឡេងបញ្ចូល (Voice-Over) ទៅក្នុងខ្សែពេលវេលា!', 'Voice-over added to timeline!'),
          'info',
        );
      };

      recorderRef.current = rec;
      rec.start(200);
      setRecSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setRecSeconds((s) => s + 1);
      }, 1000);
      onStartPlay?.();
    } catch {
      onNotify?.(
        t(
          'មិនអាចបើកមីក្រូហ្វូនបានទេ។ សូមអនុញ្ញាតសិទ្ធិមីក្រូហ្វូន។',
          'Could not access microphone. Please check permission.',
        ),
        'error',
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#5EEAD4]">
          {t('សំឡេង និងភ្លេង', 'Audio & Voice-Over')}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('បិទ', 'Close')}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#94A3B8] hover:text-white lg:hidden cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onAddAudioFile(f);
        }}
        className="hidden"
      />

      {/* Original Video Audio */}
      <div className="rounded-xl bg-[#111821] border border-[#1E2B38] p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[#E2E8F0]">
            {t('សំឡេងវីដេអូដើម', 'Original Video Audio')}
          </span>
          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-xs text-[#5EEAD4]">
              {originalMuted ? '0%' : `${Math.round(originalVolume * 100)}%`}
            </span>
            <button
              type="button"
              onClick={() =>
                onChangeOriginalAudio(originalVolume, !originalMuted, true)
              }
              className="px-2 h-7 rounded-lg bg-[#1A2430] text-[#CBD5E1] flex items-center gap-1 text-[10px] cursor-pointer"
            >
              {originalMuted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                  <span>{t('បើកវិញ', 'Unmute')}</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>{t('ដកសំឡេង', 'Mute')}</span>
                </>
              )}
            </button>
          </div>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={originalMuted ? 0 : Math.round(originalVolume * 100)}
          onChange={(e) =>
            onChangeOriginalAudio(Number(e.target.value) / 100, false, false)
          }
          onPointerUp={() =>
            onChangeOriginalAudio(originalVolume, originalMuted, true)
          }
          onPointerCancel={() =>
            onChangeOriginalAudio(originalVolume, originalMuted, true)
          }
          className="studio-slider"
        />
      </div>

      {/* Add Audio + Record Voice-Over */}
      <div className="grid grid-cols-1 gap-2">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="w-full min-h-[40px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          <Music className="w-4 h-4" />
          <span>{t('បន្ថែមភ្លេង MP3 / WAV', 'Import Music MP3 / WAV')}</span>
        </button>

        <button
          type="button"
          onClick={handleToggleVoiceOver}
          className={`w-full min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
            recording
              ? 'bg-rose-600 hover:bg-rose-500 text-white animate-pulse'
              : 'bg-[#131B24] hover:bg-[#1B2734] text-[#5EEAD4] border border-[#1E3B3E]'
          }`}
        >
          {recording ? (
            <>
              <Square className="w-3.5 h-3.5 fill-white" />
              <span>
                {t('ឈប់ថតសំឡេង', 'Stop Recording')} ({recSeconds}s)
              </span>
            </>
          ) : (
            <>
              <Mic className="w-4 h-4" />
              <span>{t('ថតសំឡេងបញ្ចូល (Voice-Over)', 'Record Voice-Over')}</span>
            </>
          )}
        </button>
      </div>

      {selectedAudio && (
        <div className="rounded-xl bg-[#111821] border border-[#1E2B38] p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-white truncate">
              {selectedAudio.name}
            </span>
            <button
              type="button"
              onClick={() => onDeleteAudioClip(selectedAudio.id)}
              className="p-1.5 rounded-lg bg-rose-950/50 text-rose-300 hover:bg-rose-900/60 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => onSplitAudio?.()}
              className="min-h-[34px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>{t('កាត់ជាពីរ (Split)', 'Split Audio')}</span>
            </button>
            <button
              type="button"
              onClick={() => onDuplicateAudio?.(selectedAudio.id)}
              className="min-h-[34px] rounded-xl bg-[#151F29] hover:bg-[#1D2A37] border border-[#243242] text-[#CBD5E1] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-[#5EEAD4]" />
              <span>{t('ចម្លង (Copy)', 'Duplicate')}</span>
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#94A3B8]">{t('កម្រិតសំឡេង', 'Volume')}</span>
              <span className="font-mono-tabular text-[#5EEAD4]">
                {selectedAudio.muted
                  ? '0%'
                  : `${Math.round(selectedAudio.volume * 100)}%`}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={
                selectedAudio.muted ? 0 : Math.round(selectedAudio.volume * 100)
              }
              onChange={(e) =>
                onUpdateAudioClip(
                  selectedAudio.id,
                  { volume: Number(e.target.value) / 100, muted: false },
                  false,
                )
              }
              onPointerUp={() =>
                onUpdateAudioClip(selectedAudio.id, {}, true)
              }
              onPointerCancel={() =>
                onUpdateAudioClip(selectedAudio.id, {}, true)
              }
              className="studio-slider"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#94A3B8]">{t('កម្រិតសូរសំឡេង (Pitch)', 'Pitch')}</span>
              <span className="font-mono-tabular text-[#5EEAD4]">
                {(selectedAudio.pitch ?? 0) > 0
                  ? `+${selectedAudio.pitch}`
                  : selectedAudio.pitch ?? 0}{' '}
                st
              </span>
            </div>
            <input
              type="range"
              min={-12}
              max={12}
              step={1}
              value={selectedAudio.pitch ?? 0}
              onChange={(e) =>
                onUpdateAudioClip(
                  selectedAudio.id,
                  { pitch: Number(e.target.value) },
                  false,
                )
              }
              onPointerUp={() => onUpdateAudioClip(selectedAudio.id, {}, true)}
                onPointerCancel={() => onUpdateAudioClip(selectedAudio.id, {}, true)}
              className="studio-slider"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-[11px]">
            <label className="space-y-1">
              <div className="flex justify-between text-[#94A3B8]">
                <span>{t('បន្លឺចូល (Fade In)', 'Fade In')}</span>
                <span className="font-mono-tabular text-[#5EEAD4]">
                  {(selectedAudio.fadeIn ?? 0).toFixed(1)}s
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={5}
                step={0.2}
                value={selectedAudio.fadeIn ?? 0}
                onChange={(e) =>
                  onUpdateAudioClip(
                    selectedAudio.id,
                    { fadeIn: Number(e.target.value) },
                    false,
                  )
                }
                onPointerUp={() => onUpdateAudioClip(selectedAudio.id, {}, true)}
                onPointerCancel={() => onUpdateAudioClip(selectedAudio.id, {}, true)}
                className="studio-slider"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between text-[#94A3B8]">
                <span>{t('បន្ថយចេញ (Fade Out)', 'Fade Out')}</span>
                <span className="font-mono-tabular text-[#5EEAD4]">
                  {(selectedAudio.fadeOut ?? 0).toFixed(1)}s
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={5}
                step={0.2}
                value={selectedAudio.fadeOut ?? 0}
                onChange={(e) =>
                  onUpdateAudioClip(
                    selectedAudio.id,
                    { fadeOut: Number(e.target.value) },
                    false,
                  )
                }
                onPointerUp={() => onUpdateAudioClip(selectedAudio.id, {}, true)}
                onPointerCancel={() => onUpdateAudioClip(selectedAudio.id, {}, true)}
                className="studio-slider"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
};
