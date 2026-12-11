import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import { ClipFilters, FilterPreset } from '../types/editor';
import { useLocale } from '../utils/i18n';
import { DEFAULT_FILTERS } from '../utils/video';

interface FilterPanelProps {
  filters: ClipFilters;
  disabled: boolean;
  onChange: (next: ClipFilters, commit: boolean) => void;
  onClose: () => void;
}

const PRESETS: Array<{ id: FilterPreset; labelKm: string; labelEn: string }> = [
  { id: 'none', labelKm: 'ដើម', labelEn: 'Original' },
  { id: 'warm', labelKm: 'កក់ក្ដៅ', labelEn: 'Warm' },
  { id: 'cool', labelKm: 'ត្រជាក់', labelEn: 'Cool' },
  { id: 'bw', labelKm: 'ស-ខ្មៅ', labelEn: 'B&W' },
  { id: 'vintage', labelKm: 'បុរាណ', labelEn: 'Vintage' },
  { id: 'vivid', labelKm: 'ស្រស់ឆើត', labelEn: 'Vivid' },
];

export const FilterPanel: React.FC<FilterPanelProps> = ({
  filters,
  disabled,
  onChange,
  onClose,
}) => {
  const { t } = useLocale();

  if (disabled) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#5EEAD4]">
            {t('តម្រងពណ៌', 'Color & Filters')}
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
          {t('សូមជ្រើសរើសកំណាត់វីដេអូ ឬរូបភាពជាមុនសិន។', 'Select a video or image clip first.')}
        </p>
      </div>
    );
  }

  const sliders: Array<{
    key: keyof Omit<ClipFilters, 'preset'>;
    label: string;
    min: number;
    max: number;
  }> = [
    { key: 'brightness', label: t('ពន្លឺ', 'Brightness'), min: -100, max: 100 },
    { key: 'contrast', label: t('កម្រិតពណ៌ច្បាស់', 'Contrast'), min: -100, max: 100 },
    { key: 'saturation', label: t('ភាពឆ្អែតពណ៌', 'Saturation'), min: -100, max: 100 },
    { key: 'exposure', label: t('ពន្លឺចូល', 'Exposure'), min: -100, max: 100 },
    { key: 'sharpness', label: t('ភាពមុត', 'Sharpness'), min: 0, max: 100 },
    { key: 'vignette', label: t('ស្រមោលគែម', 'Vignette'), min: 0, max: 100 },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#5EEAD4]">
          {t('តម្រងពណ៌', 'Color & Filters')}
        </h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_FILTERS }, true)}
            className="px-2.5 py-1 rounded-lg bg-[#131B24] hover:bg-[#1C2733] text-[11px] text-[#CBD5E1] flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{t('កំណត់ឡើងវិញ', 'Reset')}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('បិទ', 'Close')}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#94A3B8] hover:text-white lg:hidden cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onChange({ ...filters, preset: p.id }, true)}
            className={`min-h-[36px] rounded-xl text-xs font-medium cursor-pointer transition-colors ${
              filters.preset === p.id
                ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1C2733]'
            }`}
          >
            {t(p.labelKm, p.labelEn)}
          </button>
        ))}
      </div>

      <div className="space-y-2.5">
        {sliders.map((s) => (
          <div key={s.key} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#CBD5E1]">{s.label}</span>
              <span className="font-mono-tabular text-[#5EEAD4]">
                {filters[s.key]}
              </span>
            </div>
            <input
              type="range"
              min={s.min}
              max={s.max}
              value={filters[s.key]}
              onChange={(e) =>
                onChange(
                  { ...filters, [s.key]: Number(e.target.value) },
                  false,
                )
              }
              onPointerUp={() => onChange(filters, true)}
              onPointerCancel={() => onChange(filters, true)}
              className="studio-slider"
            />
          </div>
        ))}
      </div>
    </div>
  );
};
