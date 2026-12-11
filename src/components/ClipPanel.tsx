import React from 'react';
import {
  Combine,
  Copy,
  Crop,
  FlipHorizontal2,
  FlipVertical2,
  KeyRound,
  PauseOctagon,
  RotateCw,
  Scissors,
  Snowflake,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ClipEffect, ClipPlacement } from '../types/editor';
import { clamp, formatTime } from '../utils/time';
import { useLocale } from '../utils/i18n';

interface ClipPanelProps {
  placement: ClipPlacement | null;
  canMergeNext?: boolean;
  currentTime: number;
  getCurrentTime?: () => number;
  onUpdateClip: (
    id: string,
    patch: Partial<ClipPlacement['clip']>,
    commit: boolean,
  ) => void;
  onSplit: () => void;
  onMergeNext?: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onFreezeFrame: () => void;
  onAddKeyframe: () => void;
  onClearKeyframes: () => void;
  onClose: () => void;
}

const SPEED_PRESETS = [0.25, 0.5, 1, 1.5, 2, 4];

const EFFECTS: Array<{ id: ClipEffect; km: string; en: string }> = [
  { id: 'none', km: 'គ្មាន', en: 'None' },
  { id: 'blur', km: 'ព្រិល', en: 'Blur' },
  { id: 'glitch', km: 'Glitch', en: 'Glitch' },
  { id: 'zoomPulse', km: 'ញាក់ពង្រីក', en: 'Pulse' },
  { id: 'mirror', km: 'ឆ្លុះកញ្ចក់', en: 'Mirror' },
];

