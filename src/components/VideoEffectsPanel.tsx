import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Clock,
  Copy,
  Layers,
  Pause,
  Play,
  Plus,
  Search,
  Sliders,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  BlendMode,
  ClipPlacement,
  VideoEffectCategoryId,
  VideoEffectItem,
} from '../types/editor';
import { useLocale } from '../utils/i18n';
import { clamp, formatTime } from '../utils/time';
import { createId } from '../utils/video';
import {
  applyOpticalVideoEffectsToCanvas,
  createEffectItemFromPreset,
  CustomSavedVideoEffect,
  evaluateActiveEffectsStage,
  loadCustomSavedVideoEffects,
  loadFavoriteVideoEffectIds,
  renderVideoEffectsOverlayCanvas,
  saveCustomSavedVideoEffects,
  toggleFavoriteVideoEffectId,
  VIDEO_EFFECT_CATEGORIES,
  VIDEO_EFFECT_MAP,
  VIDEO_EFFECTS_CATALOG,
  VideoEffectPreset,
} from '../utils/videoEffects';

type EffectsStudioTab = 'library' | 'adjust' | 'timing';
type CategoryFilter = 'all' | 'favorites' | 'saved' | VideoEffectCategoryId;

interface VideoEffectsPanelProps {
  videoEffects: VideoEffectItem[];
  selectedEffect: VideoEffectItem | null;
  activePlacement: ClipPlacement | null;
  totalDuration: number;
  getCurrentTime: () => number;
  onSelectEffect: (id: string) => void;
  onAddEffect: (effect: VideoEffectItem) => void;
  onUpdateEffect: (
    id: string,
    patch: Partial<VideoEffectItem>,
    commit: boolean,
  ) => void;
  onDuplicateEffect: (id: string) => void;
  onDeleteEffect: (id: string) => void;
  onSeek: (t: number) => void;
  onNotify: (msg: string, type?: 'info' | 'error') => void;
  onClose: () => void;
}

const COLOR_SWATCHES = [
  '#38BDF8',
  '#14B8A6',
  '#F59E0B',
  '#F43F5E',
  '#A855F7',
  '#FDE047',
  '#FFFFFF',
  '#000000',
];

const BLEND_MODES: Array<{ id: BlendMode; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'screen', label: 'Screen' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'lighten', label: 'Lighten' },
  { id: 'multiply', label: 'Multiply' },
  { id: 'darken', label: 'Darken' },
];

