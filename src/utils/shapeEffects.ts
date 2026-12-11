import {
  BlendMode,
  ShapeAnimation,
  ShapeCategoryId,
  ShapeItem,
} from '../types/editor';
import { clamp } from './time';

export interface ShapeCategoryMeta {
  id: ShapeCategoryId;
  nameKm: string;
  nameEn: string;
  accent: string;
}

export const SHAPE_CATEGORIES: ShapeCategoryMeta[] = [
  { id: 'geometric', nameKm: 'ធរណីមាត្រ', nameEn: 'Geometric', accent: '#38BDF8' },
  { id: 'modern-frame', nameKm: 'ស៊ុមទំនើប', nameEn: 'Modern Frames', accent: '#F59E0B' },
  { id: '3d', nameKm: 'រូបរាង 3D', nameEn: '3D Shapes', accent: '#14B8A6' },
  { id: 'glow', nameKm: 'បែបពន្លឺ', nameEn: 'Glow & Neon', accent: '#22D3EE' },
  { id: 'artistic', nameKm: 'សិល្បៈ', nameEn: 'Artistic', accent: '#EC4899' },
  { id: 'romantic', nameKm: 'ស្នេហា', nameEn: 'Romantic', accent: '#FB7185' },
  { id: 'tech', nameKm: 'បច្ចេកវិទ្យា', nameEn: 'Tech & HUD', accent: '#06B6D4' },
  { id: 'social', nameKm: 'បណ្តាញសង្គម', nameEn: 'Social Media', accent: '#FACC15' },
  { id: 'nature', nameKm: 'ធម្មជាតិ', nameEn: 'Nature', accent: '#34D399' },
  { id: 'special', nameKm: 'ពិសេស', nameEn: 'Special FX', accent: '#F97316' },
];

export type ShapeGeometryKind =
  | 'circle'
  | 'square'
  | 'rectangle'
  | 'triangle'
  | 'oval'
  | 'diamond'
  | 'hexagon'
  | 'octagon'
  | 'wave'
  | 'heart'
  | 'star'
  | 'cloud'
  | 'leaf'
  | 'flower'
  | 'drop'
  | 'moon'
  | 'snowflake'
  | 'butterfly'
  | 'blob'
  | 'rounded-rect'
  | 'burst';

export type ShapeDecorationKind =
  | 'solid'
  | 'frame-only'
  | 'neon'
  | 'double-neon'
  | '3d-bevel'
  | '3d-sphere'
  | '3d-cube'
  | '3d-ring'
  | 'glass'
  | 'gold'
  | 'silver'
  | 'crystal'
  | 'polaroid'
  | 'cinema'
  | 'hud'
  | 'cyber'
  | 'grid'
  | 'glitch'
  | 'rgb'
  | 'scan'
  | 'social-tiktok'
  | 'social-reels'
  | 'social-youtube'
  | 'social-live'
  | 'social-sub'
  | 'social-follow'
  | 'social-like'
  | 'art-brush'
  | 'art-ink'
  | 'art-torn'
  | 'rainbow'
  | 'sparkle'
  | 'portal'
  | 'fire'
  | 'shatter'
  | 'rose-ring'
  | 'double-heart';

export interface ShapePreset {
  id: string;
  categoryId: ShapeCategoryId;
  nameKm: string;
  nameEn: string;
  geometry: ShapeGeometryKind;
  decoration: ShapeDecorationKind;
  defaultFillEnabled: boolean;
  defaultFillColor: string;
  defaultGradientEnabled: boolean;
  defaultGradientFrom: string;
  defaultGradientTo: string;
  defaultStrokeEnabled: boolean;
  defaultStrokeColor: string;
  defaultStrokeWidth: number;
  defaultGlowEnabled: boolean;
  defaultGlowColor: string;
  badgeText?: string;
}

export interface CustomSavedShapePreset {
  id: string;
  name: string;
  presetId: string;
  categoryId: ShapeCategoryId;
  itemSnapshot: Partial<ShapeItem>;
  createdAt: number;
}

export const SHAPE_ANIMATION_OPTIONS: Array<{
  id: ShapeAnimation;
  nameKm: string;
  nameEn: string;
}> = [
  { id: 'none', nameKm: 'គ្មានចលនា', nameEn: 'None' },
  { id: 'zoomPulse', nameKm: 'ពង្រីក និងបង្រួម', nameEn: 'Zoom Pulse' },
  { id: 'spin', nameKm: 'វិលជុំ', nameEn: 'Spin' },
  { id: 'bounce', nameKm: 'លោត', nameEn: 'Bounce' },
  { id: 'fadeIn', nameKm: 'លេចចេញយឺតៗ', nameEn: 'Fade In' },
  { id: 'slideIn', nameKm: 'រអិលចូល', nameEn: 'Slide In' },
  { id: 'shake', nameKm: 'រំញ័រ', nameEn: 'Shake' },
  { id: 'flash', nameKm: 'ភ្លឺភ្លែត', nameEn: 'Flash' },
  { id: 'colorShift', nameKm: 'ផ្លាស់ប្តូរពណ៌', nameEn: 'Color Shift' },
  { id: 'shatter', nameKm: 'បែកជាបំណែក', nameEn: 'Shatter' },
  { id: 'dissolve', nameKm: 'រលាយបាត់', nameEn: 'Dissolve' },
];

function mkShape(
  id: string,
  categoryId: ShapeCategoryId,
  nameKm: string,
  nameEn: string,
  geometry: ShapeGeometryKind,
  decoration: ShapeDecorationKind,
  opts?: Partial<ShapePreset>,
): ShapePreset {
  return {
    id,
    categoryId,
    nameKm,
    nameEn,
    geometry,
    decoration,
    defaultFillEnabled: opts?.defaultFillEnabled ?? true,
    defaultFillColor: opts?.defaultFillColor ?? '#14B8A6',
    defaultGradientEnabled: opts?.defaultGradientEnabled ?? true,
    defaultGradientFrom: opts?.defaultGradientFrom ?? '#14B8A6',
    defaultGradientTo: opts?.defaultGradientTo ?? '#3B82F6',
    defaultStrokeEnabled: opts?.defaultStrokeEnabled ?? true,
    defaultStrokeColor: opts?.defaultStrokeColor ?? '#FFFFFF',
    defaultStrokeWidth: opts?.defaultStrokeWidth ?? 4,
    defaultGlowEnabled: opts?.defaultGlowEnabled ?? false,
    defaultGlowColor: opts?.defaultGlowColor ?? '#22D3EE',
    badgeText: opts?.badgeText,
  };
}

