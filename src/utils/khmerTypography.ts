import React from 'react';
import { TextAnimation, TextOverlay, TextStyleTag } from '../types/editor';
import { clamp } from './time';

export interface TextAnimationState {
  opacity: number;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotationOffset: number;
  displayText: string;
  karaokeRatio: number | null;
  activeWordCharRange: [number, number] | null;
}

export interface KhmerStylePack {
  id: TextStyleTag;
  nameKm: string;
  nameEn: string;
  previewSample: string;
  patch: Partial<TextOverlay>;
}

export const KHMER_STYLE_PACKS: KhmerStylePack[] = [
  {
    id: 'bold',
    nameKm: 'ដិត និងដិតខ្លាំង',
    nameEn: 'Bold & Heavy',
    previewSample: 'អក្សរដិតខ្លាំង',
    patch: {
      fontFamily: '"Koulen", "Noto Sans Khmer", sans-serif',
      fontWeight: 900,
      color: '#FFFFFF',
      gradientEnabled: false,
      strokeColor: '#000000',
      strokeWidth: 4,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.85)',
      shadowBlur: 10,
      glowEnabled: false,
      depth3d: 0,
      bgEnabled: false,
    },
  },
  {
    id: 'metallic',
    nameKm: 'មាស និងប្រាក់',
    nameEn: 'Gold & Silver',
    previewSample: 'ពណ៌មាសប្រណីត',
    patch: {
      fontFamily: '"Moul", "Battambang", serif',
      fontWeight: 700,
      color: '#FDE047',
      gradientEnabled: true,
      gradientFrom: '#FEF08A',
      gradientTo: '#CA8A04',
      gradientAngle: 180,
      strokeColor: '#451A03',
      strokeWidth: 2.5,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.9)',
      shadowBlur: 12,
      glowEnabled: true,
      glowColor: 'rgba(250,204,21,0.55)',
      glowBlur: 14,
      depth3d: 3,
      depth3dColor: '#78350F',
      bgEnabled: false,
    },
  },
  {
    id: '3d',
    nameKm: '3D មានជម្រៅ',
    nameEn: '3D Extruded',
    previewSample: 'អក្សរ 3D ខ្មែរ',
    patch: {
      fontFamily: '"Bayon", "Noto Sans Khmer", sans-serif',
      fontWeight: 800,
      color: '#38BDF8',
      gradientEnabled: true,
      gradientFrom: '#E0F2FE',
      gradientTo: '#0284C7',
      gradientAngle: 180,
      strokeColor: '#082F49',
      strokeWidth: 2.5,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.85)',
      shadowBlur: 14,
      glowEnabled: false,
      depth3d: 6,
      depth3dColor: '#075985',
      bgEnabled: false,
    },
  },
  {
    id: 'neon',
    nameKm: 'ពន្លឺ Neon',
    nameEn: 'Neon Glow',
    previewSample: 'ពន្លឺ Neon',
    patch: {
      fontFamily: '"Kantumruy Pro", "Noto Sans Khmer", sans-serif',
      fontWeight: 800,
      color: '#5EEAD4',
      gradientEnabled: false,
      strokeColor: '#042F2E',
      strokeWidth: 1.5,
      shadowEnabled: false,
      glowEnabled: true,
      glowColor: '#14B8A6',
      glowBlur: 22,
      depth3d: 0,
      bgEnabled: false,
    },
  },
  {
    id: 'gradient',
    nameKm: 'ពណ៌ជម្រាល',
    nameEn: 'Vibrant Gradient',
    previewSample: 'ពណ៌ជម្រាលស្អាត',
    patch: {
      fontFamily: '"Noto Sans Khmer", sans-serif',
      fontWeight: 800,
      color: '#F472B6',
      gradientEnabled: true,
      gradientFrom: '#F472B6',
      gradientTo: '#60A5FA',
      gradientAngle: 90,
      strokeColor: '#0F172A',
      strokeWidth: 2.5,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.75)',
      shadowBlur: 10,
      glowEnabled: false,
      depth3d: 0,
      bgEnabled: false,
    },
  },
  {
    id: 'art',
    nameKm: 'សិល្បៈ និងតុបតែង',
    nameEn: 'Art & Decorative',
    previewSample: 'សិល្បៈខ្មែរ',
    patch: {
      fontFamily: '"Bokor", "Taprom", system-ui',
      fontWeight: 600,
      color: '#FDE68A',
      gradientEnabled: true,
      gradientFrom: '#FDE68A',
      gradientTo: '#F97316',
      gradientAngle: 135,
      strokeColor: '#431407',
      strokeWidth: 2,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.85)',
      shadowBlur: 10,
      glowEnabled: false,
      depth3d: 2,
      depth3dColor: '#7C2D12',
      bgEnabled: false,
    },
  },
  {
    id: 'romance',
    nameKm: 'ស្នេហា និងមនោសញ្ចេតនា',
    nameEn: 'Romance',
    previewSample: 'មនោសញ្ចេតនា',
    patch: {
      fontFamily: '"Freehand", "Fasthand", cursive',
      fontWeight: 600,
      color: '#FBCFE8',
      gradientEnabled: true,
      gradientFrom: '#FDF2F8',
      gradientTo: '#F472B6',
      gradientAngle: 180,
      strokeColor: '#831843',
      strokeWidth: 1.5,
      shadowEnabled: true,
      shadowColor: 'rgba(131,24,67,0.7)',
      shadowBlur: 12,
      glowEnabled: true,
      glowColor: 'rgba(244,114,182,0.65)',
      glowBlur: 16,
      depth3d: 0,
      bgEnabled: false,
    },
  },
  {
    id: 'cinema',
    nameKm: 'ភាពយន្ត និងរឿងភាគ',
    nameEn: 'Cinema & Drama',
    previewSample: 'រឿងភាគពិសេស',
    patch: {
      fontFamily: '"Noto Serif Khmer", "Koh Santepheap", serif',
      fontWeight: 700,
      color: '#F8FAFC',
      gradientEnabled: false,
      strokeColor: '#020617',
      strokeWidth: 1.5,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.9)',
      shadowBlur: 14,
      glowEnabled: false,
      depth3d: 0,
      letterSpacing: 0,
      lineHeight: 1.5,
      bgEnabled: false,
    },
  },
  {
    id: 'traditional',
    nameKm: 'បុរាណ និងប្រពៃណី',
    nameEn: 'Traditional Khmer',
    previewSample: 'អរិយធម៌ខ្មែរ',
    patch: {
      fontFamily: '"Moul", "Angkor", serif',
      fontWeight: 400,
      color: '#FBBF24',
      gradientEnabled: true,
      gradientFrom: '#FEF3C7',
      gradientTo: '#D97706',
      gradientAngle: 180,
      strokeColor: '#451A03',
      strokeWidth: 2.5,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.9)',
      shadowBlur: 10,
      glowEnabled: false,
      depth3d: 2,
      depth3dColor: '#78350F',
      letterSpacing: 0,
      lineHeight: 1.6,
      bgEnabled: false,
    },
  },
  {
    id: 'modern',
    nameKm: 'សាមញ្ញ និងទំនើប',
    nameEn: 'Clean Modern',
    previewSample: 'ទំនើប និងច្បាស់',
    patch: {
      fontFamily: '"Kantumruy Pro", "Noto Sans Khmer", sans-serif',
      fontWeight: 700,
      color: '#FFFFFF',
      gradientEnabled: false,
      strokeColor: '#000000',
      strokeWidth: 0,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.55)',
      shadowBlur: 8,
      glowEnabled: false,
      depth3d: 0,
      letterSpacing: 0,
      lineHeight: 1.48,
      bgEnabled: true,
      bgColor: 'rgba(15,23,42,0.82)',
    },
  },
  {
    id: 'outline',
    nameKm: 'មានស៊ុម និងស្រមោល',
    nameEn: 'Outline & Shadow',
    previewSample: 'ស៊ុមច្បាស់ល្អ',
    patch: {
      fontFamily: '"Noto Sans Khmer", sans-serif',
      fontWeight: 800,
      color: '#FACC15',
      gradientEnabled: false,
      strokeColor: '#000000',
      strokeWidth: 4.5,
      shadowEnabled: true,
      shadowColor: 'rgba(0,0,0,0.95)',
      shadowBlur: 10,
      glowEnabled: false,
      depth3d: 0,
      bgEnabled: false,
    },
  },
  {
    id: 'fireIce',
    nameKm: 'ភ្លើង និងទឹកកក',
    nameEn: 'Fire & Ice',
    previewSample: 'ភ្លើងក្តៅ & ទឹកកក',
    patch: {
      fontFamily: '"Dangrek", "Noto Sans Khmer", sans-serif',
      fontWeight: 700,
      color: '#FB923C',
      gradientEnabled: true,
      gradientFrom: '#FEF08A',
      gradientTo: '#EF4444',
      gradientAngle: 180,
      strokeColor: '#7F1D1D',
      strokeWidth: 2.5,
      shadowEnabled: true,
      shadowColor: 'rgba(239,68,68,0.85)',
      shadowBlur: 14,
      glowEnabled: true,
      glowColor: '#F97316',
      glowBlur: 20,
      depth3d: 2,
      depth3dColor: '#450A0A',
      bgEnabled: false,
    },
  },
];

