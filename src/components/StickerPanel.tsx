import React, { useMemo, useRef, useState } from 'react';
import {
  Clock,
  Copy,
  FlipHorizontal2,
  Heart,
  ImagePlus,
  Layers,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  CustomStickerAsset,
  OverlayItem,
  StickerAnimation,
  StickerCategoryId,
} from '../types/editor';
import { useLocale } from '../utils/i18n';
import {
  buildCustomBadgeStickerPng,
  BUILTIN_STICKER_CATALOG,
  CustomBadgeBuildInput,
  loadStickerFavorites,
  loadStickerHistory,
  recordStickerHistory,
  saveStickerFavorites,
  STICKER_ANIMATION_OPTIONS,
  STICKER_CATEGORIES,
  svgMarkupToTransparentPngDataUrl,
} from '../utils/stickerCatalog';
import { clamp, formatTime } from '../utils/time';
import { createId } from '../utils/video';
import { StickerSvg } from './StickerSvg';

type StickerStudioView = 'library' | 'mine' | 'create' | 'edit';
type CategoryFilter = 'all' | 'favorites' | 'history' | StickerCategoryId;

interface StickerPanelProps {
  stickerOverlays: OverlayItem[];
  selectedSticker: OverlayItem | null;
  customStickers: CustomStickerAsset[];
  totalDuration: number;
  onSelectStickerLayer: (id: string) => void;
  onSeek: (t: number) => void;
  onAddBuiltinSticker: (stickerId: string, label: string) => void;
  onAddCustomStickerOverlay: (asset: CustomStickerAsset) => void;
  onUploadPngSticker: (file: File) => Promise<CustomStickerAsset | null>;
  onSaveCustomStickerAsset: (asset: CustomStickerAsset) => Promise<void>;
  onDeleteCustomStickerAsset: (id: string) => void;
  onUpdateSticker: (
    id: string,
    patch: Partial<OverlayItem>,
    commit: boolean,
  ) => void;
  onDuplicateSticker: (id: string) => void;
  onDeleteSticker: (id: string) => void;
  onNotify: (msg: string, type?: 'info' | 'error') => void;
  onClose: () => void;
}

const CHECKERBOARD_BG =
  'bg-[#0D131B] [background-image:radial-gradient(#243244_1px,transparent_1px)] [background-size:8px_8px]';

const QUICK_EMOJIS = ['✨', '🔥', '❤️', '👑', '⭐', '🎉', '😍', '🚀', '💎', '🎵'];