export const SHAPE_PRESETS_CATALOG: ShapePreset[] = [
  // 1. រូបរាងធរណីមាត្រ ១០ ម៉ូដ (geometric)
  mkShape('circle', 'geometric', 'រង្វង់', 'Circle', 'circle', 'solid', { defaultGradientFrom: '#38BDF8', defaultGradientTo: '#2563EB' }),
  mkShape('square', 'geometric', 'ការ៉េ', 'Square', 'square', 'solid', { defaultGradientFrom: '#14B8A6', defaultGradientTo: '#0D9488' }),
  mkShape('rectangle', 'geometric', 'ចតុកោណកែង', 'Rectangle', 'rectangle', 'solid', { defaultGradientFrom: '#818CF8', defaultGradientTo: '#4F46E5' }),
  mkShape('triangle', 'geometric', 'ត្រីកោណ', 'Triangle', 'triangle', 'solid', { defaultGradientFrom: '#F59E0B', defaultGradientTo: '#EA580C' }),
  mkShape('oval', 'geometric', 'រាងពងក្រពើ', 'Oval', 'oval', 'solid', { defaultGradientFrom: '#EC4899', defaultGradientTo: '#BE185D' }),
  mkShape('diamond', 'geometric', 'រាងពេជ្រ', 'Diamond', 'diamond', 'solid', { defaultGradientFrom: '#22D3EE', defaultGradientTo: '#0284C7' }),
  mkShape('hexagon', 'geometric', 'ឆកោន', 'Hexagon', 'hexagon', 'solid', { defaultGradientFrom: '#A855F7', defaultGradientTo: '#6D28D9' }),
  mkShape('octagon', 'geometric', 'ប្រាំបីជ្រុង', 'Octagon', 'octagon', 'solid', { defaultGradientFrom: '#10B981', defaultGradientTo: '#047857' }),
  mkShape('wave-shape', 'geometric', 'រាងរលក', 'Wave Shape', 'wave', 'solid', { defaultGradientFrom: '#06B6D4', defaultGradientTo: '#3B82F6' }),
  mkShape('geo-mix', 'geometric', 'រាងធរណីមាត្រចម្រុះ', 'Geometric Mix', 'octagon', 'double-neon', { defaultGradientFrom: '#F43F5E', defaultGradientTo: '#F59E0B', defaultStrokeColor: '#FDE047' }),

  // 2. ស៊ុមរូបភាពទំនើប ១០ ម៉ូដ (modern-frame)
  mkShape('rounded-frame', 'modern-frame', 'ស៊ុមមូលជ្រុង', 'Rounded Frame', 'rounded-rect', 'frame-only', { defaultFillEnabled: false, defaultStrokeWidth: 8, defaultStrokeColor: '#FFFFFF' }),
  mkShape('neon-frame', 'modern-frame', 'ស៊ុម Neon', 'Neon Frame', 'rounded-rect', 'neon', { defaultFillEnabled: false, defaultStrokeWidth: 7, defaultStrokeColor: '#22D3EE', defaultGlowEnabled: true, defaultGlowColor: '#22D3EE' }),
  mkShape('glow-3d-frame', 'modern-frame', 'ស៊ុមពន្លឺ 3D', '3D Glow Frame', 'rounded-rect', '3d-bevel', { defaultFillEnabled: false, defaultStrokeWidth: 10, defaultStrokeColor: '#38BDF8', defaultGlowEnabled: true, defaultGlowColor: '#38BDF8' }),
  mkShape('gold-frame', 'modern-frame', 'ស៊ុមមាស', 'Gold Frame', 'rounded-rect', 'gold', { defaultFillEnabled: false, defaultStrokeWidth: 10, defaultStrokeColor: '#FBBF24' }),
  mkShape('silver-frame', 'modern-frame', 'ស៊ុមប្រាក់', 'Silver Frame', 'rounded-rect', 'silver', { defaultFillEnabled: false, defaultStrokeWidth: 10, defaultStrokeColor: '#E2E8F0' }),
  mkShape('glass-frame', 'modern-frame', 'ស៊ុមកញ្ចក់', 'Glass Frame', 'rounded-rect', 'glass', { defaultFillEnabled: true, defaultFillColor: 'rgba(255,255,255,0.16)', defaultGradientEnabled: false, defaultStrokeWidth: 4, defaultStrokeColor: 'rgba(255,255,255,0.75)' }),
  mkShape('gradient-frame', 'modern-frame', 'ស៊ុមពណ៌ជម្រាល', 'Gradient Frame', 'rounded-rect', 'frame-only', { defaultFillEnabled: false, defaultGradientEnabled: true, defaultGradientFrom: '#EC4899', defaultGradientTo: '#F59E0B', defaultStrokeWidth: 10 }),
  mkShape('cinema-frame', 'modern-frame', 'ស៊ុមភាពយន្ត', 'Cinema Frame', 'rectangle', 'cinema', { defaultFillEnabled: false, defaultStrokeWidth: 6, defaultStrokeColor: '#0F172A' }),
  mkShape('polaroid-frame', 'modern-frame', 'ស៊ុមបែប Polaroid', 'Polaroid Frame', 'square', 'polaroid', { defaultFillEnabled: false, defaultStrokeWidth: 10, defaultStrokeColor: '#F8FAFC' }),
  mkShape('premium-frame', 'modern-frame', 'ស៊ុមបែប Premium', 'Premium Frame', 'rounded-rect', 'gold', { defaultFillEnabled: false, defaultStrokeWidth: 12, defaultStrokeColor: '#FDE047', defaultGlowEnabled: true, defaultGlowColor: '#F59E0B' }),

  // 3. រូបរាងបែប 3D ១០ ម៉ូដ (3d)
  mkShape('circle-3d', '3d', 'រង្វង់ 3D', '3D Circle', 'circle', '3d-bevel', { defaultGradientFrom: '#38BDF8', defaultGradientTo: '#1D4ED8' }),
  mkShape('cube-3d', '3d', 'គូប 3D', '3D Cube', 'square', '3d-cube', { defaultGradientFrom: '#A855F7', defaultGradientTo: '#4C1D95' }),
  mkShape('sphere-3d', '3d', 'ស្វ៊ែរ 3D', '3D Sphere', 'circle', '3d-sphere', { defaultGradientFrom: '#2DD4BF', defaultGradientTo: '#0F172A' }),
  mkShape('ring-3d', '3d', 'ចិញ្ចៀន 3D', '3D Ring', 'circle', '3d-ring', { defaultFillEnabled: false, defaultStrokeWidth: 14, defaultGradientFrom: '#F59E0B', defaultGradientTo: '#7C2D12' }),
  mkShape('glass-3d', '3d', 'រាងកញ្ចក់', '3D Glass', 'hexagon', 'glass', { defaultFillColor: 'rgba(186,230,253,0.28)', defaultGradientEnabled: false, defaultStrokeColor: '#E0F2FE', defaultStrokeWidth: 5 }),
  mkShape('metal-3d', '3d', 'រាងលោហៈ', '3D Metal', 'octagon', 'silver', { defaultGradientFrom: '#E2E8F0', defaultGradientTo: '#475569' }),
  mkShape('gold-3d', '3d', 'រាងមាស', '3D Gold', 'diamond', 'gold', { defaultGradientFrom: '#FEF08A', defaultGradientTo: '#B45309' }),
  mkShape('crystal-3d', '3d', 'រាងគ្រីស្តាល់', '3D Crystal', 'diamond', 'crystal', { defaultGradientFrom: '#67E8F9', defaultGradientTo: '#6366F1', defaultGlowEnabled: true, defaultGlowColor: '#67E8F9' }),
  mkShape('glossy-plastic-3d', '3d', 'រាងជ័រភ្លឺ', '3D Glossy', 'rounded-rect', '3d-sphere', { defaultGradientFrom: '#FB7185', defaultGradientTo: '#9F1239' }),
  mkShape('gradient-3d', '3d', 'រាងពណ៌ជម្រាល 3D', '3D Gradient', 'circle', '3d-bevel', { defaultGradientFrom: '#F97316', defaultGradientTo: '#8B5CF6', defaultGlowEnabled: true, defaultGlowColor: '#F472B6' }),

  // 4. រូបរាងបែបពន្លឺ ១០ ម៉ូដ (glow)
  mkShape('neon-circle', 'glow', 'Neon Circle', 'Neon Circle', 'circle', 'neon', { defaultFillEnabled: false, defaultStrokeColor: '#00F5D4', defaultStrokeWidth: 7, defaultGlowEnabled: true, defaultGlowColor: '#00F5D4' }),
  mkShape('neon-square', 'glow', 'Neon Square', 'Neon Square', 'square', 'neon', { defaultFillEnabled: false, defaultStrokeColor: '#D946EF', defaultStrokeWidth: 7, defaultGlowEnabled: true, defaultGlowColor: '#D946EF' }),
  mkShape('neon-heart', 'glow', 'Neon Heart', 'Neon Heart', 'heart', 'neon', { defaultFillEnabled: false, defaultStrokeColor: '#FB7185', defaultStrokeWidth: 7, defaultGlowEnabled: true, defaultGlowColor: '#F43F5E' }),
  mkShape('neon-star', 'glow', 'Neon Star', 'Neon Star', 'star', 'neon', { defaultFillEnabled: false, defaultStrokeColor: '#FACC15', defaultStrokeWidth: 7, defaultGlowEnabled: true, defaultGlowColor: '#FDE047' }),
  mkShape('laser-frame', 'glow', 'Laser Frame', 'Laser Frame', 'rectangle', 'double-neon', { defaultFillEnabled: false, defaultStrokeColor: '#EF4444', defaultStrokeWidth: 6, defaultGlowEnabled: true, defaultGlowColor: '#EF4444' }),
  mkShape('glow-border', 'glow', 'Glow Border', 'Glow Border', 'rounded-rect', 'neon', { defaultFillEnabled: false, defaultStrokeColor: '#38BDF8', defaultStrokeWidth: 8, defaultGlowEnabled: true, defaultGlowColor: '#38BDF8' }),
  mkShape('rainbow-shape', 'glow', 'Rainbow Shape', 'Rainbow Shape', 'circle', 'rainbow', { defaultFillEnabled: false, defaultStrokeWidth: 10, defaultGlowEnabled: true, defaultGlowColor: '#EC4899' }),
  mkShape('light-ring', 'glow', 'Light Ring', 'Light Ring', 'circle', 'double-neon', { defaultFillEnabled: false, defaultStrokeColor: '#FFFFFF', defaultStrokeWidth: 6, defaultGlowEnabled: true, defaultGlowColor: '#60A5FA' }),
  mkShape('sparkle-frame', 'glow', 'Sparkle Frame', 'Sparkle Frame', 'rounded-rect', 'sparkle', { defaultFillEnabled: false, defaultStrokeColor: '#FDE047', defaultStrokeWidth: 6, defaultGlowEnabled: true, defaultGlowColor: '#FDE047' }),
  mkShape('energy-outline', 'glow', 'Energy Outline', 'Energy Outline', 'hexagon', 'double-neon', { defaultFillEnabled: false, defaultStrokeColor: '#22D3EE', defaultStrokeWidth: 7, defaultGlowEnabled: true, defaultGlowColor: '#A855F7' }),

  // 5. រូបរាងសិល្បៈ និងច្នៃប្រឌិត ១០ ម៉ូដ (artistic)
  mkShape('brush-stroke', 'artistic', 'រូបរាងបែបស្នាមជក់', 'Brush Stroke', 'wave', 'art-brush', { defaultGradientFrom: '#F97316', defaultGradientTo: '#EC4899' }),
  mkShape('watercolor', 'artistic', 'រូបរាងពណ៌ទឹក', 'Watercolor', 'blob', 'solid', { defaultGradientFrom: '#38BDF8', defaultGradientTo: '#C084FC', defaultStrokeEnabled: false }),
  mkShape('ink-splash', 'artistic', 'រូបរាងទឹកថ្នាំ', 'Ink Splash', 'blob', 'art-ink', { defaultFillColor: '#0F172A', defaultGradientEnabled: false, defaultStrokeColor: '#38BDF8' }),
  mkShape('torn-paper', 'artistic', 'រូបរាងក្រដាសរហែក', 'Torn Paper', 'rectangle', 'art-torn', { defaultFillColor: '#F8FAFC', defaultGradientEnabled: false, defaultStrokeColor: '#CBD5E1' }),
  mkShape('art-wave', 'artistic', 'រូបរាងរលកសិល្បៈ', 'Art Wave', 'wave', 'art-brush', { defaultGradientFrom: '#14B8A6', defaultGradientTo: '#8B5CF6' }),
  mkShape('abstract-blob', 'artistic', 'រូបរាងអរូបី', 'Abstract Shape', 'blob', 'double-neon', { defaultGradientFrom: '#F43F5E', defaultGradientTo: '#F59E0B' }),
  mkShape('multicolor-art', 'artistic', 'រូបរាងចម្រុះពណ៌', 'Multicolor Art', 'burst', 'rainbow', { defaultFillEnabled: true, defaultGradientFrom: '#EC4899', defaultGradientTo: '#22D3EE' }),
  mkShape('liquid-blob', 'artistic', 'រូបរាងរាវ', 'Liquid Shape', 'blob', '3d-sphere', { defaultGradientFrom: '#06B6D4', defaultGradientTo: '#3B82F6' }),
  mkShape('floral-art', 'artistic', 'រូបរាងផ្កា', 'Floral Art', 'flower', 'solid', { defaultGradientFrom: '#FB7185', defaultGradientTo: '#FDE047' }),
  mkShape('cloud-art', 'artistic', 'រូបរាងពពក', 'Cloud Art', 'cloud', 'glass', { defaultGradientFrom: '#E0F2FE', defaultGradientTo: '#BAE6FD' }),

  // 6. រូបរាងស្នេហា និងមនោសញ្ចេតនា ១០ ម៉ូដ (romantic)
  mkShape('heart', 'romantic', 'បេះដូង', 'Heart', 'heart', 'solid', { defaultGradientFrom: '#FB7185', defaultGradientTo: '#E11D48' }),
  mkShape('double-heart', 'romantic', 'បេះដូងពីរជាន់', 'Double Heart', 'heart', 'double-heart', { defaultFillEnabled: false, defaultStrokeColor: '#FB7185', defaultStrokeWidth: 6, defaultGlowEnabled: true, defaultGlowColor: '#F43F5E' }),
  mkShape('rose-frame', 'romantic', 'ស៊ុមផ្កាកុលាប', 'Rose Frame', 'circle', 'rose-ring', { defaultFillEnabled: false, defaultStrokeColor: '#E11D48', defaultStrokeWidth: 7 }),
  mkShape('flying-flower-frame', 'romantic', 'ស៊ុមផ្កាហោះ', 'Flying Flower Frame', 'rounded-rect', 'sparkle', { defaultFillEnabled: false, defaultStrokeColor: '#F472B6', defaultStrokeWidth: 6 }),
  mkShape('pink-halo', 'romantic', 'រង្វង់ពន្លឺពណ៌ផ្កាឈូក', 'Pink Light Ring', 'circle', 'neon', { defaultFillEnabled: false, defaultStrokeColor: '#F472B6', defaultStrokeWidth: 8, defaultGlowEnabled: true, defaultGlowColor: '#F472B6' }),
  mkShape('dream-frame', 'romantic', 'ស៊ុមសុបិន', 'Dream Frame', 'oval', 'glass', { defaultFillColor: 'rgba(244,114,182,0.18)', defaultGradientEnabled: false, defaultStrokeColor: '#FBCFE8', defaultGlowEnabled: true, defaultGlowColor: '#DDD6FE' }),
  mkShape('butterfly', 'romantic', 'រូបរាងមេអំបៅ', 'Butterfly', 'butterfly', 'solid', { defaultGradientFrom: '#F472B6', defaultGradientTo: '#A855F7' }),
  mkShape('scattered-stars', 'romantic', 'ផ្កាយរាយប៉ាយ', 'Scattered Stars', 'star', 'sparkle', { defaultGradientFrom: '#FDE047', defaultGradientTo: '#F472B6', defaultGlowEnabled: true, defaultGlowColor: '#FDE047' }),
  mkShape('romantic-frame', 'romantic', 'ស៊ុមមនោសញ្ចេតនា', 'Romantic Frame', 'heart', 'glass', { defaultFillColor: 'rgba(251,113,133,0.16)', defaultGradientEnabled: false, defaultStrokeColor: '#FDA4AF', defaultStrokeWidth: 6 }),
  mkShape('love-3d-frame', 'romantic', 'ស៊ុមស្នេហា 3D', '3D Love Frame', 'heart', '3d-bevel', { defaultFillEnabled: false, defaultStrokeColor: '#FB7185', defaultStrokeWidth: 10, defaultGlowEnabled: true, defaultGlowColor: '#E11D48' }),

  // 7. រូបរាងបែបបច្ចេកវិទ្យា ១០ ម៉ូដ (tech)
  mkShape('cyber-frame', 'tech', 'Cyber Frame', 'Cyber Frame', 'octagon', 'cyber', { defaultFillEnabled: false, defaultStrokeColor: '#D946EF', defaultStrokeWidth: 6, defaultGlowEnabled: true, defaultGlowColor: '#22D3EE' }),
  mkShape('hud-frame', 'tech', 'HUD Frame', 'HUD Frame', 'rectangle', 'hud', { defaultFillEnabled: false, defaultStrokeColor: '#22D3EE', defaultStrokeWidth: 5, defaultGlowEnabled: true, defaultGlowColor: '#22D3EE' }),
  mkShape('digital-grid', 'tech', 'Digital Grid', 'Digital Grid', 'square', 'grid', { defaultFillEnabled: true, defaultFillColor: 'rgba(6,182,212,0.12)', defaultGradientEnabled: false, defaultStrokeColor: '#22D3EE', defaultStrokeWidth: 4 }),
  mkShape('hologram-shape', 'tech', 'Hologram Shape', 'Hologram Shape', 'hexagon', 'scan', { defaultFillColor: 'rgba(34,211,238,0.16)', defaultGradientEnabled: false, defaultStrokeColor: '#67E8F9', defaultStrokeWidth: 4, defaultGlowEnabled: true, defaultGlowColor: '#22D3EE' }),
  mkShape('glitch-border', 'tech', 'Glitch Border', 'Glitch Border', 'rectangle', 'glitch', { defaultFillEnabled: false, defaultStrokeColor: '#22D3EE', defaultStrokeWidth: 6 }),
  mkShape('rgb-frame', 'tech', 'RGB Frame', 'RGB Frame', 'rounded-rect', 'rgb', { defaultFillEnabled: false, defaultStrokeColor: '#FFFFFF', defaultStrokeWidth: 6 }),
  mkShape('tech-circle', 'tech', 'Tech Circle', 'Tech Circle', 'circle', 'hud', { defaultFillEnabled: false, defaultStrokeColor: '#38BDF8', defaultStrokeWidth: 5, defaultGlowEnabled: true, defaultGlowColor: '#38BDF8' }),
  mkShape('scan-frame', 'tech', 'Scan Frame', 'Scan Frame', 'rounded-rect', 'scan', { defaultFillEnabled: false, defaultStrokeColor: '#10B981', defaultStrokeWidth: 5, defaultGlowEnabled: true, defaultGlowColor: '#10B981' }),
  mkShape('futuristic-panel', 'tech', 'Futuristic Panel', 'Futuristic Panel', 'octagon', 'hud', { defaultFillColor: 'rgba(15,23,42,0.55)', defaultGradientEnabled: false, defaultStrokeColor: '#06B6D4', defaultStrokeWidth: 5 }),
  mkShape('digital-polygon', 'tech', 'Digital Polygon', 'Digital Polygon', 'hexagon', 'cyber', { defaultFillEnabled: false, defaultStrokeColor: '#A855F7', defaultStrokeWidth: 6, defaultGlowEnabled: true, defaultGlowColor: '#A855F7' }),

  // 8. រូបរាងសម្រាប់បណ្តាញសង្គម ១០ ម៉ូដ (social)
  mkShape('tiktok-frame', 'social', 'ស៊ុម TikTok', 'TikTok Frame', 'rounded-rect', 'social-tiktok', { defaultFillEnabled: false, defaultStrokeWidth: 7, defaultStrokeColor: '#22D3EE', badgeText: 'TikTok' }),
  mkShape('reels-frame', 'social', 'ស៊ុម Reels', 'Reels Frame', 'rounded-rect', 'social-reels', { defaultFillEnabled: false, defaultStrokeWidth: 8, defaultGradientFrom: '#F59E0B', defaultGradientTo: '#EC4899', badgeText: 'REELS' }),
  mkShape('youtube-frame', 'social', 'ស៊ុម YouTube', 'YouTube Frame', 'rectangle', 'social-youtube', { defaultFillEnabled: false, defaultStrokeWidth: 7, defaultStrokeColor: '#EF4444', badgeText: 'YouTube' }),
  mkShape('story-frame', 'social', 'ស៊ុម Story', 'Story Frame', 'rounded-rect', 'rainbow', { defaultFillEnabled: false, defaultStrokeWidth: 8, defaultStrokeColor: '#EC4899', badgeText: 'STORY' }),
  mkShape('profile-frame', 'social', 'ស៊ុម Profile', 'Profile Frame', 'circle', 'rainbow', { defaultFillEnabled: false, defaultStrokeWidth: 9, defaultStrokeColor: '#38BDF8' }),
  mkShape('gamer-frame', 'social', 'ស៊ុមអ្នកលេងហ្គេម', 'Gamer Frame', 'octagon', 'cyber', { defaultFillEnabled: false, defaultStrokeWidth: 7, defaultStrokeColor: '#10B981', defaultGlowEnabled: true, defaultGlowColor: '#10B981', badgeText: 'GAMER' }),
  mkShape('live-frame', 'social', 'ស៊ុម Live', 'Live Frame', 'rounded-rect', 'social-live', { defaultFillEnabled: false, defaultStrokeWidth: 6, defaultStrokeColor: '#EF4444', badgeText: 'LIVE' }),
  mkShape('subscribe-frame', 'social', 'ស៊ុម Subscribe', 'Subscribe Frame', 'rounded-rect', 'social-sub', { defaultFillColor: '#DC2626', defaultGradientEnabled: false, defaultStrokeColor: '#FFFFFF', defaultStrokeWidth: 4, badgeText: 'SUBSCRIBE' }),
  mkShape('follow-frame', 'social', 'ស៊ុម Follow', 'Follow Frame', 'rounded-rect', 'social-follow', { defaultFillColor: '#0EA5E9', defaultGradientEnabled: false, defaultStrokeColor: '#FFFFFF', defaultStrokeWidth: 4, badgeText: '+ FOLLOW' }),
  mkShape('like-share-frame', 'social', 'ស៊ុម Like និង Share', 'Like & Share Frame', 'rounded-rect', 'social-like', { defaultFillColor: '#1E293B', defaultGradientEnabled: false, defaultStrokeColor: '#F43F5E', defaultStrokeWidth: 5, badgeText: '♥ LIKE · SHARE' }),

  // 9. រូបរាងធម្មជាតិ ១០ ម៉ូដ (nature)
  mkShape('leaf', 'nature', 'ស្លឹកឈើ', 'Leaf', 'leaf', 'solid', { defaultGradientFrom: '#4ADE80', defaultGradientTo: '#15803D' }),
  mkShape('flower', 'nature', 'ផ្កា', 'Flower', 'flower', 'solid', { defaultGradientFrom: '#F472B6', defaultGradientTo: '#FB7185' }),
  mkShape('water-drop', 'nature', 'ដំណក់ទឹក', 'Water Drop', 'drop', '3d-sphere', { defaultGradientFrom: '#7DD3FC', defaultGradientTo: '#0284C7' }),
  mkShape('cloud', 'nature', 'ពពក', 'Cloud', 'cloud', 'solid', { defaultGradientFrom: '#F8FAFC', defaultGradientTo: '#CBD5E1', defaultStrokeColor: '#94A3B8' }),
  mkShape('water-wave', 'nature', 'រលកទឹក', 'Water Wave', 'wave', 'glass', { defaultGradientFrom: '#38BDF8', defaultGradientTo: '#0369A1' }),
  mkShape('sunburst', 'nature', 'ពន្លឺព្រះអាទិត្យ', 'Sunburst', 'burst', 'neon', { defaultGradientFrom: '#FDE047', defaultGradientTo: '#F97316', defaultGlowEnabled: true, defaultGlowColor: '#FBBF24' }),
  mkShape('star', 'nature', 'ផ្កាយ', 'Star', 'star', 'solid', { defaultGradientFrom: '#FDE047', defaultGradientTo: '#EAB308' }),
  mkShape('crescent-moon', 'nature', 'ព្រះចន្ទ', 'Moon', 'moon', 'solid', { defaultGradientFrom: '#FEF08A', defaultGradientTo: '#CA8A04', defaultGlowEnabled: true, defaultGlowColor: '#FDE047' }),
  mkShape('snowflake', 'nature', 'ព្រិល', 'Snowflake', 'snowflake', 'neon', { defaultFillEnabled: false, defaultStrokeColor: '#E0F2FE', defaultStrokeWidth: 5, defaultGlowEnabled: true, defaultGlowColor: '#7DD3FC' }),
  mkShape('mist-shape', 'nature', 'អ័ព្ទ', 'Mist Shape', 'cloud', 'glass', { defaultFillColor: 'rgba(226,232,240,0.28)', defaultGradientEnabled: false, defaultStrokeColor: 'rgba(255,255,255,0.45)', defaultStrokeWidth: 3 }),

  // 10. រូបរាងពិសេស ១០ ម៉ូដ (special)
  mkShape('shattered-glass-shape', 'special', 'រូបរាងបែកកញ្ចក់', 'Shattered Glass', 'hexagon', 'shatter', { defaultFillColor: 'rgba(186,230,253,0.24)', defaultGradientEnabled: false, defaultStrokeColor: '#E0F2FE', defaultStrokeWidth: 4 }),
  mkShape('fire-shape', 'special', 'រូបរាងភ្លើង', 'Fire Shape', 'drop', 'fire', { defaultGradientFrom: '#FEF08A', defaultGradientTo: '#DC2626', defaultGlowEnabled: true, defaultGlowColor: '#F97316' }),
  mkShape('smoke-shape', 'special', 'រូបរាងផ្សែង', 'Smoke Shape', 'blob', 'glass', { defaultFillColor: 'rgba(203,213,225,0.34)', defaultGradientEnabled: false, defaultStrokeColor: 'rgba(255,255,255,0.3)', defaultStrokeWidth: 3 }),
  mkShape('melting-shape', 'special', 'រូបរាងរលាយ', 'Melting Shape', 'wave', 'solid', { defaultGradientFrom: '#A855F7', defaultGradientTo: '#EC4899' }),
  mkShape('fragmented-shape', 'special', 'រូបរាងបែកជាបំណែក', 'Fragmented Shape', 'diamond', 'shatter', { defaultGradientFrom: '#F43F5E', defaultGradientTo: '#F97316' }),
  mkShape('spiral-spin', 'special', 'រូបរាងវិលជុំ', 'Spiral Spin', 'circle', 'portal', { defaultFillEnabled: false, defaultStrokeColor: '#38BDF8', defaultStrokeWidth: 6, defaultGlowEnabled: true, defaultGlowColor: '#A855F7' }),
  mkShape('portal-shape', 'special', 'រូបរាង Portal', 'Portal Shape', 'circle', 'portal', { defaultFillEnabled: false, defaultStrokeColor: '#F97316', defaultStrokeWidth: 8, defaultGlowEnabled: true, defaultGlowColor: '#FACC15' }),
  mkShape('energy-wave-shape', 'special', 'រូបរាងរលកថាមពល', 'Energy Wave', 'wave', 'double-neon', { defaultFillEnabled: false, defaultStrokeColor: '#22D3EE', defaultStrokeWidth: 7, defaultGlowEnabled: true, defaultGlowColor: '#22D3EE' }),
  mkShape('explosion-burst', 'special', 'រូបរាងផ្ទុះ', 'Explosion Burst', 'burst', 'fire', { defaultGradientFrom: '#FACC15', defaultGradientTo: '#EF4444', defaultGlowEnabled: true, defaultGlowColor: '#F97316' }),
  mkShape('magic-frame', 'special', 'រូបរាង Magic Frame', 'Magic Frame', 'rounded-rect', 'sparkle', { defaultFillEnabled: false, defaultStrokeColor: '#C084FC', defaultStrokeWidth: 7, defaultGlowEnabled: true, defaultGlowColor: '#C084FC' }),
];