export const TEXT_ANIMATION_OPTIONS: Array<{
  id: TextAnimation;
  km: string;
  en: string;
}> = [
  { id: 'none', km: 'ធម្មតា', en: 'None' },
  { id: 'fade', km: 'លេចចេញយឺតៗ', en: 'Slow Fade' },
  { id: 'bounce', km: 'លោតចូល', en: 'Bounce' },
  { id: 'pop', km: 'លោតផ្ទុះ', en: 'Pop' },
  { id: 'slideLeft', km: 'រអិលពីឆ្វេង', en: 'Slide Left' },
  { id: 'slideRight', km: 'រអិលពីស្តាំ', en: 'Slide Right' },
  { id: 'slide', km: 'រអិលឡើងលើ', en: 'Slide Up' },
  { id: 'zoom', km: 'ពង្រីកចូល', en: 'Zoom In' },
  { id: 'zoomPulse', km: 'ពង្រីក & បង្រួម', en: 'Zoom Pulse' },
  { id: 'shake', km: 'រំញ័រ', en: 'Shake' },
  { id: 'wordPop', km: 'លេចតាមពាក្យ', en: 'Word Reveal' },
  { id: 'wordHighlight', km: 'រំលេចពាក្យនិយាយ', en: 'Word Highlight' },
  { id: 'typewriter', km: 'ម្តងមួយតួ', en: 'Typewriter' },
  { id: 'karaoke', km: 'ច្រៀង Karaoke', en: 'Karaoke Sync' },
];