export const StickerPanel: React.FC<StickerPanelProps> = ({
  stickerOverlays,
  selectedSticker,
  customStickers,
  totalDuration,
  onSelectStickerLayer,
  onSeek,
  onAddBuiltinSticker,
  onAddCustomStickerOverlay,
  onUploadPngSticker,
  onSaveCustomStickerAsset,
  onDeleteCustomStickerAsset,
  onUpdateSticker,
  onDuplicateSticker,
  onDeleteSticker,
  onNotify,
  onClose,
}) => {
  const { t } = useLocale();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [view, setView] = useState<StickerStudioView>('library');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedId, setHighlightedId] = useState<string>(
    BUILTIN_STICKER_CATALOG[0].id,
  );
  const [favorites, setFavorites] = useState<string[]>(() => loadStickerFavorites());
  const [historyIds, setHistoryIds] = useState<string[]>(() => loadStickerHistory());

  // Create New Sticker state (AI + Manual)
  const [createMode, setCreateMode] = useState<'ai' | 'manual'>('ai');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiStyle, setAiStyle] = useState<'2d' | '3d' | 'neon' | 'luxury' | 'khmer'>('3d');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [generatedPreview, setGeneratedPreview] = useState<{
    name: string;
    dataUrl: string;
    isAiGenerated: boolean;
  } | null>(null);

  const [manualSpec, setManualSpec] = useState<CustomBadgeBuildInput>({
    text: 'អស្ចារ្យ!',
    shape: 'pill',
    style: '3d',
    fillFrom: '#EC4899',
    fillTo: '#8B5CF6',
    borderColor: '#FFFFFF',
    textColor: '#FFFFFF',
    emoji: '✨',
  });

  const favSet = useMemo(() => new Set(favorites), [favorites]);

  const highlightedBuiltin = useMemo(
    () =>
      BUILTIN_STICKER_CATALOG.find((s) => s.id === highlightedId) ||
      BUILTIN_STICKER_CATALOG[0],
    [highlightedId],
  );

  const filteredBuiltins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return BUILTIN_STICKER_CATALOG.filter((item) => {
      if (category === 'favorites' && !favSet.has(item.id)) return false;
      if (category === 'history' && !historyIds.includes(item.id)) return false;
      if (
        category !== 'all' &&
        category !== 'favorites' &&
        category !== 'history' &&
        item.category !== category
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.labelKm.toLowerCase().includes(q) ||
        item.labelEn.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
      );
    });
  }, [category, favSet, historyIds, searchQuery]);

  const filteredCustomStickers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return customStickers;
    return customStickers.filter((c) => c.name.toLowerCase().includes(q));
  }, [customStickers, searchQuery]);

  const handleToggleFav = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = favSet.has(id)
      ? favorites.filter((x) => x !== id)
      : [id, ...favorites];
    setFavorites(next);
    saveStickerFavorites(next);
  };

  const handlePlaceBuiltin = (stickerId: string, label: string) => {
    setHighlightedId(stickerId);
    setHistoryIds(recordStickerHistory(stickerId));
    onAddBuiltinSticker(stickerId, label);
  };

  const handlePlaceHighlighted = () => {
    if (view === 'mine' && customStickers[0]) {
      onAddCustomStickerOverlay(customStickers[0]);
      return;
    }
    handlePlaceBuiltin(highlightedBuiltin.id, highlightedBuiltin.labelKm);
  };

  const handleGenerateAiSticker = async () => {
    const clean = aiPrompt.trim();
    if (!clean) {
      onNotify(
        t('សូមបញ្ចូលពាក្យពិពណ៌នាសម្រាប់បង្កើតស្ទីកគ័រ។', 'Enter a sticker prompt first.'),
        'error',
      );
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      onNotify(
        t(
          'គ្មានអ៊ីនធឺណិតទេ — មុខងារបង្កើតស្ទីកគ័រ AI ត្រូវការអ៊ីនធឺណិត។ សូមប្រើស្ទីកគ័រ Offline វិញ។',
          'You are offline — AI sticker generation requires internet. Use built-in offline stickers instead.',
        ),
        'error',
      );
      return;
    }
    setIsGeneratingAi(true);
    try {
      const resp = await fetch('/api/ai/generate-sticker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: clean, style: aiStyle }),
      });
      const data = (await resp.json()) as {
        titleKm?: string;
        svgMarkup?: string;
        error?: string;
      };
      if (!resp.ok || !data.svgMarkup) {
        throw new Error(
          data.error || t('មិនអាចបង្កើតស្ទីកគ័រដោយ AI បានទេ។', 'AI sticker generation failed.'),
        );
      }
      const pngDataUrl = await svgMarkupToTransparentPngDataUrl(data.svgMarkup, 384);
      setGeneratedPreview({
        name: data.titleKm || clean.slice(0, 28),
        dataUrl: pngDataUrl,
        isAiGenerated: true,
      });
      onNotify(t('បានបង្កើតស្ទីកគ័រ AI រួចរាល់!', 'AI sticker generated!'), 'info');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : t('មានបញ្ហាពីប្រព័ន្ធ AI។', 'AI error.'),
        'error',
      );
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleBuildManualSticker = async () => {
    try {
      const pngDataUrl = await buildCustomBadgeStickerPng(manualSpec, 384);
      setGeneratedPreview({
        name: manualSpec.text.trim() || manualSpec.emoji || 'ស្ទីកគ័រថ្មី',
        dataUrl: pngDataUrl,
        isAiGenerated: false,
      });
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : t('មិនអាចបង្កើតស្ទីកគ័របានទេ។', 'Failed to build sticker.'),
        'error',
      );
    }
  };

  const handleSaveGeneratedToMine = async (alsoAddToVideo: boolean) => {
    if (!generatedPreview) return;
    const asset: CustomStickerAsset = {
      id: createId('cst'),
      name: generatedPreview.name,
      dataUrl: generatedPreview.dataUrl,
      mimeType: 'image/png',
      isAiGenerated: generatedPreview.isAiGenerated,
      createdAt: Date.now(),
    };
    await onSaveCustomStickerAsset(asset);
    if (alsoAddToVideo) {
      onAddCustomStickerOverlay(asset);
    } else {
      setView('mine');
    }
  };

  const timelineCap = Math.max(totalDuration, selectedSticker?.endTime ?? 10, 10);

  return (
    <div className="space-y-3">
      {/* Studio Title Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#5EEAD4] truncate">
            {t('ស្ទូឌីយោស្ទីកគ័រ', 'Sticker Studio')}
          </h3>
          <p className="text-[11px] text-[#94A3B8] truncate">
            {BUILTIN_STICKER_CATALOG.length} {t('ម៉ូដ · ១០ ប្រភេទ · PNG ថ្លា', 'stickers · 10 categories · Transparent PNG')}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('បិទ', 'Close')}
          className="w-9 h-9 rounded-lg flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#17212C] lg:hidden cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/webp,image/svg+xml,image/*"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) {
            const added = await onUploadPngSticker(f);
            if (added) setView('mine');
          }
        }}
        className="hidden"
      />

      {/* Primary Required Action Row: Add to Video / My Stickers / Create New */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={handlePlaceHighlighted}
          className="min-h-[40px] px-2 rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t('បន្ថែមលើវីដេអូ', 'Add to Video')}</span>
        </button>
        <button
          type="button"
          onClick={() => setView('mine')}
          className={`min-h-[40px] px-2 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0 border ${
            view === 'mine'
              ? 'bg-[#143638] border-[#14B8A6] text-[#5EEAD4]'
              : 'bg-[#131B24] border-[#1E2B38] text-[#CBD5E1] hover:bg-[#1B2633]'
          }`}
        >
          <Heart className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t('ស្ទីកគ័ររបស់ខ្ញុំ', 'My Stickers')}</span>
        </button>
        <button
          type="button"
          onClick={() => setView('create')}
          className={`min-h-[40px] px-2 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0 border ${
            view === 'create'
              ? 'bg-[#143638] border-[#14B8A6] text-[#5EEAD4]'
              : 'bg-[#131B24] border-[#1E2B38] text-[#CBD5E1] hover:bg-[#1B2633]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t('បង្កើតស្ទីកគ័រថ្មី', 'Create New')}</span>
        </button>
      </div>

      {/* Studio Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#0A0F14] rounded-xl border border-[#1B2430]">
        <button
          type="button"
          onClick={() => setView('library')}
          className={`flex-1 min-h-[34px] px-2 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
            view === 'library'
              ? 'bg-[#162330] text-[#5EEAD4]'
              : 'text-[#94A3B8] hover:text-white'
          }`}
        >
          {t('បណ្ណាល័យ ១០០', 'Library 100')}
        </button>
        <button
          type="button"
          onClick={() => setView('mine')}
          className={`flex-1 min-h-[34px] px-2 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
            view === 'mine'
              ? 'bg-[#162330] text-[#5EEAD4]'
              : 'text-[#94A3B8] hover:text-white'
          }`}
        >
          {t(`របស់ខ្ញុំ (${customStickers.length})`, `Mine (${customStickers.length})`)}
        </button>
        <button
          type="button"
          onClick={() => setView('edit')}
          className={`flex-1 min-h-[34px] px-2 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
            view === 'edit'
              ? 'bg-[#162330] text-[#5EEAD4]'
              : 'text-[#94A3B8] hover:text-white'
          }`}
        >
          {t(
            `កែសម្រួល${stickerOverlays.length > 0 ? ` (${stickerOverlays.length})` : ''}`,
            `Edit${stickerOverlays.length > 0 ? ` (${stickerOverlays.length})` : ''}`,
          )}
        </button>
      </div>

      {/* Active Sticker Layers Quick Switcher */}
      {stickerOverlays.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <Layers className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
          {stickerOverlays.map((st, idx) => {
            const active = selectedSticker?.id === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  onSelectStickerLayer(st.id);
                  setView('edit');
                }}
                className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer border ${
                  active
                    ? 'bg-[#143638] border-[#14B8A6] text-[#5EEAD4]'
                    : 'bg-[#131B24] border-[#1E2B38] text-[#CBD5E1] hover:bg-[#1A2532]'
                }`}
              >
                {idx + 1}. {st.label}
              </button>
            );
          })}
        </div>
      )}

      {/* VIEW 1: 100-STICKER LIBRARY */}
      {view === 'library' && (
        <div className="space-y-2.5">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('ស្វែងរកស្ទីកគ័រ (ឧ. បេះដូង, ឡូយ, Neon)...', 'Search 100 stickers...')}
              className="w-full min-h-[38px] pl-8 pr-8 rounded-xl bg-[#0A0F14] border border-[#1E2B38] text-xs text-white placeholder-[#64748B] focus:outline-none focus:border-[#14B8A6]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t('សម្អាត', 'Clear')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Highlighted Preview Strip */}
          <div className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-[#0A0F14] border border-[#1B2430]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-12 h-12 rounded-lg border border-[#1E2B38] flex items-center justify-center shrink-0 ${CHECKERBOARD_BG}`}
              >
                <StickerSvg stickerId={highlightedBuiltin.id} className="w-10 h-10" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {highlightedBuiltin.labelKm}
                </p>
                <p className="text-[10px] text-[#94A3B8] truncate">
                  {highlightedBuiltin.labelEn} · {highlightedBuiltin.styleMode.toUpperCase()}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                handlePlaceBuiltin(highlightedBuiltin.id, highlightedBuiltin.labelKm)
              }
              className="min-h-[36px] px-3 rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('ដាក់ចូល', 'Insert')}
            </button>
          </div>

          {/* 10 Categories + All/Fav/History Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                category === 'all'
                  ? 'bg-[#14B8A6] text-[#042F2E] font-bold'
                  : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1B2633]'
              }`}
            >
              {t('ទាំងអស់ (100)', 'All (100)')}
            </button>
            <button
              type="button"
              onClick={() => setCategory('favorites')}
              className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                category === 'favorites'
                  ? 'bg-[#14B8A6] text-[#042F2E] font-bold'
                  : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1B2633]'
              }`}
            >
              <Star className="w-3 h-3" />
              <span>{t(`ចូលចិត្ត (${favorites.length})`, `Fav (${favorites.length})`)}</span>
            </button>
            <button
              type="button"
              onClick={() => setCategory('history')}
              className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                category === 'history'
                  ? 'bg-[#14B8A6] text-[#042F2E] font-bold'
                  : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1B2633]'
              }`}
            >
              <Clock className="w-3 h-3" />
              <span>{t('ថ្មីៗ', 'Recent')}</span>
            </button>
            {STICKER_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  category === cat.id
                    ? 'bg-[#14B8A6] text-[#042F2E] font-bold'
                    : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1B2633]'
                }`}
              >
                {t(cat.labelKm, cat.labelEn)}
              </button>
            ))}
          </div>

          {/* Sticker Grid */}
          {filteredBuiltins.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#94A3B8]">
              {category === 'favorites'
                ? t('មិនទាន់មានស្ទីកគ័រចូលចិត្តទេ។ ចុចផ្កាយ ★ ដើម្បីរក្សាទុក។', 'No favorite stickers yet.')
                : category === 'history'
                  ? t('មិនទាន់មានប្រវត្តិប្រើស្ទីកគ័រទេ។', 'No recently used stickers yet.')
                  : t('រកមិនឃើញស្ទីកគ័រតាមពាក្យស្វែងរកនេះទេ។', 'No matching stickers found.')}
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2 max-h-[340px] overflow-y-auto pr-0.5">
              {filteredBuiltins.map((s) => {
                const isFav = favSet.has(s.id);
                const isActive = highlightedId === s.id;
                return (
                  <div
                    key={s.id}
                    className={`relative group rounded-xl border p-1.5 flex flex-col items-center gap-1 transition-colors ${
                      isActive
                        ? 'bg-[#14262B] border-[#14B8A6]'
                        : 'bg-[#131B24] border-[#1E2B38] hover:border-[#2DD4BF]/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => handleToggleFav(s.id, e)}
                      aria-label={t('ចូលចិត្ត', 'Favorite')}
                      className={`absolute top-1 right-1 z-10 w-5 h-5 rounded-md flex items-center justify-center cursor-pointer ${
                        isFav
                          ? 'text-amber-400'
                          : 'text-[#64748B] opacity-70 hover:opacity-100 hover:text-amber-300'
                      }`}
                    >
                      <Star className={`w-3 h-3 ${isFav ? 'fill-amber-400' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePlaceBuiltin(s.id, s.labelKm)}
                      className="w-full flex flex-col items-center gap-1 cursor-pointer"
                    >
                      <div
                        className={`w-full aspect-square rounded-lg flex items-center justify-center p-1.5 ${CHECKERBOARD_BG}`}
                      >
                        <StickerSvg stickerId={s.id} className="w-full h-full" />
                      </div>
                      <span className="text-[10px] text-[#E2E8F0] truncate max-w-full leading-tight">
                        {s.labelKm}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: MY STICKERS (UPLOADED & SAVED CUSTOM/AI STICKERS) */}
      {view === 'mine' && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="w-full min-h-[42px] rounded-xl bg-[#132226] hover:bg-[#193036] border border-[#14B8A6]/40 text-[#5EEAD4] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <ImagePlus className="w-4 h-4" />
            <span>{t('បញ្ចូលស្ទីកគ័រ PNG ថ្លាពីឧបករណ៍', 'Upload Transparent PNG from Device')}</span>
          </button>

          {filteredCustomStickers.length === 0 ? (
            <div className="rounded-xl bg-[#0A0F14] border border-[#1B2430] p-4 text-center space-y-2">
              <p className="text-xs text-[#94A3B8]">
                {t(
                  'មិនទាន់មានស្ទីកគ័រផ្ទាល់ខ្លួនទេ។ អ្នកអាចបង្ហោះរូប PNG ពីឧបករណ៍ ឬបង្កើតស្ទីកគ័រថ្មី។',
                  'No custom stickers yet. Upload a PNG or create a new sticker.',
                )}
              </p>
              <button
                type="button"
                onClick={() => setView('create')}
                className="min-h-[36px] px-4 rounded-lg bg-[#14B8A6] text-[#042F2E] text-xs font-semibold cursor-pointer"
              >
                {t('បង្កើតស្ទីកគ័រថ្មី', 'Create New Sticker')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 max-h-[320px] overflow-y-auto">
              {filteredCustomStickers.map((asset) => (
                <div
                  key={asset.id}
                  className="rounded-xl bg-[#131B24] border border-[#1E2B38] p-1.5 flex flex-col gap-1.5"
                >
                  <button
                    type="button"
                    onClick={() => onAddCustomStickerOverlay(asset)}
                    className={`w-full aspect-square rounded-lg p-1.5 flex items-center justify-center cursor-pointer ${CHECKERBOARD_BG}`}
                  >
                    <img
                      src={asset.dataUrl}
                      alt={asset.name}
                      className="w-full h-full object-contain"
                    />
                  </button>
                  <div className="flex items-center justify-between gap-1 px-0.5">
                    <span className="text-[10px] text-[#E2E8F0] truncate">
                      {asset.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteCustomStickerAsset(asset.id)}
                      aria-label={t('លុប', 'Delete')}
                      className="text-rose-400 hover:text-rose-300 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: CREATE NEW STICKER (AI + MANUAL PNG BUILDER) */}
      {view === 'create' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0A0F14] border border-[#1B2430]">
            <button
              type="button"
              onClick={() => setCreateMode('ai')}
              className={`min-h-[34px] rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                createMode === 'ai'
                  ? 'bg-[#14B8A6] text-[#042F2E]'
                  : 'text-[#CBD5E1] hover:text-white'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>{t('បង្កើតដោយ AI', 'AI Generator')}</span>
            </button>
            <button
              type="button"
              onClick={() => setCreateMode('manual')}
              className={`min-h-[34px] rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                createMode === 'manual'
                  ? 'bg-[#14B8A6] text-[#042F2E]'
                  : 'text-[#CBD5E1] hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('បង្កើតស្លាកខ្មែរ 2D/3D', 'Custom Badge')}</span>
            </button>
          </div>

          {createMode === 'ai' ? (
            <div className="space-y-2.5 rounded-xl bg-[#0A0F14] border border-[#1B2430] p-3">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#94A3B8]">
                  {t('ពិពណ៌នាស្ទីកគ័រដែលចង់បាន (ប្រើ Gemini AI ពិត)', 'Describe sticker (uses backend Gemini AI)')}
                </span>
                <textarea
                  rows={2}
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder={t('ឧ. កូនឆ្មាគួរឱ្យស្រឡាញ់ពាក់មកុដមាស, ផ្កាយពន្លឺ Neon...', 'e.g. Cute golden crown cat, Neon lightning star...')}
                  className="w-full rounded-lg bg-[#131B24] border border-[#1E2B38] px-2.5 py-2 text-xs text-white placeholder-[#64748B] focus:outline-none focus:border-[#14B8A6]"
                />
              </label>

              <div className="grid grid-cols-5 gap-1">
                {(['3d', '2d', 'neon', 'luxury', 'khmer'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setAiStyle(st)}
                    className={`min-h-[30px] rounded-lg text-[10px] font-semibold uppercase cursor-pointer ${
                      aiStyle === st
                        ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                        : 'bg-[#131B24] text-[#94A3B8]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={isGeneratingAi}
                onClick={handleGenerateAiSticker}
                className="w-full min-h-[40px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {isGeneratingAi ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t('កំពុងបង្កើតស្ទីកគ័រ AI...', 'Generating sticker...')}</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    <span>{t('បង្កើតស្ទីកគ័រ PNG ដោយ AI', 'Generate AI PNG Sticker')}</span>
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="space-y-2.5 rounded-xl bg-[#0A0F14] border border-[#1B2430] p-3">
              <div className="space-y-1">
                <span className="text-[11px] text-[#94A3B8]">{t('អក្សរខ្មែរ ឬចំណងជើង', 'Khmer Text / Label')}</span>
                <input
                  type="text"
                  value={manualSpec.text}
                  onChange={(e) => setManualSpec({ ...manualSpec, text: e.target.value })}
                  className="w-full min-h-[36px] rounded-lg bg-[#131B24] border border-[#1E2B38] px-2.5 text-xs text-white"
                />
              </div>

              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setManualSpec({ ...manualSpec, emoji: '' })}
                  className={`min-w-[30px] h-7 rounded-md text-[10px] cursor-pointer ${
                    !manualSpec.emoji ? 'bg-[#14B8A6] text-[#042F2E] font-bold' : 'bg-[#131B24] text-[#94A3B8]'
                  }`}
                >
                  {t('គ្មាន', 'None')}
                </button>
                {QUICK_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setManualSpec({ ...manualSpec, emoji: em })}
                    className={`min-w-[30px] h-7 rounded-md text-sm cursor-pointer ${
                      manualSpec.emoji === em
                        ? 'bg-[#143638] ring-1 ring-[#14B8A6]'
                        : 'bg-[#131B24]'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-5 gap-1">
                {(
                  [
                    ['pill', 'មូលវែង'],
                    ['burst', 'ផ្កាយ'],
                    ['heart', 'បេះដូង'],
                    ['shield', 'ខែល'],
                    ['circle', 'រង្វង់'],
                  ] as const
                ).map(([sh, km]) => (
                  <button
                    key={sh}
                    type="button"
                    onClick={() => setManualSpec({ ...manualSpec, shape: sh })}
                    className={`min-h-[30px] rounded-lg text-[10px] font-medium cursor-pointer ${
                      manualSpec.style && manualSpec.shape === sh
                        ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                        : 'bg-[#131B24] text-[#94A3B8]'
                    }`}
                  >
                    {km}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-1">
                {(['2d', '3d', 'neon'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setManualSpec({ ...manualSpec, style: st })}
                    className={`min-h-[30px] rounded-lg text-[10px] font-semibold uppercase cursor-pointer ${
                      manualSpec.style === st
                        ? 'bg-[#14B8A6] text-[#042F2E]'
                        : 'bg-[#131B24] text-[#CBD5E1]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
                <label className="flex items-center gap-1.5">
                  <span>{t('ពណ៌១', 'Color 1')}</span>
                  <input
                    type="color"
                    value={manualSpec.fillFrom}
                    onChange={(e) => setManualSpec({ ...manualSpec, fillFrom: e.target.value })}
                    className="w-7 h-6 rounded bg-transparent border border-[#243447] cursor-pointer"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span>{t('ពណ៌២', 'Color 2')}</span>
                  <input
                    type="color"
                    value={manualSpec.fillTo}
                    onChange={(e) => setManualSpec({ ...manualSpec, fillTo: e.target.value })}
                    className="w-7 h-6 rounded bg-transparent border border-[#243447] cursor-pointer"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span>{t('ស៊ុម', 'Border')}</span>
                  <input
                    type="color"
                    value={manualSpec.borderColor}
                    onChange={(e) => setManualSpec({ ...manualSpec, borderColor: e.target.value })}
                    className="w-7 h-6 rounded bg-transparent border border-[#243447] cursor-pointer"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={handleBuildManualSticker}
                className="w-full min-h-[40px] rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-bold cursor-pointer"
              >
                {t('បង្កើតគំរូស្ទីកគ័រ PNG', 'Build Transparent PNG Preview')}
              </button>
            </div>
          )}

          {generatedPreview && (
            <div className="rounded-xl bg-[#0A0F14] border border-[#14B8A6]/40 p-3 space-y-2.5">
              <div className="flex items-center gap-3">
                <div
                  className={`w-16 h-16 rounded-xl border border-[#1E2B38] p-1.5 flex items-center justify-center shrink-0 ${CHECKERBOARD_BG}`}
                >
                  <img
                    src={generatedPreview.dataUrl}
                    alt={generatedPreview.name}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <input
                    type="text"
                    value={generatedPreview.name}
                    onChange={(e) =>
                      setGeneratedPreview({ ...generatedPreview, name: e.target.value })
                    }
                    className="w-full min-h-[32px] rounded-lg bg-[#131B24] border border-[#1E2B38] px-2 text-xs text-white"
                  />
                  <p className="text-[10px] text-[#5EEAD4]">
                    {t('ផ្ទៃខាងក្រោយថ្លា PNG 384×384 រួចរាល់', 'Transparent 384×384 PNG Ready')}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveGeneratedToMine(false)}
                  className="min-h-[36px] rounded-lg bg-[#131B24] hover:bg-[#1B2633] border border-[#1E2B38] text-xs text-white font-semibold cursor-pointer"
                >
                  {t('រក្សាទុកក្នុងរបស់ខ្ញុំ', 'Save to Mine')}
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveGeneratedToMine(true)}
                  className="min-h-[36px] rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] text-xs text-[#042F2E] font-bold cursor-pointer"
                >
                  {t('រក្សាទុក & ដាក់លើវីដេអូ', 'Save & Insert')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 4: STICKER EDITING TOOLS (SCALE, ROTATE, OPACITY, SHADOW, STROKE, ANIMATIONS, TIMING) */}
      {view === 'edit' && (
        <div className="space-y-3">
          {!selectedSticker ? (
            <div className="rounded-xl bg-[#0A0F14] border border-[#1B2430] p-4 text-center space-y-2">
              <p className="text-xs text-[#94A3B8]">
                {t(
                  'ចុចលើស្ទីកគ័រណាមួយនៅលើផ្ទាំងវីដេអូ ឬខ្សែពេលវេលា ដើម្បីកែសម្រួល។',
                  'Select a sticker on the video preview or timeline to edit.',
                )}
              </p>
              <button
                type="button"
                onClick={() => setView('library')}
                className="min-h-[36px] px-4 rounded-lg bg-[#14B8A6] text-[#042F2E] text-xs font-semibold cursor-pointer"
              >
                {t('ជ្រើសរើសស្ទីកគ័រពីបណ្ណាល័យ', 'Browse 100 Stickers')}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Top Selected Sticker Actions */}
              <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#0A0F14] border border-[#1B2430]">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-lg border border-[#1E2B38] p-1 flex items-center justify-center shrink-0 ${CHECKERBOARD_BG}`}
                  >
                    <StickerSvg
                      stickerId={selectedSticker.stickerId || 'star'}
                      customUrl={selectedSticker.customStickerUrl}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">
                      {selectedSticker.label}
                    </p>
                    <p className="text-[10px] font-mono-tabular text-[#94A3B8]">
                      {formatTime(selectedSticker.startTime)} – {formatTime(selectedSticker.endTime)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSticker(
                        selectedSticker.id,
                        { flipX: !selectedSticker.flipX },
                        true,
                      )
                    }
                    aria-label={t('ត្រឡប់ផ្ដេក', 'Flip Horizontal')}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer ${
                      selectedSticker.flipX
                        ? 'bg-[#14B8A6] text-[#042F2E]'
                        : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1C2733]'
                    }`}
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateSticker(selectedSticker.id)}
                    aria-label={t('ចម្លង', 'Duplicate')}
                    className="w-8 h-8 rounded-lg bg-[#131B24] text-[#CBD5E1] hover:bg-[#1C2733] flex items-center justify-center cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSticker(selectedSticker.id)}
                    aria-label={t('លុប', 'Delete')}
                    className="w-8 h-8 rounded-lg bg-rose-950/60 text-rose-300 hover:bg-rose-900/70 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Scale, Rotation & Opacity */}
              <div className="space-y-2.5 rounded-xl bg-[#0A0F14] border border-[#1B2430] p-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#CBD5E1]">{t('ទំហំ', 'Scale')}</span>
                    <span className="font-mono-tabular text-[#5EEAD4]">
                      {Math.round(selectedSticker.scale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={25}
                    max={300}
                    value={Math.round(selectedSticker.scale * 100)}
                    onChange={(e) =>
                      onUpdateSticker(
                        selectedSticker.id,
                        { scale: Number(e.target.value) / 100 },
                        false,
                      )
                    }
                    onPointerUp={() => onUpdateSticker(selectedSticker.id, {}, true)}
                    onPointerCancel={() => onUpdateSticker(selectedSticker.id, {}, true)}
                    className="studio-slider"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#CBD5E1]">{t('បង្វិល', 'Rotation')}</span>
                    <span className="font-mono-tabular text-[#5EEAD4]">
                      {Math.round(selectedSticker.rotation)}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={Math.round(selectedSticker.rotation)}
                    onChange={(e) =>
                      onUpdateSticker(
                        selectedSticker.id,
                        { rotation: Number(e.target.value) },
                        false,
                      )
                    }
                    onPointerUp={() => onUpdateSticker(selectedSticker.id, {}, true)}
                    onPointerCancel={() => onUpdateSticker(selectedSticker.id, {}, true)}
                    className="studio-slider"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#CBD5E1]">{t('តម្លាភាព', 'Opacity')}</span>
                    <span className="font-mono-tabular text-[#5EEAD4]">
                      {Math.round(selectedSticker.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={Math.round(selectedSticker.opacity * 100)}
                    onChange={(e) =>
                      onUpdateSticker(
                        selectedSticker.id,
                        { opacity: Number(e.target.value) / 100 },
                        false,
                      )
                    }
                    onPointerUp={() => onUpdateSticker(selectedSticker.id, {}, true)}
                    onPointerCancel={() => onUpdateSticker(selectedSticker.id, {}, true)}
                    className="studio-slider"
                  />
                </div>
              </div>

              {/* Outline Stroke & Shadow */}
              <div className="space-y-2.5 rounded-xl bg-[#0A0F14] border border-[#1B2430] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#E2E8F0]">
                    {t('ស៊ុមជុំវិញស្ទីកគ័រ', 'Sticker Outline')}
                  </span>
                  <div className="flex items-center gap-2">
                    {selectedSticker.strokeEnabled && (
                      <input
                        type="color"
                        value={selectedSticker.strokeColor || '#FFFFFF'}
                        onChange={(e) =>
                          onUpdateSticker(
                            selectedSticker.id,
                            { strokeColor: e.target.value },
                            true,
                          )
                        }
                        className="w-7 h-6 rounded bg-transparent border border-[#243447] cursor-pointer"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSticker(
                          selectedSticker.id,
                          { strokeEnabled: !selectedSticker.strokeEnabled },
                          true,
                        )
                      }
                      className={`px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        selectedSticker.strokeEnabled
                          ? 'bg-[#14B8A6] text-[#042F2E]'
                          : 'bg-[#16202B] text-[#94A3B8]'
                      }`}
                    >
                      {selectedSticker.strokeEnabled ? t('បើក', 'On') : t('បិទ', 'Off')}
                    </button>
                  </div>
                </div>

                {selectedSticker.strokeEnabled && (
                  <input
                    type="range"
                    min={1}
                    max={10}
                    value={selectedSticker.strokeWidth ?? 3}
                    onChange={(e) =>
                      onUpdateSticker(
                        selectedSticker.id,
                        { strokeWidth: Number(e.target.value) },
                        false,
                      )
                    }
                    onPointerUp={() => onUpdateSticker(selectedSticker.id, {}, true)}
                    onPointerCancel={() => onUpdateSticker(selectedSticker.id, {}, true)}
                    className="studio-slider"
                  />
                )}

                <div className="h-px bg-[#1B2430]" />

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#E2E8F0]">
                    {t('ស្រមោលស្ទីកគ័រ', 'Drop Shadow')}
                  </span>
                  <div className="flex items-center gap-2">
                    {selectedSticker.shadowEnabled && (
                      <input
                        type="color"
                        value={selectedSticker.shadowColor || '#000000'}
                        onChange={(e) =>
                          onUpdateSticker(
                            selectedSticker.id,
                            { shadowColor: e.target.value },
                            true,
                          )
                        }
                        className="w-7 h-6 rounded bg-transparent border border-[#243447] cursor-pointer"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSticker(
                          selectedSticker.id,
                          { shadowEnabled: !selectedSticker.shadowEnabled },
                          true,
                        )
                      }
                      className={`px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        selectedSticker.shadowEnabled
                          ? 'bg-[#14B8A6] text-[#042F2E]'
                          : 'bg-[#16202B] text-[#94A3B8]'
                      }`}
                    >
                      {selectedSticker.shadowEnabled ? t('បើក', 'On') : t('បិទ', 'Off')}
                    </button>
                  </div>
                </div>

                {selectedSticker.shadowEnabled && (
                  <input
                    type="range"
                    min={2}
                    max={28}
                    value={selectedSticker.shadowBlur ?? 12}
                    onChange={(e) =>
                      onUpdateSticker(
                        selectedSticker.id,
                        { shadowBlur: Number(e.target.value) },
                        false,
                      )
                    }
                    onPointerUp={() => onUpdateSticker(selectedSticker.id, {}, true)}
                    onPointerCancel={() => onUpdateSticker(selectedSticker.id, {}, true)}
                    className="studio-slider"
                  />
                )}
              </div>

              {/* Sticker Animations (9 options) */}
              <div className="space-y-2 rounded-xl bg-[#0A0F14] border border-[#1B2430] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#E2E8F0] font-medium">
                    {t('ចលនាស្ទីកគ័រ', 'Sticker Animation')}
                  </span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {(selectedSticker.animationDuration ?? 0.6).toFixed(2)}s
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {STICKER_ANIMATION_OPTIONS.map((opt) => {
                    const active = (selectedSticker.animation ?? 'none') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          onSeek(selectedSticker.startTime);
                          onUpdateSticker(
                            selectedSticker.id,
                            { animation: opt.id as StickerAnimation },
                            true,
                          );
                        }}
                        className={`min-h-[34px] px-1.5 rounded-lg text-[10px] font-medium cursor-pointer truncate ${
                          active
                            ? 'bg-[#14B8A6] text-[#042F2E] font-bold'
                            : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1B2633]'
                        }`}
                      >
                        {t(opt.labelKm, opt.labelEn)}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="range"
                  min={25}
                  max={200}
                  value={Math.round((selectedSticker.animationDuration ?? 0.6) * 100)}
                  onChange={(e) =>
                    onUpdateSticker(
                      selectedSticker.id,
                      { animationDuration: Number(e.target.value) / 100 },
                      false,
                    )
                  }
                  onPointerUp={() => onUpdateSticker(selectedSticker.id, {}, true)}
                    onPointerCancel={() => onUpdateSticker(selectedSticker.id, {}, true)}
                  className="studio-slider"
                />
              </div>

              {/* Timeline Start / End Timing */}
              <div className="space-y-2 rounded-xl bg-[#0A0F14] border border-[#1B2430] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#CBD5E1]">{t('ពេលចាប់ផ្តើម', 'Start Time')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {formatTime(selectedSticker.startTime)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, Math.round((selectedSticker.endTime - 0.3) * 100))}
                  value={Math.round(selectedSticker.startTime * 100)}
                  onChange={(e) => {
                    const nextStart = clamp(
                      Number(e.target.value) / 100,
                      0,
                      selectedSticker.endTime - 0.3,
                    );
                    onUpdateSticker(selectedSticker.id, { startTime: nextStart }, false);
                  }}
                  onPointerUp={() => onUpdateSticker(selectedSticker.id, {}, true)}
                    onPointerCancel={() => onUpdateSticker(selectedSticker.id, {}, true)}
                  className="studio-slider"
                />

                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#CBD5E1]">{t('ពេលបញ្ចប់', 'End Time')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {formatTime(selectedSticker.endTime)}
                  </span>
                </div>
                <input
                  type="range"
                  min={Math.round((selectedSticker.startTime + 0.3) * 100)}
                  max={Math.round(timelineCap * 100)}
                  value={Math.round(selectedSticker.endTime * 100)}
                  onChange={(e) => {
                    const nextEnd = clamp(
                      Number(e.target.value) / 100,
                      selectedSticker.startTime + 0.3,
                      timelineCap,
                    );
                    onUpdateSticker(selectedSticker.id, { endTime: nextEnd }, false);
                  }}
                  onPointerUp={() => onUpdateSticker(selectedSticker.id, {}, true)}
                    onPointerCancel={() => onUpdateSticker(selectedSticker.id, {}, true)}
                  className="studio-slider"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
