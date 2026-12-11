import React from 'react';
import { X } from 'lucide-react';
import { AspectRatioPreset, CanvasBackground } from '../types/editor';
import { useLocale } from '../utils/i18n';

interface CanvasPanelProps {
  aspectRatio: AspectRatioPreset;
  background: CanvasBackground;
  onChangeAspectRatio: (ar: AspectRatioPreset) => void;
  onChangeBackground: (bg: CanvasBackground) => void;
  onClose: () => void;
}

const RATIOS: Array<{ id: AspectRatioPreset; labelKm: string; labelEn: string }> = [
  { id: '9:16', labelKm: '9:16 (បញ្ឈរ)', labelEn: '9:16 (Portrait)' },
  { id: '16:9', labelKm: '16:9 (ផ្ដេក)', labelEn: '16:9 (Landscape)' },
  { id: '1:1', labelKm: '1:1 (ការ៉េ)', labelEn: '1:1 (Square)' },
  { id: '4:5', labelKm: '4:5 (បញ្ឈរខ្លី)', labelEn: '4:5 (Social)' },
];

const COLORS = ['#050709', '#0F172A', '#134E4A', '#3B0764', '#FFFFFF'];

export const CanvasPanel: React.FC<CanvasPanelProps> = ({
  aspectRatio,
  background,
  onChangeAspectRatio,
  onChangeBackground,
  onClose,
}) => {
  const { t } = useLocale();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#5EEAD4]">
          {t('ខ្នាត និងផ្ទៃខាងក្រោយ', 'Canvas & Aspect Ratio')}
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

      <div className="space-y-1.5">
        <span className="text-xs text-[#94A3B8]">{t('សមាមាត្រវីដេអូ', 'Aspect Ratio')}</span>
        <div className="grid grid-cols-2 gap-1.5">
          {RATIOS.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onChangeAspectRatio(r.id)}
              className={`min-h-[38px] rounded-xl text-xs font-medium cursor-pointer ${
                aspectRatio === r.id
                  ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                  : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1C2733]'
              }`}
            >
              {t(r.labelKm, r.labelEn)}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <span className="text-xs text-[#94A3B8]">{t('ផ្ទៃខាងក្រោយ', 'Background')}</span>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onChangeBackground({ ...background, mode: 'blur' })}
            className={`min-h-[36px] rounded-xl text-xs font-medium cursor-pointer ${
              background.mode === 'blur'
                ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                : 'bg-[#131B24] text-[#CBD5E1]'
            }`}
          >
            {t('ព្រិលផ្ទៃក្រោយ', 'Blurred Fill')}
          </button>
          <button
            type="button"
            onClick={() => onChangeBackground({ ...background, mode: 'color' })}
            className={`min-h-[36px] rounded-xl text-xs font-medium cursor-pointer ${
              background.mode === 'color'
                ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                : 'bg-[#131B24] text-[#CBD5E1]'
            }`}
          >
            {t('ពណ៌សុទ្ធ', 'Solid Color')}
          </button>
        </div>

        {background.mode === 'color' && (
          <div className="flex items-center gap-2 pt-1">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => onChangeBackground({ mode: 'color', color: c })}
                style={{ backgroundColor: c }}
                className={`w-8 h-8 rounded-full border-2 cursor-pointer ${
                  background.color === c ? 'border-[#14B8A6] scale-110' : 'border-[#2E3C4D]'
                }`}
              />
            ))}
            <input
              type="color"
              value={background.color}
              onChange={(e) =>
                onChangeBackground({ mode: 'color', color: e.target.value })
              }
              className="w-8 h-8 rounded-lg bg-transparent border border-[#2E3C4D] cursor-pointer"
            />
          </div>
        )}
      </div>
    </div>
  );
};