type SegmenterConstructor = new (
  locale: string,
  options: { granularity: 'grapheme' | 'word' },
) => { segment: (input: string) => Iterable<{ segment: string }> };

function getIntlSegmenter(): SegmenterConstructor | undefined {
  return (Intl as unknown as { Segmenter?: SegmenterConstructor }).Segmenter;
}

/**
 * Splits Khmer Unicode strings by extended grapheme clusters so consonants,
 * subscripts (ជើងអក្សរ), and vowels (ស្រៈ) NEVER split apart.
 */
export function splitKhmerGraphemes(text: string): string[] {
  if (!text) return [];
  const Segmenter = getIntlSegmenter();
  if (Segmenter) {
    return Array.from(new Segmenter('km', { granularity: 'grapheme' }).segment(text)).map(
      (s) => s.segment,
    );
  }
  return Array.from(text);
}

/**
 * Splits Khmer/Latin text along Khmer word boundaries without breaking subscripts.
 */
export function splitKhmerWords(text: string): string[] {
  if (!text) return [];
  const Segmenter = getIntlSegmenter();
  if (Segmenter) {
    return Array.from(new Segmenter('km', { granularity: 'word' }).segment(text)).map(
      (s) => s.segment,
    );
  }
  return text.split(/(\s+)/);
}

