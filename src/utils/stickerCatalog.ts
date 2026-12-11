import {
  OverlayItem,
  StickerAnimation,
  StickerCategoryId,
} from '../types/editor';
import { clamp } from './time';

export interface StickerCategoryMeta {
  id: StickerCategoryId;
  labelKm: string;
  labelEn: string;
}

export interface BuiltinStickerItem {
  id: string;
  category: StickerCategoryId;
  labelKm: string;
  labelEn: string;
  keywords: string;
  styleMode: '2d' | '3d' | 'neon' | 'luxury';
  /** If set, MP4 Canvas draws crisp Khmer Unicode text using loaded web fonts on top of the badge SVG. */
  khmerTextSpec?: {
    text: string;
    color: string;
    strokeColor: string;
    fontSize: number;
    fontFamily: string;
    yRatio?: number;
  };
}

export const STICKER_CATEGORIES: StickerCategoryMeta[] = [
  { id: 'emoji', labelKm: 'មុខញញឹម & អារម្មណ៍', labelEn: 'Emoji & Mood' },
  { id: 'love', labelKm: 'ស្នេហា & បេះដូង', labelEn: 'Love & Hearts' },
  { id: 'animals', labelKm: 'សត្វ & តុក្កតា', labelEn: 'Animals & Cute' },
  { id: '3d', labelKm: '3D គួរឱ្យស្រឡាញ់', labelEn: '3D & Props' },
  { id: 'neon', labelKm: 'ពន្លឺ Neon', labelEn: 'Neon Glow' },
  { id: 'arrows', labelKm: 'ព្រួញ & សញ្ញា', labelEn: 'Arrows & Marks' },
  { id: 'gaming', labelKm: 'Gaming & Tech', labelEn: 'Gaming & Tech' },
  { id: 'luxury', labelKm: 'មាស ប្រាក់ ប្រណីត', labelEn: 'Gold & Luxury' },
  { id: 'reaction', labelKm: 'កំប្លែង & ប្រតិកម្ម', labelEn: 'Funny & Reactions' },
  { id: 'khmer', labelKm: 'ពាក្យខ្មែរ', labelEn: 'Khmer Words' },
];