const SpecimenEffectPreview: React.FC<{
  effect: VideoEffectItem;
  playing: boolean;
}> = ({ effect, playing }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchRef = useRef<{
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
  } | null>(null);
  const workRef = useRef<{
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
  } | null>(null);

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
      const h = 152;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (!scratchRef.current) {
        const sc = document.createElement('canvas');
        const sctx = sc.getContext('2d');
        if (sctx) scratchRef.current = { canvas: sc, ctx: sctx };
      }
      if (!workRef.current) {
        const wc = document.createElement('canvas');
        const wctx = wc.getContext('2d');
        if (wctx) workRef.current = { canvas: wc, ctx: wctx };
      }

      const simT = playing ? ((now - startMs) / 1000) % 4 : 1.15;
      const simEffect: VideoEffectItem = {
        ...effect,
        startTime: 0,
        endTime: 4,
      };
      const stage = evaluateActiveEffectsStage([simEffect], simT);

      // Draw crisp multi-tone sample scene into scratch
      const scratch = scratchRef.current;
      if (scratch) {
        scratch.canvas.width = w;
        scratch.canvas.height = h;
        const sctx = scratch.ctx;
        sctx.save();
        if (stage.cssFilter !== 'none' && 'filter' in sctx) {
          sctx.filter = stage.cssFilter;
        }
        sctx.globalAlpha = stage.opacityMult;

        // Sky backdrop
        const bg = sctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, '#0F172A');
        bg.addColorStop(0.55, '#134E4A');
        bg.addColorStop(1, '#1E293B');
        sctx.fillStyle = bg;
        sctx.fillRect(0, 0, w, h);

        sctx.translate(
          w * 0.5 + (stage.txPct / 100) * w,
          h * 0.5 + (stage.tyPct / 100) * h,
        );
        if (stage.rotateDeg !== 0) {
          sctx.rotate((stage.rotateDeg * Math.PI) / 180);
        }
        sctx.scale(
          stage.scaleMult * (stage.flipX ? -1 : 1),
          stage.scaleMult,
        );
        sctx.translate(-w * 0.5, -h * 0.5);

        // Sun / rim light orb
        const sun = sctx.createRadialGradient(w * 0.72, h * 0.28, 4, w * 0.72, h * 0.28, 56);
        sun.addColorStop(0, '#FDE68A');
        sun.addColorStop(1, 'rgba(253,230,138,0)');
        sctx.fillStyle = sun;
        sctx.fillRect(0, 0, w, h);

        // Mountain & horizon layers
        sctx.fillStyle = '#0B1320';
        sctx.beginPath();
        sctx.moveTo(0, h);
        sctx.lineTo(0, h * 0.68);
        sctx.lineTo(w * 0.28, h * 0.48);
        sctx.lineTo(w * 0.56, h * 0.65);
        sctx.lineTo(w * 0.85, h * 0.44);
        sctx.lineTo(w, h * 0.62);
        sctx.lineTo(w, h);
        sctx.closePath();
        sctx.fill();

        // Foreground portrait silhouette
        sctx.fillStyle = '#E2E8F0';
        sctx.beginPath();
        sctx.arc(w * 0.48, h * 0.45, 16, 0, Math.PI * 2);
        sctx.fill();
        sctx.fillStyle = '#14B8A6';
        sctx.beginPath();
        sctx.roundRect(w * 0.48 - 22, h * 0.58, 44, 48, 14);
        sctx.fill();
        sctx.restore();

        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(scratch.canvas, 0, 0, w, h);
        if (stage.opticalEffects.length > 0) {
          applyOpticalVideoEffectsToCanvas(
            ctx,
            scratch.canvas,
            w,
            h,
            [simEffect],
            simT,
            workRef.current || undefined,
          );
        }
      }

      renderVideoEffectsOverlayCanvas(ctx, w, h, [simEffect], simT, w / 1080);

      if (playing) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [effect, playing]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-[126px] rounded-lg bg-[#050709] border border-[#1E2A38] object-cover"
    />
  );
};

