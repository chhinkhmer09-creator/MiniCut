import React, { useRef } from 'react';
import {
  Copy,
  FlipHorizontal2,
  KeyRound,
  Layers,
  Trash2,
  X,
} from 'lucide-react';
import { BlendMode, OverlayItem } from '../types/editor';
import { useLocale } from '../utils/i18n';

interface OverlayPanelProps {
  overlay: OverlayItem | null;
  onAddOverlayFile: (file: File) => void;
  onUpdateOverlay: (
    id: string,
    patch: Partial<OverlayItem>,
    commit: boolean,
  ) => void;
  onDuplicateOverlay: (id: string) => void;
  onDeleteOverlay: (id: string) => void;
  onAddKeyframe: (id: string) => void;
  onClose: () => void;
}

const BLEND_MODES: Array<{ id: BlendMode; labelKm: string; labelEn: string }> = [
  { id: 'normal', labelKm: 'ធម្មតា (Normal)', labelEn: 'Normal' },
  { id: 'screen', labelKm: 'Screen', labelEn: 'Screen' },
  { id: 'multiply', labelKm: 'Multiply', labelEn: 'Multiply' },
  { id: 'overlay', labelKm: 'Overlay', labelEn: 'Overlay' },
  { id: 'lighten', labelKm: 'ភ្លឺ (Lighten)', labelEn: 'Lighten' },
  { id: 'darken', labelKm: 'ងងឹត (Darken)', labelEn: 'Darken' },
];

export const OverlayPanel: React.FC<OverlayPanelProps> = ({
  overlay,
  onAddOverlayFile,
  onUpdateOverlay,
  onDuplicateOverlay,
  onDeleteOverlay,
  onAddKeyframe,
  onClose,
}) => {
  const { t } = useLocale();
  const fileRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#5EEAD4]">
          {t('វីដេអូត្រួតគ្នា / PiP', 'Overlay / PiP')}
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
        accept="video/*,image/*"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onAddOverlayFile(f);
        }}
        className="hidden"
      />

      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        className="w-full min-h-[42px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
      >
        <Layers className="w-4 h-4" />
        <span>{t('បន្ថែមវីដេអូ ឬរូបភាពត្រួតគ្នា', 'Add Video or Image Overlay')}</span>
      </button>

      {!overlay ? (
        <p className="text-xs text-[#94A3B8]">
          {t(
            'ចុចលើស្រទាប់ត្រួតគ្នាណាមួយនៅលើផ្ទាំងវីដេអូ ឬខ្សែពេលវេលាដើម្បីកែសម្រួល។',
            'Tap any overlay on the canvas or timeline to customize it.',
          )}
        </p>
      ) : (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-white truncate">
              {overlay.label}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateOverlay(overlay.id, { flipX: !overlay.flipX }, true)
                }
                aria-label={t('ត្រឡប់ផ្ដេក', 'Flip Horizontal')}
                className={`p-2 rounded-lg cursor-pointer ${
                  overlay.flipX
                    ? 'bg-[#14B8A6] text-[#042F2E]'
                    : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1C2733]'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDuplicateOverlay(overlay.id)}
                aria-label={t('ចម្លង', 'Duplicate')}
                className="p-2 rounded-lg bg-[#131B24] text-[#CBD5E1] hover:bg-[#1C2733] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteOverlay(overlay.id)}
                aria-label={t('លុប', 'Delete')}
                className="p-2 rounded-lg bg-rose-950/50 text-rose-300 hover:bg-rose-900/60 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#CBD5E1]">{t('ភាពថ្លា', 'Opacity')}</span>
              <span className="font-mono-tabular text-[#5EEAD4]">
                {Math.round(overlay.opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(overlay.opacity * 100)}
              onChange={(e) =>
                onUpdateOverlay(
                  overlay.id,
                  { opacity: Number(e.target.value) / 100 },
                  false,
                )
              }
              onPointerUp={() => onUpdateOverlay(overlay.id, {}, true)}
                      onPointerCancel={() => onUpdateOverlay(overlay.id, {}, true)}
              className="studio-slider"
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-xs text-[#94A3B8]">{t('របៀបលាយពណ៌', 'Blend Mode')}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {BLEND_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    onUpdateOverlay(overlay.id, { blendMode: m.id }, true)
                  }
                  className={`min-h-[34px] rounded-xl text-xs cursor-pointer ${
                    overlay.blendMode === m.id
                      ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                      : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1C2733]'
                  }`}
                >
                  {t(m.labelKm, m.labelEn)}
                </button>
              ))}
            </div>
          </div>

          {overlay.kind === 'media' && (
            <div className="rounded-xl bg-[#111821] border border-[#1E2B38] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#E2E8F0]">
                  {t('លុបផ្ទៃបៃតង (Chroma Key)', 'Chroma Key (Green Screen)')}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateOverlay(
                      overlay.id,
                      {
                        chromaKey: {
                          ...overlay.chromaKey,
                          enabled: !overlay.chromaKey.enabled,
                        },
                      },
                      true,
                    )
                  }
                  className={`px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    overlay.chromaKey.enabled
                      ? 'bg-[#14B8A6] text-[#042F2E]'
                      : 'bg-[#1A2430] text-[#94A3B8]'
                  }`}
                >
                  {overlay.chromaKey.enabled ? t('បើក', 'On') : t('បិទ', 'Off')}
                </button>
              </div>

              {overlay.chromaKey.enabled && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#94A3B8]">{t('ពណ៌ត្រូវលុប', 'Key Color')}</span>
                    <input
                      type="color"
                      value={overlay.chromaKey.color}
                      onChange={(e) =>
                        onUpdateOverlay(
                          overlay.id,
                          {
                            chromaKey: {
                              ...overlay.chromaKey,
                              color: e.target.value,
                            },
                          },
                          true,
                        )
                      }
                      className="w-8 h-7 rounded bg-transparent border border-[#243447] cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#94A3B8]">{t('កម្រិតស្រដៀង', 'Similarity')}</span>
                      <span className="font-mono-tabular text-[#5EEAD4]">
                        {overlay.chromaKey.similarity}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={95}
                      value={overlay.chromaKey.similarity}
                      onChange={(e) =>
                        onUpdateOverlay(
                          overlay.id,
                          {
                            chromaKey: {
                              ...overlay.chromaKey,
                              similarity: Number(e.target.value),
                            },
                          },
                          false,
                        )
                      }
                      onPointerUp={() => onUpdateOverlay(overlay.id, {}, true)}
                      onPointerCancel={() => onUpdateOverlay(overlay.id, {}, true)}
                      className="studio-slider"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => onAddKeyframe(overlay.id)}
            className="w-full min-h-[36px] rounded-xl bg-[#132226] hover:bg-[#193036] border border-[#14B8A6]/40 text-[#5EEAD4] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{t(`បន្ថែមស៊ុមគន្លឹះ (${overlay.keyframes.length})`, `Add Keyframe (${overlay.keyframes.length})`)}</span>
          </button>
        </div>
      )}
    </div>
  );
};
