import React, { useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BookmarkPlus,
  Check,
  Copy,
  Film,
  Layers,
  Palette,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Type as TypeIcon,
  Upload,
  X,
} from 'lucide-react';
import {
  CustomFontAsset,
  CustomTextPreset,
  TextOverlay,
} from '../types/editor';
import { useLocale } from '../utils/i18n';
import {
  BUILTIN_KHMER_FONTS,
  KHMER_FONT_CATEGORIES,
  KhmerFontCategory,
} from '../utils/khmerFonts';
import {
  KHMER_TEXT_TEMPLATES,
  loadSavedCustomPresets,
  saveCustomPresetList,
  TEMPLATE_CATEGORIES,
  TemplateCategory,
} from '../utils/khmerTemplates';
import {
  buildKhmerTextDomStyle,
  KHMER_STYLE_PACKS,
  TEXT_ANIMATION_OPTIONS,
} from '../utils/khmerTypography';
import { clamp, formatTime } from '../utils/time';
import { createId } from '../utils/video';

type StudioTab = 'templates' | 'styles' | 'fonts' | 'edit' | 'animate';

interface TextEditorProps {
  texts: TextOverlay[];
  selectedText: TextOverlay | null;
  customFonts: CustomFontAsset[];
  totalDuration: number;
  onSelectText: (id: string) => void;
  onSeek: (t: number) => void;
  onAddText: (initialPatch?: Partial<TextOverlay>, sampleText?: string) => void;
  onUpdateText: (id: string, patch: Partial<TextOverlay>, commit: boolean) => void;
  onDuplicateText: (id: string) => void;
  onDeleteText: (id: string) => void;
  onUploadFontFile: (file: File) => Promise<CustomFontAsset | null>;
  onDeleteCustomFont: (id: string) => void;
  onNotify: (msg: string, type?: 'info' | 'error') => void;
  onClose: () => void;
}

const SOLID_COLORS = [
  '#FFFFFF',
  '#FACC15',
  '#2DD4BF',
  '#FB7185',
  '#38BDF8',
  '#F97316',
  '#A855F7',
  '#000000',
];

