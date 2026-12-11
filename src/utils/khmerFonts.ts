export type KhmerFontCategory =
  | 'all'
  | 'modern'
  | 'display'
  | 'traditional'
  | 'art'
  | 'custom';

export interface KhmerFontOption {
  id: string;
  nameKm: string;
  nameEn: string;
  family: string;
  category: Exclude<KhmerFontCategory, 'all'>;
  license: string;
  defaultWeight: number;
}

export const KHMER_FONT_CATEGORIES: Array<{
  id: KhmerFontCategory;
  km: string;
  en: string;
}> = [
  { id: 'all', km: 'ទាំងអស់', en: 'All' },
  { id: 'modern', km: 'ទំនើប', en: 'Modern' },
  { id: 'display', km: 'ចំណងជើងដិត', en: 'Display' },
  { id: 'traditional', km: 'មូល / បុរាណ', en: 'Traditional' },
  { id: 'art', km: 'សិល្បៈ', en: 'Script/Art' },
  { id: 'custom', km: 'ផ្ទាល់ខ្លួន', en: 'Custom' },
];

export const BUILTIN_KHMER_FONTS: KhmerFontOption[] = [
  {
    id: 'noto-sans-khmer',
    nameKm: 'Noto Sans ខ្មែរ',
    nameEn: 'Noto Sans Khmer',
    family: '"Noto Sans Khmer", sans-serif',
    category: 'modern',
    license: 'SIL OFL 1.1',
    defaultWeight: 700,
  },
  {
    id: 'kantumruy-pro',
    nameKm: 'កន្ទុម្រុយ Pro',
    nameEn: 'Kantumruy Pro',
    family: '"Kantumruy Pro", sans-serif',
    category: 'modern',
    license: 'SIL OFL 1.1',
    defaultWeight: 700,
  },
  {
    id: 'battambang',
    nameKm: 'បាត់ដំបង',
    nameEn: 'Battambang',
    family: '"Battambang", sans-serif',
    category: 'modern',
    license: 'SIL OFL 1.1',
    defaultWeight: 700,
  },
  {
    id: 'hanuman',
    nameKm: 'ហនុមាន',
    nameEn: 'Hanuman',
    family: '"Hanuman", serif',
    category: 'modern',
    license: 'SIL OFL 1.1',
    defaultWeight: 700,
  },
  {
    id: 'kdam-thmor-pro',
    nameKm: 'ក្តាមថ្ម Pro',
    nameEn: 'Kdam Thmor Pro',
    family: '"Kdam Thmor Pro", sans-serif',
    category: 'modern',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
  {
    id: 'nokora',
    nameKm: 'នគរា',
    nameEn: 'Nokora',
    family: '"Nokora", sans-serif',
    category: 'modern',
    license: 'SIL OFL 1.1',
    defaultWeight: 700,
  },
  {
    id: 'koh-santepheap',
    nameKm: 'កោះសន្តិភាព',
    nameEn: 'Koh Santepheap',
    family: '"Koh Santepheap", serif',
    category: 'modern',
    license: 'SIL OFL 1.1',
    defaultWeight: 700,
  },
  {
    id: 'siemreap',
    nameKm: 'សៀមរាប',
    nameEn: 'Siemreap',
    family: '"Siemreap", sans-serif',
    category: 'modern',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
  {
    id: 'suwannaphum',
    nameKm: 'សុវណ្ណភូមិ',
    nameEn: 'Suwannaphum',
    family: '"Suwannaphum", serif',
    category: 'modern',
    license: 'SIL OFL 1.1',
    defaultWeight: 700,
  },
  {
    id: 'noto-serif-khmer',
    nameKm: 'Noto Serif ខ្មែរ',
    nameEn: 'Noto Serif Khmer',
    family: '"Noto Serif Khmer", serif',
    category: 'modern',
    license: 'SIL OFL 1.1',
    defaultWeight: 700,
  },
  {
    id: 'koulen',
    nameKm: 'គូលែន (ដិតខ្លាំង)',
    nameEn: 'Koulen',
    family: '"Koulen", sans-serif',
    category: 'display',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
  {
    id: 'bayon',
    nameKm: 'បាយ័ន',
    nameEn: 'Bayon',
    family: '"Bayon", sans-serif',
    category: 'display',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
  {
    id: 'dangrek',
    nameKm: 'ដងរែក',
    nameEn: 'Dangrek',
    family: '"Dangrek", sans-serif',
    category: 'display',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
  {
    id: 'konkhmer-sleokchher',
    nameKm: 'កូនខ្មែរ ស្លឹកឈើ',
    nameEn: 'Konkhmer Sleokchher',
    family: '"Konkhmer Sleokchher", sans-serif',
    category: 'display',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
  {
    id: 'content',
    nameKm: 'Content ខ្មែរ',
    nameEn: 'Content',
    family: '"Content", sans-serif',
    category: 'display',
    license: 'SIL OFL 1.1',
    defaultWeight: 700,
  },
  {
    id: 'moul',
    nameKm: 'អក្សរមូល (Moul)',
    nameEn: 'Moul',
    family: '"Moul", serif',
    category: 'traditional',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
  {
    id: 'moulpali',
    nameKm: 'មូលបាលី (Moulpali)',
    nameEn: 'Moulpali',
    family: '"Moulpali", serif',
    category: 'traditional',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
  {
    id: 'angkor',
    nameKm: 'អង្គរ (Angkor)',
    nameEn: 'Angkor',
    family: '"Angkor", serif',
    category: 'traditional',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
  {
    id: 'preahvihear',
    nameKm: 'ព្រះវិហារ',
    nameEn: 'Preahvihear',
    family: '"Preahvihear", serif',
    category: 'traditional',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
  {
    id: 'odor-mean-chey',
    nameKm: 'ឧត្តរមានជ័យ',
    nameEn: 'Odor Mean Chey',
    family: '"Odor Mean Chey", serif',
    category: 'traditional',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
  {
    id: 'bokor',
    nameKm: 'បូកគោ (សិល្បៈ)',
    nameEn: 'Bokor',
    family: '"Bokor", system-ui',
    category: 'art',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
  {
    id: 'taprom',
    nameKm: 'តាព្រហ្ម',
    nameEn: 'Taprom',
    family: '"Taprom", system-ui',
    category: 'art',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
  {
    id: 'freehand',
    nameKm: 'សរសេរដៃ Freehand',
    nameEn: 'Freehand',
    family: '"Freehand", cursive',
    category: 'art',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
  {
    id: 'fasthand',
    nameKm: 'សរសេរដៃរហ័ស',
    nameEn: 'Fasthand',
    family: '"Fasthand", cursive',
    category: 'art',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
  {
    id: 'metal',
    nameKm: 'មេតាល់ (Metal)',
    nameEn: 'Metal',
    family: '"Metal", cursive',
    category: 'art',
    license: 'SIL OFL 1.1',
    defaultWeight: 400,
  },
];

export async function registerCustomFontBuffer(
  family: string,
  buffer: ArrayBuffer,
): Promise<boolean> {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  const face = new FontFace(family, buffer);
  const loaded = await face.load();
  document.fonts.add(loaded);
  return true;
}

export function sanitizeFontFamilyName(fileName: string): string {
  const base = fileName.replace(/\.(ttf|otf|woff2?|TTF|OTF|WOFF2?)$/, '');
  const clean = base.replace(/["'\\;{}<>]/g, '').trim() || 'CustomKhmerFont';
  return clean.slice(0, 48);
}

export function validateFontFile(file: File): { valid: boolean; error?: string } {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const allowed = new Set(['ttf', 'otf', 'woff', 'woff2']);
  if (!allowed.has(ext)) {
    return {
      valid: false,
      error: 'សូមជ្រើសរើសឯកសារពុម្ពអក្សរ .ttf, .otf, .woff ឬ .woff2 ប៉ុណ្ណោះ។',
    };
  }
  if (file.size <= 0 || file.size > 25 * 1024 * 1024) {
    return {
      valid: false,
      error: 'ទំហំពុម្ពអក្សរមិនត្រឹមត្រូវ (អតិបរមា 25MB)។',
    };
  }
  return { valid: true };
}