export function evaluateTextAnimation(
  tx: TextOverlay,
  localT: number,
  scaleFactor = 1,
): TextAnimationState {
  const dur = clamp(tx.animationDuration ?? 0.45, 0.15, 3);
  const totalDur = Math.max(0.4, tx.endTime - tx.startTime);
  const p = clamp(localT / dur, 0, 1);
  const easeOut = 1 - Math.pow(1 - p, 3);

  let opacity = clamp(tx.opacity ?? 1, 0.05, 1);
  let offsetX = 0;
  let offsetY = 0;
  let scale = 1;
  let rotationOffset = 0;
  let displayText = tx.text;
  let karaokeRatio: number | null = null;
  let activeWordCharRange: [number, number] | null = null;

  switch (tx.animation) {
    case 'fade': {
      opacity *= easeOut;
      break;
    }
    case 'zoom': {
      opacity *= clamp(p * 1.6, 0, 1);
      scale = 0.35 + easeOut * 0.65;
      break;
    }
    case 'zoomPulse': {
      opacity *= clamp(p * 1.8, 0, 1);
      const baseScale = p < 1 ? 0.55 + easeOut * 0.45 : 1;
      const pulseFreq = 4.2 / Math.max(0.35, dur);
      scale = baseScale * (1 + Math.sin(localT * Math.PI * 2 * Math.min(2.2, pulseFreq * 0.45)) * 0.065);
      break;
    }
    case 'slide': {
      opacity *= clamp(p * 1.4, 0, 1);
      offsetY = (1 - easeOut) * 26 * scaleFactor;
      break;
    }
    case 'slideLeft': {
      opacity *= clamp(p * 1.4, 0, 1);
      offsetX = -(1 - easeOut) * 64 * scaleFactor;
      break;
    }
    case 'slideRight': {
      opacity *= clamp(p * 1.4, 0, 1);
      offsetX = (1 - easeOut) * 64 * scaleFactor;
      break;
    }
    case 'pop': {
      opacity *= clamp(p * 2, 0, 1);
      scale =
        p < 0.65
          ? 0.68 + (p / 0.65) * 0.4
          : 1.08 - ((p - 0.65) / 0.35) * 0.08;
      break;
    }
    case 'bounce': {
      opacity *= clamp(p * 2.2, 0, 1);
      const decay = Math.exp(-p * 4.5);
      const bounceWave = Math.abs(Math.cos(p * Math.PI * 2.5)) * decay;
      offsetY = -bounceWave * 28 * scaleFactor;
      scale = 0.85 + easeOut * 0.15;
      break;
    }
    case 'shake': {
      const wave = Math.sin(localT * 34);
      const env = p < 1 ? 1 : 0.35;
      offsetX = wave * 5.5 * scaleFactor * env;
      rotationOffset = wave * 1.8 * env;
      break;
    }
    case 'wordPop': {
      const words = splitKhmerWords(tx.text);
      const revealSpan = Math.min(totalDur * 0.9, Math.max(dur, words.length * 0.22));
      const ratio = clamp(localT / Math.max(0.2, revealSpan), 0, 1);
      const count = Math.max(1, Math.ceil(ratio * words.length));
      displayText = words.slice(0, count).join('');
      break;
    }
    case 'wordHighlight': {
      const words = splitKhmerWords(tx.text);
      const spokenRanges: Array<[number, number]> = [];
      let cursor = 0;
      for (const w of words) {
        const start = cursor;
        const end = cursor + w.length;
        cursor = end;
        if (w.trim().length > 0) {
          spokenRanges.push([start, end]);
        }
      }
      if (spokenRanges.length > 0) {
        const ratio = clamp(localT / Math.max(0.25, totalDur * 0.94), 0, 0.9999);
        const idx = Math.min(
          spokenRanges.length - 1,
          Math.floor(ratio * spokenRanges.length),
        );
        activeWordCharRange = spokenRanges[idx];
      }
      break;
    }
    case 'typewriter': {
      const clusters = splitKhmerGraphemes(tx.text);
      const revealSpan = Math.min(totalDur * 0.92, Math.max(dur, clusters.length * 0.07));
      const ratio = clamp(localT / Math.max(0.2, revealSpan), 0, 1);
      const count = Math.max(1, Math.ceil(ratio * clusters.length));
      displayText = clusters.slice(0, count).join('');
      break;
    }
    case 'karaoke': {
      karaokeRatio = clamp(localT / totalDur, 0, 1);
      break;
    }
    default:
      break;
  }

  return {
    opacity: clamp(opacity, 0, 1),
    offsetX,
    offsetY,
    scale,
    rotationOffset,
    displayText,
    karaokeRatio,
    activeWordCharRange,
  };
}

