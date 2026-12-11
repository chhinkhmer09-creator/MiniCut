import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Clock,
  Copy,
  ImagePlus,
  Layers,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Shapes,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  BlendMode,
  ClipPlacement,
  MediaSource,
  ShapeCategoryId,
  ShapeItem,
} from '../types/editor';
import { useLocale } from '../utils/i18n';
import { clamp, formatTime } from '../utils/time';
import { createId } from '../utils/video';
import {
  createShapeItemFromPreset,
  CustomSavedShapePreset,
  drawShapeItemToCanvas,
  loadCustomSavedShapePresets,
  loadFavoriteShapeIds,
  saveCustomSavedShapePresets,
  SHAPE_ANIMATION_OPTIONS,
  SHAPE_CATEGORIES,
  SHAPE_PRESET_MAP,
  SHAPE_PRESETS_CATALOG,
  ShapePreset,
  toggleFavoriteShapeId,
} from '../utils/shapeEffects';

type ShapeStudioTab = 'library' | 'style' | 'mask' | 'animate';
type CategoryFilter = 'all' | 'favorites' | 'saved' | ShapeCategoryId;

interface ShapeEffectsPanelProps {
  shapes: ShapeItem[];
  selectedShape: ShapeItem | null;
  sources: Record<string, MediaSource>;
  activePlacement: ClipPlacement | null;
  totalDuration: number;
  getCurrentTime: () => number;
  onSelectShape: (id: string) => void;
  onAddShape: (shape: ShapeItem) => void;
  onUpdateShape: (
    id: string,
    patch: Partial<ShapeItem>,
    commit: boolean,
  ) => void;
  onDuplicateShape: (id: string) => void;
  onDeleteShape: (id: string) => void;
  onUploadMaskImage: (
    file: File,
  ) => Promise<{ sourceId: string; url: string } | null>;
  onSeek: (t: number) => void;
  onNotify: (msg: string, type?: 'info' | 'error') => void;
  onClose: () => void;
}

const COLOR_SWATCHES = [
  '#FFFFFF',
  '#14B8A6',
  '#38BDF8',
  '#F59E0B',
  '#FB7185',
  '#A855F7',
  '#FDE047',
  '#0F172A',
];

const BLEND_MODES: Array<{ id: BlendMode; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'screen', label: 'Screen' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'lighten', label: 'Lighten' },
  { id: 'multiply', label: 'Multiply' },
  { id: 'darken', label: 'Darken' },
];

const QUICK_MASK_SHAPE_IDS = [
  'circle',
  'heart',
  'star',
  'diamond',
  'hexagon',
  'floral-art',
];

