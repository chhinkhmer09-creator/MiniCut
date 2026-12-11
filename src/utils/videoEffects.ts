import {
  BlendMode,
  ClipPlacement,
  VideoEffectCategoryId,
  VideoEffectItem,
} from '../types/editor';
import { clamp } from './time';

export interface VideoEffectCategoryMeta {
  id: VideoEffectCategoryId;
  nameKm: string;
  nameEn: string;
  accent: string;
}

export const VIDEO_EFFECT_CATEGORIES: VideoEffectCategoryMeta[] = [
  { id: 'light', nameKm: 'ពន្លឺ និងពណ៌', nameEn: 'Light Effects', accent: '#38BDF8' },
  { id: 'cinematic', nameKm: 'ភាពយន្ត', nameEn: 'Cinematic', accent: '#F59E0B' },
  { id: 'motion', nameKm: 'ចលនា', nameEn: 'Motion', accent: '#10B981' },
  { id: 'transition', nameKm: 'ផ្លាស់ប្តូរឈុត', nameEn: 'Transition', accent: '#A78BFA' },
  { id: 'futuristic', nameKm: 'បច្ចេកវិទ្យា', nameEn: 'Futuristic', accent: '#22D3EE' },
  { id: 'nature', nameKm: 'ធម្មជាតិ', nameEn: 'Nature', accent: '#34D399' },
  { id: 'romantic', nameKm: 'ស្នេហា', nameEn: 'Romantic', accent: '#FB7185' },
  { id: 'social', nameKm: 'សង្គម / TikTok', nameEn: 'Social Media', accent: '#FBBF24' },
  { id: 'camera', nameKm: 'កាមេរ៉ា', nameEn: 'Camera', accent: '#60A5FA' },
  { id: 'special', nameKm: 'បែបផែនពិសេស', nameEn: 'Special FX', accent: '#F97316' },
];

export type EffectRenderKind =
  | 'filter'
  | 'transform'
  | 'speed'
  | 'transition'
  | 'optical'
  | 'particle'
  | 'hud'
  | 'atmospheric';

export interface VideoEffectPreset {
  id: string;
  categoryId: VideoEffectCategoryId;
  nameKm: string;
  nameEn: string;
  kind: EffectRenderKind;
  usesOpticalResample?: boolean;
  defaultColorTint: string;
  defaultIntensity: number; // 0..100
  defaultOpacity: number; // 0.05..1
  defaultSpeed: number; // 0.2..3
  defaultBlendMode: BlendMode;
  previewBadge: string;
}

export interface CustomSavedVideoEffect {
  id: string;
  name: string;
  presetId: string;
  categoryId: VideoEffectCategoryId;
  intensity: number;
  opacity: number;
  brightness: number;
  colorTint: string;
  hueShift: number;
  scale: number;
  x: number;
  y: number;
  speed: number;
  blendMode: BlendMode;
  createdAt: number;
}

const OPTICAL_PRESET_IDS = new Set<string>([
  'rgb-split',
  'digital-glitch',
  'pixel-distortion',
  'portrait-blur',
  'background-blur',
  'fish-eye',
  'tilt-shift',
  'mirror-effect',
  'split-screen',
  'kaleidoscope',
  'shattered-glass',
  'water-ripples',
  'cartoon-look',
  'comic-style',
  'tr-glitch',
  'tr-split',
]);

function defPreset(
  id: string,
  categoryId: VideoEffectCategoryId,
  nameKm: string,
  nameEn: string,
  kind: EffectRenderKind,
  defaultColorTint: string,
  previewBadge: string,
  opts?: {
    intensity?: number;
    opacity?: number;
    speed?: number;
    blendMode?: BlendMode;
  },
): VideoEffectPreset {
  return {
    id,
    categoryId,
    nameKm,
    nameEn,
    kind,
    usesOpticalResample: OPTICAL_PRESET_IDS.has(id),
    defaultColorTint,
    defaultIntensity: opts?.intensity ?? 78,
    defaultOpacity: opts?.opacity ?? 0.9,
    defaultSpeed: opts?.speed ?? 1,
    defaultBlendMode: opts?.blendMode ?? 'normal',
    previewBadge,
  };
}