export const BUILTIN_STICKER_CATALOG: BuiltinStickerItem[] = [
  // 1. Emoji & Mood (10)
  { id: 'smile', category: 'emoji', labelKm: 'ញញឹម', labelEn: 'Happy Smile', keywords: 'smile happy face emoji ញញឹម សប្បាយ', styleMode: '2d' },
  { id: 'emo_laugh', category: 'emoji', labelKm: 'សើចទឹកភ្នែក', labelEn: 'Laugh Tears', keywords: 'laugh cry lol haha សើច ហាហា', styleMode: '2d' },
  { id: 'emo_heart_eyes', category: 'emoji', labelKm: 'ភ្នែកបេះដូង', labelEn: 'Heart Eyes', keywords: 'love heart eyes ស្រឡាញ់ ភ្នែកបេះដូង', styleMode: '2d' },
  { id: 'emo_cool', category: 'emoji', labelKm: 'វ៉ែនតាខ្មៅ', labelEn: 'Cool Shades', keywords: 'cool sunglasses swag ឡូយ វ៉ែនតា', styleMode: '2d' },
  { id: 'emo_shock', category: 'emoji', labelKm: 'ភ្ញាក់ផ្អើល', labelEn: 'Shocked', keywords: 'shock surprise omg ភ្ញាក់ផ្អើល វ៉ាវ', styleMode: '2d' },
  { id: 'emo_angry', category: 'emoji', labelKm: 'ខឹងក្រហម', labelEn: 'Angry', keywords: 'angry mad ខឹង ក្រហម', styleMode: '2d' },
  { id: 'emo_cry', category: 'emoji', labelKm: 'យំទឹកភ្នែក', labelEn: 'Crying', keywords: 'sad cry tear យំ ទឹកភ្នែក កំសត់', styleMode: '2d' },
  { id: 'emo_blush', category: 'emoji', labelKm: 'អៀនថ្ពាល់ក្រហម', labelEn: 'Blushing', keywords: 'shy blush cute អៀន គួរឱ្យស្រឡាញ់', styleMode: '2d' },
  { id: 'emo_think', category: 'emoji', labelKm: 'គិតពិចារណា', labelEn: 'Thinking', keywords: 'think hmm question គិត សង្ស័យ', styleMode: '2d' },
  { id: 'emo_wink', category: 'emoji', labelKm: 'ព្រិចភ្នែក', labelEn: 'Playful Wink', keywords: 'wink tongue playful ព្រិចភ្នែក លេងសើច', styleMode: '2d' },

  // 2. Love & Hearts (10)
  { id: 'heart', category: 'love', labelKm: 'បេះដូងក្រហម', labelEn: 'Red Heart', keywords: 'heart love red បេះដូង ស្រឡាញ់', styleMode: '3d' },
  { id: 'love_twin', category: 'love', labelKm: 'បេះដូងភ្លោះ', labelEn: 'Twin Hearts', keywords: 'hearts double love បេះដូងពីរ គូស្នេហ៍', styleMode: '2d' },
  { id: 'love_letter', category: 'love', labelKm: 'សំបុត្រស្នេហា', labelEn: 'Love Letter', keywords: 'letter envelope love សំបុត្រ ស្នេហា', styleMode: '2d' },
  { id: 'love_ring', category: 'love', labelKm: 'ចិញ្ចៀនពេជ្រ', labelEn: 'Diamond Ring', keywords: 'ring wedding love ចិញ្ចៀន ការ', styleMode: '3d' },
  { id: 'love_rose', category: 'love', labelKm: 'ផ្កាកុលាប', labelEn: 'Red Rose', keywords: 'rose flower romance ផ្កា កុលាប', styleMode: '2d' },
  { id: 'love_broken', category: 'love', labelKm: 'បេះដូងបាក់', labelEn: 'Broken Heart', keywords: 'broken sad heartbreak ខូចចិត្ត បាក់បេះដូង', styleMode: '2d' },
  { id: 'love_cupid', category: 'love', labelKm: 'ព្រួញស្នេហ៍', labelEn: 'Cupid Arrow', keywords: 'cupid arrow heart ព្រួញស្នេហ៍', styleMode: '2d' },
  { id: 'love_kiss', category: 'love', labelKm: 'ស្នាមថើប', labelEn: 'Kiss Mark', keywords: 'kiss lips love ថើប បបូរមាត់', styleMode: '2d' },
  { id: 'love_couple', category: 'love', labelKm: 'គូស្នេហ៍', labelEn: 'Couple Hearts', keywords: 'couple romance គូស្នេហ៍ ផ្អែមល្ហែម', styleMode: '2d' },
  { id: 'love_ribbon', category: 'love', labelKm: 'បេះដូងបូ', labelEn: 'Gift Heart', keywords: 'ribbon bow heart កាដូ បេះដូង', styleMode: '3d' },

  // 3. Animals & Cute (10)
  { id: 'ani_cat', category: 'animals', labelKm: 'កូនឆ្មា', labelEn: 'Cute Cat', keywords: 'cat kitty meow ឆ្មា គួរឱ្យស្រឡាញ់', styleMode: '2d' },
  { id: 'ani_dog', category: 'animals', labelKm: 'កូនឆ្កែ', labelEn: 'Happy Puppy', keywords: 'dog puppy woof ឆ្កែ កូនឆ្កែ', styleMode: '2d' },
  { id: 'ani_panda', category: 'animals', labelKm: 'ខ្លាឃ្មុំផេនដា', labelEn: 'Panda Bear', keywords: 'panda bear cute ផេនដា ខ្លាឃ្មុំ', styleMode: '2d' },
  { id: 'ani_bunny', category: 'animals', labelKm: 'ទន្សាយស', labelEn: 'White Bunny', keywords: 'rabbit bunny cute ទន្សាយ', styleMode: '2d' },
  { id: 'ani_fox', category: 'animals', labelKm: 'កញ្ជ្រោងតូច', labelEn: 'Little Fox', keywords: 'fox orange cute កញ្ជ្រោង', styleMode: '2d' },
  { id: 'ani_frog', category: 'animals', labelKm: 'កង្កែបញញឹម', labelEn: 'Happy Frog', keywords: 'frog green meme កង្កែប', styleMode: '2d' },
  { id: 'ani_butterfly', category: 'animals', labelKm: 'មេអំបៅ', labelEn: 'Butterfly', keywords: 'butterfly wing nature មេអំបៅ', styleMode: '2d' },
  { id: 'ani_duck', category: 'animals', labelKm: 'កូនទា', labelEn: 'Yellow Duck', keywords: 'duck chick yellow កូនទា', styleMode: '2d' },
  { id: 'ani_elephant', category: 'animals', labelKm: 'ដំរីតូច', labelEn: 'Baby Elephant', keywords: 'elephant khmer cute ដំរី', styleMode: '2d' },
  { id: 'ani_dino', category: 'animals', labelKm: 'ដាយណូស័រ', labelEn: 'Cute Dino', keywords: 'dino dinosaur cute ដាយណូស័រ', styleMode: '2d' },

  // 4. 3D & Cute Props (10)
  { id: 'star', category: '3d', labelKm: 'ផ្កាយ 3D', labelEn: '3D Star', keywords: 'star 3d gold ផ្កាយ 3D', styleMode: '3d' },
  { id: 'd3_thumb', category: '3d', labelKm: 'មេដៃ Like 3D', labelEn: '3D Thumbs Up', keywords: 'like thumb up 3d មេដៃ ឡូយ', styleMode: '3d' },
  { id: 'd3_mic', category: '3d', labelKm: 'មីក្រូហ្វូន 3D', labelEn: '3D Studio Mic', keywords: 'mic podcast sing 3d មីក្រូហ្វូន', styleMode: '3d' },
  { id: 'd3_cam', category: '3d', labelKm: 'កាមេរ៉ា 3D', labelEn: '3D Camera', keywords: 'camera photo vlog 3d កាមេរ៉ា', styleMode: '3d' },
  { id: 'd3_gift', category: '3d', labelKm: 'ប្រអប់កាដូ 3D', labelEn: '3D Gift Box', keywords: 'gift box present 3d កាដូ', styleMode: '3d' },
  { id: 'd3_coffee', category: '3d', labelKm: 'កាហ្វេ 3D', labelEn: '3D Coffee Cup', keywords: 'coffee cup drink 3d កាហ្វេ', styleMode: '3d' },
  { id: 'd3_robot', category: '3d', labelKm: 'មនុស្សយន្ត 3D', labelEn: '3D Cute Bot', keywords: 'robot ai bot 3d មនុស្សយន្ត', styleMode: '3d' },
  { id: 'd3_rocket', category: '3d', labelKm: 'រ៉ុក្កែត 3D', labelEn: '3D Rocket', keywords: 'rocket launch space 3d រ៉ុក្កែត', styleMode: '3d' },
  { id: 'd3_music', category: '3d', labelKm: 'ណោតភ្លេង 3D', labelEn: '3D Music Note', keywords: 'music note song 3d ភ្លេង ចម្រៀង', styleMode: '3d' },
  { id: 'd3_balloon', category: '3d', labelKm: 'ប៉េងប៉ោង 3D', labelEn: '3D Party Balloon', keywords: 'balloon party 3d ប៉េងប៉ោង ជប់លៀង', styleMode: '3d' },

  // 5. Neon Glow (10)
  { id: 'bolt', category: 'neon', labelKm: 'ផ្លេកបន្ទោរ Neon', labelEn: 'Neon Bolt', keywords: 'bolt lightning neon ផ្លេកបន្ទោរ', styleMode: 'neon' },
  { id: 'spark', category: 'neon', labelKm: 'ពន្លឺផ្កាយ Neon', labelEn: 'Neon Sparkle', keywords: 'sparkle glow neon ពន្លឺ', styleMode: 'neon' },
  { id: 'neon_heart', category: 'neon', labelKm: 'បេះដូង Neon', labelEn: 'Neon Heart', keywords: 'heart pink neon បេះដូង ភ្លឺ', styleMode: 'neon' },
  { id: 'neon_frame', category: 'neon', labelKm: 'ស៊ុម Neon', labelEn: 'Neon Frame', keywords: 'frame border cyber neon ស៊ុម', styleMode: 'neon' },
  { id: 'neon_headset', category: 'neon', labelKm: 'កាស Neon', labelEn: 'Neon Headphones', keywords: 'headphones music neon កាស', styleMode: 'neon' },
  { id: 'neon_play', category: 'neon', labelKm: 'សញ្ញា Play Neon', labelEn: 'Neon Play', keywords: 'play video button neon លេង', styleMode: 'neon' },
  { id: 'neon_wings', category: 'neon', labelKm: 'ស្លាបពន្លឺ Neon', labelEn: 'Neon Wings', keywords: 'wings angel cyber neon ស្លាប', styleMode: 'neon' },
  { id: 'neon_moon', category: 'neon', labelKm: 'ព្រះច័ន្ទ Neon', labelEn: 'Neon Moon', keywords: 'moon night glow neon ព្រះច័ន្ទ', styleMode: 'neon' },
  { id: 'neon_music', category: 'neon', labelKm: 'រលកសំឡេង Neon', labelEn: 'Neon Equalizer', keywords: 'sound wave visualizer neon រលកសំឡេង', styleMode: 'neon' },
  { id: 'neon_crown', category: 'neon', labelKm: 'មកុដ Neon', labelEn: 'Neon Crown', keywords: 'crown glow neon មកុដ', styleMode: 'neon' },

  // 6. Arrows & Marks (10)
  { id: 'arrow', category: 'arrows', labelKm: 'ព្រួញត្រង់', labelEn: 'Teal Arrow', keywords: 'arrow right point ព្រួញ ចង្អុល', styleMode: '2d' },
  { id: 'arr_curve', category: 'arrows', labelKm: 'ព្រួញកោងក្រហម', labelEn: 'Curved Red Arrow', keywords: 'arrow curve red point ព្រួញកោង', styleMode: '2d' },
  { id: 'arr_double', category: 'arrows', labelKm: 'ព្រួញពីរជាន់', labelEn: 'Double Chevron', keywords: 'chevron fast forward arrow ព្រួញ', styleMode: 'neon' },
  { id: 'arr_circle', category: 'arrows', labelKm: 'រង្វង់សម្គាល់', labelEn: 'Highlight Circle', keywords: 'circle highlight focus រង្វង់ សម្គាល់', styleMode: '2d' },
  { id: 'arr_check', category: 'arrows', labelKm: 'សញ្ញាគ្រីស', labelEn: 'Check Mark', keywords: 'check yes done green គ្រីស ត្រូវ', styleMode: '3d' },
  { id: 'arr_cross', category: 'arrows', labelKm: 'សញ្ញាខ្វែង', labelEn: 'Cross Mark', keywords: 'cross x no wrong ខ្វែង ខុស', styleMode: '3d' },
  { id: 'arr_exclaim', category: 'arrows', labelKm: 'សញ្ញាឧទាន !', labelEn: 'Alert !', keywords: 'exclamation alert warning ! ឧទាន', styleMode: '3d' },
  { id: 'arr_question', category: 'arrows', labelKm: 'សញ្ញាសួរ ?', labelEn: 'Question ?', keywords: 'question mark wonder ? សួរ', styleMode: '3d' },
  { id: 'arr_pin', category: 'arrows', labelKm: 'ម្ជុលទីតាំង', labelEn: 'Map Pin', keywords: 'location pin map place ទីតាំង', styleMode: '3d' },
  { id: 'arr_target', category: 'arrows', labelKm: 'គោលដៅ Target', labelEn: 'Bullseye Target', keywords: 'target aim goal គោលដៅ', styleMode: '2d' },

  // 7. Gaming & Tech (10)
  { id: 'game_pad', category: 'gaming', labelKm: 'ដៃហ្គេម', labelEn: 'Game Controller', keywords: 'controller gamepad play ហ្គេម', styleMode: '3d' },
  { id: 'game_gg', category: 'gaming', labelKm: 'ស្លាក GG', labelEn: 'GG Badge', keywords: 'gg good game esports ហ្គេម', styleMode: 'neon' },
  { id: 'game_trophy', category: 'gaming', labelKm: 'ពានជើងឯក', labelEn: 'Esports Trophy', keywords: 'trophy winner esports ពានរង្វាន់', styleMode: '3d' },
  { id: 'game_shield', category: 'gaming', labelKm: 'ខែលការពារ', labelEn: 'Cyber Shield', keywords: 'shield armor defense ខែល', styleMode: 'neon' },
  { id: 'game_battery', category: 'gaming', labelKm: 'ថ្ម 100%', labelEn: 'Power 100%', keywords: 'battery power energy ថ្ម', styleMode: '2d' },
  { id: 'game_wifi', category: 'gaming', labelKm: 'សញ្ញា 5G / WiFi', labelEn: 'Live Signal', keywords: 'wifi signal live stream សញ្ញា', styleMode: 'neon' },
  { id: 'game_no1', category: 'gaming', labelKm: 'លេខ ១ #1', labelEn: 'Rank #1', keywords: 'number 1 winner rank លេខ១', styleMode: '3d' },
  { id: 'game_sub', category: 'gaming', labelKm: 'ប៊ូតុង Subscribe', labelEn: 'Subscribe Red', keywords: 'subscribe youtube channel ជាវ', styleMode: '2d' },
  { id: 'game_bell', category: 'gaming', labelKm: 'កណ្តឹង Alert', labelEn: 'Notification Bell', keywords: 'bell alert notify កណ្តឹង', styleMode: '3d' },
  { id: 'game_sword', category: 'gaming', labelKm: 'ដាវឡាស៊ែរ', labelEn: 'Cyber Blade', keywords: 'sword blade gaming ដាវ', styleMode: 'neon' },

  // 8. Gold, Silver & Luxury (10)
  { id: 'crown', category: 'luxury', labelKm: 'មកុដមាស', labelEn: 'Royal Gold Crown', keywords: 'crown king queen gold មកុដ មាស', styleMode: 'luxury' },
  { id: 'lux_diamond', category: 'luxury', labelKm: 'ពេជ្រប្រណីត', labelEn: 'Luxury Diamond', keywords: 'diamond gem jewel ពេជ្រ', styleMode: 'luxury' },
  { id: 'lux_vip', category: 'luxury', labelKm: 'ស្លាក VIP មាស', labelEn: 'VIP Gold Emblem', keywords: 'vip luxury gold badge ប្រណីត', styleMode: 'luxury' },
  { id: 'lux_medal', category: 'luxury', labelKm: 'មេដាយមាស', labelEn: 'Gold Medal', keywords: 'medal award first មេដាយ', styleMode: 'luxury' },
  { id: 'lux_laurel', category: 'luxury', labelKm: 'ស្លឹកឈើជ័យលាភី', labelEn: 'Gold Laurel', keywords: 'laurel award winner ជ័យលាភី', styleMode: 'luxury' },
  { id: 'lux_frame', category: 'luxury', labelKm: 'ស៊ុមមាសប្រណីត', labelEn: 'Gold Frame', keywords: 'frame border gold ornament ស៊ុមមាស', styleMode: 'luxury' },
  { id: 'lux_silver_star', category: 'luxury', labelKm: 'ផ្កាយប្រាក់', labelEn: 'Platinum Star', keywords: 'silver platinum star ផ្កាយប្រាក់', styleMode: 'luxury' },
  { id: 'lux_verified', category: 'luxury', labelKm: 'សញ្ញា Verified', labelEn: 'Verified Seal', keywords: 'verified badge seal បញ្ជាក់', styleMode: 'luxury' },
  { id: 'lux_lotus', category: 'luxury', labelKm: 'ផ្កាឈូកមាស', labelEn: 'Golden Lotus', keywords: 'lotus khmer gold ផ្កាឈូក មាស', styleMode: 'luxury' },
  { id: 'lux_spark_ring', category: 'luxury', labelKm: 'រង្វង់មាសភ្លឺ', labelEn: 'Gold Halo', keywords: 'halo ring gold glow រង្វង់មាស', styleMode: 'luxury' },

  // 9. Funny & Reactions (10)
  { id: 'fire', category: 'reaction', labelKm: 'ភ្លើងក្តៅ', labelEn: 'On Fire', keywords: 'fire hot lit flame ភ្លើង ក្តៅ', styleMode: '2d' },
  { id: 'react_boom', category: 'reaction', labelKm: 'ផ្ទុះ BOOM!', labelEn: 'Comic BOOM', keywords: 'boom explosion comic ផ្ទុះ', styleMode: '2d' },
  { id: 'react_wow_bubble', category: 'reaction', labelKm: 'ពពុះ WOW!', labelEn: 'Comic WOW', keywords: 'wow bubble comic វ៉ាវ', styleMode: '2d' },
  { id: 'react_sweat', category: 'reaction', labelKm: 'តំណក់ញើស', labelEn: 'Sweat Drops', keywords: 'sweat anime funny ញើស អៀន', styleMode: '2d' },
  { id: 'react_eyes', category: 'reaction', labelKm: 'ភ្នែកសម្លឹង', labelEn: 'Googly Eyes', keywords: 'eyes look stare ភ្នែក សម្លឹង', styleMode: '2d' },
  { id: 'react_clap', category: 'reaction', labelKm: 'ទះដៃ', labelEn: 'Clapping Hands', keywords: 'clap applause bravo ទះដៃ', styleMode: '2d' },
  { id: 'react_100', category: 'reaction', labelKm: 'ពិន្ទុ 100%', labelEn: '100 Percent', keywords: '100 real perfect score ១០០', styleMode: '2d' },
  { id: 'react_dizzy', category: 'reaction', labelKm: 'វិលមុខ', labelEn: 'Dizzy Spiral', keywords: 'dizzy confused spiral វិលមុខ', styleMode: '2d' },
  { id: 'react_popcorn', category: 'reaction', labelKm: 'ពោតលីង', labelEn: 'Popcorn Drama', keywords: 'popcorn drama watch ពោតលីង រឿង', styleMode: '2d' },
  { id: 'react_zzz', category: 'reaction', labelKm: 'ងងុយគេង Zzz', labelEn: 'Sleepy Zzz', keywords: 'sleep zzz tired គេង ងងុយ', styleMode: '2d' },

  // 10. Khmer Words & Titles (10)
  {
    id: 'km_awesome',
    category: 'khmer',
    labelKm: 'អស្ចារ្យ!',
    labelEn: 'Awesome!',
    keywords: 'អស្ចារ្យ khmer awesome great',
    styleMode: '3d',
    khmerTextSpec: {
      text: 'អស្ចារ្យ!',
      color: '#FFFFFF',
      strokeColor: '#7C2D12',
      fontSize: 22,
      fontFamily: '"Koulen", "Noto Sans Khmer", sans-serif',
    },
  },
  {
    id: 'km_thanks',
    category: 'khmer',
    labelKm: 'សូមអរគុណ',
    labelEn: 'Thank You',
    keywords: 'សូមអរគុណ khmer thank you',
    styleMode: 'luxury',
    khmerTextSpec: {
      text: 'សូមអរគុណ',
      color: '#FEF3C7',
      strokeColor: '#78350F',
      fontSize: 19,
      fontFamily: '"Noto Sans Khmer", sans-serif',
    },
  },
  {
    id: 'km_cool',
    category: 'khmer',
    labelKm: 'ឡូយណាស់',
    labelEn: 'So Cool',
    keywords: 'ឡូយណាស់ khmer cool nice',
    styleMode: 'neon',
    khmerTextSpec: {
      text: 'ឡូយណាស់',
      color: '#5EEAD4',
      strokeColor: '#042F2E',
      fontSize: 20,
      fontFamily: '"Koulen", "Noto Sans Khmer", sans-serif',
    },
  },
  {
    id: 'km_love',
    category: 'khmer',
    labelKm: 'ស្រឡាញ់',
    labelEn: 'Love',
    keywords: 'ស្រឡាញ់ khmer love heart',
    styleMode: '3d',
    khmerTextSpec: {
      text: 'ស្រឡាញ់',
      color: '#FFFFFF',
      strokeColor: '#881337',
      fontSize: 21,
      fontFamily: '"Noto Sans Khmer", sans-serif',
    },
  },
  {
    id: 'km_haha',
    category: 'khmer',
    labelKm: 'ហាហា',
    labelEn: 'Haha',
    keywords: 'ហាហា khmer haha funny lol',
    styleMode: '2d',
    khmerTextSpec: {
      text: 'ហាហា!',
      color: '#111827',
      strokeColor: '#FFFFFF',
      fontSize: 25,
      fontFamily: '"Koulen", "Noto Sans Khmer", sans-serif',
    },
  },
  {
    id: 'wow',
    category: 'khmer',
    labelKm: 'វ៉ាវ!',
    labelEn: 'Wow!',
    keywords: 'វ៉ាវ khmer wow amazing',
    styleMode: '2d',
    khmerTextSpec: {
      text: 'វ៉ាវ!',
      color: '#FFFFFF',
      strokeColor: '#042F2E',
      fontSize: 24,
      fontFamily: '"Koulen", "Noto Sans Khmer", sans-serif',
    },
  },
  {
    id: 'like',
    category: 'khmer',
    labelKm: 'ឡូយ!',
    labelEn: 'Nice!',
    keywords: 'ឡូយ khmer like good',
    styleMode: '2d',
    khmerTextSpec: {
      text: 'ឡូយ!',
      color: '#FFFFFF',
      strokeColor: '#0F172A',
      fontSize: 23,
      fontFamily: '"Koulen", "Noto Sans Khmer", sans-serif',
    },
  },
  {
    id: 'km_hello',
    category: 'khmer',
    labelKm: 'សួស្តី!',
    labelEn: 'Hello!',
    keywords: 'សួស្តី khmer hello hi welcome',
    styleMode: '2d',
    khmerTextSpec: {
      text: 'សួស្តី!',
      color: '#FFFFFF',
      strokeColor: '#1E3A8A',
      fontSize: 23,
      fontFamily: '"Noto Sans Khmer", sans-serif',
    },
  },
  {
    id: 'km_follow',
    category: 'khmer',
    labelKm: 'តាមដានផង!',
    labelEn: 'Follow Us!',
    keywords: 'តាមដានផង khmer follow subscribe',
    styleMode: 'neon',
    khmerTextSpec: {
      text: 'តាមដានផង!',
      color: '#FFFFFF',
      strokeColor: '#831843',
      fontSize: 18,
      fontFamily: '"Noto Sans Khmer", sans-serif',
    },
  },
  {
    id: 'km_perfect',
    category: 'khmer',
    labelKm: 'ល្អឥតខ្ចោះ',
    labelEn: 'Perfect',
    keywords: 'ល្អឥតខ្ចោះ khmer perfect top',
    styleMode: 'luxury',
    khmerTextSpec: {
      text: 'ល្អឥតខ្ចោះ',
      color: '#FFFBEB',
      strokeColor: '#713F12',
      fontSize: 18,
      fontFamily: '"Noto Sans Khmer", sans-serif',
    },
  },
];

