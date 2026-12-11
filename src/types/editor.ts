export type AspectRatioPreset = '9:16' | '16:9' | '1:1' | '4:5';
export type FilterPreset = 'none' | 'warm' | 'cool' | 'bw' | 'vintage' | 'vivid';
export type TransitionType = 'none' | 'fade' | 'slide' | 'zoom' | 'wipe';
export type ClipEffect = 'none' | 'blur' | 'glitch' | 'zoomPulse' | 'mirror';
export type BlendMode = 'normal' | 'screen' | 'multiply' | 'overlay' | 'lighten' | 'darken';
export type TextAnimation =
  | 'none'
  | 'fade'
  | 'slide'
  | 'slideLeft'
  | 'slideRight'
  | 'pop'
  | 'zoom'
  | 'zoomPulse'
  | 'bounce'
  | 'shake'
  | 'wordPop'
  | 'wordHighlight'
  | 'typewriter'
  | 'karaoke';
export type ExportResolution = '480p' | '720p' | '1080p' | '1440p' | '2160p';
export type ExportFps = 24 | 30 | 60;
export type ExportVideoCodec = 'h264' | 'h265';

export type ToolTab =
  | 'clip'
  | 'overlay'
  | 'text'
  | 'captions'
  | 'sticker'
  | 'shapes'
  | 'filter'
  | 'effects'
  | 'transition'
  | 'audio'
  | 'canvas'
  | 'ai'
  | null;

export interface MediaSource {
  id: string;
  name: string;
  kind: 'video' | 'image' | 'audio';
  file: File;
  url: string;
  duration: number;
  width: number;
  height: number;
  thumbnailUrl?: string;
}

export interface ClipFilters {
  preset: FilterPreset;
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  exposure: number; // -100..100
  sharpness: number; // 0..100
  vignette: number; // 0..100
}

export interface Keyframe {
  id: string;
  time: number; // relative to clip/overlay start (seconds)
  x?: number; // normalized 0..1
  y?: number; // normalized 0..1
  scale?: number; // 0.1..5
  rotation?: number; // degrees
  opacity?: number; // 0..1
}

export interface ChromaKeyConfig {
  enabled: boolean;
  color: string;
  similarity: number; // 0..100
  smoothness: number; // 0..100
}

export interface TimelineClip {
  id: string;
  sourceId: string;
  trimStart: number;
  trimEnd: number;
  speed: number; // 0.1..10
  reversed: boolean;
  volume: number; // 0..1
  muted: boolean;
  x?: number; // normalized 0..1 (default 0.5)
  y?: number; // normalized 0..1 (default 0.5)
  scale?: number; // 0.3..4 (default 1)
  rotation?: number; // degrees (default 0)
  flipX?: boolean;
  flipY?: boolean;
  cropTop?: number; // 0..0.45
  cropRight?: number; // 0..0.45
  cropBottom?: number; // 0..0.45
  cropLeft?: number; // 0..0.45
  fadeIn?: number; // seconds 0..5
  fadeOut?: number; // seconds 0..5
  filters: ClipFilters;
  effect: ClipEffect;
  transitionIn: TransitionType;
  transitionDuration: number; // 0.2..1.5s
  keyframes: Keyframe[];
}

export interface ClipPlacement {
  clip: TimelineClip;
  source: MediaSource;
  timelineStart: number;
  timelineEnd: number;
  timelineDuration: number;
}

export type StickerAnimation =
  | 'none'
  | 'bounce'
  | 'zoomOut'
  | 'spin'
  | 'shake'
  | 'flyIn'
  | 'fadeInOut'
  | 'heartbeat'
  | 'sparkle';

export type StickerCategoryId =
  | 'emoji'
  | 'love'
  | 'animals'
  | '3d'
  | 'neon'
  | 'arrows'
  | 'gaming'
  | 'luxury'
  | 'reaction'
  | 'khmer';

export interface CustomStickerAsset {
  id: string;
  name: string;
  dataUrl: string;
  mimeType: string;
  isAiGenerated?: boolean;
  createdAt: number;
}

export interface OverlayItem {
  id: string;
  kind: 'media' | 'sticker';
  sourceId?: string;
  stickerId?: string;
  customStickerId?: string;
  customStickerUrl?: string;
  label: string;
  startTime: number;
  endTime: number;
  trimStart?: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  flipX?: boolean;
  opacity: number;
  blendMode: BlendMode;
  chromaKey: ChromaKeyConfig;
  shadowEnabled?: boolean;
  shadowColor?: string;
  shadowBlur?: number;
  strokeEnabled?: boolean;
  strokeColor?: string;
  strokeWidth?: number;
  animation?: StickerAnimation;
  animationDuration?: number;
  keyframes: Keyframe[];
}

export type TextStyleTag =
  | 'bold'
  | 'metallic'
  | '3d'
  | 'neon'
  | 'gradient'
  | 'art'
  | 'romance'
  | 'cinema'
  | 'traditional'
  | 'modern'
  | 'outline'
  | 'fireIce';