export const VIDEO_EFFECTS_CATALOG: VideoEffectPreset[] = [
  // 1. Light Effects (10)
  defPreset('neon-light', 'light', 'ពន្លឺ Neon', 'Neon Light', 'atmospheric', '#00F5D4', 'NEON', { blendMode: 'screen' }),
  defPreset('glow-soft', 'light', 'ពន្លឺ Glow', 'Soft Glow', 'atmospheric', '#FFF1C9', 'GLOW', { blendMode: 'screen', opacity: 0.78 }),
  defPreset('lens-flare', 'light', 'ពន្លឺ Lens Flare', 'Lens Flare', 'atmospheric', '#FDE68A', 'FLARE', { blendMode: 'screen' }),
  defPreset('sun-rays', 'light', 'ពន្លឺព្រះអាទិត្យ', 'Sun Rays', 'atmospheric', '#FDBA74', 'RAYS', { blendMode: 'screen', opacity: 0.85 }),
  defPreset('bright-shine', 'light', 'ពន្លឺភ្លឺចាំង', 'Bright Shine', 'particle', '#FFFFFF', 'SHINE', { blendMode: 'screen' }),
  defPreset('golden-light', 'light', 'ពន្លឺមាស', 'Golden Light', 'atmospheric', '#FBBF24', 'GOLD', { blendMode: 'screen' }),
  defPreset('rainbow-prism', 'light', 'ពន្លឺពណ៌ឥន្ទធនូ', 'Rainbow Prism', 'atmospheric', '#EC4899', 'PRISM', { blendMode: 'screen', opacity: 0.76 }),
  defPreset('character-aura', 'light', 'ពន្លឺព័ទ្ធជុំវិញតួអង្គ', 'Character Aura', 'atmospheric', '#38BDF8', 'AURA', { blendMode: 'screen' }),
  defPreset('strobe-flash', 'light', 'ពន្លឺភ្លឹបភ្លែត', 'Strobe Flash', 'atmospheric', '#F8FAFC', 'FLASH', { speed: 1.5 }),
  defPreset('cinema-light', 'light', 'ពន្លឺភាពយន្ត', 'Cinema Light', 'atmospheric', '#60A5FA', 'CINE', { blendMode: 'screen', opacity: 0.82 }),

  // 2. Cinematic Effects (10)
  defPreset('cinematic-film', 'cinematic', 'Cinematic Film Look', 'Cinematic Film Look', 'filter', '#F59E0B', 'FILM'),
  defPreset('hollywood-color', 'cinematic', 'Hollywood Color', 'Hollywood Color', 'filter', '#38BDF8', 'HOLLY'),
  defPreset('teal-orange', 'cinematic', 'Teal & Orange', 'Teal and Orange', 'filter', '#14B8A6', 'T&O'),
  defPreset('dark-cinematic', 'cinematic', 'Dark Cinematic', 'Dark Cinematic', 'filter', '#1E293B', 'DARK'),
  defPreset('warm-film', 'cinematic', 'Warm Film', 'Warm Film', 'filter', '#FB923C', 'WARM'),
  defPreset('vintage-movie', 'cinematic', 'Vintage Movie', 'Vintage Movie', 'atmospheric', '#D97706', 'VINT'),
  defPreset('film-grain', 'cinematic', 'Film Grain', 'Film Grain', 'atmospheric', '#CBD5E1', 'GRAIN', { opacity: 0.68 }),
  defPreset('film-burn', 'cinematic', 'Film Burn', 'Film Burn', 'atmospheric', '#F97316', 'BURN', { blendMode: 'screen' }),
  defPreset('letterbox-cinematic', 'cinematic', 'ស៊ុមខ្មៅភាពយន្ត', 'Letterbox Cinematic', 'hud', '#000000', '2.39:1', { opacity: 1 }),
  defPreset('dramatic-contrast', 'cinematic', 'Dramatic Contrast', 'Dramatic Contrast', 'filter', '#64748B', 'HDR'),

  // 3. Motion Effects (10)
  defPreset('slow-motion', 'motion', 'ចលនាយឺត (0.5x)', 'Slow Motion', 'speed', '#10B981', '0.5x', { speed: 0.5 }),
  defPreset('fast-motion', 'motion', 'ចលនាលឿន (2x)', 'Fast Motion', 'speed', '#34D399', '2.0x', { speed: 2 }),
  defPreset('speed-ramp', 'motion', 'Speed Ramp', 'Speed Ramp', 'speed', '#2DD4BF', 'RAMP'),
  defPreset('zoom-in', 'motion', 'ពង្រីកចូល', 'Zoom In', 'transform', '#38BDF8', 'Z-IN'),
  defPreset('zoom-out', 'motion', 'បង្រួមចេញ', 'Zoom Out', 'transform', '#38BDF8', 'Z-OUT'),
  defPreset('motion-blur', 'motion', 'Motion Blur', 'Motion Blur', 'atmospheric', '#94A3B8', 'BLUR'),
  defPreset('camera-shake', 'motion', 'ញ័រកាមេរ៉ា', 'Camera Shake', 'transform', '#F59E0B', 'SHAKE', { speed: 1.4 }),
  defPreset('smooth-pan', 'motion', 'រុញកាមេរ៉ារលូន', 'Smooth Pan', 'transform', '#34D399', 'PAN'),
  defPreset('dynamic-rotation', 'motion', 'បង្វិលមានថាមពល', 'Dynamic Rotation', 'transform', '#A78BFA', 'ROT'),
  defPreset('freeze-frame', 'motion', 'បង្កកសកម្មភាព', 'Freeze Frame', 'speed', '#BAE6FD', 'FREEZE'),

  // 4. Transition Effects (10)
  defPreset('tr-fade', 'transition', 'Fade Smooth', 'Fade', 'transition', '#000000', 'FADE'),
  defPreset('tr-zoom', 'transition', 'Zoom Transition', 'Zoom Transition', 'transition', '#14B8A6', 'ZOOM'),
  defPreset('tr-spin', 'transition', 'Spin Transition', 'Spin Transition', 'transition', '#A78BFA', 'SPIN'),
  defPreset('tr-flash', 'transition', 'Flash Transition', 'Flash Transition', 'transition', '#FFFFFF', 'FLASH'),
  defPreset('tr-glitch', 'transition', 'Glitch Transition', 'Glitch Transition', 'optical', '#22D3EE', 'GLITCH'),
  defPreset('tr-swipe', 'transition', 'Swipe Transition', 'Swipe Transition', 'transition', '#38BDF8', 'SWIPE'),
  defPreset('tr-blur', 'transition', 'Blur Transition', 'Blur Transition', 'transition', '#CBD5E1', 'BLUR'),
  defPreset('tr-split', 'transition', 'Split Transition', 'Split Transition', 'optical', '#F43F5E', 'SPLIT'),
  defPreset('tr-slide', 'transition', 'Slide Transition', 'Slide Transition', 'transition', '#10B981', 'SLIDE'),
  defPreset('tr-light-leak', 'transition', 'Light Leak Transition', 'Light Leak', 'transition', '#FB923C', 'LEAK'),

  // 5. Futuristic Effects (10)
  defPreset('cyberpunk', 'futuristic', 'Cyberpunk', 'Cyberpunk', 'atmospheric', '#D946EF', 'CYBER'),
  defPreset('hologram', 'futuristic', 'Hologram', 'Hologram', 'hud', '#22D3EE', 'HOLO'),
  defPreset('rgb-split', 'futuristic', 'បំបែកពណ៌ RGB', 'RGB Split', 'optical', '#EF4444', 'RGB'),
  defPreset('digital-glitch', 'futuristic', 'Digital Glitch', 'Digital Glitch', 'optical', '#06B6D4', 'GLITCH'),
  defPreset('neon-grid', 'futuristic', 'ក្រឡា Neon', 'Neon Grid', 'hud', '#A855F7', 'GRID', { blendMode: 'screen' }),
  defPreset('laser-light', 'futuristic', 'ពន្លឺ Laser', 'Laser Light', 'hud', '#EC4899', 'LASER', { blendMode: 'screen' }),
  defPreset('electric-energy', 'futuristic', 'ថាមពលអគ្គិសនី', 'Electric Energy', 'particle', '#38BDF8', 'VOLT', { blendMode: 'screen' }),
  defPreset('digital-scan', 'futuristic', 'ស្កេនឌីជីថល', 'Digital Scan', 'hud', '#10B981', 'SCAN'),
  defPreset('futuristic-hud', 'futuristic', 'អេក្រង់ HUD', 'Futuristic HUD', 'hud', '#22D3EE', 'HUD'),
  defPreset('pixel-distortion', 'futuristic', 'ខូចទ្រង់ទ្រាយភីកសែល', 'Pixel Distortion', 'optical', '#38BDF8', 'PIXEL'),

  // 6. Nature Effects (10)
  defPreset('rain-fall', 'nature', 'ភ្លៀងធ្លាក់', 'Rain', 'particle', '#93C5FD', 'RAIN'),
  defPreset('snow-fall', 'nature', 'ព្រិលធ្លាក់', 'Snow', 'particle', '#FFFFFF', 'SNOW'),
  defPreset('mist-fog', 'nature', 'អ័ព្ទអណ្តែត', 'Mist & Fog', 'atmospheric', '#E2E8F0', 'MIST', { opacity: 0.72 }),
  defPreset('flying-clouds', 'nature', 'ពពករសាត់', 'Flying Clouds', 'atmospheric', '#F1F5F9', 'CLOUD', { opacity: 0.72 }),
  defPreset('blooming-flowers', 'nature', 'ផ្ការីក', 'Blooming Flowers', 'particle', '#F472B6', 'BLOOM'),
  defPreset('falling-leaves', 'nature', 'ស្លឹកឈើជ្រុះ', 'Falling Leaves', 'particle', '#FB923C', 'LEAF'),
  defPreset('sunset-glow', 'nature', 'ពន្លឺថ្ងៃលិច', 'Sunset Glow', 'atmospheric', '#F97316', 'SUNSET'),
  defPreset('twinkling-stars', 'nature', 'ផ្កាយភ្លឺចិញ្ចាច', 'Twinkling Stars', 'particle', '#FDE047', 'STARS'),
  defPreset('light-particles', 'nature', 'ធូលីពន្លឺអណ្តែត', 'Light Particles', 'particle', '#FEF08A', 'DUST'),
  defPreset('wind-breeze', 'nature', 'ខ្យល់បក់រសាត់', 'Wind Breeze', 'atmospheric', '#BAE6FD', 'WIND'),

  // 7. Romantic Effects (10)
  defPreset('flying-hearts', 'romantic', 'បេះដូងហោះ', 'Flying Hearts', 'particle', '#FB7185', 'HEART'),
  defPreset('pink-glow', 'romantic', 'ពន្លឺផ្កាឈូក', 'Pink Glow', 'atmospheric', '#F472B6', 'PINK', { blendMode: 'screen' }),
  defPreset('rose-petals', 'romantic', 'ផ្កាកុលាបជ្រុះ', 'Rose Petals', 'particle', '#E11D48', 'ROSE'),
  defPreset('soft-light', 'romantic', 'ពន្លឺទន់ភ្លន់', 'Soft Light', 'atmospheric', '#FBCFE8', 'SOFT', { opacity: 0.75 }),
  defPreset('soft-dream', 'romantic', 'សុបិនទន់ភ្លន់', 'Soft Dream', 'atmospheric', '#DDD6FE', 'DREAM'),
  defPreset('romantic-blur', 'romantic', 'ព្រាលបែបរ៉ូមែនទិក', 'Romantic Blur', 'atmospheric', '#FDA4AF', 'BOKEH'),
  defPreset('sparkle-hearts', 'romantic', 'បេះដូងភ្លឺចែងចាំង', 'Sparkle Hearts', 'particle', '#F9A8D4', 'SPARK'),
  defPreset('warm-glow', 'romantic', 'ពន្លឺកក់ក្តៅ', 'Warm Glow', 'atmospheric', '#FDBA74', 'WARM'),
  defPreset('dreamy-light', 'romantic', 'ពន្លឺស្រមើស្រមៃ', 'Dreamy Light', 'atmospheric', '#C4B5FD', 'GLOW'),
  defPreset('love-film', 'romantic', 'ហ្វីលមនោសញ្ចេតនា', 'Love Film', 'filter', '#FB7185', 'LOVE'),

  // 8. Social Media Effects (10)
  defPreset('funny-zoom', 'social', 'ពង្រីកបែបកំប្លែង', 'Funny Zoom', 'transform', '#FACC15', 'FUN'),
  defPreset('bounce-effect', 'social', 'លោតតោងតាង', 'Bounce', 'transform', '#4ADE80', 'BOUNCE'),
  defPreset('cartoon-look', 'social', 'រចនាប័ទ្មតុក្កតា', 'Cartoon Look', 'optical', '#FB923C', 'TOON'),
  defPreset('pop-effect', 'social', 'លោតលេចធ្លោ Pop', 'Pop Effect', 'transform', '#F43F5E', 'POP'),
  defPreset('emoji-pop', 'social', 'ស្ទីកគ័រ Emoji លោត', 'Emoji Pop', 'particle', '#FACC15', 'EMOJI'),
  defPreset('meme-shake', 'social', 'ញ័របែប Meme', 'Meme Shake', 'transform', '#EF4444', 'MEME', { speed: 1.8 }),
  defPreset('comic-style', 'social', 'ស្ទីលសៀវភៅកំប្លែង', 'Comic Style', 'optical', '#38BDF8', 'COMIC'),
  defPreset('color-pop', 'social', 'ផ្ទុះពណ៌ច្បាស់', 'Color Pop', 'filter', '#EC4899', 'COLOR'),
  defPreset('dynamic-flash', 'social', 'ភ្លើងឆ្លាស់ចង្វាក់', 'Dynamic Flash', 'atmospheric', '#FFFFFF', 'BEAT', { speed: 1.5 }),
  defPreset('trending-reels', 'social', 'Trending Reels FX', 'Trending Reels', 'atmospheric', '#2DD4BF', 'REELS'),

  // 9. Camera Effects (10)
  defPreset('portrait-blur', 'camera', 'ព្រាលផ្ទៃ Portrait', 'Portrait Blur', 'optical', '#94A3B8', 'f/1.4'),
  defPreset('background-blur', 'camera', 'ព្រាលផ្ទៃខាងក្រោយ', 'Background Blur', 'optical', '#64748B', 'BOKEH'),
  defPreset('fish-eye', 'camera', 'កែវភ្នែកត្រី', 'Fish Eye', 'optical', '#38BDF8', 'FISH'),
  defPreset('wide-angle', 'camera', 'កែវមុំទូលាយ', 'Wide Angle', 'transform', '#60A5FA', 'WIDE'),
  defPreset('vignette-pro', 'camera', 'ស៊ុមងងឹតជុំវិញ Pro', 'Vignette Pro', 'atmospheric', '#000000', 'VIGN'),
  defPreset('tilt-shift', 'camera', 'Tilt Shift Miniature', 'Tilt Shift', 'optical', '#F59E0B', 'TILT'),
  defPreset('mirror-effect', 'camera', 'កញ្ចក់ឆ្លុះ', 'Mirror Effect', 'optical', '#2DD4BF', 'MIRROR'),
  defPreset('split-screen', 'camera', 'បំបែកអេក្រង់ច្រើន', 'Split Screen', 'optical', '#A78BFA', 'SPLIT'),
  defPreset('kaleidoscope', 'camera', 'កញ្ចក់ Kaleidoscope', 'Kaleidoscope', 'optical', '#EC4899', 'KALEID'),
  defPreset('sharpen-clarity', 'camera', 'បន្ថែមភាពច្បាស់ HD', 'Sharpen Clarity', 'filter', '#E2E8F0', '4K HD'),

  // 10. Special Effects (10)
  defPreset('fire-flames', 'special', 'ភ្លើងឆេះសន្ធោសន្ធៅ', 'Fire & Flames', 'particle', '#F97316', 'FIRE', { blendMode: 'screen' }),
  defPreset('flying-smoke', 'special', 'ផ្សែងហោះរសាត់', 'Flying Smoke', 'atmospheric', '#CBD5E1', 'SMOKE', { opacity: 0.78 }),
  defPreset('light-burst', 'special', 'ផ្ទុះពន្លឺ', 'Light Burst', 'atmospheric', '#FEF08A', 'BURST', { blendMode: 'screen' }),
  defPreset('water-flow', 'special', 'ទឹកហូររលក', 'Water Flow', 'atmospheric', '#38BDF8', 'WATER'),
  defPreset('water-ripples', 'special', 'រលកទឹកញ័រ', 'Water Ripples', 'optical', '#0EA5E9', 'RIPPLE'),
  defPreset('shattered-glass', 'special', 'កញ្ចក់បែកខ្ទាត', 'Shattered Glass', 'optical', '#BAE6FD', 'GLASS'),
  defPreset('electric-shock', 'special', 'ឆក់ខ្សែភ្លើងអគ្គិសនី', 'Electric Shock', 'particle', '#38BDF8', 'SHOCK', { blendMode: 'screen' }),
  defPreset('portal-vortex', 'special', 'រន្ធវេទមន្ត Portal', 'Portal Vortex', 'hud', '#F97316', 'PORTAL', { blendMode: 'screen' }),
  defPreset('fireworks', 'special', 'កាំជ្រួចផ្ទុះលើមេឃ', 'Fireworks', 'particle', '#FACC15', 'FWX', { blendMode: 'screen' }),
  defPreset('magic-particles', 'special', 'លម្អងវេទមន្ត', 'Magic Particles', 'particle', '#C084FC', 'MAGIC', { blendMode: 'screen' }),
];