export const STICKER_BY_ID: Record<string, BuiltinStickerItem> = Object.fromEntries(
  BUILTIN_STICKER_CATALOG.map((item) => [item.id, item]),
);

function khmerBadgeShape(
  stickerId: string,
  uid: string,
  includeText: boolean,
): string {
  const item = STICKER_BY_ID[stickerId];
  const spec = item?.khmerTextSpec;
  const textEl =
    includeText && spec
      ? `<text x="64" y="${Math.round((spec.yRatio ?? 0.56) * 128)}" text-anchor="middle" dominant-baseline="middle" font-size="${Math.round(spec.fontSize * 1.15)}" font-weight="800" font-family="${spec.fontFamily.replace(/"/g, "'")}" fill="${spec.color}" stroke="${spec.strokeColor}" stroke-width="3.5" paint-order="stroke">${spec.text}</text>`
      : '';

  switch (stickerId) {
    case 'km_awesome':
      return `
        <defs>
          <linearGradient id="${uid}_bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#FB923C"/>
            <stop offset="50%" stop-color="#F97316"/>
            <stop offset="100%" stop-color="#EA580C"/>
          </linearGradient>
        </defs>
        <path d="M16 36L28 24l18 6 18-10 18 10 18-6 12 12-4 28 6 24-18 10-32 8-32-8-18-10 6-24z" fill="url(#${uid}_bg)" stroke="#FFFFFF" stroke-width="5" stroke-linejoin="round"/>
        <ellipse cx="64" cy="40" rx="34" ry="8" fill="#FFFFFF" opacity="0.24"/>
        ${textEl}`;
    case 'km_thanks':
      return `
        <defs>
          <linearGradient id="${uid}_bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#FDE68A"/>
            <stop offset="48%" stop-color="#D97706"/>
            <stop offset="100%" stop-color="#92400E"/>
          </linearGradient>
        </defs>
        <rect x="8" y="34" width="112" height="60" rx="22" fill="#1E1B18" stroke="url(#${uid}_bg)" stroke-width="6"/>
        <rect x="14" y="40" width="100" height="48" rx="16" fill="none" stroke="#FDE68A" stroke-width="1.5" opacity="0.6"/>
        <path d="M64 20l4 8 9 1-6 6 2 9-9-4-9 4 2-9-6-6 9-1z" fill="#FCD34D"/>
        ${textEl}`;
    case 'km_cool':
      return `
        <defs>
          <linearGradient id="${uid}_bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#06B6D4"/>
            <stop offset="100%" stop-color="#7C3AED"/>
          </linearGradient>
        </defs>
        <rect x="8" y="34" width="112" height="58" rx="18" fill="#0B1220" stroke="url(#${uid}_bg)" stroke-width="6"/>
        <rect x="15" y="41" width="98" height="44" rx="12" fill="url(#${uid}_bg)" opacity="0.22"/>
        ${textEl}`;
    case 'km_love':
      return `
        <defs>
          <linearGradient id="${uid}_bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#FB7185"/>
            <stop offset="100%" stop-color="#E11D48"/>
          </linearGradient>
        </defs>
        <rect x="10" y="36" width="108" height="56" rx="28" fill="url(#${uid}_bg)" stroke="#FFFFFF" stroke-width="5"/>
        <path d="M25 22c3-5 11-5 14 0 3-5 11-5 14 0 2 6-14 16-14 16S23 28 25 22z" fill="#F43F5E" stroke="#FFFFFF" stroke-width="3"/>
        <path d="M89 24c2-4 7-4 9 0 2-4 7-4 9 0 1 4-9 10-9 10s-10-6-9-10z" fill="#FDA4AF"/>
        ${textEl}`;
    case 'km_haha':
      return `
        <polygon points="64,12 78,28 100,20 102,42 122,54 108,72 118,94 94,96 82,116 64,104 46,116 34,96 10,94 20,72 6,54 26,42 28,20 50,28" fill="#FACC15" stroke="#111827" stroke-width="5" stroke-linejoin="round"/>
        ${textEl}`;
    case 'wow':
      return `
        <defs>
          <linearGradient id="${uid}_bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#2DD4BF"/>
            <stop offset="100%" stop-color="#0D9488"/>
          </linearGradient>
        </defs>
        <rect x="10" y="32" width="108" height="64" rx="22" fill="url(#${uid}_bg)" stroke="#FFFFFF" stroke-width="5"/>
        <polygon points="24,18 28,28 38,28 30,34 32,44 24,38 16,44 18,34 10,28 20,28" fill="#FDE047"/>
        ${textEl}`;
    case 'like':
      return `
        <defs>
          <linearGradient id="${uid}_bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#2563EB"/>
            <stop offset="100%" stop-color="#0F766E"/>
          </linearGradient>
        </defs>
        <rect x="10" y="34" width="108" height="60" rx="20" fill="url(#${uid}_bg)" stroke="#FFFFFF" stroke-width="5"/>
        ${textEl}`;
    case 'km_hello':
      return `
        <defs>
          <linearGradient id="${uid}_bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#38BDF8"/>
            <stop offset="100%" stop-color="#2563EB"/>
          </linearGradient>
        </defs>
        <path d="M16 34h96a14 14 0 0 1 14 14v32a14 14 0 0 1-14 14H46l-18 16 4-16H16A14 14 0 0 1 2 80V48a14 14 0 0 1 14-14z" fill="url(#${uid}_bg)" stroke="#FFFFFF" stroke-width="4.5" stroke-linejoin="round"/>
        ${textEl}`;
    case 'km_follow':
      return `
        <defs>
          <linearGradient id="${uid}_bg" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#EC4899"/>
            <stop offset="100%" stop-color="#8B5CF6"/>
          </linearGradient>
        </defs>
        <rect x="6" y="36" width="116" height="56" rx="28" fill="url(#${uid}_bg)" stroke="#FFFFFF" stroke-width="5"/>
        <circle cx="24" cy="64" r="6" fill="#FDE047"/>
        ${textEl}`;
    case 'km_perfect':
    default:
      return `
        <defs>
          <linearGradient id="${uid}_bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#FDE047"/>
            <stop offset="55%" stop-color="#EAB308"/>
            <stop offset="100%" stop-color="#A16207"/>
          </linearGradient>
        </defs>
        <rect x="8" y="34" width="112" height="60" rx="18" fill="#18181B" stroke="url(#${uid}_bg)" stroke-width="6"/>
        <circle cx="64" cy="24" r="10" fill="url(#${uid}_bg)" stroke="#FFFFFF" stroke-width="2.5"/>
        <path d="M59 24l3 3 7-7" stroke="#18181B" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        ${textEl}`;
  }
}