export interface TextOverlay {
  id: string;
  text: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  fontFamily: string;
  fontSize: number;
  fontWeight?: number; // 400..900
  color: string;
  gradientEnabled?: boolean;
  gradientFrom?: string;
  gradientTo?: string;
  gradientAngle?: number; // degrees 0..360
  strokeColor: string;
  strokeWidth: number;
  shadowEnabled: boolean;
  shadowColor?: string;
  shadowBlur?: number;
  glowEnabled?: boolean;
  glowColor?: string;
  glowBlur?: number;
  depth3d?: number; // 0..12
  depth3dColor?: string;
  opacity?: number; // 0.1..1
  letterSpacing?: number; // 0..14 px
  lineHeight?: number; // 1.1..2.4 multiplier
  bgEnabled: boolean;
  bgColor: string;
  bgRadius?: number; // px corner radius
  boxWidth?: number; // 40..96 (% of stage width)
  boxPaddingY?: number; // 4..32 (vertical box padding / height)
  maxLines?: number; // 0 = auto, 1..4
  align: 'left' | 'center' | 'right';
  animation: TextAnimation;
  animationDuration?: number; // 0.2..2.5 seconds
  karaokeColor?: string;
  styleTag?: TextStyleTag;
  subtitleStyleId?: string;
  startTime: number;
  endTime: number;
  keyframes?: Keyframe[];
}

export interface CustomFontAsset {
  id: string;
  name: string;
  family: string;
  fileName: string;
  createdAt: number;
}

export interface CustomTextPreset {
  id: string;
  name: string;
  sampleText: string;
  style: Partial<TextOverlay>;
  createdAt: number;
}

export interface AudioClip {
  id: string;
  sourceId: string;
  name: string;
  startTime: number;
  trimStart: number;
  trimEnd: number;
  volume: number;
  muted: boolean;
  pitch?: number; // semitones -12..12
  fadeIn?: number; // seconds 0..5
  fadeOut?: number; // seconds 0..5
}

export interface CanvasBackground {
  mode: 'blur' | 'color';
  color: string;
}

export type VideoEffectCategoryId =
  | 'light'
  | 'cinematic'
  | 'motion'
  | 'transition'
  | 'futuristic'
  | 'nature'
  | 'romantic'
  | 'social'
  | 'camera'
  | 'special';

export interface VideoEffectItem {
  id: string;
  presetId: string;
  nameKm: string;
  nameEn: string;
  categoryId: VideoEffectCategoryId;
  startTime: number;
  endTime: number;
  intensity: number; // 0..100
  opacity: number; // 0.05..1
  brightness: number; // -50..80
  colorTint: string;
  hueShift: number; // -180..180
  scale: number; // 0.3..2.5
  x: number; // 0..1
  y: number; // 0..1
  speed: number; // 0.2..3
  blendMode?: BlendMode;
}

export type ShapeCategoryId =
  | 'geometric'
  | 'modern-frame'
  | '3d'
  | 'glow'
  | 'artistic'
  | 'romantic'
  | 'tech'
  | 'social'
  | 'nature'
  | 'special';

export type ShapeAnimation =
  | 'none'
  | 'zoomPulse'
  | 'spin'
  | 'bounce'
  | 'fadeIn'
  | 'slideIn'
  | 'shake'
  | 'flash'
  | 'colorShift'
  | 'shatter'
  | 'dissolve';

export interface ShapeItem {
  id: string;
  presetId: string;
  nameKm: string;
  nameEn: string;
  categoryId: ShapeCategoryId;
  startTime: number;
  endTime: number;
  x: number; // 0..1
  y: number; // 0..1
  scale: number; // 0.2..3.5
  rotation: number; // degrees
  opacity: number; // 0.05..1
  fillEnabled: boolean;
  fillColor: string;
  gradientEnabled: boolean;
  gradientFrom: string;
  gradientTo: string;
  gradientAngle: number; // degrees
  strokeEnabled: boolean;
  strokeColor: string;
  strokeWidth: number; // 0..24
  shadowEnabled: boolean;
  shadowColor: string;
  shadowBlur: number;
  glowEnabled: boolean;
  glowColor: string;
  glowBlur: number;
  animation: ShapeAnimation;
  animationDuration: number; // 0.2..3
  animationSpeed: number; // 0.2..3
  blendMode?: BlendMode;
  shapeMaskSourceId?: string;
  shapeMaskUrl?: string;
  maskImageScale: number; // 0.4..3
  maskImageX: number; // -0.5..0.5
  maskImageY: number; // -0.5..0.5
}

export interface ProjectSnapshot {
  projectName: string;
  aspectRatio: AspectRatioPreset;
  background: CanvasBackground;
  clips: TimelineClip[];
  overlays: OverlayItem[];
  texts: TextOverlay[];
  audioClips: AudioClip[];
  videoEffects?: VideoEffectItem[];
  shapes?: ShapeItem[];
  originalAudioVolume: number;
  originalAudioMuted: boolean;
}

export interface TurboPipelineMetrics {
  decoderMode: 'hardware-videodecoder' | 'hybrid-videodecoder' | 'htmlvideo';
  rendererMode: 'webgl2-gpu' | 'canvas2d-cpu';
  encoderLabel: string;
  platformHint: 'android-mediacodec' | 'ios-avfoundation' | 'desktop-gpu' | 'software';
  gpuRenderer?: string;
  hwDecodedFrames: number;
  domFallbackFrames: number;
  gpuRenderedFrames: number;
  canvas2dFallbackFrames: number;
  staticFramesSkipped: number;
  avgDecodeMs: number;
  avgRenderMs: number;
  avgEncodeMs: number;
}

export interface ExportProgress {
  phase: 'preparing' | 'rendering' | 'encoding' | 'paused' | 'done';
  percent: number;
  message: string;
  elapsedSec?: number;
  etaSec?: number | null;
  speedFps?: number;
  speedMultiplier?: number;
  currentFrame?: number;
  totalFrames?: number;
  engineLabel?: string;
  canPause?: boolean;
  turboMetrics?: TurboPipelineMetrics;
}