export const VIDEO_EFFECT_MAP: Record<string, VideoEffectPreset> = Object.fromEntries(
  VIDEO_EFFECTS_CATALOG.map((p) => [p.id, p]),
);

const FAV_EFFECTS_KEY = 'minicut_fav_video_effects_v1';
const CUSTOM_EFFECTS_KEY = 'minicut_custom_video_effects_v1';

export function loadFavoriteVideoEffectIds(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(FAV_EFFECTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleFavoriteVideoEffectId(presetId: string): string[] {
  const cur = loadFavoriteVideoEffectIds();
  const next = cur.includes(presetId)
    ? cur.filter((id) => id !== presetId)
    : [presetId, ...cur];
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(FAV_EFFECTS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

export function loadCustomSavedVideoEffects(): CustomSavedVideoEffect[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_EFFECTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as CustomSavedVideoEffect[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomSavedVideoEffects(items: CustomSavedVideoEffect[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CUSTOM_EFFECTS_KEY, JSON.stringify(items.slice(0, 60)));
  } catch {
    // ignore
  }
}

export function createEffectItemFromPreset(
  preset: VideoEffectPreset,
  id: string,
  startTime: number,
  endTime: number,
): VideoEffectItem {
  return {
    id,
    presetId: preset.id,
    nameKm: preset.nameKm,
    nameEn: preset.nameEn,
    categoryId: preset.categoryId,
    startTime,
    endTime: Math.max(startTime + 0.5, endTime),
    intensity: preset.defaultIntensity,
    opacity: preset.defaultOpacity,
    brightness: 0,
    colorTint: preset.defaultColorTint,
    hueShift: 0,
    scale: 1,
    x: 0.5,
    y: 0.5,
    speed: preset.defaultSpeed,
    blendMode: preset.defaultBlendMode,
  };
}

export interface EvaluatedEffectsStage {
  cssFilter: string;
  colorBrightness: number;
  colorContrast: number;
  colorSaturate: number;
  colorSepia: number;
  colorGrayscale: number;
  colorHueDeg: number;
  blurPx: number;
  scaleMult: number;
  txPct: number;
  tyPct: number;
  rotateDeg: number;
  flipX: boolean;
  opacityMult: number;
  wipeInsetRightPct: number;
  playbackSpeedMult: number;
  freezeTargetTimelineTime: number | null;
  opticalEffects: VideoEffectItem[];
  backdropBlurType: 'none' | 'portrait' | 'background' | 'tilt';
  backdropBlurPx: number;
}

export function evaluateActiveEffectsStage(
  activeEffects: VideoEffectItem[],
  t: number,
): EvaluatedEffectsStage {
  let brightness = 1;
  let contrast = 1;
  let saturate = 1;
  let hueRotate = 0;
  let sepia = 0;
  let grayscale = 0;
  let blurPx = 0;

  let scaleMult = 1;
  let txPct = 0;
  let tyPct = 0;
  let rotateDeg = 0;
  let flipX = false;
  let opacityMult = 1;
  let wipeInsetRightPct = 0;

  let playbackSpeedMult = 1;
  let freezeTargetTimelineTime: number | null = null;
  const opticalEffects: VideoEffectItem[] = [];
  let backdropBlurType: 'none' | 'portrait' | 'background' | 'tilt' = 'none';
  let backdropBlurPx = 0;

  for (const eff of activeEffects) {
    const strength = clamp((eff.intensity / 100) * eff.opacity, 0, 1.5);
    const dur = Math.max(0.1, eff.endTime - eff.startTime);
    const localT = clamp(t - eff.startTime, 0, dur);
    const progress = clamp(localT / dur, 0, 1);
    const animT = localT * clamp(eff.speed || 1, 0.2, 3);

    brightness *= 1 + (eff.brightness || 0) / 100;
    hueRotate += eff.hueShift || 0;

    const preset = VIDEO_EFFECT_MAP[eff.presetId];
    if (preset?.usesOpticalResample) {
      opticalEffects.push(eff);
    }

    switch (eff.presetId) {
      // Light color tweaks
      case 'neon-light':
        contrast *= 1 + 0.18 * strength;
        saturate *= 1 + 0.35 * strength;
        break;
      case 'glow-soft':
        brightness *= 1 + 0.1 * strength;
        contrast *= 1 - 0.06 * strength;
        break;
      case 'bright-shine':
        brightness *= 1 + 0.16 * strength;
        break;
      case 'golden-light':
        sepia += 0.28 * strength;
        brightness *= 1 + 0.08 * strength;
        saturate *= 1 + 0.2 * strength;
        break;
      case 'strobe-flash': {
        const pulse = Math.sin(animT * 22) > 0.55 ? 0.55 * strength : 0;
        brightness *= 1 + pulse;
        break;
      }

      // Cinematic
      case 'cinematic-film':
        contrast *= 1 + 0.2 * strength;
        saturate *= 1 - 0.12 * strength;
        sepia += 0.12 * strength;
        break;
      case 'hollywood-color':
        contrast *= 1 + 0.26 * strength;
        saturate *= 1 + 0.18 * strength;
        hueRotate -= 8 * strength;
        break;
      case 'teal-orange':
        contrast *= 1 + 0.22 * strength;
        saturate *= 1 + 0.34 * strength;
        hueRotate -= 10 * strength;
        break;
      case 'dark-cinematic':
        brightness *= 1 - 0.22 * strength;
        contrast *= 1 + 0.3 * strength;
        saturate *= 1 - 0.25 * strength;
        break;
      case 'warm-film':
        sepia += 0.32 * strength;
        brightness *= 1 + 0.05 * strength;
        saturate *= 1 + 0.12 * strength;
        break;
      case 'vintage-movie':
        sepia += 0.52 * strength;
        contrast *= 1 - 0.08 * strength;
        saturate *= 1 - 0.28 * strength;
        break;
      case 'dramatic-contrast':
        contrast *= 1 + 0.45 * strength;
        saturate *= 1 + 0.1 * strength;
        break;

      // Motion
      case 'slow-motion':
        playbackSpeedMult *= clamp(1 - 0.5 * strength, 0.25, 1);
        break;
      case 'fast-motion':
        playbackSpeedMult *= clamp(1 + 1.0 * strength, 1, 3.5);
        break;
      case 'speed-ramp':
        playbackSpeedMult *= clamp(
          0.45 + 1.45 * (0.5 - 0.5 * Math.cos(progress * Math.PI * 2)),
          0.25,
          3.0,
        );
        break;
      case 'zoom-in':
        scaleMult *= 1 + progress * 0.35 * strength * (eff.scale || 1);
        break;
      case 'zoom-out':
        scaleMult *= 1 + (1 - progress) * 0.35 * strength * (eff.scale || 1);
        break;
      case 'motion-blur':
        blurPx += 2.6 * strength;
        scaleMult *= 1 + 0.03 * Math.sin(animT * 6) * strength;
        break;
      case 'camera-shake':
        txPct += Math.sin(animT * 28) * 2.2 * strength;
        tyPct += Math.cos(animT * 34) * 1.8 * strength;
        rotateDeg += Math.sin(animT * 19) * 1.6 * strength;
        scaleMult *= 1 + 0.06 * strength;
        break;
      case 'smooth-pan':
        txPct += (progress - 0.5) * 14 * strength;
        scaleMult *= 1 + 0.16 * strength;
        break;
      case 'dynamic-rotation':
        rotateDeg += Math.sin(animT * 2.6) * 8 * strength;
        scaleMult *= 1 + 0.12 * strength;
        break;
      case 'freeze-frame':
        freezeTargetTimelineTime = eff.startTime;
        contrast *= 1 + 0.08 * strength;
        break;

      // Transitions
      case 'tr-fade': {
        const edge = Math.min(progress, 1 - progress) * 2;
        opacityMult *= clamp(0.15 + edge * 0.85, 0, 1);
        break;
      }
      case 'tr-zoom':
        scaleMult *= 1 + Math.sin(progress * Math.PI) * 0.42 * strength;
        break;
      case 'tr-spin':
        rotateDeg += progress * 360 * (eff.speed >= 1.5 ? 2 : 1);
        scaleMult *= 1 + Math.sin(progress * Math.PI) * 0.28 * strength;
        break;
      case 'tr-flash': {
        const peak = Math.exp(-Math.pow((progress - 0.5) * 4.5, 2));
        brightness *= 1 + peak * 1.15 * strength;
        break;
      }
      case 'tr-swipe':
        wipeInsetRightPct = Math.max(wipeInsetRightPct, clamp((1 - progress) * 100, 0, 95));
        break;
      case 'tr-blur': {
        const peak = Math.sin(progress * Math.PI);
        blurPx += peak * 10 * strength;
        break;
      }
      case 'tr-slide':
        txPct += (1 - progress) * 28 * strength;
        break;

      // Futuristic
      case 'cyberpunk':
        contrast *= 1 + 0.28 * strength;
        saturate *= 1 + 0.48 * strength;
        hueRotate += -24 * strength;
        break;
      case 'hologram':
        hueRotate += 145 * strength;
        saturate *= 0.85;
        brightness *= 1 + 0.12 * strength;
        break;

      // Nature / Romantic / Social / Camera
      case 'sunset-glow':
        sepia += 0.25 * strength;
        saturate *= 1 + 0.25 * strength;
        break;
      case 'soft-dream':
        brightness *= 1 + 0.12 * strength;
        contrast *= 1 - 0.12 * strength;
        blurPx += 1.4 * strength;
        break;
      case 'romantic-blur':
        blurPx += 2.2 * strength;
        brightness *= 1 + 0.08 * strength;
        break;
      case 'love-film':
        sepia += 0.22 * strength;
        saturate *= 1 + 0.22 * strength;
        hueRotate -= 8 * strength;
        break;
      case 'funny-zoom':
        scaleMult *= 1 + Math.abs(Math.sin(animT * 5)) * 0.24 * strength;
        break;
      case 'bounce-effect':
        tyPct += -Math.abs(Math.sin(animT * 6.5)) * 6 * strength;
        scaleMult *= 1 + Math.abs(Math.sin(animT * 6.5)) * 0.08 * strength;
        break;
      case 'pop-effect':
        scaleMult *= 1 + (Math.sin(animT * 10) > 0.35 ? 0.18 : 0) * strength;
        saturate *= 1 + 0.25 * strength;
        break;
      case 'meme-shake':
        txPct += Math.sin(animT * 42) * 3.4 * strength;
        tyPct += Math.cos(animT * 37) * 3.0 * strength;
        rotateDeg += Math.sin(animT * 28) * 3.2 * strength;
        scaleMult *= 1 + 0.12 * strength;
        contrast *= 1 + 0.2 * strength;
        break;
      case 'color-pop':
        saturate *= 1 + 0.85 * strength;
        contrast *= 1 + 0.22 * strength;
        break;
      case 'trending-reels':
        contrast *= 1 + 0.18 * strength;
        saturate *= 1 + 0.28 * strength;
        scaleMult *= 1 + Math.sin(animT * 4) * 0.04 * strength;
        break;
      case 'wide-angle':
        scaleMult *= clamp(1 - 0.12 * strength, 0.72, 1);
        break;
      case 'sharpen-clarity':
        contrast *= 1 + 0.28 * strength;
        saturate *= 1 + 0.15 * strength;
        break;
      case 'portrait-blur':
        backdropBlurType = 'portrait';
        backdropBlurPx = Math.max(backdropBlurPx, Math.round(7 * strength));
        break;
      case 'background-blur':
        backdropBlurType = 'background';
        backdropBlurPx = Math.max(backdropBlurPx, Math.round(9 * strength));
        break;
      case 'tilt-shift':
        backdropBlurType = 'tilt';
        backdropBlurPx = Math.max(backdropBlurPx, Math.round(6 * strength));
        saturate *= 1 + 0.25 * strength;
        break;
      default:
        break;
    }
  }

  brightness = clamp(brightness, 0.25, 2.8);
  contrast = clamp(contrast, 0.3, 2.8);
  saturate = clamp(saturate, 0, 3.2);

  const filterParts: string[] = [];
  if (Math.abs(brightness - 1) > 0.01) filterParts.push(`brightness(${brightness.toFixed(3)})`);
  if (Math.abs(contrast - 1) > 0.01) filterParts.push(`contrast(${contrast.toFixed(3)})`);
  if (Math.abs(saturate - 1) > 0.01) filterParts.push(`saturate(${saturate.toFixed(3)})`);
  if (grayscale > 0.01) filterParts.push(`grayscale(${clamp(grayscale, 0, 1).toFixed(2)})`);
  if (sepia > 0.01) filterParts.push(`sepia(${clamp(sepia, 0, 1).toFixed(2)})`);
  if (Math.abs(hueRotate) > 0.5) filterParts.push(`hue-rotate(${Math.round(hueRotate)}deg)`);
  if (blurPx > 0.2) filterParts.push(`blur(${clamp(blurPx, 0, 24).toFixed(1)}px)`);

  return {
    cssFilter: filterParts.length > 0 ? filterParts.join(' ') : 'none',
    colorBrightness: brightness,
    colorContrast: contrast,
    colorSaturate: saturate,
    colorSepia: clamp(sepia, 0, 1),
    colorGrayscale: clamp(grayscale, 0, 1),
    colorHueDeg: hueRotate,
    blurPx: clamp(blurPx, 0, 24),
    scaleMult: clamp(scaleMult, 0.3, 3.0),
    txPct: clamp(txPct, -45, 45),
    tyPct: clamp(tyPct, -45, 45),
    rotateDeg,
    flipX,
    opacityMult: clamp(opacityMult, 0.05, 1),
    wipeInsetRightPct,
    playbackSpeedMult: clamp(playbackSpeedMult, 0.25, 3.5),
    freezeTargetTimelineTime,
    opticalEffects,
    backdropBlurType,
    backdropBlurPx,
  };
}

export function combineCssFilters(a: string, b: string): string {
  const parts: string[] = [];
  if (a && a !== 'none') parts.push(a);
  if (b && b !== 'none') parts.push(b);
  return parts.length > 0 ? parts.join(' ') : 'none';
}

// Fast deterministic PRNG
function seededNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || '#FFFFFF').replace('#', '');
  let r = 255;
  let g = 255;
  let b = 255;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16) || 255;
    g = parseInt(clean[1] + clean[1], 16) || 255;
    b = parseInt(clean[2] + clean[2], 16) || 255;
  } else if (clean.length >= 6) {
    r = parseInt(clean.slice(0, 2), 16) || 255;
    g = parseInt(clean.slice(2, 4), 16) || 255;
    b = parseInt(clean.slice(4, 6), 16) || 255;
  }
  return `rgba(${r},${g},${b},${clamp(alpha, 0, 1).toFixed(3)})`;
}

export function applyOpticalVideoEffectsToCanvas(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  width: number,
  height: number,
  activeEffects: VideoEffectItem[],
  t: number,
  scratch?: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D },
): void {
  const optical = activeEffects.filter((e) => OPTICAL_PRESET_IDS.has(e.presetId));
  if (optical.length === 0 || width <= 2 || height <= 2) return;

  for (const eff of optical) {
    const strength = clamp((eff.intensity / 100) * eff.opacity, 0.05, 1);
    const localT = Math.max(0, t - eff.startTime) * clamp(eff.speed || 1, 0.2, 3);
    const cx = clamp(eff.x ?? 0.5, 0.05, 0.95) * width;
    const cy = clamp(eff.y ?? 0.5, 0.05, 0.95) * height;
    const sc = clamp(eff.scale ?? 1, 0.3, 2.5);

    ctx.save();
    switch (eff.presetId) {
      case 'mirror-effect': {
        const halfW = width * 0.5;
        ctx.clearRect(halfW, 0, halfW, height);
        ctx.save();
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(source, 0, 0, halfW, height, 0, 0, halfW, height);
        ctx.restore();
        break;
      }
      case 'split-screen': {
        const hw = width / 2;
        const hh = height / 2;
        ctx.clearRect(0, 0, width, height);
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 2; c++) {
            ctx.drawImage(source, c * hw, r * hh, hw, hh);
          }
        }
        ctx.strokeStyle = hexToRgba(eff.colorTint || '#FFFFFF', 0.45 * strength);
        ctx.lineWidth = Math.max(2, width * 0.004);
        ctx.beginPath();
        ctx.moveTo(hw, 0);
        ctx.lineTo(hw, height);
        ctx.moveTo(0, hh);
        ctx.lineTo(width, hh);
        ctx.stroke();
        break;
      }
      case 'tr-split': {
        const p = clamp((t - eff.startTime) / Math.max(0.1, eff.endTime - eff.startTime), 0, 1);
        const gap = Math.sin(p * Math.PI) * width * 0.22 * strength;
        ctx.fillStyle = '#050709';
        ctx.fillRect(0, 0, width, height);
        const hw = width / 2;
        ctx.drawImage(source, 0, 0, hw, height, -gap, 0, hw, height);
        ctx.drawImage(source, hw, 0, hw, height, hw + gap, 0, hw, height);
        break;
      }
      case 'kaleidoscope': {
        const hw = width / 2;
        const hh = height / 2;
        ctx.clearRect(0, 0, width, height);
        // 4-quadrant mirrored reflection rotated subtly over time
        const corners: Array<[number, number]> = [
          [1, 1],
          [-1, 1],
          [1, -1],
          [-1, -1],
        ];
        corners.forEach(([sx, sy], i) => {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(sx * sc, sy * sc);
          ctx.rotate((i % 2 === 0 ? 1 : -1) * Math.sin(localT * 0.7) * 0.08 * strength);
          ctx.drawImage(source, 0, 0, hw, hh, -hw, -hh, hw * 1.12, hh * 1.12);
          ctx.restore();
        });
        break;
      }
      case 'rgb-split': {
        const shift = Math.max(3, width * 0.018 * strength * sc * (0.7 + 0.3 * Math.sin(localT * 9)));
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.45 * strength;
        ctx.drawImage(source, -shift, 0, width, height);
        ctx.drawImage(source, shift, 0, width, height);
        break;
      }
      case 'digital-glitch':
      case 'tr-glitch': {
        const sliceCount = Math.round(8 + 10 * strength);
        for (let i = 0; i < sliceCount; i++) {
          const tick = Math.floor(localT * 18);
          if (seededNoise(tick * 31 + i) > 0.48) {
            const sy = Math.floor(seededNoise(tick * 17 + i * 3) * height * 0.9);
            const sh = Math.max(4, Math.floor(seededNoise(tick * 11 + i) * height * 0.09));
            const dx = (seededNoise(tick * 23 + i) - 0.5) * width * 0.14 * strength * sc;
            ctx.drawImage(source, 0, sy, width, sh, dx, sy, width, sh);
            ctx.fillStyle = i % 2 === 0 ? 'rgba(34,211,238,0.18)' : 'rgba(244,63,94,0.18)';
            ctx.fillRect(0, sy, width, Math.max(2, sh * 0.35));
          }
        }
        break;
      }
      case 'pixel-distortion': {
        if (scratch) {
          const block = Math.max(6, Math.round((width / 48) * sc * (0.5 + strength)));
          const pw = Math.max(12, Math.round(width / block));
          const ph = Math.max(12, Math.round(height / block));
          scratch.canvas.width = pw;
          scratch.canvas.height = ph;
          scratch.ctx.imageSmoothingEnabled = true;
          scratch.ctx.drawImage(source, 0, 0, pw, ph);
          ctx.imageSmoothingEnabled = false;
          ctx.globalAlpha = clamp(0.45 + 0.55 * strength, 0, 1);
          ctx.drawImage(scratch.canvas, 0, 0, width, height);
          ctx.imageSmoothingEnabled = true;
        }
        break;
      }
      case 'fish-eye': {
        // Concentric barrel magnification rings around focal (cx, cy)
        const rings = 7;
        for (let r = rings; r >= 1; r--) {
          const frac = r / rings;
          const zoom = 1 + (1 - frac) * 0.28 * strength * sc;
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(width, height) * 0.58 * frac, 0, Math.PI * 2);
          ctx.clip();
          ctx.translate(cx, cy);
          ctx.scale(zoom, zoom);
          ctx.drawImage(source, -cx, -cy, width, height);
          ctx.restore();
        }
        break;
      }
      case 'portrait-blur':
      case 'background-blur': {
        if (scratch && 'filter' in scratch.ctx) {
          const bw = Math.max(64, Math.round(width / 4));
          const bh = Math.max(64, Math.round(height / 4));
          scratch.canvas.width = bw;
          scratch.canvas.height = bh;
          scratch.ctx.save();
          scratch.ctx.filter = `blur(${Math.round(5 * strength)}px)`;
          scratch.ctx.drawImage(source, 0, 0, bw, bh);
          scratch.ctx.restore();
          ctx.save();
          // Keep sharp focus around (cx, cy), blur outer perimeter
          ctx.drawImage(scratch.canvas, 0, 0, width, height);
          ctx.beginPath();
          const radX = width * (eff.presetId === 'portrait-blur' ? 0.34 : 0.28) * sc;
          const radY = height * (eff.presetId === 'portrait-blur' ? 0.42 : 0.34) * sc;
          ctx.ellipse(cx, cy, radX, radY, 0, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(source, 0, 0, width, height);
          ctx.restore();
        }
        break;
      }
      case 'tilt-shift': {
        if (scratch && 'filter' in scratch.ctx) {
          const bw = Math.max(64, Math.round(width / 4));
          const bh = Math.max(64, Math.round(height / 4));
          scratch.canvas.width = bw;
          scratch.canvas.height = bh;
          scratch.ctx.save();
          scratch.ctx.filter = `blur(${Math.round(5 * strength)}px)`;
          scratch.ctx.drawImage(source, 0, 0, bw, bh);
          scratch.ctx.restore();
          ctx.drawImage(scratch.canvas, 0, 0, width, height);
          ctx.save();
          const bandH = height * 0.36 * sc;
          ctx.beginPath();
          ctx.rect(0, clamp(cy - bandH / 2, 0, height), width, bandH);
          ctx.clip();
          ctx.drawImage(source, 0, 0, width, height);
          ctx.restore();
        }
        break;
      }
      case 'water-ripples': {
        const bands = 28;
        const bh = height / bands;
        for (let b = 0; b < bands; b++) {
          const y = b * bh;
          const dx = Math.sin(b * 0.65 + localT * 6) * width * 0.014 * strength * sc;
          ctx.drawImage(source, 0, y, width, bh + 1, dx, y, width, bh + 1);
        }
        break;
      }
      case 'shattered-glass': {
        const shards = 10;
        for (let s = 0; s < shards; s++) {
          const ang = (s / shards) * Math.PI * 2;
          const ang2 = ((s + 1) / shards) * Math.PI * 2;
          const r = Math.max(width, height) * 0.85;
          const ox = Math.cos(ang + 0.3) * width * 0.018 * strength * sc;
          const oy = Math.sin(ang + 0.3) * height * 0.018 * strength * sc;
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
          ctx.lineTo(cx + Math.cos(ang2) * r, cy + Math.sin(ang2) * r);
          ctx.closePath();
          ctx.clip();
          ctx.drawImage(source, ox, oy, width, height);
          ctx.restore();
        }
        break;
      }
      case 'cartoon-look':
      case 'comic-style': {
        if ('filter' in ctx) {
          ctx.save();
          ctx.filter = `contrast(${(1.35 + 0.3 * strength).toFixed(2)}) saturate(${(1.4 + 0.4 * strength).toFixed(2)})`;
          ctx.drawImage(source, 0, 0, width, height);
          ctx.restore();
        }
        break;
      }
      default:
        break;
    }
    ctx.restore();
  }
}

