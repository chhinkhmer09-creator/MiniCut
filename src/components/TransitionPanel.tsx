import React from 'react';
import { X } from 'lucide-react';
import { TransitionType } from '../types/editor';
import { useLocale } from '../utils/i18n';

interface TransitionPanelProps {
  transition: TransitionType;
  duration: number;
  disabled: boolean;
  onChange: (type: TransitionType, duration: number, commit: boolean) => void;
  onClose: () => void;
}

const TRANSITIONS: Array<{ id: TransitionType; labelKm: string; labelEn: string }> = [
  { id: 'none', labelKm: 'គ្មាន', labelEn: 'None' },
  { id: 'fade', labelKm: 'រលាយចូល', labelEn: 'Fade' },
  { id: 'slide', labelKm: 'រអិលចូល', labelEn: 'Slide' },
  { id: 'zoom', labelKm: 'ពង្រីកចូល', labelEn: 'Zoom' },
  { id: 'wipe', labelKm: 'វែកចូល', labelEn: 'Wipe' },
];

export const TransitionPanel: React.FC<TransitionPanelProps> = ({
  transition,
  duration,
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
            {t('ចលនាផ្លាស់ប្តូរ', 'Transitions')}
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
          {t('សូមជ្រើសរើសកំណាត់វីដេអូជាមុនសិន។', 'Select a video clip first.')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#5EEAD4]">
          {t('ចលនាផ្លាស់ប្តូរ', 'Transitions')}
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

      <div className="grid grid-cols-2 gap-2">
        {TRANSITIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id, duration, true)}
            className={`min-h-[38px] rounded-xl text-xs font-medium cursor-pointer transition-colors ${
              transition === item.id
                ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1C2733]'
            }`}
          >
            {t(item.labelKm, item.labelEn)}
          </button>
        ))}
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#CBD5E1]">{t('រយៈពេលផ្លាស់ប្តូរ', 'Duration')}</span>
          <span className="font-mono-tabular text-[#5EEAD4]">
            {duration.toFixed(1)}s
          </span>
        </div>
        <input
          type="range"
          min={0.2}
          max={1.5}
          step={0.1}
          value={duration}
          onChange={(e) => onChange(transition, Number(e.target.value), false)}
          onPointerUp={() => onChange(transition, duration, true)}
          onPointerCancel={() => onChange(transition, duration, true)}
          className="studio-slider"
        />
      </div>
    </div>
  );
};