export const VideoEffectsPanel: React.FC<VideoEffectsPanelProps> = ({
  videoEffects,
  selectedEffect,
  activePlacement,
  totalDuration,
  getCurrentTime,
  onSelectEffect,
  onAddEffect,
  onUpdateEffect,
  onDuplicateEffect,
  onDeleteEffect,
  onSeek,
  onNotify,
  onClose,
}) => {
  const { locale, t } = useLocale();
  const [tab, setTab] = useState<EffectsStudioTab>('library');
  const [catFilter, setCatFilter] = useState<CategoryFilter>('all');
  const [search, setSearch] = useState('');
  const [previewPresetId, setPreviewPresetId] = useState<string>(
    selectedEffect?.presetId || VIDEO_EFFECTS_CATALOG[0].id,
  );
  const [specimenPlaying, setSpecimenPlaying] = useState(true);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    loadFavoriteVideoEffectIds(),
  );
  const [customSaved, setCustomSaved] = useState<CustomSavedVideoEffect[]>(() =>
    loadCustomSavedVideoEffects(),
  );

  useEffect(() => {
    if (selectedEffect?.presetId) {
      setPreviewPresetId(selectedEffect.presetId);
    }
  }, [selectedEffect?.id, selectedEffect?.presetId]);

  const activePreset: VideoEffectPreset = useMemo(
    () => VIDEO_EFFECT_MAP[previewPresetId] || VIDEO_EFFECTS_CATALOG[0],
    [previewPresetId],
  );

  const specimenEffect: VideoEffectItem = useMemo(() => {
    if (selectedEffect && selectedEffect.presetId === previewPresetId) {
      return selectedEffect;
    }
    return createEffectItemFromPreset(activePreset, 'specimen', 0, 4);
  }, [activePreset, previewPresetId, selectedEffect]);

  const filteredPresets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return VIDEO_EFFECTS_CATALOG.filter((p) => {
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
    const next = toggleFavoriteVideoEffectId(presetId);
    setFavoriteIds(next);
  };

  const getDefaultSpan = () => {
    const cur = getCurrentTime();
    if (activePlacement) {
      const start = clamp(cur, activePlacement.timelineStart, activePlacement.timelineEnd - 0.3);
      const end = clamp(
        Math.max(start + 2.5, activePlacement.timelineEnd),
        start + 0.5,
        Math.max(totalDuration, start + 3),
      );
      return { start, end };
    }
    const start = cur;
    const end = Math.max(start + 3, Math.min(totalDuration || start + 3, start + 4));
    return { start, end };
  };

  const handleApplyOrReplace = (preset: VideoEffectPreset) => {
    setPreviewPresetId(preset.id);
    if (selectedEffect) {
      onUpdateEffect(
        selectedEffect.id,
        {
          presetId: preset.id,
          nameKm: preset.nameKm,
          nameEn: preset.nameEn,
          categoryId: preset.categoryId,
          colorTint: preset.defaultColorTint,
          intensity: preset.defaultIntensity,
          opacity: preset.defaultOpacity,
          speed: preset.defaultSpeed,
          blendMode: preset.defaultBlendMode,
        },
        true,
      );
      onNotify(
        t(`បានប្តូរជាបែបផែន «${preset.nameKm}»!`, `Updated to "${preset.nameEn}"!`),
      );
    } else {
      const { start, end } = getDefaultSpan();
      const item = createEffectItemFromPreset(preset, createId('fx'), start, end);
      onAddEffect(item);
      onNotify(
        t(`បានបន្ថែមបែបផែន «${preset.nameKm}»!`, `Added "${preset.nameEn}"!`),
      );
    }
  };

  const handleStackNewLayer = (preset: VideoEffectPreset) => {
    setPreviewPresetId(preset.id);
    const { start, end } = getDefaultSpan();
    const item = createEffectItemFromPreset(preset, createId('fx'), start, end);
    onAddEffect(item);
    onNotify(
      t(
        `បានបន្ថែមជាន់បែបផែនថ្មី «${preset.nameKm}»!`,
        `Stacked new layer "${preset.nameEn}"!`,
      ),
    );
  };

  const handleApplySavedCustom = (saved: CustomSavedVideoEffect) => {
    const preset = VIDEO_EFFECT_MAP[saved.presetId] || VIDEO_EFFECTS_CATALOG[0];
    setPreviewPresetId(preset.id);
    const { start, end } = getDefaultSpan();
    const item: VideoEffectItem = {
      id: createId('fx'),
      presetId: preset.id,
      nameKm: saved.name || preset.nameKm,
      nameEn: preset.nameEn,
      categoryId: preset.categoryId,
      startTime: start,
      endTime: end,
      intensity: saved.intensity,
      opacity: saved.opacity,
      brightness: saved.brightness,
      colorTint: saved.colorTint,
      hueShift: saved.hueShift,
      scale: saved.scale,
      x: saved.x,
      y: saved.y,
      speed: saved.speed,
      blendMode: saved.blendMode,
    };
    onAddEffect(item);
    onNotify(t(`បានប្រើស្ទាយ «${saved.name}»!`, `Applied "${saved.name}"!`));
  };

  const handleSaveSelectedAsCustom = () => {
    if (!selectedEffect) return;
    const entry: CustomSavedVideoEffect = {
      id: createId('cfx'),
      name: `${selectedEffect.nameKm} Custom`,
      presetId: selectedEffect.presetId,
      categoryId: selectedEffect.categoryId,
      intensity: selectedEffect.intensity,
      opacity: selectedEffect.opacity,
      brightness: selectedEffect.brightness,
      colorTint: selectedEffect.colorTint,
      hueShift: selectedEffect.hueShift,
      scale: selectedEffect.scale,
      x: selectedEffect.x,
      y: selectedEffect.y,
      speed: selectedEffect.speed,
      blendMode: selectedEffect.blendMode || 'normal',
      createdAt: Date.now(),
    };
    const next = [entry, ...customSaved];
    setCustomSaved(next);
    saveCustomSavedVideoEffects(next);
    onNotify(
      t('បានរក្សាទុកបែបផែនផ្ទាល់ខ្លួន!', 'Saved custom effect preset!'),
    );
  };

  const isFav = favoriteIds.includes(activePreset.id);

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-[#14B8A6] shrink-0" />
          <h3 className="text-sm font-semibold text-white truncate">
            {t('ស្ទូឌីយោបែបផែនវីដេអូ ១០០ ស្ទាយ', '100-Style Video Effects Studio')}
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

      {/* Live Specimen Preview BEFORE Applying */}
      <div className="bg-[#0A0F16] border border-[#1E2A38] rounded-xl p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-medium text-[#CCFBF1] truncate">
            {t('មើលគំរូមុនប្រើ៖', 'Preview:')} {locale === 'km' ? activePreset.nameKm : activePreset.nameEn}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => handleToggleFav(activePreset.id)}
              aria-label={t('ចូលចិត្ត', 'Favorite')}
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
              aria-label={specimenPlaying ? t('ផ្អាកគំរូ', 'Pause preview') : t('លេងគំរូ', 'Play preview')}
              className="w-7 h-7 rounded-lg bg-[#151F2B] hover:bg-[#1E2B3B] text-[#5EEAD4] flex items-center justify-center cursor-pointer"
            >
              {specimenPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <SpecimenEffectPreview effect={specimenEffect} playing={specimenPlaying} />

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => handleApplyOrReplace(activePreset)}
            className="min-h-[38px] px-2.5 rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {selectedEffect
                ? t('ប្តូរស្ទាយជាន់នេះ', 'Update Layer')
                : t('ប្រើបែបផែននេះ', 'Apply Effect')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleStackNewLayer(activePreset)}
            className="min-h-[38px] px-2.5 rounded-xl bg-[#151F2B] hover:bg-[#1E2B3B] border border-[#27384B] text-[#5EEAD4] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t('+ បន្ថែមជាន់ថ្មី', '+ Stack Layer')}</span>
          </button>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <div className="grid grid-cols-3 gap-1 bg-[#0B1017] p-1 rounded-xl border border-[#1B2430]">
        <button
          type="button"
          onClick={() => setTab('library')}
          className={`min-h-[36px] rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
            tab === 'library'
              ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
              : 'text-[#94A3B8] hover:text-white'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>{t('១០០ បែបផែន', '100 FX')}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('adjust')}
          className={`min-h-[36px] rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
            tab === 'adjust'
              ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
              : 'text-[#94A3B8] hover:text-white'
          }`}
        >
          <Sliders className="w-3.5 h-3.5 shrink-0" />
          <span>{t('កែសម្រួល', 'Adjust')}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('timing')}
          className={`min-h-[36px] rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
            tab === 'timing'
              ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
              : 'text-[#94A3B8] hover:text-white'
          }`}
        >
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{t('ពេលវេលា', 'Timing')}</span>
        </button>
      </div>

      {/* TAB 1: 100-STYLE LIBRARY */}
      {tab === 'library' && (
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('ស្វែងរកបែបផែន ១០០ ស្ទាយ...', 'Search 100 effects...')}
              className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#0B1017] border border-[#1E2A38] text-xs text-white placeholder-[#64748B] focus:outline-none focus:border-[#14B8A6]"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(
              [
                { id: 'all' as const, label: t('ទាំងអស់ (100)', 'All (100)') },
                { id: 'favorites' as const, label: t(`★ ចូលចិត្ត (${favoriteIds.length})`, `★ Fav (${favoriteIds.length})`) },
                { id: 'saved' as const, label: t(`ផ្ទាល់ខ្លួន (${customSaved.length})`, `Saved (${customSaved.length})`) },
                ...VIDEO_EFFECT_CATEGORIES.map((c) => ({
                  id: c.id as CategoryFilter,
                  label: locale === 'km' ? c.nameKm : c.nameEn,
                })),
              ]
            ).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCatFilter(c.id)}
                className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  catFilter === c.id
                    ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                    : 'bg-[#121922] text-[#CBD5E1] hover:bg-[#1A2431]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          {catFilter === 'saved' ? (
            <div className="space-y-1.5">
              {customSaved.length === 0 ? (
                <p className="text-xs text-[#94A3B8] py-4 text-center">
                  {t(
                    'មិនទាន់មានបែបផែនផ្ទាល់ខ្លួនដែលបានរក្សាទុកទេ។ សូមកែពណ៌/កម្រិត ហើយចុច «រក្សាទុកស្ទាយ»។',
                    'No saved custom presets yet. Adjust an effect and tap Save Preset.',
                  )}
                </p>
              ) : (
                customSaved.map((sv) => (
                  <div
                    key={sv.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#121922] border border-[#1F2C3B]"
                  >
                    <button
                      type="button"
                      onClick={() => handleApplySavedCustom(sv)}
                      className="flex-1 text-left cursor-pointer min-w-0"
                    >
                      <div className="text-xs font-semibold text-white truncate">{sv.name}</div>
                      <div className="text-[10px] text-[#94A3B8] font-mono-tabular">
                        {sv.intensity}% · {Math.round(sv.opacity * 100)}% · {sv.speed}x
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = customSaved.filter((x) => x.id !== sv.id);
                        setCustomSaved(next);
                        saveCustomSavedVideoEffects(next);
                      }}
                      aria-label={t('លុប', 'Delete')}
                      className="w-8 h-8 rounded-lg bg-[#1A2330] text-rose-300 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {filteredPresets.map((preset) => {
                const isPreviewing = previewPresetId === preset.id;
                const isApplied = selectedEffect?.presetId === preset.id;
                const catMeta = VIDEO_EFFECT_CATEGORIES.find(
                  (c) => c.id === preset.categoryId,
                );
                return (
                  <div
                    key={preset.id}
                    className={`rounded-xl border p-2 transition-colors ${
                      isApplied
                        ? 'bg-[#112A2A] border-[#14B8A6]'
                        : isPreviewing
                          ? 'bg-[#141D28] border-[#5EEAD4]/60'
                          : 'bg-[#101720] border-[#1D2836] hover:border-[#2C3E52]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewPresetId(preset.id)}
                      onDoubleClick={() => handleStackNewLayer(preset)}
                      className="w-full text-left cursor-pointer space-y-1.5"
                    >
                      <div
                        className="h-10 rounded-lg flex items-center justify-between px-2 border border-white/10"
                        style={{
                          background: `linear-gradient(135deg, ${preset.defaultColorTint}33, #0B1017 78%)`,
                        }}
                      >
                        <span
                          className="font-mono-tabular text-[10px] font-bold tracking-wider"
                          style={{ color: preset.defaultColorTint }}
                        >
                          {preset.previewBadge}
                        </span>
                        <span className="text-[9px] text-[#94A3B8]">
                          {catMeta ? (locale === 'km' ? catMeta.nameKm : catMeta.nameEn) : ''}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-white truncate">
                        {locale === 'km' ? preset.nameKm : preset.nameEn}
                      </div>
                      <div className="text-[10px] text-[#94A3B8] truncate">
                        {locale === 'km' ? preset.nameEn : preset.nameKm}
                      </div>
                    </button>
                    <div className="flex items-center gap-1 mt-1.5">
                      <button
                        type="button"
                        onClick={() => handleStackNewLayer(preset)}
                        className="flex-1 min-h-[30px] rounded-lg bg-[#162230] hover:bg-[#14B8A6] hover:text-[#042F2E] text-[#CCFBF1] text-[10px] font-semibold cursor-pointer"
                      >
                        {t('+ ដាក់', '+ Add')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleFav(preset.id)}
                        aria-label={t('ចូលចិត្ត', 'Favorite')}
                        className={`w-7 h-[30px] rounded-lg flex items-center justify-center cursor-pointer ${
                          favoriteIds.includes(preset.id)
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-[#162230] text-[#64748B] hover:text-white'
                        }`}
                      >
                        <Star
                          className={`w-3 h-3 ${
                            favoriteIds.includes(preset.id) ? 'fill-amber-300' : ''
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LAYER STACK & PRO ADJUSTMENTS */}
      {tab === 'adjust' && (
        <div className="space-y-3">
          {/* Active Layered Stack */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#CBD5E1] font-medium flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#14B8A6]" />
                <span>{t('ជាន់បែបផែនកំពុងប្រើ', 'Stacked Effect Layers')}</span>
              </span>
              <span className="font-mono-tabular text-[11px] text-[#94A3B8]">
                {videoEffects.length}
              </span>
            </div>

            {videoEffects.length === 0 ? (
              <div className="p-3 rounded-xl bg-[#0B1017] border border-[#1B2430] text-xs text-[#94A3B8] text-center">
                {t(
                  'មិនទាន់មានជាន់បែបផែនទេ។ សូមជ្រើសពីផ្ទាំង «១០០ បែបផែន»។',
                  'No effect layers added yet. Pick any style from 100 FX.',
                )}
              </div>
            ) : (
              <div className="space-y-1 max-h-36 overflow-y-auto">
                {videoEffects.map((fx) => {
                  const isSel = selectedEffect?.id === fx.id;
                  return (
                    <div
                      key={fx.id}
                      className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl border ${
                        isSel
                          ? 'bg-[#112A2A] border-[#14B8A6]'
                          : 'bg-[#101720] border-[#1D2836]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectEffect(fx.id);
                          onSeek(fx.startTime + 0.05);
                        }}
                        className="flex-1 text-left min-w-0 cursor-pointer"
                      >
                        <div className="text-xs font-medium text-white truncate">
                          {locale === 'km' ? fx.nameKm : fx.nameEn}
                        </div>
                        <div className="text-[10px] font-mono-tabular text-[#94A3B8]">
                          {formatTime(fx.startTime)} – {formatTime(fx.endTime)}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateEffect(fx.id)}
                        aria-label={t('ចម្លង', 'Duplicate')}
                        className="w-7 h-7 rounded-lg bg-[#162230] text-[#CBD5E1] hover:text-white flex items-center justify-center cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteEffect(fx.id)}
                        aria-label={t('លុប', 'Delete')}
                        className="w-7 h-7 rounded-lg bg-[#1E1418] text-rose-300 hover:bg-rose-950/60 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {selectedEffect && (
            <div className="space-y-2.5 pt-2 border-t border-[#1B2430]">
              {(
                [
                  {
                    label: t('កម្រិតខ្លាំង (Intensity)', 'Intensity'),
                    val: selectedEffect.intensity,
                    min: 5,
                    max: 100,
                    step: 1,
                    suffix: '%',
                    onChange: (v: number, commit: boolean) =>
                      onUpdateEffect(selectedEffect.id, { intensity: v }, commit),
                  },
                  {
                    label: t('តម្លាភាព (Opacity)', 'Opacity'),
                    val: Math.round(selectedEffect.opacity * 100),
                    min: 5,
                    max: 100,
                    step: 1,
                    suffix: '%',
                    onChange: (v: number, commit: boolean) =>
                      onUpdateEffect(selectedEffect.id, { opacity: v / 100 }, commit),
                  },
                  {
                    label: t('ពន្លឺ (Brightness)', 'Brightness'),
                    val: selectedEffect.brightness,
                    min: -50,
                    max: 80,
                    step: 1,
                    suffix: '',
                    onChange: (v: number, commit: boolean) =>
                      onUpdateEffect(selectedEffect.id, { brightness: v }, commit),
                  },
                  {
                    label: t('ប្ដូរពណ៌ (Hue Shift)', 'Hue Shift'),
                    val: selectedEffect.hueShift,
                    min: -180,
                    max: 180,
                    step: 1,
                    suffix: '°',
                    onChange: (v: number, commit: boolean) =>
                      onUpdateEffect(selectedEffect.id, { hueShift: v }, commit),
                  },
                  {
                    label: t('ទំហំ (Scale)', 'Scale'),
                    val: Math.round(selectedEffect.scale * 100),
                    min: 30,
                    max: 250,
                    step: 5,
                    suffix: '%',
                    onChange: (v: number, commit: boolean) =>
                      onUpdateEffect(selectedEffect.id, { scale: v / 100 }, commit),
                  },
                  {
                    label: t('ទីតាំង X', 'Position X'),
                    val: Math.round(selectedEffect.x * 100),
                    min: 5,
                    max: 95,
                    step: 1,
                    suffix: '%',
                    onChange: (v: number, commit: boolean) =>
                      onUpdateEffect(selectedEffect.id, { x: v / 100 }, commit),
                  },
                  {
                    label: t('ទីតាំង Y', 'Position Y'),
                    val: Math.round(selectedEffect.y * 100),
                    min: 5,
                    max: 95,
                    step: 1,
                    suffix: '%',
                    onChange: (v: number, commit: boolean) =>
                      onUpdateEffect(selectedEffect.id, { y: v / 100 }, commit),
                  },
                  {
                    label: t('ល្បឿនចលនា (Speed)', 'Animation Speed'),
                    val: Number(selectedEffect.speed.toFixed(1)),
                    min: 0.2,
                    max: 3.0,
                    step: 0.1,
                    suffix: 'x',
                    onChange: (v: number, commit: boolean) =>
                      onUpdateEffect(selectedEffect.id, { speed: v }, commit),
                  },
                ] as const
              ).map((ctrl) => (
                <div key={ctrl.label} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#CBD5E1]">{ctrl.label}</span>
                    <span className="font-mono-tabular text-[#5EEAD4]">
                      {ctrl.val}
                      {ctrl.suffix}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={ctrl.min}
                    max={ctrl.max}
                    step={ctrl.step}
                    value={ctrl.val}
                    onChange={(e) => ctrl.onChange(Number(e.target.value), false)}
                    onPointerUp={(e) =>
                      ctrl.onChange(
                        Number((e.target as HTMLInputElement).value),
                        true,
                      )
                    }
                    onPointerCancel={(e) =>
                      ctrl.onChange(
                        Number((e.target as HTMLInputElement).value),
                        true,
                      )
                    }
                    className="w-full accent-[#14B8A6] cursor-pointer"
                  />
                </div>
              ))}

              {/* Color Tint Picker */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#CBD5E1]">{t('ពណ៌បែបផែន', 'Color Tint')}</span>
                  <span className="font-mono-tabular text-[#94A3B8]">
                    {selectedEffect.colorTint}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {COLOR_SWATCHES.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() =>
                        onUpdateEffect(selectedEffect.id, { colorTint: col }, true)
                      }
                      style={{ backgroundColor: col }}
                      aria-label={col}
                      className={`w-6 h-6 rounded-md border cursor-pointer ${
                        selectedEffect.colorTint.toLowerCase() === col.toLowerCase()
                          ? 'ring-2 ring-white border-white'
                          : 'border-white/25'
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    value={selectedEffect.colorTint}
                    onChange={(e) =>
                      onUpdateEffect(
                        selectedEffect.id,
                        { colorTint: e.target.value },
                        true,
                      )
                    }
                    className="w-7 h-6 rounded bg-transparent cursor-pointer"
                  />
                </div>
              </div>

              {/* Blend Mode */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-[#CBD5E1]">
                  {t('របៀបលាយពណ៌ (Blend)', 'Blend Mode')}
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {BLEND_MODES.map((bm) => (
                    <button
                      key={bm.id}
                      type="button"
                      onClick={() =>
                        onUpdateEffect(
                          selectedEffect.id,
                          { blendMode: bm.id },
                          true,
                        )
                      }
                      className={`min-h-[30px] rounded-lg text-[10px] font-medium cursor-pointer ${
                        (selectedEffect.blendMode || 'normal') === bm.id
                          ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                          : 'bg-[#121922] text-[#CBD5E1]'
                      }`}
                    >
                      {bm.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handleSaveSelectedAsCustom}
                className="w-full min-h-[38px] rounded-xl bg-[#162230] hover:bg-[#1E2E40] border border-[#283B4E] text-[#5EEAD4] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>{t('រក្សាទុកជាស្ទាយផ្ទាល់ខ្លួន', 'Save as Custom Preset')}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TIMELINE ALIGNMENT & PRECISION TIMING */}
      {tab === 'timing' && (
        <div className="space-y-3">
          {!selectedEffect ? (
            <p className="text-xs text-[#94A3B8] py-4 text-center">
              {t(
                'សូមជ្រើសរើសបែបផែនលើ Timeline ឬបន្ថែមពីផ្ទាំង «១០០ បែបផែន» ជាមុនសិន។',
                'Select an effect layer on the timeline or add one first.',
              )}
            </p>
          ) : (
            <>
              <div className="p-2.5 rounded-xl bg-[#0B1017] border border-[#1B2430] space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white truncate">
                    {locale === 'km' ? selectedEffect.nameKm : selectedEffect.nameEn}
                  </span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {formatTime(selectedEffect.endTime - selectedEffect.startTime)}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#CBD5E1]">{t('ពេលចាប់ផ្តើម', 'Start Time')}</span>
                    <span className="font-mono-tabular text-white">
                      {formatTime(selectedEffect.startTime)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0.2, selectedEffect.endTime - 0.25)}
                    step={0.05}
                    value={selectedEffect.startTime}
                    onChange={(e) =>
                      onUpdateEffect(
                        selectedEffect.id,
                        { startTime: Number(e.target.value) },
                        false,
                      )
                    }
                    onPointerUp={(e) =>
                      onUpdateEffect(
                        selectedEffect.id,
                        { startTime: Number((e.target as HTMLInputElement).value) },
                        true,
                      )
                    }
                    onPointerCancel={(e) =>
                      onUpdateEffect(
                        selectedEffect.id,
                        { startTime: Number((e.target as HTMLInputElement).value) },
                        true,
                      )
                    }
                    className="w-full accent-[#14B8A6] cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#CBD5E1]">{t('ពេលបញ្ចប់', 'End Time')}</span>
                    <span className="font-mono-tabular text-white">
                      {formatTime(selectedEffect.endTime)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={selectedEffect.startTime + 0.25}
                    max={Math.max(selectedEffect.endTime + 1, totalDuration || 10)}
                    step={0.05}
                    value={selectedEffect.endTime}
                    onChange={(e) =>
                      onUpdateEffect(
                        selectedEffect.id,
                        { endTime: Number(e.target.value) },
                        false,
                      )
                    }
                    onPointerUp={(e) =>
                      onUpdateEffect(
                        selectedEffect.id,
                        { endTime: Number((e.target as HTMLInputElement).value) },
                        true,
                      )
                    }
                    onPointerCancel={(e) =>
                      onUpdateEffect(
                        selectedEffect.id,
                        { endTime: Number((e.target as HTMLInputElement).value) },
                        true,
                      )
                    }
                    className="w-full accent-[#14B8A6] cursor-pointer"
                  />
                </div>

                <div className="grid grid-cols-4 gap-1 pt-1">
                  {(
                    [
                      {
                        label: 'S -0.2s',
                        fn: () =>
                          onUpdateEffect(
                            selectedEffect.id,
                            {
                              startTime: clamp(
                                selectedEffect.startTime - 0.2,
                                0,
                                selectedEffect.endTime - 0.25,
                              ),
                            },
                            true,
                          ),
                      },
                      {
                        label: 'S +0.2s',
                        fn: () =>
                          onUpdateEffect(
                            selectedEffect.id,
                            {
                              startTime: clamp(
                                selectedEffect.startTime + 0.2,
                                0,
                                selectedEffect.endTime - 0.25,
                              ),
                            },
                            true,
                          ),
                      },
                      {
                        label: 'E -0.2s',
                        fn: () =>
                          onUpdateEffect(
                            selectedEffect.id,
                            {
                              endTime: Math.max(
                                selectedEffect.startTime + 0.25,
                                selectedEffect.endTime - 0.2,
                              ),
                            },
                            true,
                          ),
                      },
                      {
                        label: 'E +0.2s',
                        fn: () =>
                          onUpdateEffect(
                            selectedEffect.id,
                            { endTime: selectedEffect.endTime + 0.2 },
                            true,
                          ),
                      },
                    ] as const
                  ).map((nudge) => (
                    <button
                      key={nudge.label}
                      type="button"
                      onClick={nudge.fn}
                      className="min-h-[32px] rounded-lg bg-[#141D28] hover:bg-[#1E2C3B] text-[#CBD5E1] font-mono-tabular text-[10px] cursor-pointer"
                    >
                      {nudge.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!activePlacement}
                  onClick={() => {
                    if (!activePlacement) return;
                    onUpdateEffect(
                      selectedEffect.id,
                      {
                        startTime: activePlacement.timelineStart,
                        endTime: activePlacement.timelineEnd,
                      },
                      true,
                    );
                    onNotify(
                      t(
                        'បានតម្រឹមបែបផែនតាមឈុតវីដេអូ!',
                        'Aligned effect to active clip!',
                      ),
                    );
                  }}
                  className="min-h-[38px] px-2 rounded-xl bg-[#131C26] hover:bg-[#1B2836] text-[#CCFBF1] text-[11px] font-medium disabled:opacity-35 cursor-pointer"
                >
                  {t('តម្រឹមតាមឈុតបច្ចុប្បន្ន', 'Match Active Clip')}
                </button>
                <button
                  type="button"
                  disabled={totalDuration <= 0}
                  onClick={() => {
                    if (totalDuration <= 0) return;
                    onUpdateEffect(
                      selectedEffect.id,
                      { startTime: 0, endTime: totalDuration },
                      true,
                    );
                    onNotify(
                      t(
                        'បានដាក់បែបផែនពេញវីដេអូទាំងមូល!',
                        'Applied effect to full timeline!',
                      ),
                    );
                  }}
                  className="min-h-[38px] px-2 rounded-xl bg-[#131C26] hover:bg-[#1B2836] text-[#CCFBF1] text-[11px] font-medium disabled:opacity-35 cursor-pointer"
                >
                  {t('ដាក់ពេញវីដេអូ', 'Full Timeline')}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