export const OVERLAY_CANVAS_PRESET_IDS = new Set<string>([
  'neon-light',
  'glow-soft',
  'lens-flare',
  'sun-rays',
  'bright-shine',
  'golden-light',
  'rainbow-prism',
  'character-aura',
  'strobe-flash',
  'cinema-light',
  'teal-orange',
  'vintage-movie',
  'film-grain',
  'film-burn',
  'tr-light-leak',
  'letterbox-cinematic',
  'tr-flash',
  'cyberpunk',
  'hologram',
  'neon-grid',
  'laser-light',
  'electric-energy',
  'electric-shock',
  'digital-scan',
  'futuristic-hud',
  'rain-fall',
  'snow-fall',
  'mist-fog',
  'flying-clouds',
  'blooming-flowers',
  'falling-leaves',
  'sunset-glow',
  'twinkling-stars',
  'light-particles',
  'magic-particles',
  'wind-breeze',
  'flying-hearts',
  'sparkle-hearts',
  'pink-glow',
  'soft-light',
  'warm-glow',
  'dreamy-light',
  'rose-petals',
  'emoji-pop',
  'comic-style',
  'dynamic-flash',
  'trending-reels',
  'vignette-pro',
  'fire-flames',
  'flying-smoke',
  'light-burst',
  'water-flow',
  'shattered-glass',
  'portal-vortex',
  'fireworks',
]);