export function buildKhmerTextDomStyle(
  tx: TextOverlay,
  scaleRatio: number,
): {
  wrapperStyle: React.CSSProperties;
  fillStyle: React.CSSProperties;
  karaokeFillStyle: React.CSSProperties;
} {
  const fontWeight = tx.fontWeight ?? 700;
  const lineHeight = clamp(tx.lineHeight ?? 1.48, 1.1, 2.4);
  const letterSpacing = tx.letterSpacing ?? 0;

  const shadows: string[] = [];
  if (tx.depth3d && tx.depth3d > 0) {
    const steps = Math.min(12, Math.round(tx.depth3d));
    const depthCol = tx.depth3dColor || '#0F172A';
    for (let i = 1; i <= steps; i++) {
      const d = (i * scaleRatio).toFixed(1);
      shadows.push(`${d}px ${d}px 0 ${depthCol}`);
    }
  }
  if (tx.shadowEnabled) {
    const blur = Math.round((tx.shadowBlur ?? 8) * scaleRatio);
    const offY = Math.round(2.5 * scaleRatio);
    shadows.push(`0 ${offY}px ${blur}px ${tx.shadowColor || 'rgba(0,0,0,0.82)'}`);
  }
  if (tx.glowEnabled) {
    const blur = Math.round((tx.glowBlur ?? 18) * scaleRatio);
    shadows.push(`0 0 ${blur}px ${tx.glowColor || '#14B8A6'}`);
  }

  const baseFontStyle: React.CSSProperties = {
    fontFamily: tx.fontFamily,
    fontSize: `${Math.max(11, Math.round(tx.fontSize * scaleRatio))}px`,
    fontWeight,
    lineHeight,
    letterSpacing: letterSpacing !== 0 ? `${letterSpacing * scaleRatio}px` : undefined,
    textAlign: tx.align,
    fontFeatureSettings: '"liga" 1, "clig" 1, "ccmp" 1',
    textRendering: 'optimizeLegibility',
    WebkitTextStroke:
      tx.strokeWidth > 0
        ? `${Math.max(0.5, tx.strokeWidth * scaleRatio * 1.15)}px ${tx.strokeColor}`
        : undefined,
    paintOrder: 'stroke fill',
  };

  const clampStyle: React.CSSProperties =
    tx.maxLines && tx.maxLines > 0
      ? {
          display: '-webkit-box',
          WebkitBoxOrient: 'vertical',
          WebkitLineClamp: tx.maxLines,
          overflow: 'hidden',
        }
      : {};

  const fillStyle: React.CSSProperties = {
    ...baseFontStyle,
    ...clampStyle,
    color: tx.color,
    textShadow: shadows.length > 0 ? shadows.join(', ') : undefined,
    ...(tx.gradientEnabled
      ? {
          backgroundImage: `linear-gradient(${tx.gradientAngle ?? 180}deg, ${tx.gradientFrom || tx.color}, ${tx.gradientTo || '#F59E0B'})`,
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          color: 'transparent',
        }
      : {}),
  };

  const karaokeFillStyle: React.CSSProperties = {
    ...baseFontStyle,
    ...clampStyle,
    color: tx.karaokeColor || '#FACC15',
    WebkitTextFillColor: tx.karaokeColor || '#FACC15',
    textShadow: `0 0 ${Math.round(8 * scaleRatio)}px rgba(0,0,0,0.75)`,
  };

  const padY = Math.max(2, Math.round((tx.boxPaddingY ?? 10) * scaleRatio));
  const padX = Math.max(6, Math.round(16 * scaleRatio));
  const boxWidthPct = clamp(tx.boxWidth ?? 86, 35, 96);

  const wrapperStyle: React.CSSProperties = {
    backgroundColor: tx.bgEnabled ? tx.bgColor : 'transparent',
    borderRadius: `${Math.max(0, Math.round((tx.bgRadius ?? 10) * scaleRatio))}px`,
    paddingTop: `${padY}px`,
    paddingBottom: `${padY}px`,
    paddingLeft: `${padX}px`,
    paddingRight: `${padX}px`,
    maxWidth: `${boxWidthPct}%`,
  };

  return { wrapperStyle, fillStyle, karaokeFillStyle };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapCanvasKhmerText(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxW: number,
): Array<{ text: string; startIdx: number; endIdx: number }> {
  const out: Array<{ text: string; startIdx: number; endIdx: number }> = [];
  let offset = 0;

  const paragraphs = rawText.split('\n');
  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const para = paragraphs[pIdx];
    const paraStart = offset;
    offset += para.length + (pIdx < paragraphs.length - 1 ? 1 : 0);

    if (!para) {
      out.push({ text: '', startIdx: paraStart, endIdx: paraStart });
      continue;
    }
    if (ctx.measureText(para).width <= maxW) {
      out.push({ text: para, startIdx: paraStart, endIdx: paraStart + para.length });
      continue;
    }
    const tokens = splitKhmerWords(para);
    let line = '';
    let lineStart = paraStart;
    let tokCursor = paraStart;

    for (const tok of tokens) {
      const test = line + tok;
      if (line && ctx.measureText(test).width > maxW) {
        out.push({
          text: line.trimEnd(),
          startIdx: lineStart,
          endIdx: tokCursor,
        });
        const trimmedTok = tok.trimStart();
        const leadingTrimmed = tok.length - trimmedTok.length;
        lineStart = tokCursor + leadingTrimmed;
        line = trimmedTok;
      } else {
        line = test;
      }
      tokCursor += tok.length;
    }
    if (line) {
      out.push({
        text: line.trimEnd(),
        startIdx: lineStart,
        endIdx: paraStart + para.length,
      });
    }
  }
  return out.length > 0 ? out : [{ text: '', startIdx: 0, endIdx: 0 }];
}