export const TextEditor: React.FC<TextEditorProps> = ({
  texts,
  selectedText,
  customFonts,
  totalDuration,
  onSelectText,
  onSeek,
  onAddText,
  onUpdateText,
  onDuplicateText,
  onDeleteText,
  onUploadFontFile,
  onDeleteCustomFont,
  onNotify,
  onClose,
}) => {
  const { t } = useLocale();
  const [studioTab, setStudioTab] = useState<StudioTab>('templates');
  const [templateCat, setTemplateCat] = useState<TemplateCategory | 'saved'>('youtube');
  const [fontCat, setFontCat] = useState<KhmerFontCategory>('all');
  const [fontSearch, setFontSearch] = useState('');
  const [savedPresets, setSavedPresets] = useState<CustomTextPreset[]>(() =>
    loadSavedCustomPresets(),
  );
  const [pendingStyleDraft, setPendingStyleDraft] = useState<{
    patch: Partial<TextOverlay>;
    sampleText: string;
  } | null>(null);

  const fontInputRef = useRef<HTMLInputElement | null>(null);

  const previewOverlay = useMemo<TextOverlay>(() => {
    const base: TextOverlay = selectedText || {
      id: 'preview-draft',
      text: pendingStyleDraft?.sampleText || 'ស្ទូឌីយោអក្សរខ្មែរ MiniCut',
      x: 0.5,
      y: 0.5,
      scale: 1,
      rotation: 0,
      fontFamily: '"Noto Sans Khmer", sans-serif',
      fontSize: 44,
      fontWeight: 700,
      color: '#FFFFFF',
      strokeColor: '#000000',
      strokeWidth: 2,
      shadowEnabled: true,
      bgEnabled: false,
      bgColor: 'rgba(10,13,17,0.75)',
      align: 'center',
      animation: 'none',
      startTime: 0,
      endTime: 3,
    };
    return !selectedText && pendingStyleDraft
      ? { ...base, ...pendingStyleDraft.patch, text: pendingStyleDraft.sampleText }
      : base;
  }, [pendingStyleDraft, selectedText]);

  const specimenStyles = useMemo(
    () => buildKhmerTextDomStyle(previewOverlay, 0.42),
    [previewOverlay],
  );

  const applyPatchOrDraft = (
    patch: Partial<TextOverlay>,
    sampleText?: string,
  ) => {
    if (selectedText) {
      onUpdateText(selectedText.id, patch, true);
    } else {
      setPendingStyleDraft((cur) => ({
        patch: { ...(cur?.patch || {}), ...patch },
        sampleText: sampleText || cur?.sampleText || 'ស្ទូឌីយោអក្សរខ្មែរ',
      }));
    }
  };

  const handlePlaceOnVideo = () => {
    if (selectedText) {
      onSeek(selectedText.startTime + 0.02);
      onNotify(
        t('បានដាក់ និងបង្ហាញអក្សរលើផ្ទាំងវីដេអូ!', 'Text placed & focused on video!'),
        'info',
      );
      return;
    }
    onAddText(
      pendingStyleDraft?.patch,
      pendingStyleDraft?.sampleText || 'សួស្តីកម្ពុជា · MiniCut',
    );
    setPendingStyleDraft(null);
    onNotify(t('បានដាក់អក្សរខ្មែរលើវីដេអូ!', 'Added Khmer text onto video!'), 'info');
  };

  const handleSavePreset = () => {
    const source = previewOverlay;
    const styleToSave: Partial<TextOverlay> = {
      fontFamily: source.fontFamily,
      fontSize: source.fontSize,
      fontWeight: source.fontWeight,
      color: source.color,
      gradientEnabled: source.gradientEnabled,
      gradientFrom: source.gradientFrom,
      gradientTo: source.gradientTo,
      gradientAngle: source.gradientAngle,
      strokeColor: source.strokeColor,
      strokeWidth: source.strokeWidth,
      shadowEnabled: source.shadowEnabled,
      shadowColor: source.shadowColor,
      shadowBlur: source.shadowBlur,
      glowEnabled: source.glowEnabled,
      glowColor: source.glowColor,
      glowBlur: source.glowBlur,
      depth3d: source.depth3d,
      depth3dColor: source.depth3dColor,
      opacity: source.opacity,
      letterSpacing: source.letterSpacing,
      lineHeight: source.lineHeight,
      bgEnabled: source.bgEnabled,
      bgColor: source.bgColor,
      align: source.align,
      animation: source.animation,
      animationDuration: source.animationDuration,
      karaokeColor: source.karaokeColor,
    };
    const nextPreset: CustomTextPreset = {
      id: createId('preset'),
      name: source.text.slice(0, 18) || t('ម៉ូដផ្ទាល់ខ្លួន', 'Custom Style'),
      sampleText: source.text || 'ម៉ូដអក្សរខ្មែរ',
      style: styleToSave,
      createdAt: Date.now(),
    };
    const next = [nextPreset, ...savedPresets].slice(0, 30);
    setSavedPresets(next);
    saveCustomPresetList(next);
    setTemplateCat('saved');
    setStudioTab('templates');
    onNotify(t('បានរក្សាទុកម៉ូដអក្សររួចរាល់!', 'Saved text style preset!'), 'info');
  };

  const allFontEntries = useMemo(() => {
    const customMapped = customFonts.map((cf) => ({
      id: cf.id,
      nameKm: cf.name,
      nameEn: cf.name,
      family: `"${cf.family}", "Noto Sans Khmer", sans-serif`,
      category: 'custom' as const,
      license: 'Custom',
      defaultWeight: 700,
      isCustom: true,
    }));
    const builtinMapped = BUILTIN_KHMER_FONTS.map((f) => ({
      ...f,
      isCustom: false,
    }));
    const combined = [...customMapped, ...builtinMapped];
    const q = fontSearch.trim().toLowerCase();
    return combined.filter((f) => {
      if (fontCat !== 'all' && f.category !== fontCat) return false;
      if (!q) return true;
      return (
        f.nameKm.toLowerCase().includes(q) ||
        f.nameEn.toLowerCase().includes(q) ||
        f.family.toLowerCase().includes(q)
      );
    });
  }, [customFonts, fontCat, fontSearch]);

  const filteredTemplates = useMemo(
    () =>
      templateCat === 'saved'
        ? []
        : KHMER_TEXT_TEMPLATES.filter((tpl) => tpl.category === templateCat),
    [templateCat],
  );

  return (
    <div className="space-y-3">
      {/* Studio Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-[#5EEAD4] truncate">
            {t('ស្ទូឌីយោអក្សរខ្មែរ', 'Khmer Text Studio')}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('បិទ', 'Close')}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#94A3B8] hover:text-white lg:hidden cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Action Bar (Section 7 required buttons) */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => onAddText()}
          className="min-h-[36px] px-2 rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t('បន្ថែមអក្សរ', 'Add Text')}</span>
        </button>
        <button
          type="button"
          onClick={handlePlaceOnVideo}
          className="min-h-[36px] px-2 rounded-xl bg-[#13292D] hover:bg-[#19383E] border border-[#14B8A6]/45 text-[#5EEAD4] text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
        >
          <Film className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t('ដាក់លើវីដេអូ', 'Place on Video')}</span>
        </button>
        <button
          type="button"
          onClick={handleSavePreset}
          className="min-h-[36px] px-2 rounded-xl bg-[#131B24] hover:bg-[#1B2734] border border-[#243242] text-[#E2E8F0] text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
        >
          <BookmarkPlus className="w-3.5 h-3.5 shrink-0 text-[#FACC15]" />
          <span className="truncate">{t('រក្សាទុកម៉ូដអក្សរ', 'Save Style')}</span>
        </button>
      </div>

      {/* Multi-Layer Pill Strip */}
      {texts.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {texts.map((layer, idx) => {
            const active = selectedText?.id === layer.id;
            return (
              <button
                key={layer.id}
                type="button"
                onClick={() => {
                  onSelectText(layer.id);
                  onSeek(layer.startTime + 0.02);
                }}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1 shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#14B8A6] text-[#042F2E] font-bold'
                    : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1B2633]'
                }`}
              >
                <span>T{idx + 1}</span>
                <span className="max-w-[76px] truncate">{layer.text}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Live Preview Specimen Box */}
      <div className="rounded-xl bg-[#090D12] border border-[#1E2A38] px-3 py-2.5 flex items-center justify-center min-h-[58px] overflow-hidden">
        <div
          style={specimenStyles.wrapperStyle}
          className="px-2.5 py-1 rounded-md max-w-full text-center"
        >
          <span
            style={specimenStyles.fillStyle}
            className="block whitespace-pre-wrap break-words"
          >
            {previewOverlay.text || 'សួស្តីកម្ពុជា'}
          </span>
        </div>
      </div>

      {/* Studio Navigation Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
        {(
          [
            { id: 'templates' as const, label: t('គំរូ 50+', '50+ Presets'), icon: <Layers className="w-3 h-3" /> },
            { id: 'styles' as const, label: t('រចនាប័ទ្ម', 'Styles'), icon: <Sparkles className="w-3 h-3" /> },
            { id: 'fonts' as const, label: t('ពុម្ពអក្សរ', 'Fonts'), icon: <TypeIcon className="w-3 h-3" /> },
            { id: 'edit' as const, label: t('កែសម្រួល', 'Edit'), icon: <Palette className="w-3 h-3" /> },
            { id: 'animate' as const, label: t('ចលនា', 'Animate'), icon: <Film className="w-3 h-3" /> },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStudioTab(tab.id)}
            className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
              studioTab === tab.id
                ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6] font-semibold'
                : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1C2733]'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: 50+ TEMPLATES BY CATEGORY */}
      {studioTab === 'templates' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setTemplateCat('saved')}
              className={`h-7 px-2.5 rounded-lg text-[10px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                templateCat === 'saved'
                  ? 'bg-[#FACC15] text-[#0F172A]'
                  : 'bg-[#131B24] text-[#CBD5E1]'
              }`}
            >
              {t(`ដែលបានរក្សា (${savedPresets.length})`, `Saved (${savedPresets.length})`)}
            </button>
            {TEMPLATE_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setTemplateCat(cat.id)}
                className={`h-7 px-2.5 rounded-lg text-[10px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  templateCat === cat.id
                    ? 'bg-[#14B8A6] text-[#042F2E] font-semibold'
                    : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1C2733]'
                }`}
              >
                {t(cat.km, cat.en)}
              </button>
            ))}
          </div>

          {templateCat === 'saved' ? (
            savedPresets.length === 0 ? (
              <p className="text-xs text-[#94A3B8] py-3 text-center">
                {t(
                  'មិនទាន់មានម៉ូដអក្សររក្សាទុកទេ — ចុច «រក្សាទុកម៉ូដអក្សរ» ដើម្បីរក្សាទុកម៉ូដផ្ទាល់ខ្លួន!',
                  'No saved presets yet — click Save Style above!',
                )}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-1.5 max-h-60 overflow-y-auto pr-0.5">
                {savedPresets.map((sp) => (
                  <div
                    key={sp.id}
                    className="rounded-xl bg-[#111821] border border-[#1E2B38] p-2 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedText) {
                          onUpdateText(selectedText.id, sp.style, true);
                        } else {
                          onAddText(sp.style, sp.sampleText);
                        }
                      }}
                      className="flex-1 text-left cursor-pointer"
                    >
                      <div className="text-[11px] font-semibold text-white truncate">
                        {sp.name}
                      </div>
                      <div className="text-[10px] text-[#94A3B8] truncate">
                        {sp.sampleText}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = savedPresets.filter((x) => x.id !== sp.id);
                        setSavedPresets(next);
                        saveCustomPresetList(next);
                      }}
                      className="p-1.5 rounded-lg text-rose-300 hover:bg-rose-950/60 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 gap-1.5 max-h-64 overflow-y-auto pr-0.5">
              {filteredTemplates.map((tpl) => {
                const mockOverlay: TextOverlay = {
                  ...previewOverlay,
                  ...tpl.patch,
                  text: tpl.sampleText,
                  fontSize: 32,
                };
                const cardStyle = buildKhmerTextDomStyle(mockOverlay, 0.45);
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      if (selectedText) {
                        onUpdateText(selectedText.id, tpl.patch, true);
                      } else {
                        onAddText(tpl.patch, tpl.sampleText);
                      }
                    }}
                    className="rounded-xl bg-[#0D131A] hover:bg-[#141E29] border border-[#1E2B38] hover:border-[#14B8A6]/60 p-2.5 text-left space-y-1.5 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center justify-between text-[10px] text-[#94A3B8]">
                      <span>{t(tpl.nameKm, tpl.nameEn)}</span>
                      <span className="font-mono-tabular text-[#5EEAD4]">
                        {tpl.patch.animation && tpl.patch.animation !== 'none'
                          ? tpl.patch.animation
                          : ''}
                      </span>
                    </div>
                    <div
                      style={cardStyle.wrapperStyle}
                      className="inline-block px-2 py-0.5 rounded max-w-full"
                    >
                      <span style={cardStyle.fillStyle} className="block truncate">
                        {tpl.sampleText}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: 12 STYLE PACKS */}
      {studioTab === 'styles' && (
        <div className="grid grid-cols-2 gap-1.5 max-h-64 overflow-y-auto pr-0.5">
          {KHMER_STYLE_PACKS.map((pack) => {
            const mockOverlay: TextOverlay = {
              ...previewOverlay,
              ...pack.patch,
              text: pack.previewSample,
              fontSize: 32,
            };
            const st = buildKhmerTextDomStyle(mockOverlay, 0.44);
            const active = selectedText?.styleTag === pack.id;
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => {
                  const patch = { ...pack.patch, styleTag: pack.id };
                  if (selectedText) {
                    onUpdateText(selectedText.id, patch, true);
                  } else {
                    onAddText(patch, pack.previewSample);
                  }
                }}
                className={`rounded-xl bg-[#0D131A] hover:bg-[#151F2B] border p-2 text-left space-y-1 cursor-pointer transition-colors ${
                  active
                    ? 'border-[#14B8A6] ring-1 ring-[#14B8A6]'
                    : 'border-[#1E2B38]'
                }`}
              >
                <div className="text-[10px] text-[#94A3B8] truncate">
                  {t(pack.nameKm, pack.nameEn)}
                </div>
                <div
                  style={st.wrapperStyle}
                  className="inline-block px-1.5 py-0.5 rounded max-w-full"
                >
                  <span style={st.fillStyle} className="block truncate">
                    {pack.previewSample}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* TAB 3: KHMER FONT LIBRARY + TTF/OTF UPLOADER */}
      {studioTab === 'fonts' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={fontSearch}
                onChange={(e) => setFontSearch(e.target.value)}
                placeholder={t('ស្វែងរកពុម្ពអក្សរខ្មែរ...', 'Search Khmer fonts...')}
                className="w-full h-8 rounded-xl bg-[#121922] border border-[#223040] focus:border-[#14B8A6] focus:outline-none pl-8 pr-2.5 text-xs text-white placeholder-[#64748B]"
              />
            </div>

            <input
              ref={fontInputRef}
              type="file"
              accept=".ttf,.otf,.woff,.woff2"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                const uploaded = await onUploadFontFile(f);
                if (uploaded) {
                  applyPatchOrDraft({
                    fontFamily: `"${uploaded.family}", "Noto Sans Khmer", sans-serif`,
                  });
                  setFontCat('custom');
                }
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fontInputRef.current?.click()}
              className="h-8 px-2.5 rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>TTF/OTF</span>
            </button>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {KHMER_FONT_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setFontCat(c.id)}
                className={`h-7 px-2.5 rounded-lg text-[10px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  fontCat === c.id
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                    : 'bg-[#131B24] text-[#CBD5E1]'
                }`}
              >
                {t(c.km, c.en)}
              </button>
            ))}
          </div>

          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
            {allFontEntries.map((f) => {
              const selected = previewOverlay.fontFamily === f.family;
              return (
                <div
                  key={f.id}
                  className={`rounded-xl bg-[#111821] border p-2 flex items-center justify-between gap-2 ${
                    selected
                      ? 'border-[#14B8A6] ring-1 ring-[#14B8A6]/60'
                      : 'border-[#1E2B38]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      applyPatchOrDraft({
                        fontFamily: f.family,
                        fontWeight: f.defaultWeight,
                      })
                    }
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-white truncate">
                        {t(f.nameKm, f.nameEn)}
                      </span>
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#18222F] text-[#94A3B8]">
                        {f.license}
                      </span>
                    </div>
                    <div
                      style={{ fontFamily: f.family }}
                      className="text-sm text-[#5EEAD4] truncate pt-0.5"
                    >
                      សួស្តីកម្ពុជា · ខ្មែរអមតៈ
                    </div>
                  </button>
                  {selected && <Check className="w-4 h-4 text-[#14B8A6] shrink-0" />}
                  {f.isCustom && (
                    <button
                      type="button"
                      aria-label={t('លុបពុម្ពអក្សរ', 'Delete font')}
                      onClick={() => onDeleteCustomFont(f.id)}
                      className="p-1.5 rounded-lg text-rose-300 hover:bg-rose-950/60 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: FULL TYPOGRAPHY EDITOR */}
      {studioTab === 'edit' && (
        !selectedText ? (
          <p className="text-xs text-[#94A3B8] py-2">
            {t(
              'ចុច «បន្ថែមអក្សរ» ឬជ្រើសរើសអក្សរនៅលើផ្ទាំងវីដេអូដើម្បីកែសម្រួលលម្អិត។',
              'Click Add Text or select a text layer to edit properties.',
            )}
          </p>
        ) : (
          <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#94A3B8]">{t('ខ្លឹមសារអក្សរ', 'Text Content')}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onDuplicateText(selectedText.id)}
                  aria-label={t('ចម្លង', 'Duplicate')}
                  className="p-1.5 rounded-lg bg-[#131B24] text-[#CBD5E1] hover:bg-[#1C2733] cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteText(selectedText.id)}
                  aria-label={t('លុប', 'Delete')}
                  className="p-1.5 rounded-lg bg-rose-950/50 text-rose-300 hover:bg-rose-900/60 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <textarea
              rows={2}
              value={selectedText.text}
              onChange={(e) =>
                onUpdateText(selectedText.id, { text: e.target.value }, true)
              }
              className="w-full rounded-xl bg-[#121922] border border-[#223040] focus:border-[#14B8A6] focus:outline-none px-3 py-2 text-xs text-white"
            />

            {/* Size & Thickness */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#CBD5E1]">{t('ទំហំ', 'Size')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {selectedText.fontSize}px
                  </span>
                </div>
                <input
                  type="range"
                  min={18}
                  max={110}
                  value={selectedText.fontSize}
                  onChange={(e) =>
                    onUpdateText(
                      selectedText.id,
                      { fontSize: Number(e.target.value) },
                      false,
                    )
                  }
                  onPointerUp={() => onUpdateText(selectedText.id, {}, true)}
                  onPointerCancel={() => onUpdateText(selectedText.id, {}, true)}
                  className="studio-slider"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#CBD5E1]">{t('កម្រាស់', 'Weight')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {selectedText.fontWeight ?? 700}
                  </span>
                </div>
                <input
                  type="range"
                  min={400}
                  max={900}
                  step={100}
                  value={selectedText.fontWeight ?? 700}
                  onChange={(e) =>
                    onUpdateText(
                      selectedText.id,
                      { fontWeight: Number(e.target.value) },
                      false,
                    )
                  }
                  onPointerUp={() => onUpdateText(selectedText.id, {}, true)}
                  onPointerCancel={() => onUpdateText(selectedText.id, {}, true)}
                  className="studio-slider"
                />
              </div>
            </div>

            {/* Color & Gradient */}
            <div className="space-y-2 rounded-xl bg-[#111821] border border-[#1E2B38] p-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#CBD5E1]">{t('ពណ៌អក្សរ', 'Fill Color')}</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateText(
                      selectedText.id,
                      {
                        gradientEnabled: !selectedText.gradientEnabled,
                        gradientFrom: selectedText.gradientFrom || selectedText.color,
                        gradientTo: selectedText.gradientTo || '#F59E0B',
                        gradientAngle: selectedText.gradientAngle ?? 180,
                      },
                      true,
                    )
                  }
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                    selectedText.gradientEnabled
                      ? 'bg-[#14B8A6] text-[#042F2E]'
                      : 'bg-[#18222F] text-[#94A3B8]'
                  }`}
                >
                  {t('ពណ៌ជម្រាល', 'Gradient')}
                </button>
              </div>

              {!selectedText.gradientEnabled ? (
                <div className="flex items-center flex-wrap gap-1.5">
                  {SOLID_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={c}
                      onClick={() =>
                        onUpdateText(selectedText.id, { color: c }, true)
                      }
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                        selectedText.color === c
                          ? 'border-[#14B8A6] scale-110'
                          : 'border-[#2E3C4D]'
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    value={selectedText.color}
                    onChange={(e) =>
                      onUpdateText(selectedText.id, { color: e.target.value }, true)
                    }
                    className="w-6 h-6 rounded bg-transparent border border-[#2E3C4D] cursor-pointer"
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <label className="flex items-center gap-1.5 text-[#CBD5E1]">
                      <span>{t('ពណ៌ទី១', 'Start')}</span>
                      <input
                        type="color"
                        value={selectedText.gradientFrom || selectedText.color}
                        onChange={(e) =>
                          onUpdateText(
                            selectedText.id,
                            { gradientFrom: e.target.value },
                            true,
                          )
                        }
                        className="w-6 h-6 rounded bg-transparent border border-[#2E3C4D] cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 text-[#CBD5E1]">
                      <span>{t('ពណ៌ទី២', 'End')}</span>
                      <input
                        type="color"
                        value={selectedText.gradientTo || '#F59E0B'}
                        onChange={(e) =>
                          onUpdateText(
                            selectedText.id,
                            { gradientTo: e.target.value },
                            true,
                          )
                        }
                        className="w-6 h-6 rounded bg-transparent border border-[#2E3C4D] cursor-pointer"
                      />
                    </label>
                    <span className="font-mono-tabular text-[#5EEAD4]">
                      {selectedText.gradientAngle ?? 180}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={15}
                    value={selectedText.gradientAngle ?? 180}
                    onChange={(e) =>
                      onUpdateText(
                        selectedText.id,
                        { gradientAngle: Number(e.target.value) },
                        false,
                      )
                    }
                    onPointerUp={() => onUpdateText(selectedText.id, {}, true)}
                  onPointerCancel={() => onUpdateText(selectedText.id, {}, true)}
                    className="studio-slider"
                  />
                </div>
              )}
            </div>

            {/* Outline Stroke & Shadow */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[#CBD5E1]">{t('ស៊ុម', 'Stroke')}</span>
                  <div className="flex items-center gap-1">
                    <input
                      type="color"
                      value={selectedText.strokeColor}
                      onChange={(e) =>
                        onUpdateText(
                          selectedText.id,
                          { strokeColor: e.target.value },
                          true,
                        )
                      }
                      className="w-4 h-4 rounded bg-transparent border border-[#2E3C4D] cursor-pointer"
                    />
                    <span className="font-mono-tabular text-[#5EEAD4]">
                      {selectedText.strokeWidth}
                    </span>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={0.5}
                  value={selectedText.strokeWidth}
                  onChange={(e) =>
                    onUpdateText(
                      selectedText.id,
                      { strokeWidth: Number(e.target.value) },
                      false,
                    )
                  }
                  onPointerUp={() => onUpdateText(selectedText.id, {}, true)}
                  onPointerCancel={() => onUpdateText(selectedText.id, {}, true)}
                  className="studio-slider"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[#CBD5E1]">{t('ជម្រៅ 3D', '3D Depth')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {selectedText.depth3d ?? 0}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  value={selectedText.depth3d ?? 0}
                  onChange={(e) =>
                    onUpdateText(
                      selectedText.id,
                      { depth3d: Number(e.target.value) },
                      false,
                    )
                  }
                  onPointerUp={() => onUpdateText(selectedText.id, {}, true)}
                  onPointerCancel={() => onUpdateText(selectedText.id, {}, true)}
                  className="studio-slider"
                />
              </div>
            </div>

            {/* Glow & Shadow toggles */}
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() =>
                  onUpdateText(
                    selectedText.id,
                    { shadowEnabled: !selectedText.shadowEnabled },
                    true,
                  )
                }
                className={`min-h-[32px] rounded-lg cursor-pointer ${
                  selectedText.shadowEnabled
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                    : 'bg-[#131B24] text-[#CBD5E1]'
                }`}
              >
                {t('ស្រមោលអក្សរ', 'Drop Shadow')}
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateText(
                      selectedText.id,
                      {
                        glowEnabled: !selectedText.glowEnabled,
                        glowColor: selectedText.glowColor || '#14B8A6',
                        glowBlur: selectedText.glowBlur ?? 18,
                      },
                      true,
                    )
                  }
                  className={`flex-1 min-h-[32px] rounded-lg cursor-pointer ${
                    selectedText.glowEnabled
                      ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                      : 'bg-[#131B24] text-[#CBD5E1]'
                  }`}
                >
                  {t('ពន្លឺជុំវិញ', 'Glow / Neon')}
                </button>
                {selectedText.glowEnabled && (
                  <input
                    type="color"
                    value={selectedText.glowColor || '#14B8A6'}
                    onChange={(e) =>
                      onUpdateText(
                        selectedText.id,
                        { glowColor: e.target.value },
                        true,
                      )
                    }
                    className="w-7 h-7 rounded bg-transparent border border-[#2E3C4D] cursor-pointer shrink-0"
                  />
                )}
              </div>
            </div>

            {/* Opacity & Rotation */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#CBD5E1]">{t('តម្លាភាព', 'Opacity')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {Math.round((selectedText.opacity ?? 1) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={100}
                  value={Math.round((selectedText.opacity ?? 1) * 100)}
                  onChange={(e) =>
                    onUpdateText(
                      selectedText.id,
                      { opacity: Number(e.target.value) / 100 },
                      false,
                    )
                  }
                  onPointerUp={() => onUpdateText(selectedText.id, {}, true)}
                  onPointerCancel={() => onUpdateText(selectedText.id, {}, true)}
                  className="studio-slider"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#CBD5E1]">{t('បង្វិល', 'Rotate')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {Math.round(selectedText.rotation)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  value={Math.round(selectedText.rotation)}
                  onChange={(e) =>
                    onUpdateText(
                      selectedText.id,
                      { rotation: Number(e.target.value) },
                      false,
                    )
                  }
                  onPointerUp={() => onUpdateText(selectedText.id, {}, true)}
                  onPointerCancel={() => onUpdateText(selectedText.id, {}, true)}
                  className="studio-slider"
                />
              </div>
            </div>

            {/* Letter spacing & Line height (safe defaults for Khmer shaping) */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#CBD5E1]">{t('ចន្លោះអក្សរ', 'Spacing')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {selectedText.letterSpacing ?? 0}px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={12}
                  step={0.5}
                  value={selectedText.letterSpacing ?? 0}
                  onChange={(e) =>
                    onUpdateText(
                      selectedText.id,
                      { letterSpacing: Number(e.target.value) },
                      false,
                    )
                  }
                  onPointerUp={() => onUpdateText(selectedText.id, {}, true)}
                  onPointerCancel={() => onUpdateText(selectedText.id, {}, true)}
                  className="studio-slider"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#CBD5E1]">{t('ចន្លោះបន្ទាត់', 'Line Height')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {(selectedText.lineHeight ?? 1.48).toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={1.2}
                  max={2.2}
                  step={0.05}
                  value={selectedText.lineHeight ?? 1.48}
                  onChange={(e) =>
                    onUpdateText(
                      selectedText.id,
                      { lineHeight: Number(e.target.value) },
                      false,
                    )
                  }
                  onPointerUp={() => onUpdateText(selectedText.id, {}, true)}
                  onPointerCancel={() => onUpdateText(selectedText.id, {}, true)}
                  className="studio-slider"
                />
              </div>
            </div>

            {/* Position X & Y */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#CBD5E1]">{t('ទីតាំងផ្ដេក X', 'Pos X')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {Math.round(selectedText.x * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={95}
                  value={Math.round(selectedText.x * 100)}
                  onChange={(e) =>
                    onUpdateText(
                      selectedText.id,
                      { x: Number(e.target.value) / 100 },
                      false,
                    )
                  }
                  onPointerUp={() => onUpdateText(selectedText.id, {}, true)}
                  onPointerCancel={() => onUpdateText(selectedText.id, {}, true)}
                  className="studio-slider"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#CBD5E1]">{t('ទីតាំងបញ្ឈរ Y', 'Pos Y')}</span>
                  <span className="font-mono-tabular text-[#5EEAD4]">
                    {Math.round(selectedText.y * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={94}
                  value={Math.round(selectedText.y * 100)}
                  onChange={(e) =>
                    onUpdateText(
                      selectedText.id,
                      { y: Number(e.target.value) / 100 },
                      false,
                    )
                  }
                  onPointerUp={() => onUpdateText(selectedText.id, {}, true)}
                  onPointerCancel={() => onUpdateText(selectedText.id, {}, true)}
                  className="studio-slider"
                />
              </div>
            </div>

            {/* Alignment & Background */}
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'left' as const, icon: <AlignLeft className="w-3.5 h-3.5" /> },
                  { id: 'center' as const, icon: <AlignCenter className="w-3.5 h-3.5" /> },
                  { id: 'right' as const, icon: <AlignRight className="w-3.5 h-3.5" /> },
                ] as const
              ).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() =>
                    onUpdateText(selectedText.id, { align: a.id }, true)
                  }
                  className={`flex-1 min-h-[32px] rounded-xl flex items-center justify-center cursor-pointer ${
                    selectedText.align === a.id
                      ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                      : 'bg-[#131B24] text-[#CBD5E1]'
                  }`}
                >
                  {a.icon}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  onUpdateText(
                    selectedText.id,
                    { bgEnabled: !selectedText.bgEnabled },
                    true,
                  )
                }
                className={`px-2.5 min-h-[32px] rounded-xl text-[11px] cursor-pointer ${
                  selectedText.bgEnabled
                    ? 'bg-[#143638] text-[#5EEAD4] ring-1 ring-[#14B8A6]'
                    : 'bg-[#131B24] text-[#CBD5E1]'
                }`}
              >
                {t('ផ្ទៃក្រោយ', 'Box Bg')}
              </button>
              {selectedText.bgEnabled && (
                <input
                  type="color"
                  value={selectedText.bgColor.startsWith('#') ? selectedText.bgColor : '#0A0D11'}
                  onChange={(e) =>
                    onUpdateText(
                      selectedText.id,
                      { bgColor: `${e.target.value}CC` },
                      true,
                    )
                  }
                  className="w-7 h-7 rounded bg-transparent border border-[#2E3C4D] cursor-pointer shrink-0"
                />
              )}
            </div>
          </div>
        )
      )}

      {/* TAB 5: TEXT ANIMATIONS + KARAOKE + TIMING */}
      {studioTab === 'animate' && (
        !selectedText ? (
          <p className="text-xs text-[#94A3B8] py-2">
            {t(
              'ចុច «បន្ថែមអក្សរ» ឬជ្រើសរើសអក្សរដើម្បីកំណត់ចលនា និងពេលវេលាបង្ហាញ។',
              'Select or add a text layer to configure animation & timing.',
            )}
          </p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1.5">
              {TEXT_ANIMATION_OPTIONS.map((an) => (
                <button
                  key={an.id}
                  type="button"
                  onClick={() =>
                    onUpdateText(selectedText.id, { animation: an.id }, true)
                  }
                  className={`min-h-[34px] px-1.5 rounded-lg text-[10px] font-medium cursor-pointer ${
                    selectedText.animation === an.id
                      ? 'bg-[#14B8A6] text-[#042F2E] font-bold'
                      : 'bg-[#131B24] text-[#CBD5E1] hover:bg-[#1C2733]'
                  }`}
                >
                  {t(an.km, an.en)}
                </button>
              ))}
            </div>

            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-[#CBD5E1]">{t('រយៈពេលចលនា', 'Animation Speed')}</span>
                <span className="font-mono-tabular text-[#5EEAD4]">
                  {(selectedText.animationDuration ?? 0.45).toFixed(2)}s
                </span>
              </div>
              <input
                type="range"
                min={0.2}
                max={2.2}
                step={0.05}
                value={selectedText.animationDuration ?? 0.45}
                onChange={(e) =>
                  onUpdateText(
                    selectedText.id,
                    { animationDuration: Number(e.target.value) },
                    false,
                  )
                }
                onPointerUp={() => onUpdateText(selectedText.id, {}, true)}
                  onPointerCancel={() => onUpdateText(selectedText.id, {}, true)}
                className="studio-slider"
              />
            </div>

            {selectedText.animation === 'karaoke' && (
              <div className="flex items-center justify-between text-xs rounded-xl bg-[#111821] border border-[#1E2B38] p-2.5">
                <span className="text-[#CBD5E1]">{t('ពណ៌រំលេច Karaoke', 'Karaoke Color')}</span>
                <input
                  type="color"
                  value={selectedText.karaokeColor || '#FACC15'}
                  onChange={(e) =>
                    onUpdateText(
                      selectedText.id,
                      { karaokeColor: e.target.value },
                      true,
                    )
                  }
                  className="w-7 h-6 rounded bg-transparent border border-[#2E3C4D] cursor-pointer"
                />
              </div>
            )}

            {/* Start / End Time */}
            <div className="rounded-xl bg-[#111821] border border-[#1E2B38] p-2.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#94A3B8]">{t('ពេលចាប់ផ្តើម — បញ្ចប់', 'Display Time')}</span>
                <span className="font-mono-tabular text-[11px] text-[#5EEAD4]">
                  {formatTime(selectedText.startTime)} → {formatTime(selectedText.endTime)}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateText(
                      selectedText.id,
                      {
                        startTime: clamp(
                          Number((selectedText.startTime - 0.2).toFixed(2)),
                          0,
                          selectedText.endTime - 0.3,
                        ),
                      },
                      true,
                    )
                  }
                  className="h-7 rounded bg-[#18222F] text-[10px] font-mono-tabular text-[#CBD5E1] cursor-pointer"
                >
                  S -0.2s
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateText(
                      selectedText.id,
                      {
                        startTime: clamp(
                          Number((selectedText.startTime + 0.2).toFixed(2)),
                          0,
                          selectedText.endTime - 0.3,
                        ),
                      },
                      true,
                    )
                  }
                  className="h-7 rounded bg-[#18222F] text-[10px] font-mono-tabular text-[#CBD5E1] cursor-pointer"
                >
                  S +0.2s
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateText(
                      selectedText.id,
                      {
                        endTime: Math.max(
                          selectedText.startTime + 0.3,
                          Number((selectedText.endTime - 0.2).toFixed(2)),
                        ),
                      },
                      true,
                    )
                  }
                  className="h-7 rounded bg-[#18222F] text-[10px] font-mono-tabular text-[#CBD5E1] cursor-pointer"
                >
                  E -0.2s
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateText(
                      selectedText.id,
                      {
                        endTime: Math.min(
                          Math.max(selectedText.endTime + 1, totalDuration || 60),
                          Number((selectedText.endTime + 0.2).toFixed(2)),
                        ),
                      },
                      true,
                    )
                  }
                  className="h-7 rounded bg-[#18222F] text-[10px] font-mono-tabular text-[#CBD5E1] cursor-pointer"
                >
                  E +0.2s
                </button>
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
};