export function hasCanvasOverlayVideoEffects(
  activeEffects: VideoEffectItem[],
): boolean {
  return activeEffects.some((e) => OVERLAY_CANVAS_PRESET_IDS.has(e.presetId));
}

export function renderVideoEffectsOverlayCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  activeEffects: VideoEffectItem[],
  t: number,
  scaleFactor = 1,
): void {
  if (activeEffects.length === 0 || width <= 0 || height <= 0) return;

  const s = Math.max(0.25, scaleFactor);
  const minDim = Math.min(width, height);

  for (const eff of activeEffects) {
    const strength = clamp((eff.intensity / 100) * eff.opacity, 0.03, 1.4);
    const alphaBase = clamp(eff.opacity * (eff.intensity / 100), 0.03, 1);
    const dur = Math.max(0.1, eff.endTime - eff.startTime);
    const localT = Math.max(0, t - eff.startTime);
    const progress = clamp(localT / dur, 0, 1);
    const animT = localT * clamp(eff.speed || 1, 0.2, 3);
    const cx = clamp(eff.x ?? 0.5, 0.02, 0.98) * width;
    const cy = clamp(eff.y ?? 0.5, 0.02, 0.98) * height;
    const sc = clamp(eff.scale ?? 1, 0.3, 2.5);
    const tint = eff.colorTint || VIDEO_EFFECT_MAP[eff.presetId]?.defaultColorTint || '#38BDF8';

    ctx.save();
    if (eff.blendMode && eff.blendMode !== 'normal') {
      ctx.globalCompositeOperation = eff.blendMode as GlobalCompositeOperation;
    }

    switch (eff.presetId) {
      // 1. Light Effects
      case 'neon-light': {
        const g = ctx.createRadialGradient(cx, cy, minDim * 0.08, cx, cy, minDim * 0.65 * sc);
        g.addColorStop(0, hexToRgba(tint, 0.14 * alphaBase));
        g.addColorStop(0.65, hexToRgba(tint, 0.34 * alphaBase));
        g.addColorStop(1, hexToRgba('#A855F7', 0.45 * alphaBase));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
        ctx.strokeStyle = hexToRgba(tint, 0.68 * alphaBase);
        ctx.lineWidth = 4 * s * sc;
        ctx.strokeRect(12 * s, 12 * s, width - 24 * s, height - 24 * s);
        break;
      }
      case 'glow-soft': {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, minDim * 0.68 * sc);
        g.addColorStop(0, hexToRgba(tint, 0.42 * alphaBase));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
        break;
      }
      case 'lens-flare': {
        const fx = clamp(cx + Math.sin(animT * 0.6) * width * 0.14, 0, width);
        const fy = clamp(cy + Math.cos(animT * 0.45) * height * 0.08, 0, height);
        const core = ctx.createRadialGradient(fx, fy, 0, fx, fy, minDim * 0.4 * sc);
        core.addColorStop(0, hexToRgba('#FFFFFF', 0.72 * alphaBase));
        core.addColorStop(0.3, hexToRgba(tint, 0.38 * alphaBase));
        core.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = core;
        ctx.fillRect(0, 0, width, height);
        // Horizontal anamorphic streak
        const streak = ctx.createLinearGradient(0, fy, width, fy);
        streak.addColorStop(0, 'rgba(0,0,0,0)');
        streak.addColorStop(0.5, hexToRgba(tint, 0.55 * alphaBase));
        streak.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = streak;
        ctx.fillRect(0, fy - 5 * s * sc, width, 10 * s * sc);
        // Ghost bokeh rings along diagonal
        for (let i = 1; i <= 4; i++) {
          const gx = fx + (width * 0.5 - fx) * (i * 0.45);
          const gy = fy + (height * 0.5 - fy) * (i * 0.45);
          ctx.fillStyle = hexToRgba(tint, 0.18 * alphaBase);
          ctx.beginPath();
          ctx.arc(gx, gy, (14 + i * 8) * s * sc, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'sun-rays': {
        const originX = width * (eff.x * 0.5);
        const originY = height * (eff.y * 0.35);
        for (let r = 0; r < 7; r++) {
          const baseAng = 0.25 + r * 0.16 + Math.sin(animT * 0.5 + r) * 0.03;
          const len = Math.max(width, height) * 1.4;
          const spread = 0.055 * sc;
          ctx.fillStyle = hexToRgba(tint, (0.14 + (r % 2) * 0.06) * alphaBase);
          ctx.beginPath();
          ctx.moveTo(originX, originY);
          ctx.lineTo(originX + Math.cos(baseAng - spread) * len, originY + Math.sin(baseAng - spread) * len);
          ctx.lineTo(originX + Math.cos(baseAng + spread) * len, originY + Math.sin(baseAng + spread) * len);
          ctx.closePath();
          ctx.fill();
        }
        break;
      }
      case 'bright-shine': {
        for (let i = 0; i < 16; i++) {
          const px = seededNoise(i * 13 + 7) * width;
          const py = seededNoise(i * 29 + 3) * height;
          const tw = Math.max(0, Math.sin(animT * 4 + i * 1.3));
          const rad = (8 + seededNoise(i * 5) * 14) * s * sc * tw;
          if (rad > 1) {
            ctx.strokeStyle = hexToRgba(tint, 0.85 * alphaBase * tw);
            ctx.lineWidth = 2 * s;
            ctx.beginPath();
            ctx.moveTo(px - rad, py);
            ctx.lineTo(px + rad, py);
            ctx.moveTo(px, py - rad);
            ctx.lineTo(px, py + rad);
            ctx.stroke();
          }
        }
        break;
      }
      case 'golden-light': {
        const g = ctx.createRadialGradient(cx, cy, minDim * 0.05, cx, cy, minDim * 0.72 * sc);
        g.addColorStop(0, hexToRgba(tint, 0.36 * alphaBase));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
        for (let i = 0; i < 20; i++) {
          const gx = ((seededNoise(i * 19) * width + animT * 18 * (i % 2 === 0 ? 1 : -1)) % width + width) % width;
          const gy = ((seededNoise(i * 41) * height - animT * 24) % height + height) % height;
          ctx.fillStyle = hexToRgba('#FDE68A', 0.65 * alphaBase);
          ctx.beginPath();
          ctx.arc(gx, gy, (2 + (i % 4)) * s * sc, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'rainbow-prism': {
        const g = ctx.createLinearGradient(0, 0, width, height);
        g.addColorStop(0, hexToRgba('#F43F5E', 0.34 * alphaBase));
        g.addColorStop(0.25, hexToRgba('#F59E0B', 0.28 * alphaBase));
        g.addColorStop(0.5, hexToRgba('#10B981', 0.28 * alphaBase));
        g.addColorStop(0.75, hexToRgba('#38BDF8', 0.32 * alphaBase));
        g.addColorStop(1, hexToRgba('#A855F7', 0.34 * alphaBase));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
        break;
      }
      case 'character-aura': {
        const pulse = 1 + 0.08 * Math.sin(animT * 5);
        const rad = minDim * 0.38 * sc * pulse;
        const g = ctx.createRadialGradient(cx, cy, rad * 0.55, cx, cy, rad);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.65, hexToRgba(tint, 0.52 * alphaBase));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
        break;
      }
      case 'strobe-flash': {
        const gate = Math.sin(animT * 22);
        if (gate > 0.5) {
          ctx.fillStyle = hexToRgba(tint, 0.42 * alphaBase * gate);
          ctx.fillRect(0, 0, width, height);
        }
        break;
      }
      case 'cinema-light': {
        const g = ctx.createLinearGradient(0, 0, width, height);
        g.addColorStop(0, hexToRgba('#38BDF8', 0.25 * alphaBase));
        g.addColorStop(0.5, 'rgba(0,0,0,0)');
        g.addColorStop(1, hexToRgba(tint, 0.28 * alphaBase));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
        break;
      }

      // 2. Cinematic
      case 'teal-orange': {
        const g = ctx.createLinearGradient(0, 0, width, height);
        g.addColorStop(0, hexToRgba('#0D9488', 0.28 * alphaBase));
        g.addColorStop(1, hexToRgba('#F97316', 0.28 * alphaBase));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
        break;
      }
      case 'vintage-movie':
      case 'film-grain': {
        const count = Math.round(70 + 80 * strength);
        const frameSeed = Math.floor(animT * 24);
        for (let i = 0; i < count; i++) {
          const x = seededNoise(frameSeed * 97 + i * 3) * width;
          const y = seededNoise(frameSeed * 53 + i * 7) * height;
          const sz = (1 + (i % 3)) * s;
          ctx.fillStyle =
            i % 2 === 0
              ? `rgba(255,255,255,${(0.14 * alphaBase).toFixed(3)})`
              : `rgba(0,0,0,${(0.16 * alphaBase).toFixed(3)})`;
          ctx.fillRect(x, y, sz, sz);
        }
        if (eff.presetId === 'vintage-movie' && seededNoise(frameSeed * 19) > 0.45) {
          const sx = seededNoise(frameSeed * 13) * width;
          ctx.strokeStyle = `rgba(255,244,214,${(0.24 * alphaBase).toFixed(3)})`;
          ctx.lineWidth = 1.2 * s;
          ctx.beginPath();
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx + 6 * s, height);
          ctx.stroke();
        }
        break;
      }
      case 'film-burn':
      case 'tr-light-leak': {
        const drift = 0.5 + 0.5 * Math.sin(animT * 3.1);
        const bx = width * (0.1 + 0.8 * drift);
        const g = ctx.createRadialGradient(bx, height * 0.2, 0, bx, height * 0.2, minDim * 0.72 * sc);
        g.addColorStop(0, hexToRgba('#FDE047', 0.52 * alphaBase));
        g.addColorStop(0.4, hexToRgba(tint, 0.36 * alphaBase));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
        break;
      }
      case 'letterbox-cinematic': {
        const barH = Math.round(height * 0.115 * clamp(strength, 0.2, 1) * sc);
        ctx.fillStyle = eff.colorTint && eff.colorTint !== '#000000' ? eff.colorTint : '#000000';
        ctx.globalAlpha = clamp(eff.opacity, 0.1, 1);
        ctx.fillRect(0, 0, width, barH);
        ctx.fillRect(0, height - barH, width, barH);
        break;
      }

      // 4. Transition Light flash
      case 'tr-flash': {
        const peak = Math.exp(-Math.pow((progress - 0.5) * 4.5, 2));
        ctx.fillStyle = hexToRgba(tint, 0.78 * alphaBase * peak);
        ctx.fillRect(0, 0, width, height);
        break;
      }

      // 5. Futuristic
      case 'cyberpunk': {
        const g = ctx.createLinearGradient(0, 0, width, height);
        g.addColorStop(0, hexToRgba('#D946EF', 0.3 * alphaBase));
        g.addColorStop(1, hexToRgba('#06B6D4', 0.3 * alphaBase));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
        break;
      }
      case 'hologram': {
        ctx.fillStyle = hexToRgba(tint, 0.16 * alphaBase);
        ctx.fillRect(0, 0, width, height);
        const step = Math.max(4, Math.round(6 * s));
        ctx.fillStyle = hexToRgba('#020617', 0.3 * alphaBase);
        for (let y = Math.round((animT * 20) % step); y < height; y += step) {
          ctx.fillRect(0, y, width, 2 * s);
        }
        break;
      }
      case 'neon-grid': {
        const horizon = height * 0.56;
        ctx.strokeStyle = hexToRgba(tint, 0.62 * alphaBase);
        ctx.lineWidth = 1.6 * s;
        for (let i = -6; i <= 6; i++) {
          ctx.beginPath();
          ctx.moveTo(cx + i * width * 0.04 * sc, horizon);
          ctx.lineTo(cx + i * width * 0.22 * sc, height);
          ctx.stroke();
        }
        for (let r = 1; r <= 7; r++) {
          const frac = ((r / 7 + animT * 0.25) % 1);
          const ry = horizon + (height - horizon) * (frac * frac);
          ctx.beginPath();
          ctx.moveTo(0, ry);
          ctx.lineTo(width, ry);
          ctx.stroke();
        }
        break;
      }
      case 'laser-light': {
        for (let i = 0; i < 6; i++) {
          const sx = width * ((i + 0.5) / 6);
          const swing = Math.sin(animT * 3.5 + i * 1.1) * width * 0.35 * sc;
          ctx.strokeStyle = hexToRgba(i % 2 === 0 ? tint : '#22D3EE', 0.72 * alphaBase);
          ctx.lineWidth = 3 * s;
          ctx.beginPath();
          ctx.moveTo(sx, 0);
          ctx.lineTo(cx + swing, height);
          ctx.stroke();
        }
        break;
      }
      case 'electric-energy':
      case 'electric-shock': {
        const bolts = eff.presetId === 'electric-shock' ? 4 : 3;
        const tick = Math.floor(animT * 20);
        for (let b = 0; b < bolts; b++) {
          ctx.strokeStyle = hexToRgba(tint, 0.9 * alphaBase);
          ctx.lineWidth = (eff.presetId === 'electric-shock' ? 3.2 : 2.2) * s * sc;
          ctx.beginPath();
          let px = cx + (seededNoise(tick * 11 + b) - 0.5) * width * 0.5;
          let py = eff.presetId === 'electric-shock' ? 0 : cy - minDim * 0.35 * sc;
          ctx.moveTo(px, py);
          const steps = 8;
          for (let k = 1; k <= steps; k++) {
            px += (seededNoise(tick * 31 + b * 17 + k) - 0.5) * width * 0.16;
            py += (height * 0.85) / steps;
            ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        break;
      }
      case 'digital-scan': {
        const scanY = ((animT * 0.45) % 1) * height;
        const g = ctx.createLinearGradient(0, scanY - 36 * s, 0, scanY + 12 * s);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.85, hexToRgba(tint, 0.45 * alphaBase));
        g.addColorStop(1, hexToRgba('#FFFFFF', 0.9 * alphaBase));
        ctx.fillStyle = g;
        ctx.fillRect(0, scanY - 36 * s, width, 48 * s);
        break;
      }
      case 'futuristic-hud': {
        const r = minDim * 0.28 * sc;
        ctx.strokeStyle = hexToRgba(tint, 0.72 * alphaBase);
        ctx.lineWidth = 2.2 * s;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(animT * 0.8);
        ctx.setLineDash([16 * s, 10 * s]);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.rotate(-animT * 1.5);
        ctx.setLineDash([8 * s, 12 * s]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        // Corner brackets
        const m = 22 * s;
        const bl = 26 * s;
        ctx.beginPath();
        ctx.moveTo(m, m + bl); ctx.lineTo(m, m); ctx.lineTo(m + bl, m);
        ctx.moveTo(width - m - bl, m); ctx.lineTo(width - m, m); ctx.lineTo(width - m, m + bl);
        ctx.moveTo(m, height - m - bl); ctx.lineTo(m, height - m); ctx.lineTo(m + bl, height - m);
        ctx.moveTo(width - m - bl, height - m); ctx.lineTo(width - m, height - m); ctx.lineTo(width - m, height - m - bl);
        ctx.stroke();
        break;
      }

      // 6. Nature
      case 'rain-fall': {
        const drops = Math.round(48 + 52 * strength);
        ctx.strokeStyle = hexToRgba(tint, 0.58 * alphaBase);
        ctx.lineWidth = 1.6 * s;
        for (let i = 0; i < drops; i++) {
          const x = ((seededNoise(i * 19) * width + animT * 45) % width + width) % width;
          const y = ((seededNoise(i * 37) * height + animT * 520 * (0.8 + seededNoise(i) * 0.5)) % height + height) % height;
          const len = (18 + (i % 4) * 7) * s * sc;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - len * 0.18, y + len);
          ctx.stroke();
        }
        break;
      }
      case 'snow-fall': {
        const flakes = Math.round(42 + 44 * strength);
        for (let i = 0; i < flakes; i++) {
          const x = ((seededNoise(i * 23) * width + Math.sin(animT * 1.4 + i) * 28 * s) % width + width) % width;
          const y = ((seededNoise(i * 41) * height + animT * 110 * (0.6 + seededNoise(i) * 0.7)) % height + height) % height;
          const rad = (2.5 + (i % 4) * 1.6) * s * sc;
          ctx.fillStyle = hexToRgba(tint, (0.55 + (i % 3) * 0.14) * alphaBase);
          ctx.beginPath();
          ctx.arc(x, y, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'mist-fog':
      case 'flying-clouds': {
        const blobs = 6;
        for (let i = 0; i < blobs; i++) {
          const x = (((i / blobs) * width + animT * 42 * (i % 2 === 0 ? 1 : -0.6)) % (width * 1.3)) - width * 0.15;
          const y = eff.presetId === 'mist-fog' ? height * (0.62 + (i % 3) * 0.12) : height * (0.14 + (i % 3) * 0.14);
          const rad = minDim * (0.28 + (i % 2) * 0.12) * sc;
          const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
          g.addColorStop(0, hexToRgba(tint, 0.34 * alphaBase));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, width, height);
        }
        break;
      }
      case 'blooming-flowers': {
        const count = 14;
        for (let i = 0; i < count; i++) {
          const fx = seededNoise(i * 17) * width;
          const fy = seededNoise(i * 31) * height;
          const bloom = 0.5 + 0.5 * Math.sin(animT * 2.2 + i);
          const r = (9 + (i % 3) * 5) * s * sc * bloom;
          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(animT * 0.5 + i);
          ctx.fillStyle = hexToRgba(i % 2 === 0 ? tint : '#FDE68A', 0.72 * alphaBase);
          for (let p = 0; p < 5; p++) {
            ctx.rotate((Math.PI * 2) / 5);
            ctx.beginPath();
            ctx.ellipse(r * 0.7, 0, r * 0.55, r * 0.34, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
        break;
      }
      case 'falling-leaves': {
        const count = 18;
        for (let i = 0; i < count; i++) {
          const lx = ((seededNoise(i * 29) * width + Math.sin(animT * 1.8 + i) * 44 * s) % width + width) % width;
          const ly = ((seededNoise(i * 47) * height + animT * 125 * (0.6 + seededNoise(i) * 0.6)) % height + height) % height;
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(animT * 2 + i);
          ctx.fillStyle = hexToRgba(i % 3 === 0 ? '#EA580C' : tint, 0.8 * alphaBase);
          ctx.beginPath();
          ctx.ellipse(0, 0, 10 * s * sc, 5 * s * sc, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        break;
      }
      case 'sunset-glow': {
        const g = ctx.createLinearGradient(0, 0, 0, height);
        g.addColorStop(0, hexToRgba('#F97316', 0.36 * alphaBase));
        g.addColorStop(0.5, hexToRgba(tint, 0.22 * alphaBase));
        g.addColorStop(1, hexToRgba('#7C2D12', 0.24 * alphaBase));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
        break;
      }
      case 'twinkling-stars': {
        for (let i = 0; i < 28; i++) {
          const sx = seededNoise(i * 19 + 5) * width;
          const sy = seededNoise(i * 37 + 9) * height;
          const tw = Math.max(0.15, Math.abs(Math.sin(animT * 3.2 + i * 1.7)));
          const r = (5 + (i % 4) * 3) * s * sc * tw;
          ctx.fillStyle = hexToRgba(tint, 0.9 * alphaBase * tw);
          ctx.beginPath();
          ctx.arc(sx, sy, r * 0.32, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = hexToRgba('#FFFFFF', 0.85 * alphaBase * tw);
          ctx.lineWidth = 1.4 * s;
          ctx.beginPath();
          ctx.moveTo(sx - r, sy); ctx.lineTo(sx + r, sy);
          ctx.moveTo(sx, sy - r); ctx.lineTo(sx, sy + r);
          ctx.stroke();
        }
        break;
      }
      case 'light-particles':
      case 'magic-particles': {
        const n = 30;
        for (let i = 0; i < n; i++) {
          const px = ((seededNoise(i * 17) * width + Math.cos(animT + i) * 30 * s) % width + width) % width;
          const py = ((seededNoise(i * 53) * height - animT * 45 * (0.5 + seededNoise(i))) % height + height) % height;
          const rad = (3 + (i % 5) * 2) * s * sc;
          const g = ctx.createRadialGradient(px, py, 0, px, py, rad * 2.4);
          g.addColorStop(0, hexToRgba('#FFFFFF', 0.85 * alphaBase));
          g.addColorStop(0.5, hexToRgba(tint, 0.55 * alphaBase));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, rad * 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'wind-breeze': {
        ctx.strokeStyle = hexToRgba(tint, 0.42 * alphaBase);
        ctx.lineWidth = 2 * s;
        for (let i = 0; i < 10; i++) {
          const y = height * ((i + 0.6) / 11);
          const x = ((animT * 320 + seededNoise(i * 13) * width) % (width + 180)) - 90;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + 48 * s * sc, y - 10 * s, x + 100 * s * sc, y);
          ctx.stroke();
        }
        break;
      }

      // 7. Romantic
      case 'flying-hearts':
      case 'sparkle-hearts': {
        const count = 16;
        for (let i = 0; i < count; i++) {
          const hx = ((seededNoise(i * 29) * width + Math.sin(animT * 1.5 + i) * 26 * s) % width + width) % width;
          const hy = ((seededNoise(i * 43) * height - animT * 95 * (0.6 + seededNoise(i) * 0.7)) % height + height) % height;
          const sz = (12 + (i % 4) * 5) * s * sc;
          ctx.save();
          ctx.translate(hx, hy);
          ctx.fillStyle = hexToRgba(i % 2 === 0 ? tint : '#F43F5E', 0.82 * alphaBase);
          ctx.beginPath();
          ctx.moveTo(0, sz * 0.35);
          ctx.bezierCurveTo(-sz * 0.8, -sz * 0.25, -sz * 0.45, -sz * 0.9, 0, -sz * 0.32);
          ctx.bezierCurveTo(sz * 0.45, -sz * 0.9, sz * 0.8, -sz * 0.25, 0, sz * 0.35);
          ctx.fill();
          ctx.restore();
        }
        break;
      }
      case 'pink-glow':
      case 'soft-light':
      case 'warm-glow':
      case 'dreamy-light': {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, minDim * 0.75 * sc);
        g.addColorStop(0, hexToRgba(tint, 0.38 * alphaBase));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
        break;
      }
      case 'rose-petals': {
        for (let i = 0; i < 20; i++) {
          const px = ((seededNoise(i * 23) * width + Math.sin(animT * 1.7 + i) * 34 * s) % width + width) % width;
          const py = ((seededNoise(i * 59) * height + animT * 115 * (0.6 + seededNoise(i) * 0.6)) % height + height) % height;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(animT * 1.8 + i);
          ctx.fillStyle = hexToRgba(i % 2 === 0 ? '#E11D48' : tint, 0.82 * alphaBase);
          ctx.beginPath();
          ctx.ellipse(0, 0, 9 * s * sc, 5.5 * s * sc, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        break;
      }

      // 8. Social
      case 'emoji-pop': {
        const emojis = ['🔥', '❤️', '😂', '✨', '💥', '😍'];
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.globalAlpha = clamp(alphaBase, 0.1, 1);
        for (let i = 0; i < 8; i++) {
          const ex = seededNoise(i * 19) * width * 0.84 + width * 0.08;
          const ey = ((seededNoise(i * 41) * height - animT * 95) % height + height) % height;
          const bounce = 0.85 + 0.25 * Math.sin(animT * 5 + i);
          ctx.font = `${Math.round(36 * s * sc * bounce)}px sans-serif`;
          ctx.fillText(emojis[i % emojis.length], ex, ey);
        }
        break;
      }
      case 'comic-style': {
        ctx.fillStyle = hexToRgba('#0F172A', 0.22 * alphaBase);
        const step = Math.max(12, Math.round(18 * s));
        for (let y = step / 2; y < height; y += step) {
          for (let x = step / 2; x < width; x += step) {
            if (x < width * 0.15 || x > width * 0.85 || y < height * 0.15 || y > height * 0.85) {
              ctx.beginPath();
              ctx.arc(x, y, 2.2 * s * sc, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        break;
      }
      case 'dynamic-flash': {
        const beat = Math.abs(Math.sin(animT * 7.5));
        if (beat > 0.72) {
          ctx.fillStyle = hexToRgba(tint, 0.34 * alphaBase * beat);
          ctx.fillRect(0, 0, width, height);
        }
        break;
      }
      case 'trending-reels': {
        const g = ctx.createLinearGradient(0, 0, width, height);
        g.addColorStop(0, hexToRgba('#14B8A6', 0.2 * alphaBase));
        g.addColorStop(1, hexToRgba('#F43F5E', 0.2 * alphaBase));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
        break;
      }

      // 9. Camera
      case 'vignette-pro': {
        const g = ctx.createRadialGradient(
          cx,
          cy,
          minDim * 0.25 * sc,
          cx,
          cy,
          Math.max(width, height) * 0.72,
        );
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, hexToRgba(eff.colorTint && eff.colorTint !== '#000000' ? eff.colorTint : '#000000', 0.82 * alphaBase));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
        break;
      }

      // 10. Special Effects
      case 'fire-flames': {
        const tongues = 16;
        for (let i = 0; i < tongues; i++) {
          const fx = (i / (tongues - 1)) * width;
          const fh = height * (0.2 + 0.16 * Math.abs(Math.sin(animT * 6 + i))) * sc * strength;
          const g = ctx.createRadialGradient(fx, height, 0, fx, height - fh * 0.4, fh);
          g.addColorStop(0, hexToRgba('#FEF08A', 0.75 * alphaBase));
          g.addColorStop(0.45, hexToRgba(tint, 0.65 * alphaBase));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(fx, height - fh * 0.2, fh, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'flying-smoke': {
        for (let i = 0; i < 8; i++) {
          const sx = ((seededNoise(i * 19) * width + animT * 48) % (width * 1.2)) - width * 0.1;
          const sy = height * (0.3 + 0.55 * seededNoise(i * 31));
          const rad = minDim * (0.24 + 0.12 * (i % 3)) * sc;
          const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);
          g.addColorStop(0, hexToRgba(tint, 0.34 * alphaBase));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, width, height);
        }
        break;
      }
      case 'light-burst': {
        const rays = 14;
        for (let i = 0; i < rays; i++) {
          const a = (i / rays) * Math.PI * 2 + animT * 0.4;
          const len = Math.max(width, height) * 0.85 * sc;
          ctx.fillStyle = hexToRgba(tint, 0.22 * alphaBase);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a - 0.08) * len, cy + Math.sin(a - 0.08) * len);
          ctx.lineTo(cx + Math.cos(a + 0.08) * len, cy + Math.sin(a + 0.08) * len);
          ctx.closePath();
          ctx.fill();
        }
        break;
      }
      case 'water-flow': {
        ctx.strokeStyle = hexToRgba(tint, 0.48 * alphaBase);
        ctx.lineWidth = 2.5 * s;
        for (let wv = 0; wv < 6; wv++) {
          const baseY = height * (0.62 + wv * 0.065);
          ctx.beginPath();
          for (let x = 0; x <= width; x += 18 * s) {
            const y = baseY + Math.sin(x * 0.025 + animT * 5 + wv) * 8 * s * sc;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        break;
      }
      case 'shattered-glass': {
        ctx.strokeStyle = hexToRgba('#FFFFFF', 0.72 * alphaBase);
        ctx.lineWidth = 1.8 * s;
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const len = Math.max(width, height) * 0.7;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
          ctx.stroke();
        }
        break;
      }
      case 'portal-vortex': {
        const rings = 5;
        for (let r = 0; r < rings; r++) {
          const rad = minDim * (0.14 + r * 0.065) * sc;
          ctx.strokeStyle = hexToRgba(r % 2 === 0 ? tint : '#FACC15', (0.75 - r * 0.1) * alphaBase);
          ctx.lineWidth = 4 * s;
          ctx.beginPath();
          ctx.arc(cx, cy, rad, animT * 3 + r, animT * 3 + r + Math.PI * 1.45);
          ctx.stroke();
        }
        break;
      }
      case 'fireworks': {
        const bursts = 3;
        for (let b = 0; b < bursts; b++) {
          const phase = (animT * 0.8 + b * 0.33) % 1;
          const bx = width * (0.24 + b * 0.26);
          const by = height * (0.22 + (b % 2) * 0.14);
          const rad = minDim * 0.26 * phase * sc;
          const col = b === 0 ? '#FACC15' : b === 1 ? '#FB7185' : tint;
          for (let p = 0; p < 14; p++) {
            const ang = (p / 14) * Math.PI * 2;
            const px = bx + Math.cos(ang) * rad;
            const py = by + Math.sin(ang) * rad;
            ctx.fillStyle = hexToRgba(col, (1 - phase) * 0.9 * alphaBase);
            ctx.beginPath();
            ctx.arc(px, py, 3.5 * s * sc, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
      }
      default:
        break;
    }

    ctx.restore();
  }
}

export function getEffectsTimelineSignature(activeEffects: VideoEffectItem[]): string {
  if (activeEffects.length === 0) return '';
  return activeEffects
    .map((e) => `${e.id}:${e.presetId}:${e.intensity}:${e.opacity}:${e.speed}`)
    .join('|');
}

export function isEffectsDynamic(activeEffects: VideoEffectItem[]): boolean {
  return activeEffects.length > 0;
}

export function computeEffectiveVisualSourceTime(
  placement: ClipPlacement,
  t: number,
  activeEffects: VideoEffectItem[],
): number {
  const freezeEff = activeEffects.find((e) => e.presetId === 'freeze-frame');
  const clampedTimelineT = freezeEff ? clamp(freezeEff.startTime, placement.timelineStart, placement.timelineEnd) : t;
  const stage = evaluateActiveEffectsStage(activeEffects, clampedTimelineT);
  const localT = clamp(
    clampedTimelineT - placement.timelineStart,
    0,
    placement.timelineDuration,
  );
  const effectiveSpeed = placement.clip.speed * stage.playbackSpeedMult;
  return clamp(
    placement.clip.reversed
      ? placement.clip.trimEnd - localT * effectiveSpeed
      : placement.clip.trimStart + localT * effectiveSpeed,
    placement.clip.trimStart,
    placement.clip.trimEnd,
  );
}