export const ClipPanel: React.FC<ClipPanelProps> = ({
  placement,
  canMergeNext = false,
  onUpdateClip,
  onSplit,
  onMergeNext,
  onDuplicate,
  onDelete,
  onFreezeFrame,
  onAddKeyframe,
  onClearKeyframes,
  onClose,
}) => {
  const { t } = useLocale();

  if (!placement) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#5EEAD4]">
            {t('កែសម្រួលឃ្លីប', 'Clip Editor')}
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
        <p className="text-xs text-[#94A3B8]">
          {t(
            'សូមបន្ថែម ឬជ្រើសរើសកំណាត់វីដេអូនៅលើខ្សែពេលវេលាជាមុនសិន។',
            'Please add or select a video/image clip on the timeline first.',
          )}
        </p>
      </div>
    );
  }

  const { clip, source } = placement;
  const hasCrop =
    (clip.cropTop ?? 0) > 0 ||
    (clip.cropRight ?? 0) > 0 ||
    (clip.cropBottom ?? 0) > 0 ||
    (clip.cropLeft ?? 0) > 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#5EEAD4] truncate">
            {t('ឃ្លីប៖', 'Clip:')} {source.name}
          </h3>
          <p className="text-[10px] font-mono-tabular text-[#64748B]">
            {source.width}×{source.height} · {formatTime(placement.timelineDuration)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('បិទ', 'Close')}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#94A3B8] hover:text-white lg:hidden cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-5 gap-1.5">
        <button
          type="button"
          onClick={onSplit}
          className="min-h-[40px] rounded-xl bg-[#131B24] hover:bg-[#1C2733] text-[#E2E8F0] text-[10px] flex flex-col items-center justify-center gap-1 cursor-pointer"
        >
          <Scissors className="w-3.5 h-3.5 text-[#5EEAD4]" />
          <span>{t('កាត់', 'Split')}</span>
        </button>
        <button
          type="button"
          disabled={!canMergeNext || !onMergeNext}
          onClick={onMergeNext}
          className="min-h-[40px] rounded-xl bg-[#131B24] hover:bg-[#1C2733] text-[#E2E8F0] text-[10px] flex flex-col items-center justify-center gap-1 disabled:opacity-35 cursor-pointer"
        >
          <Combine className="w-3.5 h-3.5 text-[#5EEAD4]" />
          <span>{t('បញ្ចូល', 'Merge')}</span>
        </button>
        <button
          type="button"
          onClick={onDuplicate}
          className="min-h-[40px] rounded-xl bg-[#131B24] hover:bg-[#1C2733] text-[#E2E8F0] text-[10px] flex flex-col items-center justify-center gap-1 cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
          <span>{t('ចម្លង', 'Copy')}</span>
        </button>
        <button
          type="button"
          onClick={onFreezeFrame}
          className="min-h-[40px] rounded-xl bg-[#131B24] hover:bg-[#1C2733] text-[#E2E8F0] text-[10px] flex flex-col items-center justify-center gap-1 cursor-pointer"
        >
          <Snowflake className="w-3.5 h-3.5 text-sky-300" />
          <span>{t('បង្កក', 'Freeze')}</span>
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="min-h-[40px] rounded-xl bg-rose-950/50 hover:bg-rose-900/60 text-rose-300 text-[10px] flex flex-col items-center justify-center gap-1 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{t('លុប', 'Delete')}</span>
        </button>
      </div>

      {/* Rotate & Flip */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() =>
            onUpdateClip(
              clip.id,
              { rotation: ((clip.rotation ?? 0) + 90) % 360 },
              true,
            )
          }
          className="min-h-[36px] rounded-xl bg-[#131B24] hover:bg-[#1C2733] text-[#CBD5E1] text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <RotateCw className="w-3.5 h-3.5 text-[#5EEAD4]" />
          <span>{t('បង្វិល 90°', 'Rotate 90°')}</span>
        </button>
        <button
          type="button"
          onClick={() => onUpdateClip(clip.id, { flipX: !clip.flipX }, true)}
          className={`min-h-[36px] rounded-xl text-[11px] flex items-center justify-center gap-1.5 cursor-pointer ${
            clip.flipX
              ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
              : 'bg-[#131B24] hover:bg-[#1C2733] text-[#CBD5E1]'
          }`}
        >
          <FlipHorizontal2 className="w-3.5 h-3.5" />
          <span>{t('ត្រឡប់ផ្ដេក', 'Flip H')}</span>
        </button>
        <button
          type="button"
          onClick={() => onUpdateClip(clip.id, { flipY: !clip.flipY }, true)}
          className={`min-h-[36px] rounded-xl text-[11px] flex items-center justify-center gap-1.5 cursor-pointer ${
            clip.flipY
              ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
              : 'bg-[#131B24] hover:bg-[#1C2733] text-[#CBD5E1]'
          }`}
        >
          <FlipVertical2 className="w-3.5 h-3.5" />
          <span>{t('ត្រឡប់បញ្ឈរ', 'Flip V')}</span>
        </button>
      </div>

      {/* Speed 0.1x - 10x */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#CBD5E1]">{t('ល្បឿន', 'Speed')}</span>
          <span className="font-mono-tabular text-[#5EEAD4]">
            {clip.speed.toFixed(2)}x
          </span>
        </div>
        <input
          type="range"
          min={0.1}
          max={10}
          step={0.1}
          value={clip.speed}
          onChange={(e) =>
            onUpdateClip(
              clip.id,
              { speed: clamp(Number(e.target.value), 0.1, 10) },
              false,
            )
          }
          onPointerUp={() => onUpdateClip(clip.id, {}, true)}
                onPointerCancel={() => onUpdateClip(clip.id, {}, true)}
          className="studio-slider"
        />
        <div className="grid grid-cols-6 gap-1">
          {SPEED_PRESETS.map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => onUpdateClip(clip.id, { speed: sp }, true)}
              className={`min-h-[30px] rounded-lg font-mono-tabular text-[11px] cursor-pointer ${
                Math.abs(clip.speed - sp) < 0.05
                  ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                  : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1C2733]'
              }`}
            >
              {sp}x
            </button>
          ))}
        </div>
      </div>

      {/* Crop Frame */}
      <div className="rounded-xl bg-[#111821] border border-[#1E2B38] p-3 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#E2E8F0] flex items-center gap-1.5">
            <Crop className="w-3.5 h-3.5 text-[#5EEAD4]" />
            <span>{t('កាត់គែមវីដេអូ (Crop)', 'Crop Frame')}</span>
          </span>
          {hasCrop && (
            <button
              type="button"
              onClick={() =>
                onUpdateClip(
                  clip.id,
                  { cropTop: 0, cropRight: 0, cropBottom: 0, cropLeft: 0 },
                  true,
                )
              }
              className="text-[11px] text-[#5EEAD4] hover:underline cursor-pointer"
            >
              {t('កំណត់ដើម', 'Reset')}
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2.5 text-[11px]">
          {[
            { key: 'cropTop' as const, label: t('លើ', 'Top') },
            { key: 'cropBottom' as const, label: t('ក្រោម', 'Bottom') },
            { key: 'cropLeft' as const, label: t('ឆ្វេង', 'Left') },
            { key: 'cropRight' as const, label: t('ស្ដាំ', 'Right') },
          ].map((edge) => (
            <label key={edge.key} className="space-y-1">
              <div className="flex justify-between text-[#94A3B8]">
                <span>{edge.label}</span>
                <span className="font-mono-tabular text-[#5EEAD4]">
                  {Math.round((clip[edge.key] ?? 0) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={40}
                value={Math.round((clip[edge.key] ?? 0) * 100)}
                onChange={(e) =>
                  onUpdateClip(
                    clip.id,
                    { [edge.key]: Number(e.target.value) / 100 },
                    false,
                  )
                }
                onPointerUp={() => onUpdateClip(clip.id, {}, true)}
                onPointerCancel={() => onUpdateClip(clip.id, {}, true)}
                className="studio-slider"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Reverse toggle */}
      {source.kind === 'video' && (
        <button
          type="button"
          onClick={() =>
            onUpdateClip(clip.id, { reversed: !clip.reversed }, true)
          }
          className={`w-full min-h-[38px] rounded-xl text-xs font-medium flex items-center justify-center gap-2 cursor-pointer ${
            clip.reversed
              ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
              : 'bg-[#131B24] hover:bg-[#1C2733] text-[#E2E8F0]'
          }`}
        >
          <FlipHorizontal2 className="w-4 h-4" />
          <span>
            {t('ចាក់បញ្ច្រាស', 'Reverse')} (
            {clip.reversed ? t('បើក', 'On') : t('បិទ', 'Off')})
          </span>
        </button>
      )}

      {/* Video Effects */}
      <div className="space-y-1.5">
        <span className="text-xs text-[#94A3B8] flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#5EEAD4]" />
          <span>{t('បែបផែនវីដេអូ', 'Video Effects')}</span>
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {EFFECTS.map((ef) => (
            <button
              key={ef.id}
              type="button"
              onClick={() => onUpdateClip(clip.id, { effect: ef.id }, true)}
              className={`min-h-[34px] rounded-xl text-xs cursor-pointer ${
                clip.effect === ef.id
                  ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                  : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1C2733]'
              }`}
            >
              {t(ef.km, ef.en)}
            </button>
          ))}
        </div>
      </div>

      {/* Direct Canvas Transform Reset */}
      {(clip.x !== undefined ||
        clip.y !== undefined ||
        clip.scale !== undefined ||
        clip.rotation !== undefined) && (
        <div className="rounded-xl bg-[#111821] border border-[#1E2B38] p-3 flex items-center justify-between gap-2 text-xs">
          <div className="text-[#CBD5E1] font-mono-tabular">
            {Math.round((clip.scale ?? 1) * 100)}% · {Math.round(clip.rotation ?? 0)}°
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateClip(
                clip.id,
                { x: undefined, y: undefined, scale: undefined, rotation: undefined },
                true,
              )
            }
            className="px-2.5 py-1.5 rounded-lg bg-[#16222E] hover:bg-[#1E2F3F] text-[#5EEAD4] text-[11px] font-medium cursor-pointer shrink-0"
          >
            {t('កំណត់ដើមវិញ', 'Reset Transform')}
          </button>
        </div>
      )}

      {/* Keyframes */}
      <div className="rounded-xl bg-[#111821] border border-[#1E2B38] p-3 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#E2E8F0] flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-[#5EEAD4]" />
            <span>
              {t('ស៊ុមគន្លឹះ', 'Keyframes')} ({clip.keyframes.length})
            </span>
          </span>
          {clip.keyframes.length > 0 && (
            <button
              type="button"
              onClick={onClearKeyframes}
              className="text-[11px] text-rose-300 hover:underline cursor-pointer"
            >
              {t('លុបទាំងអស់', 'Clear')}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onAddKeyframe}
          className="w-full min-h-[36px] rounded-xl bg-[#132226] hover:bg-[#193036] border border-[#14B8A6]/40 text-[#5EEAD4] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <PauseOctagon className="w-3.5 h-3.5" />
          <span>{t('បន្ថែមស៊ុមគន្លឹះនៅទីតាំងនេះ', 'Add Keyframe at Playhead')}</span>
        </button>
      </div>
    </div>
  );
};
