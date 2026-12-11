import React from 'react';
import {
  ArrowLeftRight,
  Captions,
  Frame,
  Layers,
  Music,
  Plus,
  Scissors,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Sticker,
  Trash2,
  Type,
  Wand2,
} from 'lucide-react';
import { ToolTab } from '../types/editor';
import { useLocale } from '../utils/i18n';

interface ToolbarProps {
  activeTool: ToolTab;
  hasClips: boolean;
  canDelete: boolean;
  onSelectTool: (tool: ToolTab) => void;
  onAddMedia: () => void;
  onSplit: () => void;
  onDelete: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  activeTool,
  hasClips,
  canDelete,
  onSelectTool,
  onAddMedia,
  onSplit,
  onDelete,
}) => {
  const { t } = useLocale();

  const items: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    active?: boolean;
    disabled?: boolean;
    danger?: boolean;
    onClick: () => void;
  }> = [
    {
      id: 'add',
      label: t('បន្ថែម', 'Add'),
      icon: <Plus className="w-4 h-4" />,
      onClick: onAddMedia,
    },
    {
      id: 'split',
      label: t('ញែក', 'Split'),
      icon: <Scissors className="w-4 h-4" />,
      disabled: !hasClips,
      onClick: onSplit,
    },
    {
      id: 'clip',
      label: t('ឃ្លីប', 'Clip'),
      icon: <Wand2 className="w-4 h-4" />,
      active: activeTool === 'clip',
      onClick: () => onSelectTool(activeTool === 'clip' ? null : 'clip'),
    },
    {
      id: 'overlay',
      label: t('ត្រួតគ្នា', 'Overlay'),
      icon: <Layers className="w-4 h-4" />,
      active: activeTool === 'overlay',
      onClick: () => onSelectTool(activeTool === 'overlay' ? null : 'overlay'),
    },
    {
      id: 'text',
      label: t('អក្សរខ្មែរ', 'Text Studio'),
      icon: <Type className="w-4 h-4" />,
      active: activeTool === 'text',
      onClick: () => onSelectTool(activeTool === 'text' ? null : 'text'),
    },
    {
      id: 'captions',
      label: t('សាប់ថៃថល', 'Captions'),
      icon: <Captions className="w-4 h-4" />,
      active: activeTool === 'captions',
      onClick: () =>
        onSelectTool(activeTool === 'captions' ? null : 'captions'),
    },
    {
      id: 'sticker',
      label: t('ស្ទីកគ័រ', 'Sticker'),
      icon: <Sticker className="w-4 h-4" />,
      active: activeTool === 'sticker',
      onClick: () => onSelectTool(activeTool === 'sticker' ? null : 'sticker'),
    },
    {
      id: 'shapes',
      label: t('រូបរាង', 'Shapes'),
      icon: <Shapes className="w-4 h-4" />,
      active: activeTool === 'shapes',
      onClick: () => onSelectTool(activeTool === 'shapes' ? null : 'shapes'),
    },
    {
      id: 'filter',
      label: t('តម្រង', 'Color'),
      icon: <SlidersHorizontal className="w-4 h-4" />,
      active: activeTool === 'filter',
      onClick: () => onSelectTool(activeTool === 'filter' ? null : 'filter'),
    },
    {
      id: 'effects',
      label: t('បែបផែន', 'Effects'),
      icon: <Sparkles className="w-4 h-4" />,
      active: activeTool === 'effects',
      onClick: () => onSelectTool(activeTool === 'effects' ? null : 'effects'),
    },
    {
      id: 'transition',
      label: t('ផ្លាស់ប្តូរ', 'Transition'),
      icon: <ArrowLeftRight className="w-4 h-4" />,
      active: activeTool === 'transition',
      onClick: () =>
        onSelectTool(activeTool === 'transition' ? null : 'transition'),
    },
    {
      id: 'audio',
      label: t('សំឡេង', 'Audio'),
      icon: <Music className="w-4 h-4" />,
      active: activeTool === 'audio',
      onClick: () => onSelectTool(activeTool === 'audio' ? null : 'audio'),
    },
    {
      id: 'canvas',
      label: t('ផ្ទៃ', 'Canvas'),
      icon: <Frame className="w-4 h-4" />,
      active: activeTool === 'canvas',
      onClick: () => onSelectTool(activeTool === 'canvas' ? null : 'canvas'),
    },
    {
      id: 'ai',
      label: 'AI',
      icon: <Sparkles className="w-4 h-4" />,
      active: activeTool === 'ai',
      onClick: () => onSelectTool(activeTool === 'ai' ? null : 'ai'),
    },
    {
      id: 'delete',
      label: t('លុប', 'Delete'),
      icon: <Trash2 className="w-4 h-4" />,
      disabled: !canDelete,
      danger: true,
      onClick: onDelete,
    },
  ];

  return (
    <nav
      aria-label={t('ឧបករណ៍កាត់ត', 'Editing Toolbar')}
      className="bg-[#0C1016] border-t border-[#1B2430] px-2 py-1.5 shrink-0"
    >
      <div className="flex items-center gap-1 overflow-x-auto">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={item.disabled}
            onClick={item.onClick}
            className={`min-w-[54px] min-h-[46px] px-2 rounded-xl flex flex-col items-center justify-center gap-1 shrink-0 transition-colors cursor-pointer disabled:opacity-35 ${
              item.active
                ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                : item.danger
                  ? 'bg-[#181217] hover:bg-rose-950/60 text-rose-300'
                  : 'bg-[#121922] hover:bg-[#192330] text-[#CBD5E1]'
            }`}
          >
            {item.icon}
            <span className="text-[10px] whitespace-nowrap">{item.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
};