export function buildStickerSvgMarkup(
  stickerId: string,
  options?: { uidPrefix?: string; includeKhmerText?: boolean },
): string {
  const uid = (options?.uidPrefix || `st_${stickerId}`).replace(/[^a-zA-Z0-9_-]/g, '_');
  const includeText = options?.includeKhmerText ?? true;

  if (STICKER_BY_ID[stickerId]?.category === 'khmer') {
    const inner = khmerBadgeShape(stickerId, uid, includeText);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${inner}</svg>`;
  }

  let inner = '';
  switch (stickerId) {
    // ── 1. EMOJI & MOOD ──────────────────────────────────────────────────────
    case 'smile':
      inner = `
        <defs><radialGradient id="${uid}_g" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#FDE68A"/><stop offset="65%" stop-color="#FBBF24"/><stop offset="100%" stop-color="#D97706"/></radialGradient></defs>
        <circle cx="64" cy="64" r="50" fill="url(#${uid}_g)" stroke="#FFFFFF" stroke-width="5"/>
        <ellipse cx="38" cy="70" rx="7" ry="4" fill="#FB7185" opacity="0.55"/>
        <ellipse cx="90" cy="70" rx="7" ry="4" fill="#FB7185" opacity="0.55"/>
        <circle cx="46" cy="52" r="6.5" fill="#1F2937"/><circle cx="44" cy="50" r="2" fill="#FFFFFF"/>
        <circle cx="82" cy="52" r="6.5" fill="#1F2937"/><circle cx="80" cy="50" r="2" fill="#FFFFFF"/>
        <path d="M40 76c6 14 42 14 48 0" stroke="#1F2937" stroke-width="6" fill="none" stroke-linecap="round"/>`;
      break;
    case 'emo_laugh':
      inner = `
        <circle cx="64" cy="64" r="50" fill="#FACC15" stroke="#FFFFFF" stroke-width="5"/>
        <path d="M36 48l14 6-14 6" stroke="#1F2937" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M92 48l-14 6 14 6" stroke="#1F2937" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M36 72h56c-2 22-54 22-56 0z" fill="#7F1D1D" stroke="#1F2937" stroke-width="3"/>
        <path d="M48 84c6-4 26-4 32 0-4 6-28 6-32 0z" fill="#FB7185"/>
        <path d="M22 64c-8 8-8 18 0 22 8-4 8-14 0-22z" fill="#38BDF8" stroke="#FFFFFF" stroke-width="2"/>
        <path d="M106 64c8 8 8 18 0 22-8-4-8-14 0-22z" fill="#38BDF8" stroke="#FFFFFF" stroke-width="2"/>`;
      break;
    case 'emo_heart_eyes':
      inner = `
        <circle cx="64" cy="64" r="50" fill="#FBBF24" stroke="#FFFFFF" stroke-width="5"/>
        <path d="M44 46c-4-7-15-5-15 4 0 8 15 16 15 16s15-8 15-16c0-9-11-11-15-4z" fill="#F43F5E"/>
        <path d="M84 46c-4-7-15-5-15 4 0 8 15 16 15 16s15-8 15-16c0-9-11-11-15-4z" fill="#F43F5E"/>
        <path d="M40 78c6 14 42 14 48 0" stroke="#1F2937" stroke-width="6" fill="none" stroke-linecap="round"/>`;
      break;
    case 'emo_cool':
      inner = `
        <circle cx="64" cy="64" r="50" fill="#FBBF24" stroke="#FFFFFF" stroke-width="5"/>
        <rect x="20" y="42" width="40" height="24" rx="7" fill="#0F172A" stroke="#FFFFFF" stroke-width="2"/>
        <rect x="68" y="42" width="40" height="24" rx="7" fill="#0F172A" stroke="#FFFFFF" stroke-width="2"/>
        <line x1="58" y1="50" x2="70" y2="50" stroke="#0F172A" stroke-width="5"/>
        <line x1="26" y1="48" x2="38" y2="58" stroke="#FFFFFF" stroke-width="2.5" opacity="0.55"/>
        <line x1="74" y1="48" x2="86" y2="58" stroke="#FFFFFF" stroke-width="2.5" opacity="0.55"/>
        <path d="M46 82c10 8 28 6 36-2" stroke="#1F2937" stroke-width="5.5" fill="none" stroke-linecap="round"/>`;
      break;
    case 'emo_shock':
      inner = `
        <circle cx="64" cy="64" r="50" fill="#FDE047" stroke="#FFFFFF" stroke-width="5"/>
        <circle cx="46" cy="50" r="10" fill="#FFFFFF" stroke="#1F2937" stroke-width="3"/><circle cx="46" cy="50" r="4" fill="#1F2937"/>
        <circle cx="82" cy="50" r="10" fill="#FFFFFF" stroke="#1F2937" stroke-width="3"/><circle cx="82" cy="50" r="4" fill="#1F2937"/>
        <ellipse cx="64" cy="84" rx="12" ry="15" fill="#7F1D1D" stroke="#1F2937" stroke-width="3"/>`;
      break;
    case 'emo_angry':
      inner = `
        <defs><linearGradient id="${uid}_g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#FB7185"/><stop offset="100%" stop-color="#DC2626"/></linearGradient></defs>
        <circle cx="64" cy="64" r="50" fill="url(#${uid}_g)" stroke="#FFFFFF" stroke-width="5"/>
        <path d="M32 42l22 10M96 42L74 52" stroke="#1F2937" stroke-width="6" stroke-linecap="round"/>
        <circle cx="45" cy="57" r="5.5" fill="#1F2937"/><circle cx="83" cy="57" r="5.5" fill="#1F2937"/>
        <path d="M44 86c8-10 32-10 40 0" stroke="#1F2937" stroke-width="6" fill="none" stroke-linecap="round"/>`;
      break;
    case 'emo_cry':
      inner = `
        <circle cx="64" cy="64" r="50" fill="#FBBF24" stroke="#FFFFFF" stroke-width="5"/>
        <rect x="38" y="54" width="14" height="40" rx="6" fill="#38BDF8" opacity="0.85"/>
        <rect x="76" y="54" width="14" height="40" rx="6" fill="#38BDF8" opacity="0.85"/>
        <path d="M36 52c4-5 12-5 16 0" stroke="#1F2937" stroke-width="5" fill="none" stroke-linecap="round"/>
        <path d="M76 52c4-5 12-5 16 0" stroke="#1F2937" stroke-width="5" fill="none" stroke-linecap="round"/>
        <ellipse cx="64" cy="82" rx="14" ry="9" fill="#7F1D1D"/>`;
      break;
    case 'emo_blush':
      inner = `
        <circle cx="64" cy="64" r="50" fill="#FDE68A" stroke="#FFFFFF" stroke-width="5"/>
        <path d="M36 56c4-8 14-8 18 0" stroke="#1F2937" stroke-width="5" fill="none" stroke-linecap="round"/>
        <path d="M74 56c4-8 14-8 18 0" stroke="#1F2937" stroke-width="5" fill="none" stroke-linecap="round"/>
        <ellipse cx="34" cy="69" rx="9" ry="5" fill="#F43F5E" opacity="0.6"/>
        <ellipse cx="94" cy="69" rx="9" ry="5" fill="#F43F5E" opacity="0.6"/>
        <path d="M52 77c4 7 20 7 24 0" stroke="#1F2937" stroke-width="5" fill="none" stroke-linecap="round"/>`;
      break;
    case 'emo_think':
      inner = `
        <circle cx="64" cy="62" r="48" fill="#FBBF24" stroke="#FFFFFF" stroke-width="5"/>
        <path d="M36 40c5-4 12-4 16 0" stroke="#1F2937" stroke-width="4.5" fill="none" stroke-linecap="round"/>
        <circle cx="46" cy="52" r="5.5" fill="#1F2937"/><circle cx="82" cy="50" r="5.5" fill="#1F2937"/>
        <path d="M48 76c10-2 22 2 28-4" stroke="#1F2937" stroke-width="5" fill="none" stroke-linecap="round"/>
        <path d="M44 90h26l8 16-24 6z" fill="#F59E0B" stroke="#1F2937" stroke-width="3.5" stroke-linejoin="round"/>`;
      break;
    case 'emo_wink':
      inner = `
        <circle cx="64" cy="64" r="50" fill="#FACC15" stroke="#FFFFFF" stroke-width="5"/>
        <circle cx="45" cy="50" r="6.5" fill="#1F2937"/><circle cx="43" cy="48" r="2" fill="#FFFFFF"/>
        <path d="M74 50c4-5 14-5 18 0" stroke="#1F2937" stroke-width="5.5" fill="none" stroke-linecap="round"/>
        <path d="M40 74c8 12 40 12 48 0" stroke="#1F2937" stroke-width="5" fill="none" stroke-linecap="round"/>
        <path d="M56 80v14a8 8 0 0 0 16 0V80z" fill="#FB7185" stroke="#1F2937" stroke-width="3"/>`;
      break;

    // ── 2. LOVE & HEARTS ─────────────────────────────────────────────────────
    case 'heart':
      inner = `
        <defs><radialGradient id="${uid}_g" cx="35%" cy="28%" r="72%"><stop offset="0%" stop-color="#FDA4AF"/><stop offset="45%" stop-color="#F43F5E"/><stop offset="100%" stop-color="#BE123C"/></radialGradient></defs>
        <path d="M64 108S16 77 16 43a26 26 0 0 1 48-14 26 26 0 0 1 48 14c0 34-48 65-48 65z" fill="url(#${uid}_g)" stroke="#FFFFFF" stroke-width="5"/>
        <ellipse cx="42" cy="36" rx="9" ry="5" transform="rotate(-30 42 36)" fill="#FFFFFF" opacity="0.55"/>`;
      break;
    case 'love_twin':
      inner = `
        <path d="M48 92S16 70 16 46a18 18 0 0 1 32-10 18 18 0 0 1 32 10c0 24-32 46-32 46z" fill="#FB7185" stroke="#FFFFFF" stroke-width="4.5"/>
        <path d="M84 106S56 86 56 64a16 16 0 0 1 28-9 16 16 0 0 1 28 9c0 22-28 42-28 42z" fill="#E11D48" stroke="#FFFFFF" stroke-width="4.5"/>`;
      break;
    case 'love_letter':
      inner = `
        <rect x="16" y="34" width="96" height="66" rx="10" fill="#FFF1F2" stroke="#FFFFFF" stroke-width="5"/>
        <path d="M16 38l48 36 48-36" fill="none" stroke="#FDA4AF" stroke-width="4.5"/>
        <path d="M64 78S46 65 46 53a10 10 0 0 1 18-6 10 10 0 0 1 18 6c0 12-18 25-18 25z" fill="#F43F5E"/>`;
      break;
    case 'love_ring':
      inner = `
        <defs><linearGradient id="${uid}_gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FEF08A"/><stop offset="50%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></linearGradient></defs>
        <circle cx="64" cy="76" r="32" fill="none" stroke="url(#${uid}_gold)" stroke-width="11"/>
        <polygon points="64,14 82,30 64,48 46,30" fill="#67E8F9" stroke="#FFFFFF" stroke-width="3.5"/>
        <polygon points="64,14 74,30 64,48 54,30" fill="#CFFAFE" opacity="0.7"/>`;
      break;
    case 'love_rose':
      inner = `
        <path d="M64 62v50" stroke="#16A34A" stroke-width="7" stroke-linecap="round"/>
        <path d="M64 88c-16-4-22-16-14-20 8-4 14 8 14 20z" fill="#22C55E"/>
        <path d="M64 78c16-4 22-16 14-20-8-4-14 8-14 20z" fill="#22C55E"/>
        <circle cx="64" cy="40" r="24" fill="#E11D48" stroke="#FFFFFF" stroke-width="4"/>
        <path d="M50 38c6-12 22-12 28 0-4 14-24 14-28 0z" fill="#FB7185"/>
        <circle cx="64" cy="37" r="7" fill="#9F1239"/>`;
      break;
    case 'love_broken':
      inner = `
        <path d="M62 106S16 76 16 43a25 25 0 0 1 46-14l-6 20 12 16-8 16 2 25z" fill="#BE123C" stroke="#FFFFFF" stroke-width="4.5"/>
        <path d="M68 106S112 76 112 43a25 25 0 0 0-44-14l-4 18 12 16-8 18z" fill="#F43F5E" stroke="#FFFFFF" stroke-width="4.5"/>`;
      break;
    case 'love_cupid':
      inner = `
        <path d="M64 102S22 74 22 46a22 22 0 0 1 42-12 22 22 0 0 1 42 12c0 28-42 56-42 56z" fill="#F43F5E" stroke="#FFFFFF" stroke-width="4.5"/>
        <line x1="14" y1="98" x2="112" y2="20" stroke="#FDE047" stroke-width="6" stroke-linecap="round"/>
        <polygon points="116,16 100,20 110,32" fill="#FDE047"/>
        <path d="M12 90l14 4-4 14" stroke="#FB7185" stroke-width="4" fill="none"/>`;
      break;
    case 'love_kiss':
      inner = `
        <path d="M22 62c14-22 30-16 42-8 12-8 28-14 42 8-14 8-28 4-42 0-14 4-28 8-42 0z" fill="#F43F5E" stroke="#FFFFFF" stroke-width="3.5"/>
        <path d="M26 66c16 26 60 26 76 0-16 4-26 2-38 4-12-2-22 0-38-4z" fill="#E11D48" stroke="#FFFFFF" stroke-width="3.5"/>`;
      break;
    case 'love_couple':
      inner = `
        <circle cx="42" cy="46" r="16" fill="#FDE68A" stroke="#FFFFFF" stroke-width="3.5"/>
        <circle cx="86" cy="46" r="16" fill="#FED7AA" stroke="#FFFFFF" stroke-width="3.5"/>
        <path d="M18 98c0-18 48-18 48 0z" fill="#38BDF8" stroke="#FFFFFF" stroke-width="3.5"/>
        <path d="M62 98c0-18 48-18 48 0z" fill="#FB7185" stroke="#FFFFFF" stroke-width="3.5"/>
        <path d="M64 34S54 27 54 21a6 6 0 0 1 10-3 6 6 0 0 1 10 3c0 6-10 13-10 13z" fill="#F43F5E"/>`;
      break;
    case 'love_ribbon':
      inner = `
        <path d="M64 108S18 78 18 45a24 24 0 0 1 46-12 24 24 0 0 1 46 12c0 33-46 63-46 63z" fill="#EC4899" stroke="#FFFFFF" stroke-width="5"/>
        <path d="M34 32c14 0 24 14 30 20-6 6-18 12-30 4-8-6-8-24 0-24z" fill="#FDE047"/>
        <path d="M94 32c-14 0-24 14-30 20 6 6 18 12 30 4 8-6 8-24 0-24z" fill="#FDE047"/>
        <circle cx="64" cy="52" r="7" fill="#F59E0B"/>`;
      break;

    // ── 3. ANIMALS & CUTE ────────────────────────────────────────────────────
    case 'ani_cat':
      inner = `
        <path d="M24 52L20 18l24 16h40l24-16-4 34c8 12 8 34-6 46-12 10-56 10-68 0-14-12-14-34-6-46z" fill="#FDBA74" stroke="#FFFFFF" stroke-width="5"/>
        <polygon points="27,44 25,26 40,36" fill="#FB7185"/>
        <polygon points="101,44 103,26 88,36" fill="#FB7185"/>
        <circle cx="46" cy="64" r="5.5" fill="#1F2937"/><circle cx="82" cy="64" r="5.5" fill="#1F2937"/>
        <polygon points="64,73 59,68 69,68" fill="#F43F5E"/>
        <path d="M54 78c4 5 10 3 10-3 0 6 6 8 10 3" stroke="#1F2937" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
      break;
    case 'ani_dog':
      inner = `
        <ellipse cx="26" cy="58" rx="12" ry="24" fill="#92400E" stroke="#FFFFFF" stroke-width="3.5"/>
        <ellipse cx="102" cy="58" rx="12" ry="24" fill="#92400E" stroke="#FFFFFF" stroke-width="3.5"/>
        <circle cx="64" cy="66" r="40" fill="#FDE68A" stroke="#FFFFFF" stroke-width="4.5"/>
        <circle cx="48" cy="58" r="6" fill="#1F2937"/><circle cx="80" cy="58" r="6" fill="#1F2937"/>
        <ellipse cx="64" cy="70" rx="8" ry="6" fill="#1F2937"/>
        <path d="M58 84a6 8 0 0 0 12 0z" fill="#FB7185"/>`;
      break;
    case 'ani_panda':
      inner = `
        <circle cx="30" cy="30" r="14" fill="#1E293B" stroke="#FFFFFF" stroke-width="4"/>
        <circle cx="98" cy="30" r="14" fill="#1E293B" stroke="#FFFFFF" stroke-width="4"/>
        <circle cx="64" cy="68" r="42" fill="#FFFFFF" stroke="#1E293B" stroke-width="4.5"/>
        <ellipse cx="46" cy="62" rx="11" ry="13" transform="rotate(-15 46 62)" fill="#1E293B"/>
        <ellipse cx="82" cy="62" rx="11" ry="13" transform="rotate(15 82 62)" fill="#1E293B"/>
        <circle cx="47" cy="61" r="4" fill="#FFFFFF"/><circle cx="81" cy="61" r="4" fill="#FFFFFF"/>
        <ellipse cx="64" cy="76" rx="7" ry="5" fill="#1E293B"/>
        <path d="M54 86c5 6 15 6 20 0" stroke="#1E293B" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
      break;
    case 'ani_bunny':
      inner = `
        <ellipse cx="46" cy="32" rx="11" ry="24" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="4"/>
        <ellipse cx="82" cy="32" rx="11" ry="24" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="4"/>
        <ellipse cx="46" cy="32" rx="5" ry="16" fill="#FDA4AF"/>
        <ellipse cx="82" cy="32" rx="5" ry="16" fill="#FDA4AF"/>
        <circle cx="64" cy="76" r="36" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="4.5"/>
        <circle cx="50" cy="72" r="4.5" fill="#1F2937"/><circle cx="78" cy="72" r="4.5" fill="#1F2937"/>
        <polygon points="64,82 59,77 69,77" fill="#FB7185"/>`;
      break;
    case 'ani_fox':
      inner = `
        <polygon points="22,52 24,18 52,38" fill="#EA580C" stroke="#FFFFFF" stroke-width="4"/>
        <polygon points="106,52 104,18 76,38" fill="#EA580C" stroke="#FFFFFF" stroke-width="4"/>
        <path d="M22 60c0 28 24 44 42 48 18-4 42-20 42-48 0-16-18-26-42-26S22 44 22 60z" fill="#F97316" stroke="#FFFFFF" stroke-width="4"/>
        <path d="M26 70c10 18 28 28 38 34-18-4-32-16-38-34z" fill="#FFF7ED"/>
        <path d="M102 70c-10 18-28 28-38 34 18-4 32-16 38-34z" fill="#FFF7ED"/>
        <circle cx="48" cy="64" r="5" fill="#1F2937"/><circle cx="80" cy="64" r="5" fill="#1F2937"/>
        <circle cx="64" cy="84" r="5.5" fill="#1F2937"/>`;
      break;
    case 'ani_frog':
      inner = `
        <circle cx="40" cy="40" r="14" fill="#4ADE80" stroke="#FFFFFF" stroke-width="4"/>
        <circle cx="88" cy="40" r="14" fill="#4ADE80" stroke="#FFFFFF" stroke-width="4"/>
        <ellipse cx="64" cy="74" rx="44" ry="34" fill="#22C55E" stroke="#FFFFFF" stroke-width="4.5"/>
        <circle cx="40" cy="40" r="6" fill="#1F2937"/><circle cx="88" cy="40" r="6" fill="#1F2937"/>
        <ellipse cx="64" cy="84" rx="28" ry="16" fill="#BBF7D0"/>
        <path d="M44 72c10 10 30 10 40 0" stroke="#14532D" stroke-width="4.5" fill="none" stroke-linecap="round"/>`;
      break;
    case 'ani_butterfly':
      inner = `
        <ellipse cx="38" cy="48" rx="24" ry="22" fill="#A855F7" stroke="#FFFFFF" stroke-width="4"/>
        <ellipse cx="90" cy="48" rx="24" ry="22" fill="#A855F7" stroke="#FFFFFF" stroke-width="4"/>
        <ellipse cx="42" cy="82" rx="18" ry="16" fill="#EC4899" stroke="#FFFFFF" stroke-width="4"/>
        <ellipse cx="86" cy="82" rx="18" ry="16" fill="#EC4899" stroke="#FFFFFF" stroke-width="4"/>
        <circle cx="36" cy="46" r="7" fill="#FDE047"/><circle cx="92" cy="46" r="7" fill="#FDE047"/>
        <rect x="59" y="34" width="10" height="58" rx="5" fill="#1E293B"/>`;
      break;
    case 'ani_duck':
      inner = `
        <circle cx="64" cy="64" r="42" fill="#FDE047" stroke="#FFFFFF" stroke-width="5"/>
        <circle cx="48" cy="54" r="5.5" fill="#1F2937"/><circle cx="80" cy="54" r="5.5" fill="#1F2937"/>
        <ellipse cx="64" cy="72" rx="18" ry="10" fill="#F97316" stroke="#EA580C" stroke-width="2.5"/>`;
      break;
    case 'ani_elephant':
      inner = `
        <circle cx="24" cy="60" r="18" fill="#93C5FD" stroke="#FFFFFF" stroke-width="4"/>
        <circle cx="104" cy="60" r="18" fill="#93C5FD" stroke="#FFFFFF" stroke-width="4"/>
        <circle cx="64" cy="62" r="34" fill="#60A5FA" stroke="#FFFFFF" stroke-width="4.5"/>
        <circle cx="50" cy="56" r="4.5" fill="#1E293B"/><circle cx="78" cy="56" r="4.5" fill="#1E293B"/>
        <path d="M58 68v24c0 8 12 8 14 0" stroke="#3B82F6" stroke-width="11" fill="none" stroke-linecap="round"/>`;
      break;
    case 'ani_dino':
      inner = `
        <path d="M40 24l10 10-8 10M60 18l12 10-8 10" stroke="#FACC15" stroke-width="5" stroke-linecap="round" fill="none"/>
        <path d="M30 88c-4-34 14-60 44-58 22 2 34 16 34 32 0 18-16 20-26 20v20H30z" fill="#22C55E" stroke="#FFFFFF" stroke-width="4.5" stroke-linejoin="round"/>
        <circle cx="80" cy="52" r="5" fill="#1E293B"/>
        <path d="M76 68c8 4 18 2 22-4" stroke="#14532D" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
      break;

    // ── 4. 3D & PROPS ────────────────────────────────────────────────────────
    case 'star':
      inner = `
        <defs><linearGradient id="${uid}_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FEF08A"/><stop offset="55%" stop-color="#FBBF24"/><stop offset="100%" stop-color="#D97706"/></linearGradient></defs>
        <path d="M64 12l15.6 32 35.2 5-25.4 24.8 6 35L64 92.2 32.6 108.8l6-35L13.2 49l35.2-5z" fill="url(#${uid}_g)" stroke="#FFFFFF" stroke-width="4.5" stroke-linejoin="round"/>
        <path d="M64 16l10 28H46z" fill="#FFFFFF" opacity="0.28"/>`;
      break;
    case 'd3_thumb':
      inner = `
        <defs><linearGradient id="${uid}_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#60A5FA"/><stop offset="100%" stop-color="#2563EB"/></linearGradient></defs>
        <rect x="18" y="56" width="22" height="50" rx="6" fill="#1E3A8A" stroke="#FFFFFF" stroke-width="4"/>
        <path d="M40 58l18-38c5-8 16-4 14 8l-4 20h30c10 0 14 10 10 20l-6 24c-2 8-10 14-20 14H40z" fill="url(#${uid}_g)" stroke="#FFFFFF" stroke-width="4.5" stroke-linejoin="round"/>`;
      break;
    case 'd3_mic':
      inner = `
        <defs><linearGradient id="${uid}_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#E2E8F0"/><stop offset="100%" stop-color="#64748B"/></linearGradient></defs>
        <rect x="44" y="14" width="40" height="58" rx="20" fill="url(#${uid}_g)" stroke="#FFFFFF" stroke-width="4"/>
        <path d="M32 54c0 22 64 22 64 0" fill="none" stroke="#14B8A6" stroke-width="6" stroke-linecap="round"/>
        <line x1="64" y1="74" x2="64" y2="108" stroke="#14B8A6" stroke-width="7" stroke-linecap="round"/>
        <line x1="44" y1="108" x2="84" y2="108" stroke="#FFFFFF" stroke-width="7" stroke-linecap="round"/>`;
      break;
    case 'd3_cam':
      inner = `
        <rect x="14" y="34" width="100" height="68" rx="14" fill="#1E293B" stroke="#FFFFFF" stroke-width="4.5"/>
        <rect x="44" y="22" width="40" height="14" rx="5" fill="#334155" stroke="#FFFFFF" stroke-width="3"/>
        <circle cx="64" cy="68" r="22" fill="#0F172A" stroke="#38BDF8" stroke-width="5"/>
        <circle cx="64" cy="68" r="11" fill="#22D3EE"/>
        <circle cx="94" cy="48" r="5" fill="#F43F5E"/>`;
      break;
    case 'd3_gift':
      inner = `
        <rect x="20" y="50" width="88" height="60" rx="10" fill="#F43F5E" stroke="#FFFFFF" stroke-width="4.5"/>
        <rect x="14" y="36" width="100" height="18" rx="6" fill="#FB7185" stroke="#FFFFFF" stroke-width="4"/>
        <rect x="56" y="36" width="16" height="74" fill="#FDE047"/>
        <path d="M64 36c-14-20-32-12-26 0zM64 36c14-20 32-12 26 0z" fill="#FACC15" stroke="#FFFFFF" stroke-width="2.5"/>`;
      break;
    case 'd3_coffee':
      inner = `
        <path d="M26 48h64v44c0 12-12 20-32 20s-32-8-32-20z" fill="#F8FAFC" stroke="#FFFFFF" stroke-width="4.5"/>
        <path d="M90 56c16 0 16 26 0 26" fill="none" stroke="#FFFFFF" stroke-width="7"/>
        <ellipse cx="58" cy="48" rx="32" ry="8" fill="#78350F"/>
        <path d="M44 26c-4-6 6-10 2-16M64 26c-4-6 6-10 2-16" stroke="#CBD5E1" stroke-width="4" fill="none" stroke-linecap="round"/>`;
      break;
    case 'd3_robot':
      inner = `
        <line x1="64" y1="16" x2="64" y2="30" stroke="#38BDF8" stroke-width="5"/>
        <circle cx="64" cy="14" r="6" fill="#F43F5E"/>
        <rect x="24" y="30" width="80" height="66" rx="18" fill="#38BDF8" stroke="#FFFFFF" stroke-width="4.5"/>
        <rect x="34" y="46" width="60" height="30" rx="10" fill="#0F172A"/>
        <circle cx="50" cy="61" r="6" fill="#2DD4BF"/><circle cx="78" cy="61" r="6" fill="#2DD4BF"/>`;
      break;
    case 'd3_rocket':
      inner = `
        <path d="M64 12c24 22 26 58 14 78H50c-12-20-10-56 14-78z" fill="#F8FAFC" stroke="#FFFFFF" stroke-width="4"/>
        <path d="M46 72L26 92l24-4zM82 72l20 20-24-4z" fill="#F43F5E"/>
        <circle cx="64" cy="48" r="11" fill="#38BDF8" stroke="#1E293B" stroke-width="3"/>
        <path d="M54 90l10 24 10-24z" fill="#F97316"/>`;
      break;
    case 'd3_music':
      inner = `
        <defs><linearGradient id="${uid}_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#C084FC"/><stop offset="100%" stop-color="#EC4899"/></linearGradient></defs>
        <path d="M52 24l52-10v64a14 14 0 1 1-10-13V34l-32 6v48a14 14 0 1 1-10-13z" fill="url(#${uid}_g)" stroke="#FFFFFF" stroke-width="4" stroke-linejoin="round"/>`;
      break;
    case 'd3_balloon':
      inner = `
        <defs><radialGradient id="${uid}_g" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#FDA4AF"/><stop offset="60%" stop-color="#EC4899"/><stop offset="100%" stop-color="#9D174D"/></radialGradient></defs>
        <ellipse cx="64" cy="52" rx="36" ry="42" fill="url(#${uid}_g)" stroke="#FFFFFF" stroke-width="4.5"/>
        <ellipse cx="48" cy="36" rx="9" ry="14" transform="rotate(-20 48 36)" fill="#FFFFFF" opacity="0.45"/>
        <path d="M64 96c-6 12 8 16 0 24" stroke="#E2E8F0" stroke-width="3.5" fill="none"/>`;
      break;

    // ── 5. NEON GLOW ─────────────────────────────────────────────────────────
    case 'bolt':
      inner = `
        <path d="M72 10L24 72h36l-8 46 52-64H68z" fill="#FACC15" stroke="#FEF08A" stroke-width="5" stroke-linejoin="round"/>`;
      break;
    case 'spark':
      inner = `
        <path d="M64 8l12 44 44 12-44 12-12 44-12-44-44-12 44-12z" fill="#2DD4BF" stroke="#CCFBF1" stroke-width="4"/>`;
      break;
    case 'neon_heart':
      inner = `
        <path d="M64 106S18 76 18 44a24 24 0 0 1 46-12 24 24 0 0 1 46 12c0 32-46 62-46 62z" fill="none" stroke="#F43F5E" stroke-width="10"/>
        <path d="M64 106S18 76 18 44a24 24 0 0 1 46-12 24 24 0 0 1 46 12c0 32-46 62-46 62z" fill="none" stroke="#FDA4AF" stroke-width="3.5"/>`;
      break;
    case 'neon_frame':
      inner = `
        <rect x="14" y="18" width="100" height="92" rx="16" fill="none" stroke="#06B6D4" stroke-width="8"/>
        <rect x="14" y="18" width="100" height="92" rx="16" fill="none" stroke="#A5F3FC" stroke-width="2.5"/>`;
      break;
    case 'neon_headset':
      inner = `
        <path d="M24 70a40 40 0 0 1 80 0" fill="none" stroke="#22D3EE" stroke-width="9" stroke-linecap="round"/>
        <rect x="16" y="64" width="18" height="36" rx="8" fill="#EC4899" stroke="#FFFFFF" stroke-width="3"/>
        <rect x="94" y="64" width="18" height="36" rx="8" fill="#EC4899" stroke="#FFFFFF" stroke-width="3"/>`;
      break;
    case 'neon_play':
      inner = `
        <circle cx="64" cy="64" r="46" fill="none" stroke="#A855F7" stroke-width="8"/>
        <polygon points="52,42 90,64 52,86" fill="#2DD4BF" stroke="#FFFFFF" stroke-width="3" stroke-linejoin="round"/>`;
      break;
    case 'neon_wings':
      inner = `
        <path d="M56 64C34 36 10 30 12 48c2 14 20 20 34 22-18 8-22 22-10 26 12 4 20-8 20-32z" fill="none" stroke="#38BDF8" stroke-width="5.5" stroke-linejoin="round"/>
        <path d="M72 64c22-28 46-34 44-16-2 14-20 20-34 22 18 8 22 22 10 26-12 4-20-8-20-32z" fill="none" stroke="#EC4899" stroke-width="5.5" stroke-linejoin="round"/>`;
      break;
    case 'neon_moon':
      inner = `
        <path d="M84 22a42 42 0 1 0 22 76 34 34 0 0 1-22-76z" fill="none" stroke="#C084FC" stroke-width="8" stroke-linejoin="round"/>
        <circle cx="90" cy="40" r="6" fill="#FDE047"/>`;
      break;
    case 'neon_music':
      inner = `
        <rect x="20" y="54" width="12" height="24" rx="6" fill="#22D3EE"/>
        <rect x="40" y="34" width="12" height="62" rx="6" fill="#A855F7"/>
        <rect x="60" y="20" width="12" height="88" rx="6" fill="#EC4899"/>
        <rect x="80" y="38" width="12" height="54" rx="6" fill="#2DD4BF"/>
        <rect x="100" y="50" width="12" height="30" rx="6" fill="#FACC15"/>`;
      break;
    case 'neon_crown':
      inner = `
        <path d="M18 92L28 36l36 28 36-28 10 56H18z" fill="none" stroke="#FACC15" stroke-width="8" stroke-linejoin="round"/>
        <circle cx="28" cy="34" r="6" fill="#EC4899"/><circle cx="64" cy="60" r="6" fill="#22D3EE"/><circle cx="100" cy="34" r="6" fill="#EC4899"/>`;
      break;

    // ── 6. ARROWS & MARKS ────────────────────────────────────────────────────
    case 'arrow':
      inner = `
        <path d="M18 64h74m-26-26l30 26-30 26" stroke="#2DD4BF" stroke-width="14" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
      break;
    case 'arr_curve':
      inner = `
        <path d="M22 96C24 44 60 32 104 42" stroke="#F43F5E" stroke-width="12" fill="none" stroke-linecap="round"/>
        <polygon points="114,44 86,24 90,56" fill="#F43F5E" stroke="#FFFFFF" stroke-width="3" stroke-linejoin="round"/>`;
      break;
    case 'arr_double':
      inner = `
        <path d="M24 32l32 32-32 32" stroke="#22D3EE" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M68 32l32 32-32 32" stroke="#A855F7" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
      break;
    case 'arr_circle':
      inner = `
        <ellipse cx="64" cy="64" rx="48" ry="34" transform="rotate(-12 64 64)" fill="none" stroke="#EF4444" stroke-width="9" stroke-linecap="round"/>`;
      break;
    case 'arr_check':
      inner = `
        <circle cx="64" cy="64" r="46" fill="#22C55E" stroke="#FFFFFF" stroke-width="5"/>
        <path d="M40 66l16 16 32-34" stroke="#FFFFFF" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
      break;
    case 'arr_cross':
      inner = `
        <circle cx="64" cy="64" r="46" fill="#EF4444" stroke="#FFFFFF" stroke-width="5"/>
        <path d="M44 44l40 40M84 44L44 84" stroke="#FFFFFF" stroke-width="11" stroke-linecap="round"/>`;
      break;
    case 'arr_exclaim':
      inner = `
        <rect x="54" y="16" width="20" height="62" rx="10" fill="#F59E0B" stroke="#FFFFFF" stroke-width="4.5"/>
        <circle cx="64" cy="100" r="11" fill="#F59E0B" stroke="#FFFFFF" stroke-width="4.5"/>`;
      break;
    case 'arr_question':
      inner = `
        <path d="M40 46c0-16 48-20 48 0 0 14-24 14-24 30" stroke="#38BDF8" stroke-width="14" fill="none" stroke-linecap="round"/>
        <circle cx="64" cy="102" r="10" fill="#38BDF8" stroke="#FFFFFF" stroke-width="3.5"/>`;
      break;
    case 'arr_pin':
      inner = `
        <path d="M64 114S26 78 26 50a38 38 0 1 1 76 0c0 28-38 64-38 64z" fill="#F43F5E" stroke="#FFFFFF" stroke-width="4.5"/>
        <circle cx="64" cy="50" r="14" fill="#FFFFFF"/>`;
      break;
    case 'arr_target':
      inner = `
        <circle cx="64" cy="64" r="46" fill="#FFFFFF" stroke="#EF4444" stroke-width="10"/>
        <circle cx="64" cy="64" r="24" fill="#FFFFFF" stroke="#EF4444" stroke-width="10"/>
        <circle cx="64" cy="64" r="9" fill="#EF4444"/>`;
      break;

    // ── 7. GAMING & TECH ─────────────────────────────────────────────────────
    case 'game_pad':
      inner = `
        <rect x="16" y="40" width="96" height="50" rx="22" fill="#4F46E5" stroke="#FFFFFF" stroke-width="4.5"/>
        <path d="M36 56v18M27 65h18" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round"/>
        <circle cx="84" cy="58" r="4.5" fill="#F43F5E"/><circle cx="96" cy="66" r="4.5" fill="#2DD4BF"/>
        <circle cx="84" cy="74" r="4.5" fill="#FACC15"/><circle cx="72" cy="66" r="4.5" fill="#38BDF8"/>`;
      break;
    case 'game_gg':
      inner = `
        <polygon points="18,28 110,28 120,64 110,100 18,100 8,64" fill="#0F172A" stroke="#22D3EE" stroke-width="5"/>
        <text x="64" y="76" text-anchor="middle" font-size="44" font-weight="900" font-family="sans-serif" fill="#2DD4BF">GG</text>`;
      break;
    case 'game_trophy':
      inner = `
        <path d="M36 22h56v30c0 18-12 28-28 28S36 70 36 52z" fill="#FACC15" stroke="#FFFFFF" stroke-width="4.5"/>
        <path d="M36 30H20c0 18 8 24 16 24M92 30h16c0 18-8 24-16 24" fill="none" stroke="#F59E0B" stroke-width="6"/>
        <rect x="56" y="80" width="16" height="16" fill="#F59E0B"/>
        <rect x="40" y="96" width="48" height="14" rx="4" fill="#B45309" stroke="#FFFFFF" stroke-width="3"/>`;
      break;
    case 'game_shield':
      inner = `
        <path d="M64 14l42 16v34c0 28-18 44-42 52-24-8-42-24-42-52V30z" fill="#0F172A" stroke="#22D3EE" stroke-width="5"/>
        <path d="M46 64l12 12 24-26" stroke="#2DD4BF" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
      break;
    case 'game_battery':
      inner = `
        <rect x="18" y="38" width="84" height="52" rx="10" fill="#0F172A" stroke="#FFFFFF" stroke-width="4.5"/>
        <rect x="102" y="54" width="10" height="20" rx="3" fill="#FFFFFF"/>
        <rect x="26" y="46" width="68" height="36" rx="5" fill="#22C55E"/>`;
      break;
    case 'game_wifi':
      inner = `
        <path d="M22 48a62 62 0 0 1 84 0" stroke="#38BDF8" stroke-width="9" fill="none" stroke-linecap="round"/>
        <path d="M38 66a38 38 0 0 1 52 0" stroke="#2DD4BF" stroke-width="9" fill="none" stroke-linecap="round"/>
        <circle cx="64" cy="90" r="9" fill="#FFFFFF"/>`;
      break;
    case 'game_no1':
      inner = `
        <polygon points="64,12 110,36 110,92 64,116 18,92 18,36" fill="#F59E0B" stroke="#FFFFFF" stroke-width="5"/>
        <text x="64" y="80" text-anchor="middle" font-size="48" font-weight="900" font-family="sans-serif" fill="#FFFFFF">#1</text>`;
      break;
    case 'game_sub':
      inner = `
        <rect x="10" y="38" width="108" height="52" rx="12" fill="#EF4444" stroke="#FFFFFF" stroke-width="4.5"/>
        <polygon points="30,52 50,64 30,76" fill="#FFFFFF"/>
        <rect x="58" y="56" width="46" height="6" rx="3" fill="#FFFFFF"/>
        <rect x="58" y="68" width="34" height="6" rx="3" fill="#FECACA"/>`;
      break;
    case 'game_bell':
      inner = `
        <path d="M64 20c-18 0-28 14-28 34v18l-10 12h76l-10-12V54c0-20-10-34-28-34z" fill="#FACC15" stroke="#FFFFFF" stroke-width="4.5" stroke-linejoin="round"/>
        <circle cx="64" cy="96" r="10" fill="#EA580C"/>
        <circle cx="94" cy="28" r="10" fill="#EF4444" stroke="#FFFFFF" stroke-width="3"/>`;
      break;
    case 'game_sword':
      inner = `
        <path d="M24 104l20-20M30 74l24 24" stroke="#F59E0B" stroke-width="8" stroke-linecap="round"/>
        <path d="M44 84L104 20l4 4-44 64z" fill="#22D3EE" stroke="#FFFFFF" stroke-width="3.5" stroke-linejoin="round"/>`;
      break;

    // ── 8. GOLD, SILVER & LUXURY ─────────────────────────────────────────────
    case 'crown':
      inner = `
        <defs><linearGradient id="${uid}_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FEF08A"/><stop offset="50%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#92400E"/></linearGradient></defs>
        <path d="M16 94L28 36l36 28 36-28 12 58H16z" fill="url(#${uid}_g)" stroke="#FFFFFF" stroke-width="4.5" stroke-linejoin="round"/>
        <circle cx="64" cy="70" r="7" fill="#F43F5E"/>
        <circle cx="28" cy="34" r="6" fill="#FEF08A"/><circle cx="100" cy="34" r="6" fill="#FEF08A"/>`;
      break;
    case 'lux_diamond':
      inner = `
        <polygon points="34,26 94,26 114,52 64,108 14,52" fill="#38BDF8" stroke="#FFFFFF" stroke-width="4.5" stroke-linejoin="round"/>
        <polygon points="48,26 80,26 90,52 64,108 38,52" fill="#BAE6FD" opacity="0.65"/>
        <line x1="14" y1="52" x2="114" y2="52" stroke="#FFFFFF" stroke-width="3"/>`;
      break;
    case 'lux_vip':
      inner = `
        <defs><linearGradient id="${uid}_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FDE68A"/><stop offset="50%" stop-color="#D97706"/><stop offset="100%" stop-color="#78350F"/></linearGradient></defs>
        <rect x="12" y="34" width="104" height="60" rx="18" fill="#18181B" stroke="url(#${uid}_g)" stroke-width="6"/>
        <text x="64" y="75" text-anchor="middle" font-size="34" font-weight="900" font-family="serif" fill="url(#${uid}_g)">VIP</text>`;
      break;
    case 'lux_medal':
      inner = `
        <path d="M40 16h20l8 28H48z" fill="#EF4444"/><path d="M68 16h20l-8 28H60z" fill="#DC2626"/>
        <circle cx="64" cy="74" r="34" fill="#FACC15" stroke="#FFFFFF" stroke-width="4.5"/>
        <circle cx="64" cy="74" r="24" fill="none" stroke="#B45309" stroke-width="3"/>
        <path d="M64 56l5 11 12 2-9 8 2 12-10-6-10 6 2-12-9-8 12-2z" fill="#FEF08A"/>`;
      break;
    case 'lux_laurel':
      inner = `
        <path d="M56 102C32 90 22 64 32 32c10 12 16 28 18 46" fill="none" stroke="#FBBF24" stroke-width="8" stroke-linecap="round"/>
        <path d="M72 102c24-12 34-38 24-70-10 12-16 28-18 46" fill="none" stroke="#FBBF24" stroke-width="8" stroke-linecap="round"/>
        <path d="M64 40l6 14 14 2-10 10 2 14-12-7-12 7 2-14-10-10 14-2z" fill="#FDE047"/>`;
      break;
    case 'lux_frame':
      inner = `
        <rect x="14" y="20" width="100" height="88" rx="12" fill="none" stroke="#F59E0B" stroke-width="8"/>
        <rect x="24" y="30" width="80" height="68" rx="6" fill="none" stroke="#FEF08A" stroke-width="2.5"/>`;
      break;
    case 'lux_silver_star':
      inner = `
        <defs><linearGradient id="${uid}_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="50%" stop-color="#CBD5E1"/><stop offset="100%" stop-color="#475569"/></linearGradient></defs>
        <path d="M64 12l15 32 35 5-25 25 6 35-31-16-31 16 6-35-25-25 35-5z" fill="url(#${uid}_g)" stroke="#FFFFFF" stroke-width="4"/>`;
      break;
    case 'lux_verified':
      inner = `
        <circle cx="64" cy="64" r="44" fill="#38BDF8" stroke="#FFFFFF" stroke-width="5"/>
        <path d="M44 66l14 14 28-30" stroke="#FFFFFF" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
      break;
    case 'lux_lotus':
      inner = `
        <path d="M64 20c14 22 14 48 0 72-14-24-14-50 0-72z" fill="#FDE047" stroke="#FFFFFF" stroke-width="3"/>
        <path d="M64 92c-26-8-38-28-32-48 16 10 26 26 32 48z" fill="#F59E0B" stroke="#FFFFFF" stroke-width="3"/>
        <path d="M64 92c26-8 38-28 32-48-16 10-26 26-32 48z" fill="#F59E0B" stroke="#FFFFFF" stroke-width="3"/>
        <path d="M24 96h80" stroke="#FDE68A" stroke-width="5" stroke-linecap="round"/>`;
      break;
    case 'lux_spark_ring':
      inner = `
        <circle cx="64" cy="64" r="42" fill="none" stroke="#FBBF24" stroke-width="8"/>
        <path d="M94 20l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="#FEF08A"/>`;
      break;

    // ── 9. FUNNY & REACTIONS ─────────────────────────────────────────────────
    case 'fire':
      inner = `
        <defs><linearGradient id="${uid}_g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#FACC15"/><stop offset="55%" stop-color="#F97316"/><stop offset="100%" stop-color="#DC2626"/></linearGradient></defs>
        <path d="M68 12c4 22-14 32-14 50 0 12 8 20 18 20 8 0 14-6 14-16 12 8 18 20 18 32 0 18-16 22-40 22s-40-12-40-36c0-26 18-48 44-72z" fill="url(#${uid}_g)" stroke="#FFFFFF" stroke-width="4.5" stroke-linejoin="round"/>`;
      break;
    case 'react_boom':
      inner = `
        <polygon points="64,10 78,30 104,18 98,44 122,58 98,74 110,102 82,96 64,118 46,96 18,102 30,74 6,58 30,44 24,18 50,30" fill="#EF4444" stroke="#FDE047" stroke-width="5" stroke-linejoin="round"/>
        <text x="64" y="72" text-anchor="middle" font-size="24" font-weight="900" font-family="sans-serif" fill="#FFFFFF">BOOM!</text>`;
      break;
    case 'react_wow_bubble':
      inner = `
        <path d="M18 32h92a14 14 0 0 1 14 14v38a14 14 0 0 1-14 14H56l-20 16 6-16H18A14 14 0 0 1 4 84V46a14 14 0 0 1 14-14z" fill="#FACC15" stroke="#111827" stroke-width="5"/>
        <text x="64" y="74" text-anchor="middle" font-size="28" font-weight="900" font-family="sans-serif" fill="#111827">OMG!</text>`;
      break;
    case 'react_sweat':
      inner = `
        <path d="M46 22C30 48 26 64 38 74c12 10 24-6 8-52z" fill="#38BDF8" stroke="#FFFFFF" stroke-width="4"/>
        <path d="M84 44c-12 20-14 32-4 40 10 8 18-6 4-40z" fill="#7DD3FC" stroke="#FFFFFF" stroke-width="3.5"/>`;
      break;
    case 'react_eyes':
      inner = `
        <ellipse cx="44" cy="64" rx="22" ry="30" fill="#FFFFFF" stroke="#1E293B" stroke-width="5"/>
        <ellipse cx="84" cy="64" rx="22" ry="30" fill="#FFFFFF" stroke="#1E293B" stroke-width="5"/>
        <circle cx="50" cy="66" r="10" fill="#0F172A"/>
        <circle cx="90" cy="66" r="10" fill="#0F172A"/>`;
      break;
    case 'react_clap':
      inner = `
        <path d="M46 88L24 54c-4-6 4-12 10-6l22 22V30c0-6 10-6 10 0v28l12-24c3-6 12-2 9 4L74 78c-4 16-20 20-28 10z" fill="#FDE68A" stroke="#1E293B" stroke-width="4"/>
        <path d="M32 22l-8-10M96 22l8-10M64 14V4" stroke="#FACC15" stroke-width="5" stroke-linecap="round"/>`;
      break;
    case 'react_100':
      inner = `
        <text x="64" y="72" text-anchor="middle" font-size="48" font-weight="900" font-family="sans-serif" fill="#EF4444" stroke="#FFFFFF" stroke-width="4" paint-order="stroke">100</text>
        <path d="M24 90h80M28 102h72" stroke="#EF4444" stroke-width="7" stroke-linecap="round"/>`;
      break;
    case 'react_dizzy':
      inner = `
        <path d="M64 64c0-8 10-8 10 0 0 14-20 14-20 0 0-22 30-22 30 0 0 30-42 30-42 0 0-38 54-38 54 0" fill="none" stroke="#FACC15" stroke-width="7" stroke-linecap="round"/>`;
      break;
    case 'react_popcorn':
      inner = `
        <circle cx="46" cy="36" r="14" fill="#FEF3C7"/><circle cx="66" cy="30" r="15" fill="#FDE68A"/><circle cx="84" cy="38" r="13" fill="#FEF3C7"/>
        <polygon points="30,48 98,48 88,110 40,110" fill="#EF4444" stroke="#FFFFFF" stroke-width="4"/>
        <polygon points="48,48 60,48 58,110 50,110" fill="#FFFFFF"/>
        <polygon points="72,48 84,48 78,110 70,110" fill="#FFFFFF"/>`;
      break;
    case 'react_zzz':
      inner = `
        <text x="34" y="96" font-size="34" font-weight="900" font-family="sans-serif" fill="#60A5FA" stroke="#FFFFFF" stroke-width="3" paint-order="stroke">Z</text>
        <text x="58" y="70" font-size="38" font-weight="900" font-family="sans-serif" fill="#818CF8" stroke="#FFFFFF" stroke-width="3" paint-order="stroke">Z</text>
        <text x="82" y="46" font-size="42" font-weight="900" font-family="sans-serif" fill="#A78BFA" stroke="#FFFFFF" stroke-width="3" paint-order="stroke">Z</text>`;
      break;

    default:
      inner = `
        <path d="M64 12l15.6 32 35.2 5-25.4 24.8 6 35L64 92.2 32.6 108.8l6-35L13.2 49l35.2-5z" fill="#FBBF24" stroke="#FFFFFF" stroke-width="4"/>`;
      break;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${inner}</svg>`;
}

const svgDataUrlCache = new Map<string, string>();
export function getStickerSvgDataUrl(stickerId: string): string {
  const existing = svgDataUrlCache.get(stickerId);
  if (existing) return existing;
  const markup = buildStickerSvgMarkup(stickerId, { includeKhmerText: true });
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  svgDataUrlCache.set(stickerId, url);
  return url;
}

/**
 * Renders any built-in sticker into an offscreen Canvas (with transparent background).
 * For Khmer text stickers, draws the vector badge first and overlays real web-font Khmer text
 * so MP4 Canvas exports match DOM Preview with accurate Khmer shaping.
 */
export async function renderBuiltinStickerToTransparentCanvas(
  stickerId: string,
  size = 256,
): Promise<HTMLCanvasElement> {
  const item = STICKER_BY_ID[stickerId];
  const hasKhmerText = Boolean(item?.khmerTextSpec);
  const svgMarkup = buildStickerSvgMarkup(stickerId, {
    includeKhmerText: !hasKhmerText,
  });
  const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;

  const img = new Image();
  img.src = svgUrl;
  await new Promise<void>((res) => {
    img.onload = () => res();
    img.onerror = () => res();
  });

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(img, 0, 0, size, size);

  if (item?.khmerTextSpec) {
    const spec = item.khmerTextSpec;
    const scale = size / 128;
    ctx.save();
    ctx.font = `800 ${Math.round(spec.fontSize * 1.15 * scale)}px ${spec.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    const y = (spec.yRatio ?? 0.56) * size;
    ctx.strokeStyle = spec.strokeColor;
    ctx.lineWidth = Math.max(2, 3.8 * scale);
    ctx.strokeText(spec.text, size / 2, y);
    ctx.fillStyle = spec.color;
    ctx.fillText(spec.text, size / 2, y);
    ctx.restore();
  }

  return canvas;
}

export async function svgMarkupToTransparentPngDataUrl(
  svgMarkup: string,
  size = 384,
): Promise<string> {
  const clean = sanitizeStickerSvg(svgMarkup);
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
  const img = new Image();
  img.src = url;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('មិនអាចបម្លែង SVG ជា PNG បានទេ។'));
  });
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(img, 0, 0, size, size);
  return canvas.toDataURL('image/png');
}