export function drawKhmerTextOverlayToCanvas(
  ctx: CanvasRenderingContext2D,
  tx: TextOverlay,
  options: {
    width: number;
    height: number;
    scaleFactor: number;
    localT: number;
    x: number;
    y: number;
    scale: number;
    rotation: number;
    kfOpacity: number;
  },
): void {
  const { width, height, scaleFactor, localT, x, y, scale, rotation, kfOpacity } =
    options;
  const anim = evaluateTextAnimation(tx, localT, scaleFactor);
  const displayText = anim.displayText;
  if (!displayText) return;

  ctx.save();
  ctx.globalAlpha = clamp(kfOpacity * anim.opacity, 0, 1);
  ctx.translate(x * width + anim.offsetX, y * height + anim.offsetY);
  ctx.rotate(((rotation + anim.rotationOffset) * Math.PI) / 180);
  ctx.scale(scale * anim.scale, scale * anim.scale);

  const fontPx = Math.max(14, Math.round(tx.fontSize * scaleFactor));
  const weight = tx.fontWeight ?? 700;
  ctx.font = `${weight} ${fontPx}px ${tx.fontFamily}`;
  ctx.textAlign = tx.align;
  ctx.textBaseline = 'middle';

  const ctxWithSpacing = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if (typeof ctxWithSpacing.letterSpacing === 'string') {
    const sp = tx.letterSpacing ?? 0;
    ctxWithSpacing.letterSpacing = sp !== 0 ? `${(sp * scaleFactor).toFixed(1)}px` : '0px';
  }

  const boxWidthRatio = clamp(tx.boxWidth ?? 86, 35, 96) / 100;
  const maxAllowedW = Math.max(100, (width * boxWidthRatio) / Math.max(0.25, scale));
  let lineEntries = wrapCanvasKhmerText(ctx, displayText, maxAllowedW);
  if (tx.maxLines && tx.maxLines > 0 && lineEntries.length > tx.maxLines) {
    const kept = lineEntries.slice(0, tx.maxLines);
    const last = kept[kept.length - 1];
    kept[kept.length - 1] = {
      ...last,
      text: `${last.text.trimEnd()}…`,
    };
    lineEntries = kept;
  }

  const lines = lineEntries.map((l) => l.text);
  const lineHeightPx = fontPx * clamp(tx.lineHeight ?? 1.48, 1.1, 2.4);
  const lineWidths = lines.map((ln) => ctx.measureText(ln || ' ').width);
  const maxW = Math.max(...lineWidths, 40);
  const totalH = lines.length * lineHeightPx;

  const boxLeftX =
    tx.align === 'center' ? -maxW / 2 : tx.align === 'left' ? 0 : -maxW;

  if (tx.bgEnabled) {
    const padX = Math.max(8, 16 * scaleFactor);
    const padY = Math.max(4, (tx.boxPaddingY ?? 10) * scaleFactor);
    const radius = Math.max(0, (tx.bgRadius ?? 10) * scaleFactor);
    ctx.fillStyle = tx.bgColor || 'rgba(10,13,17,0.72)';
    drawRoundedRect(
      ctx,
      boxLeftX - padX,
      -totalH / 2 - padY,
      maxW + padX * 2,
      totalH + padY * 2,
      radius,
    );
    ctx.fill();
  }

  // Build gradient or solid fill
  let mainFill: string | CanvasGradient = tx.color || '#FFFFFF';
  if (tx.gradientEnabled) {
    const rad = ((tx.gradientAngle ?? 180) * Math.PI) / 180;
    const halfDiag = Math.max(maxW, totalH) / 2;
    const dx = Math.sin(rad) * halfDiag;
    const dy = -Math.cos(rad) * halfDiag;
    const grad = ctx.createLinearGradient(-dx, -dy, dx, dy);
    grad.addColorStop(0, tx.gradientFrom || tx.color || '#FFFFFF');
    grad.addColorStop(1, tx.gradientTo || '#F59E0B');
    mainFill = grad;
  }

  // 1. 3D Extrusion Stack (behind shadows/main text)
  if (tx.depth3d && tx.depth3d > 0) {
    const steps = Math.min(12, Math.round(tx.depth3d));
    ctx.fillStyle = tx.depth3dColor || '#0F172A';
    for (let s = steps; s >= 1; s--) {
      const off = s * scaleFactor * 1.15;
      lines.forEach((ln, idx) => {
        const yOff = (idx - (lines.length - 1) / 2) * lineHeightPx;
        ctx.fillText(ln, off, yOff + off);
      });
    }
  }

  // 2. Outer Glow pass if enabled
  if (tx.glowEnabled) {
    ctx.save();
    ctx.shadowColor = tx.glowColor || '#14B8A6';
    ctx.shadowBlur = (tx.glowBlur ?? 18) * scaleFactor;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = tx.glowColor || '#14B8A6';
    lines.forEach((ln, idx) => {
      const yOff = (idx - (lines.length - 1) / 2) * lineHeightPx;
      ctx.fillText(ln, 0, yOff);
    });
    ctx.restore();
  }

  // 3. Drop shadow + Stroke + Main Fill
  ctx.save();
  if (tx.shadowEnabled) {
    ctx.shadowColor = tx.shadowColor || 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = (tx.shadowBlur ?? 8) * scaleFactor;
    ctx.shadowOffsetY = 2.5 * scaleFactor;
  }

  lines.forEach((ln, idx) => {
    const yOff = (idx - (lines.length - 1) / 2) * lineHeightPx;
    if (tx.strokeWidth > 0) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(1, tx.strokeWidth * scaleFactor * 2.1);
      ctx.strokeStyle = tx.strokeColor || '#000000';
      ctx.strokeText(ln, 0, yOff);
    }
    ctx.fillStyle = mainFill;
    ctx.fillText(ln, 0, yOff);
  });
  ctx.restore();

  // 4. Synchronized Karaoke Highlight Pass (clipped smoothly left-to-right so Khmer ligatures never tear!)
  if (anim.karaokeRatio !== null && anim.karaokeRatio > 0) {
    const totalLineChars = lines.reduce((sum, l) => sum + Math.max(1, l.length), 0);
    let charsRemaining = anim.karaokeRatio * totalLineChars;

    lines.forEach((ln, idx) => {
      const lnLen = Math.max(1, ln.length);
      const lineProgress = clamp(charsRemaining / lnLen, 0, 1);
      charsRemaining -= lnLen;
      if (lineProgress <= 0) return;

      const yOff = (idx - (lines.length - 1) / 2) * lineHeightPx;
      const lw = lineWidths[idx] || 40;
      const lx =
        tx.align === 'center' ? -lw / 2 : tx.align === 'left' ? 0 : -lw;

      ctx.save();
      ctx.beginPath();
      ctx.rect(
        lx - 4,
        yOff - lineHeightPx * 0.65,
        (lw + 8) * lineProgress,
        lineHeightPx * 1.3,
      );
      ctx.clip();
      ctx.fillStyle = tx.karaokeColor || '#FACC15';
      ctx.fillText(ln, 0, yOff);
      ctx.restore();
    });
  }

  // 5. Active Word Highlight Pass (wordHighlight — clips around full spoken word cleanly)
  if (anim.activeWordCharRange) {
    const [wStart, wEnd] = anim.activeWordCharRange;
    lineEntries.forEach((entry, idx) => {
      if (wEnd <= entry.startIdx || wStart >= entry.endIdx) return;
      const relStart = Math.max(0, wStart - entry.startIdx);
      const relEnd = Math.min(entry.text.length, wEnd - entry.startIdx);
      if (relEnd <= relStart) return;

      const prefixW = ctx.measureText(entry.text.slice(0, relStart)).width;
      const wordW = ctx.measureText(entry.text.slice(relStart, relEnd)).width;
      const lw = lineWidths[idx] || 40;
      const lx =
        tx.align === 'center' ? -lw / 2 : tx.align === 'left' ? 0 : -lw;
      const yOff = (idx - (lines.length - 1) / 2) * lineHeightPx;

      ctx.save();
      ctx.beginPath();
      ctx.rect(
        lx + prefixW - 2,
        yOff - lineHeightPx * 0.65,
        wordW + 4,
        lineHeightPx * 1.3,
      );
      ctx.clip();
      ctx.fillStyle = tx.karaokeColor || '#FACC15';
      ctx.fillText(entry.text, 0, yOff);
      ctx.restore();
    });
  }

  ctx.restore();
}