export const SHAPE_PRESET_MAP: Record<string, ShapePreset> = Object.fromEntries(
  SHAPE_PRESETS_CATALOG.map((p) => [p.id, p]),
);

const FAV_SHAPES_KEY = 'minicut_fav_shapes_v1';
const CUSTOM_SHAPES_KEY = 'minicut_custom_shapes_v1';

export function loadFavoriteShapeIds(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(FAV_SHAPES_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleFavoriteShapeId(presetId: string): string[] {
  const cur = loadFavoriteShapeIds();
  const next = cur.includes(presetId)
    ? cur.filter((id) => id !== presetId)
    : [presetId, ...cur];
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(FAV_SHAPES_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

export function loadCustomSavedShapePresets(): CustomSavedShapePreset[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_SHAPES_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as CustomSavedShapePreset[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomSavedShapePresets(items: CustomSavedShapePreset[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CUSTOM_SHAPES_KEY, JSON.stringify(items.slice(0, 60)));
  } catch {
    // ignore
  }
}

export function createShapeItemFromPreset(
  preset: ShapePreset,
  id: string,
  startTime: number,
  endTime: number,
): ShapeItem {
  return {
    id,
    presetId: preset.id,
    nameKm: preset.nameKm,
    nameEn: preset.nameEn,
    categoryId: preset.categoryId,
    startTime,
    endTime: Math.max(startTime + 0.5, endTime),
    x: 0.5,
    y: 0.5,
    scale: 1,
    rotation: 0,
    opacity: 1,
    fillEnabled: preset.defaultFillEnabled,
    fillColor: preset.defaultFillColor,
    gradientEnabled: preset.defaultGradientEnabled,
    gradientFrom: preset.defaultGradientFrom,
    gradientTo: preset.defaultGradientTo,
    gradientAngle: 135,
    strokeEnabled: preset.defaultStrokeEnabled,
    strokeColor: preset.defaultStrokeColor,
    strokeWidth: preset.defaultStrokeWidth,
    shadowEnabled: false,
    shadowColor: 'rgba(0,0,0,0.75)',
    shadowBlur: 16,
    glowEnabled: preset.defaultGlowEnabled,
    glowColor: preset.defaultGlowColor,
    glowBlur: 18,
    animation: 'none',
    animationDuration: 0.7,
    animationSpeed: 1,
    blendMode: 'normal',
    maskImageScale: 1,
    maskImageX: 0,
    maskImageY: 0,
  };
}

export function buildShapePath(
  ctx: CanvasRenderingContext2D,
  geometry: ShapeGeometryKind,
  halfW: number,
  halfH: number,
): void {
  ctx.beginPath();
  switch (geometry) {
    case 'circle': {
      const r = Math.min(halfW, halfH);
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      break;
    }
    case 'oval': {
      ctx.ellipse(0, 0, halfW, halfH * 0.74, 0, 0, Math.PI * 2);
      break;
    }
    case 'square': {
      const side = Math.min(halfW, halfH);
      ctx.rect(-side, -side, side * 2, side * 2);
      break;
    }
    case 'rectangle': {
      ctx.rect(-halfW, -halfH * 0.74, halfW * 2, halfH * 1.48);
      break;
    }
    case 'rounded-rect': {
      const w = halfW * 2;
      const h = halfH * 1.68;
      const r = Math.min(w, h) * 0.16;
      const x = -halfW;
      const y = -h / 2;
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      break;
    }
    case 'triangle': {
      ctx.moveTo(0, -halfH);
      ctx.lineTo(halfW, halfH * 0.88);
      ctx.lineTo(-halfW, halfH * 0.88);
      break;
    }
    case 'diamond': {
      ctx.moveTo(0, -halfH);
      ctx.lineTo(halfW * 0.92, 0);
      ctx.lineTo(0, halfH);
      ctx.lineTo(-halfW * 0.92, 0);
      break;
    }
    case 'hexagon':
    case 'octagon': {
      const sides = geometry === 'hexagon' ? 6 : 8;
      const r = Math.min(halfW, halfH);
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      break;
    }
    case 'star': {
      const outer = Math.min(halfW, halfH);
      const inner = outer * 0.44;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 === 0 ? outer : inner;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      break;
    }
    case 'burst': {
      const outer = Math.min(halfW, halfH);
      const inner = outer * 0.62;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const r = i % 2 === 0 ? outer : inner;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      break;
    }
    case 'heart': {
      const s = Math.min(halfW, halfH);
      ctx.moveTo(0, s * 0.82);
      ctx.bezierCurveTo(-s * 1.15, s * 0.12, -s * 0.92, -s * 0.92, 0, -s * 0.34);
      ctx.bezierCurveTo(s * 0.92, -s * 0.92, s * 1.15, s * 0.12, 0, s * 0.82);
      break;
    }
    case 'drop': {
      const s = Math.min(halfW, halfH);
      ctx.moveTo(0, -s);
      ctx.bezierCurveTo(s * 0.78, -s * 0.15, s * 0.85, s * 0.92, 0, s * 0.92);
      ctx.bezierCurveTo(-s * 0.85, s * 0.92, -s * 0.78, -s * 0.15, 0, -s);
      break;
    }
    case 'leaf': {
      ctx.moveTo(-halfW * 0.85, halfH * 0.65);
      ctx.quadraticCurveTo(-halfW * 0.7, -halfH * 0.95, halfW * 0.9, -halfH * 0.75);
      ctx.quadraticCurveTo(halfW * 0.65, halfH * 0.95, -halfW * 0.85, halfH * 0.65);
      break;
    }
    case 'flower': {
      const petals = 6;
      const r = Math.min(halfW, halfH) * 0.56;
      for (let i = 0; i < petals; i++) {
        const a = (i / petals) * Math.PI * 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        ctx.moveTo(px + r * 0.58, py);
        ctx.arc(px, py, r * 0.58, 0, Math.PI * 2);
      }
      break;
    }
    case 'cloud': {
      const w = halfW * 0.9;
      const h = halfH * 0.65;
      ctx.moveTo(-w * 0.65, h * 0.65);
      ctx.bezierCurveTo(-w * 1.1, h * 0.6, -w * 0.95, -h * 0.2, -w * 0.45, -h * 0.25);
      ctx.bezierCurveTo(-w * 0.35, -h * 0.95, w * 0.35, -h * 0.95, w * 0.48, -h * 0.25);
      ctx.bezierCurveTo(w * 0.98, -h * 0.15, w * 1.05, h * 0.6, w * 0.62, h * 0.65);
      break;
    }
    case 'wave': {
      ctx.moveTo(-halfW, -halfH * 0.42);
      ctx.bezierCurveTo(-halfW * 0.35, -halfH * 0.92, halfW * 0.35, -halfH * 0.05, halfW, -halfH * 0.52);
      ctx.lineTo(halfW, halfH * 0.52);
      ctx.bezierCurveTo(halfW * 0.35, halfH * 0.92, -halfW * 0.35, halfH * 0.05, -halfW, halfH * 0.48);
      break;
    }
    case 'blob': {
      ctx.moveTo(0, -halfH * 0.92);
      ctx.bezierCurveTo(halfW * 0.95, -halfH * 0.85, halfW * 1.02, -halfH * 0.05, halfW * 0.72, halfH * 0.65);
      ctx.bezierCurveTo(halfW * 0.35, halfH * 1.02, -halfW * 0.55, halfH * 0.96, -halfW * 0.86, halfH * 0.38);
      ctx.bezierCurveTo(-halfW * 1.05, -halfH * 0.25, -halfW * 0.62, -halfH * 0.96, 0, -halfH * 0.92);
      break;
    }
    case 'moon': {
      const r = Math.min(halfW, halfH);
      ctx.arc(0, 0, r, 0.45 * Math.PI, 1.55 * Math.PI, false);
      ctx.bezierCurveTo(-r * 0.1, -r * 0.35, -r * 0.1, r * 0.35, Math.cos(0.45 * Math.PI) * r, Math.sin(0.45 * Math.PI) * r);
      break;
    }
    case 'butterfly': {
      const s = Math.min(halfW, halfH);
      ctx.moveTo(0, -s * 0.25);
      ctx.bezierCurveTo(s * 1.05, -s * 1.05, s * 1.05, s * 0.15, s * 0.2, s * 0.18);
      ctx.bezierCurveTo(s * 0.85, s * 0.45, s * 0.55, s * 1.0, 0, s * 0.45);
      ctx.bezierCurveTo(-s * 0.55, s * 1.0, -s * 0.85, s * 0.45, -s * 0.2, s * 0.18);
      ctx.bezierCurveTo(-s * 1.05, s * 0.15, -s * 1.05, -s * 1.05, 0, -s * 0.25);
      break;
    }
    case 'snowflake': {
      const r = Math.min(halfW, halfH);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const bx = Math.cos(a) * r;
        const by = Math.sin(a) * r;
        ctx.moveTo(0, 0);
        ctx.lineTo(bx, by);
        const mx = Math.cos(a) * r * 0.62;
        const my = Math.sin(a) * r * 0.62;
        ctx.moveTo(mx, my);
        ctx.lineTo(mx + Math.cos(a + 0.55) * r * 0.26, my + Math.sin(a + 0.55) * r * 0.26);
        ctx.moveTo(mx, my);
        ctx.lineTo(mx + Math.cos(a - 0.55) * r * 0.26, my + Math.sin(a - 0.55) * r * 0.26);
      }
      return; // stroked open path
    }
  }
  ctx.closePath();
}

export interface EvaluatedShapeAnimation {
  scaleMult: number;
  rotationOffset: number;
  offsetX: number;
  offsetY: number;
  opacityMult: number;
  hueRotateDeg: number;
  shatterSpread: number;
}

export function evaluateShapeAnimation(
  item: ShapeItem,
  localT: number,
  totalItemDur: number,
  scaleFactor: number,
): EvaluatedShapeAnimation {
  const animDur = Math.max(0.2, item.animationDuration || 0.7);
  const spd = clamp(item.animationSpeed || 1, 0.2, 3);
  const tAnim = localT * spd;

  let scaleMult = 1;
  let rotationOffset = 0;
  let offsetX = 0;
  let offsetY = 0;
  let opacityMult = 1;
  let hueRotateDeg = 0;
  let shatterSpread = 0;

  switch (item.animation) {
    case 'zoomPulse':
      scaleMult = 1 + Math.sin(tAnim * 4.2) * 0.14;
      break;
    case 'spin':
      rotationOffset = (tAnim * 90) % 360;
      break;
    case 'bounce':
      offsetY = -Math.abs(Math.sin(tAnim * 4.5)) * 28 * scaleFactor;
      scaleMult = 1 + Math.abs(Math.sin(tAnim * 4.5)) * 0.08;
      break;
    case 'fadeIn': {
      const p = clamp(localT / animDur, 0, 1);
      opacityMult = p;
      break;
    }
    case 'slideIn': {
      const p = clamp(localT / animDur, 0, 1);
      const ease = 1 - Math.pow(1 - p, 3);
      offsetX = (1 - ease) * -180 * scaleFactor;
      opacityMult = clamp(p * 1.4, 0, 1);
      break;
    }
    case 'shake':
      offsetX = Math.sin(tAnim * 36) * 10 * scaleFactor;
      offsetY = Math.cos(tAnim * 31) * 7 * scaleFactor;
      rotationOffset = Math.sin(tAnim * 24) * 4;
      break;
    case 'flash': {
      const pulse = Math.abs(Math.sin(tAnim * 6));
      opacityMult = 0.28 + 0.72 * pulse;
      break;
    }
    case 'colorShift':
      hueRotateDeg = (tAnim * 120) % 360;
      break;
    case 'shatter': {
      const p = clamp((localT % (animDur * 2)) / animDur, 0, 1);
      shatterSpread = Math.sin(p * Math.PI) * 18 * scaleFactor;
      rotationOffset = Math.sin(p * Math.PI) * 8;
      break;
    }
    case 'dissolve': {
      const rem = Math.max(0, totalItemDur - localT);
      if (rem < animDur) {
        opacityMult = clamp(rem / animDur, 0, 1);
        scaleMult = 1 + (1 - opacityMult) * 0.15;
      }
      break;
    }
    case 'none':
    default:
      break;
  }

  return {
    scaleMult,
    rotationOffset,
    offsetX,
    offsetY,
    opacityMult,
    hueRotateDeg,
    shatterSpread,
  };
}

export function drawShapeItemToCanvas(
  ctx: CanvasRenderingContext2D,
  item: ShapeItem,
  opts: {
    width: number;
    height: number;
    scaleFactor: number;
    t: number;
    maskImage?: HTMLImageElement | HTMLCanvasElement | null;
  },
): void {
  const { width, height, scaleFactor, t, maskImage } = opts;
  const preset = SHAPE_PRESET_MAP[item.presetId] || SHAPE_PRESETS_CATALOG[0];
  const localT = Math.max(0, t - item.startTime);
  const totalDur = Math.max(0.2, item.endTime - item.startTime);
  const anim = evaluateShapeAnimation(item, localT, totalDur, scaleFactor);

  const baseSize = 260 * scaleFactor;
  const halfW = baseSize * 0.5;
  const halfH = baseSize * 0.5;
  const cx = item.x * width + anim.offsetX;
  const cy = item.y * height + anim.offsetY;

  ctx.save();
  ctx.globalAlpha = clamp(item.opacity * anim.opacityMult, 0, 1);
  if (item.blendMode && item.blendMode !== 'normal') {
    ctx.globalCompositeOperation = item.blendMode as GlobalCompositeOperation;
  }
  if (anim.hueRotateDeg !== 0 && 'filter' in ctx) {
    ctx.filter = `hue-rotate(${Math.round(anim.hueRotateDeg)}deg)`;
  }

  ctx.translate(cx, cy);
  ctx.rotate(((item.rotation + anim.rotationOffset) * Math.PI) / 180);
  const sc = clamp(item.scale * anim.scaleMult, 0.15, 4);
  ctx.scale(sc, sc);

  if (item.shadowEnabled) {
    ctx.shadowColor = item.shadowColor || 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = Math.max(2, (item.shadowBlur || 16) * scaleFactor);
    ctx.shadowOffsetY = 4 * scaleFactor;
  } else if (item.glowEnabled) {
    ctx.shadowColor = item.glowColor || '#22D3EE';
    ctx.shadowBlur = Math.max(4, (item.glowBlur || 18) * scaleFactor);
  }

  // 1. Fill or Mask Image clipped inside shape path
  const isOpenPath = preset.geometry === 'snowflake';
  if (!isOpenPath) {
    buildShapePath(ctx, preset.geometry, halfW, halfH);

    if (maskImage) {
      ctx.save();
      ctx.clip();
      const mw =
        maskImage instanceof HTMLImageElement
          ? maskImage.naturalWidth || halfW * 2
          : maskImage.width || halfW * 2;
      const mh =
        maskImage instanceof HTMLImageElement
          ? maskImage.naturalHeight || halfH * 2
          : maskImage.height || halfH * 2;
      const cover = Math.max((halfW * 2) / Math.max(1, mw), (halfH * 2) / Math.max(1, mh));
      const imgSc = clamp(item.maskImageScale || 1, 0.35, 3.5);
      const dw = mw * cover * imgSc;
      const dh = mh * cover * imgSc;
      const ix = clamp(item.maskImageX || 0, -0.8, 0.8) * halfW * 2;
      const iy = clamp(item.maskImageY || 0, -0.8, 0.8) * halfH * 2;
      ctx.drawImage(maskImage, -dw / 2 + ix, -dh / 2 + iy, dw, dh);
      ctx.restore();
    } else if (item.fillEnabled) {
      if (item.gradientEnabled) {
        const rad = ((item.gradientAngle || 135) * Math.PI) / 180;
        const gx = Math.cos(rad) * halfW;
        const gy = Math.sin(rad) * halfH;
        const grad = ctx.createLinearGradient(-gx, -gy, gx, gy);
        grad.addColorStop(0, item.gradientFrom || '#14B8A6');
        grad.addColorStop(1, item.gradientTo || '#3B82F6');
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = item.fillColor || '#14B8A6';
      }
      ctx.fill();
    }

    // 3D Shading overlays
    if (
      preset.decoration === '3d-bevel' ||
      preset.decoration === '3d-sphere' ||
      preset.decoration === 'gold' ||
      preset.decoration === 'silver' ||
      preset.decoration === 'crystal'
    ) {
      ctx.save();
      ctx.clip();
      const sheen = ctx.createRadialGradient(-halfW * 0.35, -halfH * 0.35, 2, 0, 0, Math.max(halfW, halfH) * 1.15);
      sheen.addColorStop(0, 'rgba(255,255,255,0.48)');
      sheen.addColorStop(0.45, 'rgba(255,255,255,0.06)');
      sheen.addColorStop(1, 'rgba(0,0,0,0.42)');
      ctx.fillStyle = sheen;
      ctx.fillRect(-halfW * 1.2, -halfH * 1.2, halfW * 2.4, halfH * 2.4);
      ctx.restore();
    } else if (preset.decoration === 'grid') {
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = item.strokeColor || '#22D3EE';
      ctx.lineWidth = Math.max(1, 1.5 * scaleFactor);
      ctx.globalAlpha *= 0.45;
      const step = 28 * scaleFactor;
      for (let x = -halfW; x <= halfW; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, -halfH);
        ctx.lineTo(x, halfH);
        ctx.stroke();
      }
      for (let y = -halfH; y <= halfH; y += step) {
        ctx.beginPath();
        ctx.moveTo(-halfW, y);
        ctx.lineTo(halfW, y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 2. Stroke & Decorative Layering
  if (item.strokeEnabled && item.strokeWidth > 0) {
    const sw = Math.max(1.5, item.strokeWidth * scaleFactor);
    buildShapePath(ctx, preset.geometry, halfW, halfH);

    if (preset.decoration === 'rainbow') {
      const rg = ctx.createLinearGradient(-halfW, -halfH, halfW, halfH);
      rg.addColorStop(0, '#F43F5E');
      rg.addColorStop(0.25, '#F59E0B');
      rg.addColorStop(0.5, '#10B981');
      rg.addColorStop(0.75, '#38BDF8');
      rg.addColorStop(1, '#A855F7');
      ctx.strokeStyle = rg;
    } else if (preset.decoration === 'gold') {
      const gg = ctx.createLinearGradient(-halfW, -halfH, halfW, halfH);
      gg.addColorStop(0, '#FEF08A');
      gg.addColorStop(0.5, '#F59E0B');
      gg.addColorStop(1, '#B45309');
      ctx.strokeStyle = gg;
    } else if (preset.decoration === 'silver') {
      const sg = ctx.createLinearGradient(-halfW, -halfH, halfW, halfH);
      sg.addColorStop(0, '#FFFFFF');
      sg.addColorStop(0.5, '#94A3B8');
      sg.addColorStop(1, '#E2E8F0');
      ctx.strokeStyle = sg;
    } else {
      ctx.strokeStyle = item.strokeColor || '#FFFFFF';
    }
    ctx.lineWidth = sw;
    ctx.stroke();

    if (
      preset.decoration === 'double-neon' ||
      preset.decoration === '3d-ring' ||
      preset.decoration === 'double-heart'
    ) {
      ctx.save();
      ctx.scale(0.84, 0.84);
      buildShapePath(ctx, preset.geometry, halfW, halfH);
      ctx.strokeStyle = item.glowColor || item.strokeColor || '#22D3EE';
      ctx.lineWidth = Math.max(1.5, sw * 0.65);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 3. Special Decorations (RGB split outline, HUD brackets, Polaroid footer, Cinema sprocket, Social badges, Portal/Shatter/Sparkle)
  if (preset.decoration === 'rgb' || preset.decoration === 'glitch' || preset.decoration === 'social-tiktok') {
    const off = 5 * scaleFactor;
    ctx.save();
    ctx.translate(-off, 0);
    buildShapePath(ctx, preset.geometry, halfW, halfH);
    ctx.strokeStyle = 'rgba(34,211,238,0.85)';
    ctx.lineWidth = Math.max(2, item.strokeWidth * 0.55 * scaleFactor);
    ctx.stroke();
    ctx.translate(off * 2, 0);
    buildShapePath(ctx, preset.geometry, halfW, halfH);
    ctx.strokeStyle = 'rgba(244,63,94,0.85)';
    ctx.stroke();
    ctx.restore();
  }

  if (preset.decoration === 'hud' || preset.decoration === 'cyber') {
    const b = 26 * scaleFactor;
    const hw = halfW * 1.08;
    const hh = halfH * 0.92;
    ctx.strokeStyle = item.glowColor || item.strokeColor || '#22D3EE';
    ctx.lineWidth = 3.5 * scaleFactor;
    ctx.beginPath();
    ctx.moveTo(-hw, -hh + b); ctx.lineTo(-hw, -hh); ctx.lineTo(-hw + b, -hh);
    ctx.moveTo(hw - b, -hh); ctx.lineTo(hw, -hh); ctx.lineTo(hw, -hh + b);
    ctx.moveTo(-hw, hh - b); ctx.lineTo(-hw, hh); ctx.lineTo(-hw + b, hh);
    ctx.moveTo(hw - b, hh); ctx.lineTo(hw, hh); ctx.lineTo(hw, hh - b);
    ctx.stroke();
  }

  if (preset.decoration === 'polaroid') {
    ctx.fillStyle = item.strokeColor || '#F8FAFC';
    ctx.fillRect(-halfW, halfH * 0.68, halfW * 2, halfH * 0.34);
  }

  if (preset.decoration === 'cinema') {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(-halfW, -halfH * 0.74, halfW * 2, halfH * 0.16);
    ctx.fillRect(-halfW, halfH * 0.58, halfW * 2, halfH * 0.16);
    ctx.fillStyle = '#E2E8F0';
    for (let sx = -halfW * 0.85; sx <= halfW * 0.85; sx += halfW * 0.32) {
      ctx.fillRect(sx - 6 * scaleFactor, -halfH * 0.69, 12 * scaleFactor, 8 * scaleFactor);
      ctx.fillRect(sx - 6 * scaleFactor, halfH * 0.63, 12 * scaleFactor, 8 * scaleFactor);
    }
  }

  if (preset.decoration === 'portal') {
    for (let r = 1; r <= 3; r++) {
      ctx.beginPath();
      ctx.strokeStyle = r % 2 === 0 ? '#FACC15' : (item.strokeColor || '#F97316');
      ctx.lineWidth = (4 - r * 0.8) * scaleFactor;
      ctx.arc(0, 0, Math.min(halfW, halfH) * (0.85 - r * 0.18), t * 2.5 + r, t * 2.5 + r + Math.PI * 1.35);
      ctx.stroke();
    }
  }

  if (preset.decoration === 'shatter' || anim.shatterSpread > 0) {
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2 * scaleFactor;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * halfW * 0.92, Math.sin(a) * halfH * 0.92);
      ctx.stroke();
    }
  }

  if (preset.decoration === 'sparkle') {
    const pts: Array<[number, number]> = [
      [-halfW * 0.82, -halfH * 0.72],
      [halfW * 0.84, -halfH * 0.66],
      [-halfW * 0.78, halfH * 0.72],
      [halfW * 0.82, halfH * 0.74],
    ];
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = 2.2 * scaleFactor;
    pts.forEach(([px, py], idx) => {
      const sr = (8 + 5 * Math.abs(Math.sin(t * 4 + idx))) * scaleFactor;
      ctx.beginPath();
      ctx.moveTo(px - sr, py); ctx.lineTo(px + sr, py);
      ctx.moveTo(px, py - sr); ctx.lineTo(px, py + sr);
      ctx.stroke();
    });
  }

  if (preset.badgeText) {
    ctx.font = `700 ${Math.round(22 * scaleFactor)}px "Noto Sans Khmer", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const isBtn =
      preset.decoration === 'social-sub' ||
      preset.decoration === 'social-follow' ||
      preset.decoration === 'social-like';
    if (isBtn) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(preset.badgeText, 0, 0);
    } else {
      const bw = 112 * scaleFactor;
      const bh = 28 * scaleFactor;
      ctx.fillStyle = preset.decoration === 'social-live' ? '#EF4444' : 'rgba(15,23,42,0.88)';
      ctx.fillRect(-bw / 2, -halfH * 0.84 - bh / 2, bw, bh);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.round(16 * scaleFactor)}px sans-serif`;
      ctx.fillText(preset.badgeText, 0, -halfH * 0.84);
    }
  }

  ctx.restore();
}