export function sanitizeStickerSvg(rawSvg: string): string {
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  let svg = match ? match[0] : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">${rawSvg}</svg>`;
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
    .replace(/javascript:/gi, '');
  if (!/xmlns\s*=/.test(svg)) {
    svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

export interface CustomBadgeBuildInput {
  text: string;
  shape: 'pill' | 'burst' | 'heart' | 'shield' | 'circle';
  style: '2d' | '3d' | 'neon';
  fillFrom: string;
  fillTo: string;
  borderColor: string;
  textColor: string;
  emoji: string;
}

export async function buildCustomBadgeStickerPng(
  input: CustomBadgeBuildInput,
  size = 384,
): Promise<string> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  const pad = size * 0.1;

  ctx.save();
  const grad = ctx.createLinearGradient(pad, pad, size - pad, size - pad);
  grad.addColorStop(0, input.fillFrom);
  grad.addColorStop(1, input.fillTo);

  if (input.style === 'neon') {
    ctx.shadowColor = input.borderColor;
    ctx.shadowBlur = size * 0.06;
  } else if (input.style === '3d') {
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = size * 0.05;
    ctx.shadowOffsetY = size * 0.025;
  }

  ctx.beginPath();
  if (input.shape === 'circle') {
    ctx.arc(cx, cy, size * 0.38, 0, Math.PI * 2);
  } else if (input.shape === 'burst') {
    const spikes = 14;
    const outerR = size * 0.42;
    const innerR = size * 0.31;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / spikes - Math.PI / 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else if (input.shape === 'heart') {
    const s = size * 0.38;
    ctx.moveTo(cx, cy + s * 0.85);
    ctx.bezierCurveTo(cx - s * 1.3, cy + s * 0.2, cx - s * 0.9, cy - s * 0.9, cx, cy - s * 0.32);
    ctx.bezierCurveTo(cx + s * 0.9, cy - s * 0.9, cx + s * 1.3, cy + s * 0.2, cx, cy + s * 0.85);
    ctx.closePath();
  } else if (input.shape === 'shield') {
    const w = size * 0.36;
    const h = size * 0.4;
    ctx.moveTo(cx, cy - h);
    ctx.lineTo(cx + w, cy - h * 0.6);
    ctx.lineTo(cx + w * 0.85, cy + h * 0.35);
    ctx.quadraticCurveTo(cx, cy + h * 1.05, cx, cy + h);
    ctx.quadraticCurveTo(cx, cy + h * 1.05, cx - w * 0.85, cy + h * 0.35);
    ctx.lineTo(cx - w, cy - h * 0.6);
    ctx.closePath();
  } else {
    const bw = size * 0.82;
    const bh = size * 0.44;
    const bx = (size - bw) / 2;
    const by = (size - bh) / 2;
    ctx.roundRect(bx, by, bw, bh, bh / 2);
  }

  ctx.fillStyle = input.style === 'neon' ? '#0B1220' : grad;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.lineWidth = Math.max(4, size * 0.03);
  ctx.strokeStyle = input.borderColor;
  ctx.stroke();

  if (input.style === '3d') {
    ctx.save();
    ctx.clip();
    const gloss = ctx.createLinearGradient(0, pad, 0, cy);
    gloss.addColorStop(0, 'rgba(255,255,255,0.36)');
    gloss.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gloss;
    ctx.fillRect(0, 0, size, cy);
    ctx.restore();
  }
  ctx.restore();

  const label = input.text.trim();
  const hasEmoji = Boolean(input.emoji.trim());
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (hasEmoji) {
    ctx.font = `${Math.round(size * (label ? 0.17 : 0.34))}px sans-serif`;
    ctx.fillText(input.emoji, cx, label ? cy - size * 0.1 : cy);
  }
  if (label) {
    const fontSize = Math.round(
      size * (label.length > 10 ? 0.085 : label.length > 6 ? 0.105 : 0.125),
    );
    ctx.font = `800 ${fontSize}px "Noto Sans Khmer", "Koulen", sans-serif`;
    const ty = hasEmoji ? cy + size * 0.09 : cy + size * 0.02;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = Math.max(3, size * 0.015);
    ctx.strokeText(label, cx, ty, size * 0.72);
    ctx.fillStyle = input.textColor;
    ctx.fillText(label, cx, ty, size * 0.72);
  }
  ctx.restore();

  return canvas.toDataURL('image/png');
}

export interface StickerAnimationMeta {
  id: StickerAnimation;
  labelKm: string;
  labelEn: string;
}

export const STICKER_ANIMATION_OPTIONS: StickerAnimationMeta[] = [
  { id: 'none', labelKm: 'ធម្មតា', labelEn: 'None' },
  { id: 'bounce', labelKm: 'លោតចូល', labelEn: 'Bounce In' },
  { id: 'zoomOut', labelKm: 'ពង្រីកចេញ', labelEn: 'Zoom Out' },
  { id: 'spin', labelKm: 'បង្វិល', labelEn: 'Spin' },
  { id: 'shake', labelKm: 'រំញ័រ', labelEn: 'Shake' },
  { id: 'flyIn', labelKm: 'ហោះចូលពីចំហៀង', labelEn: 'Fly In' },
  { id: 'fadeInOut', labelKm: 'លេចឡើង & បាត់', labelEn: 'Fade In/Out' },
  { id: 'heartbeat', labelKm: 'បេះដូងលោត', labelEn: 'Heartbeat' },
  { id: 'sparkle', labelKm: 'ភ្លឺភ្លែត', labelEn: 'Sparkle' },
];

export interface EvaluatedStickerAnim {
  opacity: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  rotationOffset: number;
  brightnessBoost: number;
}

export function evaluateStickerAnimation(
  ov: Pick<OverlayItem, 'animation' | 'animationDuration' | 'startTime' | 'endTime'>,
  localT: number,
  stageScale: number,
): EvaluatedStickerAnim {
  const anim = ov.animation ?? 'none';
  const dur = Math.max(0.25, ov.animationDuration ?? 0.6);
  const totalDur = Math.max(0.4, ov.endTime - ov.startTime);
  const p = clamp(localT / dur, 0, 1);

  let opacity = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let rotationOffset = 0;
  let brightnessBoost = 1;

  if (anim === 'bounce') {
    const s =
      p < 0.4
        ? (p / 0.4) * 1.2
        : p < 0.72
          ? 1.2 - ((p - 0.4) / 0.32) * 0.28
          : 0.92 + ((p - 0.72) / 0.28) * 0.08;
    scale = Math.max(0.15, s);
    opacity = clamp(p * 3.5, 0, 1);
    offsetY = (1 - p) * -28 * stageScale;
  } else if (anim === 'zoomOut') {
    scale = 1.65 - 0.65 * (1 - Math.pow(1 - p, 3));
    opacity = clamp(p * 2.5, 0, 1);
  } else if (anim === 'spin') {
    rotationOffset = (localT / Math.max(0.35, dur)) * 360;
  } else if (anim === 'shake') {
    offsetX = Math.sin(localT * 30) * 10 * stageScale;
    rotationOffset = Math.sin(localT * 24) * 7;
  } else if (anim === 'flyIn') {
    const ease = 1 - Math.pow(1 - p, 3);
    offsetX = (1 - ease) * -220 * stageScale;
    opacity = clamp(p * 2.4, 0, 1);
  } else if (anim === 'fadeInOut') {
    const fadeWindow = Math.min(dur, totalDur * 0.42);
    const inAlpha = clamp(localT / Math.max(0.15, fadeWindow), 0, 1);
    const outAlpha = clamp((totalDur - localT) / Math.max(0.15, fadeWindow), 0, 1);
    opacity = Math.min(inAlpha, outAlpha);
  } else if (anim === 'heartbeat') {
    const cycle = (localT * 1.45) % 1;
    const beat =
      cycle < 0.18
        ? Math.sin((cycle / 0.18) * Math.PI) * 0.22
        : cycle >= 0.26 && cycle < 0.46
          ? Math.sin(((cycle - 0.26) / 0.2) * Math.PI) * 0.15
          : 0;
    scale = 1 + beat;
  } else if (anim === 'sparkle') {
    const wave = 0.5 + 0.5 * Math.sin(localT * 10);
    opacity = 0.55 + wave * 0.45;
    brightnessBoost = 1 + wave * 0.45;
    scale = 0.96 + wave * 0.08;
  }

  return {
    opacity,
    scale,
    offsetX,
    offsetY,
    rotationOffset,
    brightnessBoost,
  };
}

export function buildStickerDomFilter(
  ov: Pick<
    OverlayItem,
    'shadowEnabled' | 'shadowColor' | 'shadowBlur' | 'strokeEnabled' | 'strokeColor' | 'strokeWidth'
  >,
  stageScale: number,
  brightnessBoost = 1,
): string | undefined {
  const parts: string[] = [];
  if (ov.strokeEnabled) {
    const sw = Math.max(1, (ov.strokeWidth ?? 3) * stageScale * 0.85);
    const sc = ov.strokeColor || '#FFFFFF';
    parts.push(`drop-shadow(${sw.toFixed(1)}px 0 0 ${sc})`);
    parts.push(`drop-shadow(${(-sw).toFixed(1)}px 0 0 ${sc})`);
    parts.push(`drop-shadow(0 ${sw.toFixed(1)}px 0 ${sc})`);
    parts.push(`drop-shadow(0 ${(-sw).toFixed(1)}px 0 ${sc})`);
  }
  if (ov.shadowEnabled) {
    const blur = Math.max(2, (ov.shadowBlur ?? 12) * stageScale);
    const col = ov.shadowColor || 'rgba(0,0,0,0.75)';
    parts.push(`drop-shadow(0 ${(3 * stageScale).toFixed(1)}px ${blur.toFixed(1)}px ${col})`);
  }
  if (Math.abs(brightnessBoost - 1) > 0.02) {
    parts.push(`brightness(${brightnessBoost.toFixed(2)})`);
  }
  return parts.length > 0 ? parts.join(' ') : undefined;
}

const FAV_STORAGE_KEY = 'minicut_sticker_favorites_v1';
const HIST_STORAGE_KEY = 'minicut_sticker_history_v1';

export function loadStickerFavorites(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FAV_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveStickerFavorites(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(ids.slice(0, 120)));
  } catch {
    // ignore storage errors
  }
}

export function loadStickerHistory(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function recordStickerHistory(id: string): string[] {
  const prev = loadStickerHistory().filter((item) => item !== id);
  const next = [id, ...prev].slice(0, 24);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(HIST_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}