const SpecimenShapePreview: React.FC<{
  shape: ShapeItem;
  playing: boolean;
  maskUrl?: string;
}> = ({ shape, playing, maskUrl }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskImgRef = useRef<HTMLImageElement | null>(null);
  const [maskReadyTick, setMaskReadyTick] = useState(0);

  useEffect(() => {
    if (!maskUrl) {
      maskImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      maskImgRef.current = img;
      setMaskReadyTick((n) => n + 1);
    };
    img.src = maskUrl;
  }, [maskUrl]);

  useEffect(() => {
    let raf = 0;
    let lastDraw = 0;
    const startMs = performance.now();

    const draw = (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (playing && now - lastDraw < 40) {
        raf = requestAnimationFrame(draw);
        return;
      }
      lastDraw = now;

      const w = 320;
      const h = 148;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Subtle checkerboard + studio backdrop so glow, glass & borders stand out
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#0B121D');
      bg.addColorStop(0.5, '#0F1B29');
      bg.addColorStop(1, '#111827');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      const cell = 16;
      for (let y = 0; y < h; y += cell) {
        for (let x = ((y / cell) % 2) * cell; x < w; x += cell * 2) {
          ctx.fillRect(x, y, cell, cell);
        }
      }

      const simT = playing ? ((now - startMs) / 1000) % 4 : 1.25;
      const simShape: ShapeItem = {
        ...shape,
        x: 0.5,
        y: 0.5,
        scale: clamp(shape.scale * 0.92, 0.45, 1.3),
        startTime: 0,
        endTime: 4,
      };
      const readyImg =
        maskImgRef.current &&
        maskImgRef.current.complete &&
        maskImgRef.current.naturalWidth > 0
          ? maskImgRef.current
          : null;

      drawShapeItemToCanvas(ctx, simShape, {
        width: w,
        height: h,
        scaleFactor: 0.44,
        t: simT,
        maskImage: readyImg,
      });

      if (playing) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [shape, playing, maskReadyTick]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-[126px] rounded-lg bg-[#080D14] border border-[#1E2A38] object-cover"
    />
  );
};

const MiniShapeThumb: React.FC<{ preset: ShapePreset }> = ({ preset }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = 88;
    const h = 64;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#090F17';
    ctx.fillRect(0, 0, w, h);

    const previewItem = createShapeItemFromPreset(preset, 'thumb', 0, 3);
    previewItem.x = 0.5;
    previewItem.y = 0.5;
    previewItem.scale = 1;
    drawShapeItemToCanvas(ctx, previewItem, {
      width: w,
      height: h,
      scaleFactor: 0.19,
      t: 1.1,
      maskImage: null,
    });
  }, [preset]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-14 rounded-lg bg-[#090F17] border border-[#1A2532] pointer-events-none"
    />
  );
};

export const ShapeEffectsPanel: React.FC<ShapeEffectsPanelProps> = ({
  shapes,
  selectedShape,
  sources,
  activePlacement,
  totalDuration,
  getCurrentTime,
  onSelectShape,
  onAddShape,
  onUpdateShape,
  onDuplicateShape,
  onDeleteShape,
  onUploadMaskImage,
  onSeek,
  onNotify,
  onClose,
}) => {
  const { locale, t } = useLocale();
  const [tab, setTab] = useState<ShapeStudioTab>('library');
  const [catFilter, setCatFilter] = useState<CategoryFilter>('all');
  const [search, setSearch] = useState('');
  const [previewPresetId, setPreviewPresetId] = useState<string>(
    selectedShape?.presetId || SHAPE_PRESETS_CATALOG[0].id,
  );
  const [specimenPlaying, setSpecimenPlaying] = useState(true);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    loadFavoriteShapeIds(),
  );
  const [customSaved, setCustomSaved] = useState<CustomSavedShapePreset[]>(() =>
    loadCustomSavedShapePresets(),
  );
  const [uploadingMask, setUploadingMask] = useState(false);
  const maskFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (selectedShape?.presetId) {
      setPreviewPresetId(selectedShape.presetId);
    }
  }, [selectedShape?.id, selectedShape?.presetId]);

  const activePreset: ShapePreset = useMemo(
    () => SHAPE_PRESET_MAP[previewPresetId] || SHAPE_PRESETS_CATALOG[0],
    [previewPresetId],
  );

  const specimenShape: ShapeItem = useMemo(() => {
    if (selectedShape && selectedShape.presetId === previewPresetId) {
      return selectedShape;
    }
    return createShapeItemFromPreset(activePreset, 'specimen', 0, 4);
  }, [activePreset, previewPresetId, selectedShape]);

  const resolvedSpecimenMaskUrl =
    (specimenShape.shapeMaskSourceId
      ? sources[specimenShape.shapeMaskSourceId]?.url
      : undefined) || specimenShape.shapeMaskUrl;

  const filteredPresets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SHAPE_PRESETS_CATALOG.filter((p) => {
      if (catFilter === 'favorites' && !favoriteIds.includes(p.id)) {
        return false;
      }
      if (
        catFilter !== 'all' &&
        catFilter !== 'favorites' &&
        catFilter !== 'saved' &&
        p.categoryId !== catFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.nameKm.toLowerCase().includes(q) ||
        p.nameEn.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    });
  }, [catFilter, favoriteIds, search]);

  const handleToggleFav = (presetId: string) => {
    const next = toggleFavoriteShapeId(presetId);
    setFavoriteIds(next);
  };

  const getDefaultSpan = () => {
    const cur = getCurrentTime();
    if (activePlacement) {
      const start = clamp(
        cur,
        activePlacement.timelineStart,
        Math.max(activePlacement.timelineStart, activePlacement.timelineEnd - 0.3),
      );
      const end = clamp(
        Math.max(start + 2.5, activePlacement.timelineEnd),
        start + 0.5,
        Math.max(totalDuration, start + 3.5),
      );
      return { start, end };
    }
    const start = cur;
    const end = Math.max(
      start + 3,
      Math.min(totalDuration || start + 3.5, start + 4),
    );
    return { start, end };
  };

  const handleApplyOrReplace = (preset: ShapePreset) => {
    setPreviewPresetId(preset.id);
    if (selectedShape) {
      onUpdateShape(
        selectedShape.id,
        {
          presetId: preset.id,
          nameKm: preset.nameKm,
          nameEn: preset.nameEn,
          categoryId: preset.categoryId,
          fillEnabled: preset.defaultFillEnabled,
          fillColor: preset.defaultFillColor,
          gradientEnabled: preset.defaultGradientEnabled,
          gradientFrom: preset.defaultGradientFrom,
          gradientTo: preset.defaultGradientTo,
          strokeEnabled: preset.defaultStrokeEnabled,
          strokeColor: preset.defaultStrokeColor,
          strokeWidth: preset.defaultStrokeWidth,
          glowEnabled: preset.defaultGlowEnabled,
          glowColor: preset.defaultGlowColor,
        },
        true,
      );
      onNotify(
        t(`បានប្តូរជារូបរាង «${preset.nameKm}»!`, `Updated shape to "${preset.nameEn}"!`),
      );
    } else {
      const { start, end } = getDefaultSpan();
      const item = createShapeItemFromPreset(preset, createId('shp'), start, end);
      onAddShape(item);
      onNotify(
        t(`បានបន្ថែមរូបរាង «${preset.nameKm}»!`, `Added shape "${preset.nameEn}"!`),
      );
    }
  };

  const handleStackNewShape = (preset: ShapePreset) => {
    setPreviewPresetId(preset.id);
    const { start, end } = getDefaultSpan();
    const item = createShapeItemFromPreset(preset, createId('shp'), start, end);
    const offsetCount = shapes.length % 4;
    item.x = clamp(0.5 + (offsetCount === 0 ? 0 : (offsetCount - 1.5) * 0.06), 0.15, 0.85);
    item.y = clamp(0.5 + (offsetCount === 0 ? 0 : (offsetCount - 1.5) * 0.05), 0.15, 0.85);
    onAddShape(item);
    onNotify(
      t(
        `បានបន្ថែមរូបរាងថ្មី «${preset.nameKm}»!`,
        `Added new shape "${preset.nameEn}"!`,
      ),
    );
  };

  const handleApplySavedPreset = (saved: CustomSavedShapePreset) => {
    const preset = SHAPE_PRESET_MAP[saved.presetId] || SHAPE_PRESETS_CATALOG[0];
    setPreviewPresetId(preset.id);
    const { start, end } = getDefaultSpan();
    const base = createShapeItemFromPreset(preset, createId('shp'), start, end);
    const merged: ShapeItem = {
      ...base,
      ...saved.itemSnapshot,
      id: base.id,
      presetId: preset.id,
      nameKm: saved.name || preset.nameKm,
      nameEn: preset.nameEn,
      categoryId: preset.categoryId,
      startTime: start,
      endTime: end,
    };
    onAddShape(merged);
    onNotify(t(`បានប្រើ «${saved.name}»!`, `Applied "${saved.name}"!`));
  };

  const handleSaveSelectedAsCustom = () => {
    if (!selectedShape) return;
    const entry: CustomSavedShapePreset = {
      id: createId('cshp'),
      name: `${selectedShape.nameKm} (របស់ខ្ញុំ)`,
      presetId: selectedShape.presetId,
      categoryId: selectedShape.categoryId,
      itemSnapshot: {
        fillEnabled: selectedShape.fillEnabled,
        fillColor: selectedShape.fillColor,
        gradientEnabled: selectedShape.gradientEnabled,
        gradientFrom: selectedShape.gradientFrom,
        gradientTo: selectedShape.gradientTo,
        gradientAngle: selectedShape.gradientAngle,
        strokeEnabled: selectedShape.strokeEnabled,
        strokeColor: selectedShape.strokeColor,
        strokeWidth: selectedShape.strokeWidth,
        shadowEnabled: selectedShape.shadowEnabled,
        shadowColor: selectedShape.shadowColor,
        shadowBlur: selectedShape.shadowBlur,
        glowEnabled: selectedShape.glowEnabled,
        glowColor: selectedShape.glowColor,
        glowBlur: selectedShape.glowBlur,
        opacity: selectedShape.opacity,
        scale: selectedShape.scale,
        rotation: selectedShape.rotation,
        animation: selectedShape.animation,
        animationDuration: selectedShape.animationDuration,
        animationSpeed: selectedShape.animationSpeed,
        blendMode: selectedShape.blendMode,
      },
      createdAt: Date.now(),
    };
    const next = [entry, ...customSaved];
    setCustomSaved(next);
    saveCustomSavedShapePresets(next);
    onNotify(
      t(
        'បានរក្សាទុកក្នុង «រូបរាងរបស់ខ្ញុំ»!',
        'Saved to "My Shapes"!',
      ),
    );
  };

  const handleMaskFileChange = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify(
        t('សូមជ្រើសរើសឯកសាររូបភាព PNG, JPG ឬ WebP។', 'Please select a PNG, JPG, or WebP image.'),
        'error',
      );
      return;
    }
    setUploadingMask(true);
    try {
      const uploaded = await onUploadMaskImage(file);
      if (!uploaded) return;
      if (selectedShape) {
        onUpdateShape(
          selectedShape.id,
          {
            shapeMaskSourceId: uploaded.sourceId,
            shapeMaskUrl: uploaded.url,
            maskImageScale: selectedShape.maskImageScale || 1,
            maskImageX: selectedShape.maskImageX || 0,
            maskImageY: selectedShape.maskImageY || 0,
          },
          true,
        );
      } else {
        const { start, end } = getDefaultSpan();
        const item = createShapeItemFromPreset(activePreset, createId('shp'), start, end);
        item.shapeMaskSourceId = uploaded.sourceId;
        item.shapeMaskUrl = uploaded.url;
        onAddShape(item);
      }
      onNotify(
        t('បានដាក់រូបភាពចូលក្នុងរូបរាង Mask!', 'Image placed inside Shape Mask!'),
      );
    } finally {
      setUploadingMask(false);
    }
  };

  const isFav = favoriteIds.includes(activePreset.id);

  return (
    <div className="space-y-3">
      {/* Hidden Mask File Picker */}
      <input
        ref={maskFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/*"
        onChange={(e) => {
          void handleMaskFileChange(e.target.files?.[0]);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Panel Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Shapes className="w-4 h-4 text-[#14B8A6] shrink-0" />
          <h3 className="text-sm font-semibold text-white truncate">
            {t('ស្ទូឌីយោបែបផែនរូបរាង ១០០ ស្ទាយ', '100-Style Shape Studio')}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('បិទ', 'Close')}
          className="w-8 h-8 rounded-lg bg-[#151F2B] hover:bg-[#1E2B3B] text-[#94A3B8] hover:text-white flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Live Specimen Preview BEFORE Applying (§14) */}
      <div className="bg-[#0A0F16] border border-[#1E2A38] rounded-xl p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-medium text-[#CCFBF1] truncate">
            {t('មើលគំរូ៖', 'Preview:')}{' '}
            {locale === 'km' ? activePreset.nameKm : activePreset.nameEn}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => handleToggleFav(activePreset.id)}
              aria-label={t('រក្សាទុកចំណូលចិត្ត', 'Save Favorite')}
              className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer ${
                isFav
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-[#151F2B] text-[#94A3B8] hover:text-white'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-300' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setSpecimenPlaying((p) => !p)}
              aria-label={
                specimenPlaying
                  ? t('ផ្អាកគំរូ', 'Pause preview')
                  : t('លេងគំរូ', 'Play preview')
              }
              className="w-7 h-7 rounded-lg bg-[#151F2B] hover:bg-[#1E2B3B] text-[#5EEAD4] flex items-center justify-center cursor-pointer"
            >
              {specimenPlaying ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        <SpecimenShapePreview
          shape={specimenShape}
          playing={specimenPlaying}
          maskUrl={resolvedSpecimenMaskUrl}
        />

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => handleApplyOrReplace(activePreset)}
            className="min-h-[38px] px-2.5 rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {selectedShape
                ? t('ប្តូររូបរាងនេះ', 'Update Shape')
                : t('បន្ថែមលើវីដេអូ', 'Add to Video')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleStackNewShape(activePreset)}
            className="min-h-[38px] px-2.5 rounded-xl bg-[#151F2B] hover:bg-[#1E2B3B] border border-[#27384B] text-[#5EEAD4] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t('+ រូបរាងថ្មី', '+ Stack Shape')}</span>
          </button>
        </div>
      </div>

      {/* 4 Compact Studio Tabs */}
      <div className="grid grid-cols-4 gap-1 p-1 bg-[#0B1017] border border-[#1B2430] rounded-xl">
        {(
          [
            { id: 'library' as const, label: t('១០០ ស្ទាយ', '100 Shapes') },
            { id: 'style' as const, label: t('រចនា & ស៊ុម', 'Style') },
            { id: 'mask' as const, label: t('រូបភាព Mask', 'Mask') },
            { id: 'animate' as const, label: t('ចលនា & ពេល', 'Motion') },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[34px] px-1 rounded-lg text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
              tab === item.id
                ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: 100 SHAPES LIBRARY */}
      {tab === 'library' && (
        <div className="space-y-2.5">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(
                'ស្វែងរករូបរាង (ឧ. Heart, Neon, 3D, ស៊ុម)...',
                'Search shapes (Heart, Neon, 3D, Frame)...',
              )}
              className="w-full h-9 pl-8 pr-8 rounded-xl bg-[#0B1017] border border-[#1E2A38] text-xs text-white placeholder-[#64748B] focus:outline-none focus:border-[#14B8A6]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* 10 Categories + Favorites + My Shapes Filter Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCatFilter('all')}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                catFilter === 'all'
                  ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                  : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1B2633]'
              }`}
            >
              {t('ទាំងអស់', 'All')} ({SHAPE_PRESETS_CATALOG.length})
            </button>
            <button
              type="button"
              onClick={() => setCatFilter('favorites')}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                catFilter === 'favorites'
                  ? 'bg-amber-400 text-[#1F1702] font-semibold'
                  : 'bg-[#131B24] text-amber-300 hover:bg-[#1B2633]'
              }`}
            >
              <Star className="w-3 h-3 fill-current" />
              <span>
                {t('ចូលចិត្ត', 'Favorites')} ({favoriteIds.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setCatFilter('saved')}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                catFilter === 'saved'
                  ? 'bg-cyan-400 text-[#04232E] font-semibold'
                  : 'bg-[#131B24] text-cyan-300 hover:bg-[#1B2633]'
              }`}
            >
              <Bookmark className="w-3 h-3" />
              <span>
                {t('រូបរាងរបស់ខ្ញុំ', 'My Shapes')} ({customSaved.length})
              </span>
            </button>

            {SHAPE_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCatFilter(cat.id)}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  catFilter === cat.id
                    ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                    : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1B2633]'
                }`}
              >
                {locale === 'km' ? cat.nameKm : cat.nameEn}
              </button>
            ))}
          </div>

          {catFilter === 'saved' ? (
            <div className="space-y-1.5">
              {customSaved.length === 0 ? (
                <p className="text-xs text-[#94A3B8] text-center py-6 bg-[#0B1017] rounded-xl border border-[#1B2430]">
                  {t(
                    'មិនទាន់មានរូបរាងដែលបានរក្សាទុកទេ។ រចនារូបរាងមួយរួចចុច «រក្សាទុកក្នុងរូបរាងរបស់ខ្ញុំ»។',
                    'No saved shapes yet. Customize a shape and click "Save to My Shapes".',
                  )}
                </p>
              ) : (
                customSaved.map((sv) => (
                  <div
                    key={sv.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#0F1722] border border-[#1E2A38]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white truncate">
                        {sv.name}
                      </p>
                      <p className="text-[10px] text-[#94A3B8]">
                        {SHAPE_PRESET_MAP[sv.presetId]?.nameEn || sv.presetId}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleApplySavedPreset(sv)}
                        className="h-7 px-2.5 rounded-lg bg-[#14B8A6] text-[#042F2E] text-[11px] font-semibold cursor-pointer"
                      >
                        {t('ប្រើ', 'Use')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = customSaved.filter((x) => x.id !== sv.id);
                          setCustomSaved(next);
                          saveCustomSavedShapePresets(next);
                        }}
                        className="w-7 h-7 rounded-lg bg-[#181217] text-rose-300 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 max-h-[340px] overflow-y-auto pr-0.5">
              {filteredPresets.map((preset) => {
                const isPreviewing = previewPresetId === preset.id;
                const isStarred = favoriteIds.includes(preset.id);
                return (
                  <div
                    key={preset.id}
                    onClick={() => setPreviewPresetId(preset.id)}
                    className={`rounded-xl p-2 border transition-colors cursor-pointer space-y-1.5 ${
                      isPreviewing
                        ? 'bg-[#10242A] border-[#14B8A6]'
                        : 'bg-[#0C131C] border-[#1C2735] hover:border-[#2C3E52]'
                    }`}
                  >
                    <div className="relative">
                      <MiniShapeThumb preset={preset} />
                      <button
                        type="button"
                        aria-label={t('ចូលចិត្ត', 'Favorite')}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleFav(preset.id);
                        }}
                        className="absolute top-1 right-1 w-6 h-6 rounded-md bg-black/55 text-[#CBD5E1] hover:text-amber-300 flex items-center justify-center cursor-pointer"
                      >
                        <Star
                          className={`w-3 h-3 ${
                            isStarred ? 'fill-amber-300 text-amber-300' : ''
                          }`}
                        />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-white truncate">
                          {locale === 'km' ? preset.nameKm : preset.nameEn}
                        </p>
                        <p className="text-[9px] text-[#64748B] truncate">
                          {locale === 'km' ? preset.nameEn : preset.nameKm}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleStackNewShape(preset);
                        }}
                        aria-label={t('បន្ថែមលើវីដេអូ', 'Add shape')}
                        className="w-7 h-7 rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: STYLE, COLOR, BORDER, SHADOW & LAYERS (§11) */}
      {tab === 'style' && (
        <div className="space-y-3">
          {/* Active Stacked Shapes Switcher */}
          {shapes.length > 0 && (
            <div className="bg-[#0B1017] border border-[#1B2430] rounded-xl p-2 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                <span className="flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5 text-[#5EEAD4]" />
                  <span>
                    {t('ស្រទាប់រូបរាង', 'Shape Layers')} ({shapes.length})
                  </span>
                </span>
                {selectedShape && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onDuplicateShape(selectedShape.id)}
                      className="h-6 px-2 rounded-md bg-[#131B24] hover:bg-[#1B2633] text-[#CBD5E1] text-[10px] flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{t('ចម្លង', 'Duplicate')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteShape(selectedShape.id)}
                      className="h-6 px-2 rounded-md bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 text-[10px] flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{t('លុប', 'Delete')}</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {shapes.map((sh) => (
                  <button
                    key={sh.id}
                    type="button"
                    onClick={() => onSelectShape(sh.id)}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedShape?.id === sh.id
                        ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                        : 'bg-[#131B24] text-[#CBD5E1]'
                    }`}
                  >
                    {locale === 'km' ? sh.nameKm : sh.nameEn}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!selectedShape ? (
            <div className="bg-[#0B1017] border border-[#1B2430] rounded-xl p-4 text-center space-y-2.5">
              <p className="text-xs text-[#94A3B8]">
                {t(
                  'ជ្រើសរើសរូបរាងមួយលើ Timeline ឬចុច «បន្ថែមលើវីដេអូ» ខាងលើដើម្បីកែសម្រួលពណ៌ និងស៊ុម។',
                  'Select a shape layer or click "Add to Video" above to customize fill & borders.',
                )}
              </p>
              <button
                type="button"
                onClick={() => handleStackNewShape(activePreset)}
                className="min-h-[38px] px-4 rounded-xl bg-[#14B8A6] text-[#042F2E] text-xs font-semibold cursor-pointer"
              >
                {t('បន្ថែមរូបរាងឥឡូវនេះ', 'Add Shape Now')}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Save to My Shapes */}
              <button
                type="button"
                onClick={handleSaveSelectedAsCustom}
                className="w-full min-h-[36px] rounded-xl bg-[#131F2C] hover:bg-[#19293A] border border-[#24374C] text-[#5EEAD4] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>
                  {t('រក្សាទុកក្នុង «រូបរាងរបស់ខ្ញុំ»', 'Save to My Shapes')}
                </span>
              </button>

              {/* Size, Rotation, Opacity */}
              <div className="bg-[#0B1017] border border-[#1B2430] rounded-xl p-3 space-y-2.5">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#CBD5E1]">{t('ទំហំរូបរាង', 'Scale')}</span>
                    <span className="font-mono-tabular text-[#5EEAD4]">
                      {selectedShape.scale.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={3}
                    step={0.05}
                    value={selectedShape.scale}
                    onChange={(e) =>
                      onUpdateShape(
                        selectedShape.id,
                        { scale: Number(e.target.value) },
                        false,
                      )
                    }
                    onPointerUp={() => onUpdateShape(selectedShape.id, {}, true)}
                    onPointerCancel={() => onUpdateShape(selectedShape.id, {}, true)}
                    className="w-full accent-[#14B8A6]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#CBD5E1]">{t('បង្វិល', 'Rotation')}</span>
                    <span className="font-mono-tabular text-[#5EEAD4]">
                      {Math.round(selectedShape.rotation)}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={selectedShape.rotation}
                    onChange={(e) =>
                      onUpdateShape(
                        selectedShape.id,
                        { rotation: Number(e.target.value) },
                        false,
                      )
                    }
                    onPointerUp={() => onUpdateShape(selectedShape.id, {}, true)}
                    onPointerCancel={() => onUpdateShape(selectedShape.id, {}, true)}
                    className="w-full accent-[#14B8A6]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#CBD5E1]">{t('ភាពថ្លា', 'Opacity')}</span>
                    <span className="font-mono-tabular text-[#5EEAD4]">
                      {Math.round(selectedShape.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={selectedShape.opacity}
                    onChange={(e) =>
                      onUpdateShape(
                        selectedShape.id,
                        { opacity: Number(e.target.value) },
                        false,
                      )
                    }
                    onPointerUp={() => onUpdateShape(selectedShape.id, {}, true)}
                    onPointerCancel={() => onUpdateShape(selectedShape.id, {}, true)}
                    className="w-full accent-[#14B8A6]"
                  />
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] text-[#CBD5E1]">Blend Mode</span>
                  <div className="grid grid-cols-3 gap-1">
                    {BLEND_MODES.map((bm) => (
                      <button
                        key={bm.id}
                        type="button"
                        onClick={() =>
                          onUpdateShape(
                            selectedShape.id,
                            { blendMode: bm.id },
                            true,
                          )
                        }
                        className={`h-7 rounded-lg text-[10px] font-medium cursor-pointer ${
                          selectedShape.blendMode === bm.id
                            ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                            : 'bg-[#131B24] text-[#CBD5E1]'
                        }`}
                      >
                        {bm.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Fill & Gradient */}
              <div className="bg-[#0B1017] border border-[#1B2430] rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-white">
                    {t('ពណ៌ខាងក្នុង & ជម្រាល', 'Fill & Gradient')}
                  </span>
                  <label className="flex items-center gap-1.5 text-[11px] text-[#CBD5E1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedShape.fillEnabled}
                      onChange={(e) =>
                        onUpdateShape(
                          selectedShape.id,
                          { fillEnabled: e.target.checked },
                          true,
                        )
                      }
                      className="accent-[#14B8A6]"
                    />
                    <span>{t('បើកពណ៌', 'Fill')}</span>
                  </label>
                </div>

                {selectedShape.fillEnabled && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-[#94A3B8]">
                        {t('ប្រើពណ៌ជម្រាល (Gradient)', 'Use Linear Gradient')}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateShape(
                            selectedShape.id,
                            { gradientEnabled: !selectedShape.gradientEnabled },
                            true,
                          )
                        }
                        className={`h-7 px-2.5 rounded-lg text-[10px] font-semibold cursor-pointer ${
                          selectedShape.gradientEnabled
                            ? 'bg-[#14B8A6] text-[#042F2E]'
                            : 'bg-[#151F2B] text-[#CBD5E1]'
                        }`}
                      >
                        {selectedShape.gradientEnabled
                          ? t('បើក Gradient', 'Gradient ON')
                          : t('ពណ៌ទោល', 'Solid')}
                      </button>
                    </div>

                    {selectedShape.gradientEnabled ? (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <label className="flex items-center justify-between gap-2 bg-[#121922] px-2.5 py-1.5 rounded-lg text-[11px]">
                            <span className="text-[#CBD5E1]">{t('ពណ៌ ១', 'From')}</span>
                            <input
                              type="color"
                              value={selectedShape.gradientFrom}
                              onChange={(e) =>
                                onUpdateShape(
                                  selectedShape.id,
                                  { gradientFrom: e.target.value },
                                  true,
                                )
                              }
                              className="w-7 h-6 bg-transparent border-0 cursor-pointer"
                            />
                          </label>
                          <label className="flex items-center justify-between gap-2 bg-[#121922] px-2.5 py-1.5 rounded-lg text-[11px]">
                            <span className="text-[#CBD5E1]">{t('ពណ៌ ២', 'To')}</span>
                            <input
                              type="color"
                              value={selectedShape.gradientTo}
                              onChange={(e) =>
                                onUpdateShape(
                                  selectedShape.id,
                                  { gradientTo: e.target.value },
                                  true,
                                )
                              }
                              className="w-7 h-6 bg-transparent border-0 cursor-pointer"
                            />
                          </label>
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#94A3B8]">{t('មុំជម្រាល', 'Gradient Angle')}</span>
                            <span className="font-mono-tabular text-[#5EEAD4]">
                              {selectedShape.gradientAngle}°
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={360}
                            step={5}
                            value={selectedShape.gradientAngle}
                            onChange={(e) =>
                              onUpdateShape(
                                selectedShape.id,
                                { gradientAngle: Number(e.target.value) },
                                false,
                              )
                            }
                            onPointerUp={() => onUpdateShape(selectedShape.id, {}, true)}
                    onPointerCancel={() => onUpdateShape(selectedShape.id, {}, true)}
                            className="w-full accent-[#14B8A6]"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {COLOR_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() =>
                              onUpdateShape(selectedShape.id, { fillColor: hex }, true)
                            }
                            style={{ backgroundColor: hex }}
                            className={`w-6 h-6 rounded-md border cursor-pointer ${
                              selectedShape.fillColor === hex
                                ? 'border-white scale-110'
                                : 'border-white/20'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          value={
                            selectedShape.fillColor.startsWith('#')
                              ? selectedShape.fillColor
                              : '#14B8A6'
                          }
                          onChange={(e) =>
                            onUpdateShape(
                              selectedShape.id,
                              { fillColor: e.target.value },
                              true,
                            )
                          }
                          className="w-7 h-6 bg-transparent border-0 cursor-pointer"
                        />
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Border Controls */}
              <div className="bg-[#0B1017] border border-[#1B2430] rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-white">
                    {t('ស៊ុមខាងក្រៅ', 'Border')}
                  </span>
                  <label className="flex items-center gap-1.5 text-[11px] text-[#CBD5E1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedShape.strokeEnabled}
                      onChange={(e) =>
                        onUpdateShape(
                          selectedShape.id,
                          { strokeEnabled: e.target.checked },
                          true,
                        )
                      }
                      className="accent-[#14B8A6]"
                    />
                    <span>{t('បើកស៊ុម', 'Stroke')}</span>
                  </label>
                </div>

                {selectedShape.strokeEnabled && (
                  <>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {COLOR_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() =>
                            onUpdateShape(selectedShape.id, { strokeColor: hex }, true)
                          }
                          style={{ backgroundColor: hex }}
                          className={`w-6 h-6 rounded-md border cursor-pointer ${
                            selectedShape.strokeColor === hex
                              ? 'border-white scale-110'
                              : 'border-white/20'
                          }`}
                        />
                      ))}
                      <input
                        type="color"
                        value={
                          selectedShape.strokeColor.startsWith('#')
                            ? selectedShape.strokeColor
                            : '#FFFFFF'
                        }
                        onChange={(e) =>
                          onUpdateShape(
                            selectedShape.id,
                            { strokeColor: e.target.value },
                            true,
                          )
                        }
                        className="w-7 h-6 bg-transparent border-0 cursor-pointer"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[#94A3B8]">{t('កម្រាស់ស៊ុម', 'Border Width')}</span>
                        <span className="font-mono-tabular text-[#5EEAD4]">
                          {selectedShape.strokeWidth}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={24}
                        step={1}
                        value={selectedShape.strokeWidth}
                        onChange={(e) =>
                          onUpdateShape(
                            selectedShape.id,
                            { strokeWidth: Number(e.target.value) },
                            false,
                          )
                        }
                        onPointerUp={() => onUpdateShape(selectedShape.id, {}, true)}
                    onPointerCancel={() => onUpdateShape(selectedShape.id, {}, true)}
                        className="w-full accent-[#14B8A6]"
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Shadow & Glow Controls */}
              <div className="bg-[#0B1017] border border-[#1B2430] rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedShape.shadowEnabled}
                      onChange={(e) =>
                        onUpdateShape(
                          selectedShape.id,
                          { shadowEnabled: e.target.checked },
                          true,
                        )
                      }
                      className="accent-[#14B8A6]"
                    />
                    <span>{t('ស្រមោល', 'Shadow')}</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-cyan-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedShape.glowEnabled}
                      onChange={(e) =>
                        onUpdateShape(
                          selectedShape.id,
                          { glowEnabled: e.target.checked },
                          true,
                        )
                      }
                      className="accent-[#14B8A6]"
                    />
                    <span>{t('ពន្លឺ Glow / Neon', 'Glow')}</span>
                  </label>
                </div>

                {selectedShape.glowEnabled && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#94A3B8]">
                        {t('ពណ៌ពន្លឺ Glow', 'Glow Color')}
                      </span>
                      <input
                        type="color"
                        value={selectedShape.glowColor}
                        onChange={(e) =>
                          onUpdateShape(
                            selectedShape.id,
                            { glowColor: e.target.value },
                            true,
                          )
                        }
                        className="w-8 h-6 bg-transparent border-0 cursor-pointer"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[#94A3B8]">{t('កម្រិតភ្លឺ', 'Glow Blur')}</span>
                        <span className="font-mono-tabular text-[#5EEAD4]">
                          {selectedShape.glowBlur}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={4}
                        max={48}
                        step={2}
                        value={selectedShape.glowBlur}
                        onChange={(e) =>
                          onUpdateShape(
                            selectedShape.id,
                            { glowBlur: Number(e.target.value) },
                            false,
                          )
                        }
                        onPointerUp={() => onUpdateShape(selectedShape.id, {}, true)}
                    onPointerCancel={() => onUpdateShape(selectedShape.id, {}, true)}
                        className="w-full accent-[#14B8A6]"
                      />
                    </div>
                  </div>
                )}

                {selectedShape.shadowEnabled && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#94A3B8]">{t('ទំហំស្រមោល', 'Shadow Blur')}</span>
                      <span className="font-mono-tabular text-[#5EEAD4]">
                        {selectedShape.shadowBlur}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={40}
                      step={2}
                      value={selectedShape.shadowBlur}
                      onChange={(e) =>
                        onUpdateShape(
                          selectedShape.id,
                          { shadowBlur: Number(e.target.value) },
                          false,
                        )
                      }
                      onPointerUp={() => onUpdateShape(selectedShape.id, {}, true)}
                    onPointerCancel={() => onUpdateShape(selectedShape.id, {}, true)}
                      className="w-full accent-[#14B8A6]"
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SHAPE MASK IMAGE SYSTEM (§12) */}
      {tab === 'mask' && (
        <div className="space-y-3">
          <div className="bg-[#0B1017] border border-[#1B2430] rounded-xl p-3 space-y-2.5">
            <div className="flex items-start gap-2">
              <ImagePlus className="w-4 h-4 text-[#5EEAD4] shrink-0 mt-0.5" />
              <p className="text-[11px] text-[#CBD5E1] leading-relaxed">
                {t(
                  'បញ្ចូលរូបភាព PNG, JPG ឬ WebP ដើម្បីដាក់ចូលក្នុងរូបរាងដូចជា Circle, Heart, Star, Diamond ឬរូបរាងទាំង ១០០។',
                  'Upload a PNG, JPG, or WebP image to clip inside Circle, Heart, Star, Diamond, or any of the 100 shapes.',
                )}
              </p>
            </div>

            <button
              type="button"
              disabled={uploadingMask}
              onClick={() => maskFileInputRef.current?.click()}
              className="w-full min-h-[42px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <ImagePlus className="w-4 h-4" />
              <span>
                {uploadingMask
                  ? t('កំពុងផ្ទុករូបភាព...', 'Loading image...')
                  : t('បញ្ចូលរូបភាព Mask (PNG / JPG / WebP)', 'Upload Mask Image')}
              </span>
            </button>

            {selectedShape &&
              (selectedShape.shapeMaskSourceId || selectedShape.shapeMaskUrl) && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateShape(
                      selectedShape.id,
                      {
                        shapeMaskSourceId: undefined,
                        shapeMaskUrl: undefined,
                      },
                      true,
                    )
                  }
                  className="w-full min-h-[34px] rounded-xl bg-rose-950/50 hover:bg-rose-900/60 border border-rose-900/40 text-rose-200 text-xs font-medium cursor-pointer"
                >
                  {t('ដករូបភាព Mask ចេញ', 'Remove Mask Image')}
                </button>
              )}
          </div>

          {/* Quick Classic Mask Geometry Selector */}
          <div className="bg-[#0B1017] border border-[#1B2430] rounded-xl p-3 space-y-2">
            <span className="text-[11px] font-medium text-[#CBD5E1]">
              {t('ស៊ុម Mask ពេញនិយម', 'Quick Mask Shapes')}
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {QUICK_MASK_SHAPE_IDS.map((pid) => {
                const pr = SHAPE_PRESET_MAP[pid];
                if (!pr) return null;
                const active = activePreset.id === pr.id;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => handleApplyOrReplace(pr)}
                    className={`h-8 px-2 rounded-lg text-[11px] font-medium cursor-pointer ${
                      active
                        ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                        : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1B2633]'
                    }`}
                  >
                    {locale === 'km' ? pr.nameKm : pr.nameEn}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Framing & Pan inside Shape Mask */}
          {selectedShape && (
            <div className="bg-[#0B1017] border border-[#1B2430] rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-white">
                  {t('តម្រឹមរូបភាពក្នុងរូបរាង', 'Image Mask Framing')}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateShape(
                      selectedShape.id,
                      { maskImageScale: 1, maskImageX: 0, maskImageY: 0 },
                      true,
                    )
                  }
                  className="text-[10px] text-[#5EEAD4] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{t('កំណត់ដើម', 'Reset')}</span>
                </button>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#CBD5E1]">{t('ពង្រីករូបក្នុងស៊ុម', 'Image Zoom')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {(selectedShape.maskImageScale || 1).toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={3}
                  step={0.05}
                  value={selectedShape.maskImageScale || 1}
                  onChange={(e) =>
                    onUpdateShape(
                      selectedShape.id,
                      { maskImageScale: Number(e.target.value) },
                      false,
                    )
                  }
                  onPointerUp={() => onUpdateShape(selectedShape.id, {}, true)}
                    onPointerCancel={() => onUpdateShape(selectedShape.id, {}, true)}
                  className="w-full accent-[#14B8A6]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#CBD5E1]">{t('រំកិលផ្ដេក (X)', 'Pan X')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {Math.round((selectedShape.maskImageX || 0) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={-0.65}
                  max={0.65}
                  step={0.02}
                  value={selectedShape.maskImageX || 0}
                  onChange={(e) =>
                    onUpdateShape(
                      selectedShape.id,
                      { maskImageX: Number(e.target.value) },
                      false,
                    )
                  }
                  onPointerUp={() => onUpdateShape(selectedShape.id, {}, true)}
                    onPointerCancel={() => onUpdateShape(selectedShape.id, {}, true)}
                  className="w-full accent-[#14B8A6]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#CBD5E1]">{t('រំកិលបញ្ឈរ (Y)', 'Pan Y')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {Math.round((selectedShape.maskImageY || 0) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={-0.65}
                  max={0.65}
                  step={0.02}
                  value={selectedShape.maskImageY || 0}
                  onChange={(e) =>
                    onUpdateShape(
                      selectedShape.id,
                      { maskImageY: Number(e.target.value) },
                      false,
                    )
                  }
                  onPointerUp={() => onUpdateShape(selectedShape.id, {}, true)}
                    onPointerCancel={() => onUpdateShape(selectedShape.id, {}, true)}
                  className="w-full accent-[#14B8A6]"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: 10 SHAPE ANIMATIONS & TIMELINE (§13) */}
      {tab === 'animate' && (
        <div className="space-y-3">
          {!selectedShape ? (
            <div className="bg-[#0B1017] border border-[#1B2430] rounded-xl p-4 text-center space-y-2.5">
              <p className="text-xs text-[#94A3B8]">
                {t(
                  'បន្ថែម ឬជ្រើសរើសរូបរាងមួយជាមុនសិន ដើម្បីកំណត់ចលនា និងរយៈពេលលើ Timeline។',
                  'Select or add a shape first to set animations and timeline duration.',
                )}
              </p>
              <button
                type="button"
                onClick={() => handleStackNewShape(activePreset)}
                className="min-h-[38px] px-4 rounded-xl bg-[#14B8A6] text-[#042F2E] text-xs font-semibold cursor-pointer"
              >
                {t('បន្ថែមរូបរាងឥឡូវនេះ', 'Add Shape Now')}
              </button>
            </div>
          ) : (
            <>
              {/* 10 Shape Animations */}
              <div className="bg-[#0B1017] border border-[#1B2430] rounded-xl p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-medium text-white">
                  <Sparkles className="w-3.5 h-3.5 text-[#5EEAD4]" />
                  <span>{t('ចលនារូបរាង (១០ ប្រភេទ)', 'Shape Animations (10)')}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SHAPE_ANIMATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateShape(
                          selectedShape.id,
                          { animation: opt.id },
                          true,
                        )
                      }
                      className={`min-h-[32px] px-2 rounded-lg text-[11px] font-medium text-left truncate cursor-pointer ${
                        selectedShape.animation === opt.id
                          ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                          : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1B2633]'
                      }`}
                    >
                      {locale === 'km' ? opt.nameKm : opt.nameEn}
                    </button>
                  ))}
                </div>

                <div className="space-y-1 pt-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#CBD5E1]">{t('ល្បឿនចលនា', 'Animation Speed')}</span>
                    <span className="font-mono-tabular text-[#5EEAD4]">
                      {selectedShape.animationSpeed.toFixed(1)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={3}
                    step={0.1}
                    value={selectedShape.animationSpeed}
                    onChange={(e) =>
                      onUpdateShape(
                        selectedShape.id,
                        { animationSpeed: Number(e.target.value) },
                        false,
                      )
                    }
                    onPointerUp={() => onUpdateShape(selectedShape.id, {}, true)}
                    onPointerCancel={() => onUpdateShape(selectedShape.id, {}, true)}
                    className="w-full accent-[#14B8A6]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#CBD5E1]">{t('រយៈពេលលេច/បាត់', 'Transition Duration')}</span>
                    <span className="font-mono-tabular text-[#5EEAD4]">
                      {selectedShape.animationDuration.toFixed(1)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={2.5}
                    step={0.1}
                    value={selectedShape.animationDuration}
                    onChange={(e) =>
                      onUpdateShape(
                        selectedShape.id,
                        { animationDuration: Number(e.target.value) },
                        false,
                      )
                    }
                    onPointerUp={() => onUpdateShape(selectedShape.id, {}, true)}
                    onPointerCancel={() => onUpdateShape(selectedShape.id, {}, true)}
                    className="w-full accent-[#14B8A6]"
                  />
                </div>
              </div>

              {/* Timeline Start / End Timing */}
              <div className="bg-[#0B1017] border border-[#1B2430] rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-medium text-white">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#5EEAD4]" />
                    <span>{t('រយៈពេលលើ Timeline', 'Timeline Span')}</span>
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[#5EEAD4]">
                    {formatTime(selectedShape.startTime)} → {formatTime(selectedShape.endTime)}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#CBD5E1]">{t('ចាប់ផ្តើម', 'Start')}</span>
                    <span className="font-mono-tabular text-[#5EEAD4]">
                      {formatTime(selectedShape.startTime)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0.2, selectedShape.endTime - 0.2)}
                    step={0.05}
                    value={selectedShape.startTime}
                    onChange={(e) => {
                      const ns = Number(e.target.value);
                      onUpdateShape(selectedShape.id, { startTime: ns }, false);
                      onSeek(ns);
                    }}
                    onPointerUp={() => onUpdateShape(selectedShape.id, {}, true)}
                    onPointerCancel={() => onUpdateShape(selectedShape.id, {}, true)}
                    className="w-full accent-[#14B8A6]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#CBD5E1]">{t('បញ្ចប់', 'End')}</span>
                    <span className="font-mono-tabular text-[#5EEAD4]">
                      {formatTime(selectedShape.endTime)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={selectedShape.startTime + 0.2}
                    max={Math.max(totalDuration, selectedShape.endTime + 2, 10)}
                    step={0.05}
                    value={selectedShape.endTime}
                    onChange={(e) => {
                      const ne = Number(e.target.value);
                      onUpdateShape(selectedShape.id, { endTime: ne }, false);
                      onSeek(Math.max(selectedShape.startTime, ne - 0.02));
                    }}
                    onPointerUp={() => onUpdateShape(selectedShape.id, {}, true)}
                    onPointerCancel={() => onUpdateShape(selectedShape.id, {}, true)}
                    className="w-full accent-[#14B8A6]"
                  />
                </div>

                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateShape(
                        selectedShape.id,
                        { startTime: Math.max(0, selectedShape.startTime - 0.2) },
                        true,
                      )
                    }
                    className="h-7 rounded-lg bg-[#131B24] text-[#CBD5E1] font-mono-tabular text-[10px] cursor-pointer"
                  >
                    S-0.2
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateShape(
                        selectedShape.id,
                        {
                          startTime: Math.min(
                            selectedShape.endTime - 0.2,
                            selectedShape.startTime + 0.2,
                          ),
                        },
                        true,
                      )
                    }
                    className="h-7 rounded-lg bg-[#131B24] text-[#CBD5E1] font-mono-tabular text-[10px] cursor-pointer"
                  >
                    S+0.2
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateShape(
                        selectedShape.id,
                        {
                          endTime: Math.max(
                            selectedShape.startTime + 0.2,
                            selectedShape.endTime - 0.2,
                          ),
                        },
                        true,
                      )
                    }
                    className="h-7 rounded-lg bg-[#131B24] text-[#CBD5E1] font-mono-tabular text-[10px] cursor-pointer"
                  >
                    E-0.2
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateShape(
                        selectedShape.id,
                        { endTime: selectedShape.endTime + 0.2 },
                        true,
                      )
                    }
                    className="h-7 rounded-lg bg-[#131B24] text-[#CBD5E1] font-mono-tabular text-[10px] cursor-pointer"
                  >
                    E+0.2
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {activePlacement && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateShape(
                          selectedShape.id,
                          {
                            startTime: activePlacement.timelineStart,
                            endTime: activePlacement.timelineEnd,
                          },
                          true,
                        )
                      }
                      className="min-h-[32px] px-2 rounded-lg bg-[#131B24] hover:bg-[#1B2633] text-[#5EEAD4] text-[10px] font-medium cursor-pointer"
                    >
                      {t('តម្រឹមតាមឈុតបច្ចុប្បន្ន', 'Match Current Clip')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateShape(
                        selectedShape.id,
                        { startTime: 0, endTime: Math.max(3, totalDuration) },
                        true,
                      )
                    }
                    className="min-h-[32px] px-2 rounded-lg bg-[#131B24] hover:bg-[#1B2633] text-[#CBD5E1] text-[10px] font-medium cursor-pointer"
                  >
                    {t('ដាក់ពេញវីដេអូ', 'Full Video')}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
