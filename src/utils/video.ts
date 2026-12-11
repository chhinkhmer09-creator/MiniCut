import {
  ChromaKeyConfig,
  ClipFilters,
  MediaSource,
} from '../types/editor';
import { clamp } from './time';

export function createId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export const DEFAULT_FILTERS: ClipFilters = {
  preset: 'none',
  brightness: 0,
  contrast: 0,
  saturation: 0,
  exposure: 0,
  sharpness: 0,
  vignette: 0,
};

export const DEFAULT_CHROMA_KEY: ChromaKeyConfig = {
  enabled: false,
  color: '#00FF00',
  similarity: 38,
  smoothness: 18,
};

export function buildCssFilter(filters: ClipFilters): string {
  if (
    filters.preset === 'none' &&
    filters.brightness === 0 &&
    filters.contrast === 0 &&
    filters.saturation === 0 &&
    filters.exposure === 0 &&
    filters.sharpness <= 20
  ) {
    return 'none';
  }

  let brightness = 1 + (filters.brightness + filters.exposure * 0.65) / 100;
  let contrast = 1 + filters.contrast / 100;
  let saturate = 1 + filters.saturation / 100;
  let sepia = 0;
  let hueRotate = 0;
  let grayscale = 0;

  switch (filters.preset) {
    case 'warm':
      sepia += 0.24;
      saturate *= 1.15;
      brightness *= 1.03;
      break;
    case 'cool':
      hueRotate += -12;
      saturate *= 0.94;
      contrast *= 1.06;
      break;
    case 'bw':
      grayscale = 1;
      contrast *= 1.14;
      break;
    case 'vintage':
      sepia += 0.42;
      contrast *= 0.92;
      brightness *= 0.96;
      saturate *= 0.82;
      break;
    case 'vivid':
      saturate *= 1.42;
      contrast *= 1.16;
      break;
    case 'none':
    default:
      break;
  }

  brightness = clamp(brightness, 0.25, 2.5);
  contrast = clamp(contrast, 0.25, 2.5);
  saturate = clamp(saturate, 0, 3);

  const parts = [
    `brightness(${brightness.toFixed(3)})`,
    `contrast(${contrast.toFixed(3)})`,
    `saturate(${saturate.toFixed(3)})`,
  ];
  if (grayscale > 0) parts.push(`grayscale(${grayscale})`);
  if (sepia > 0) parts.push(`sepia(${sepia.toFixed(2)})`);
  if (hueRotate !== 0) parts.push(`hue-rotate(${hueRotate}deg)`);
  if (filters.sharpness > 20) {
    const extraContrast = 1 + (filters.sharpness - 20) * 0.0025;
    parts.push(`contrast(${extraContrast.toFixed(3)})`);
  }

  return parts.join(' ');
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 0,
      parseInt(clean[1] + clean[1], 16) || 255,
      parseInt(clean[2] + clean[2], 16) || 0,
    ];
  }
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 255,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

export function applyChromaKeyToContext(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  config: ChromaKeyConfig,
): void {
  if (!config.enabled) return;
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const [kr, kg, kb] = hexToRgb(config.color);
  const sim = (clamp(config.similarity, 1, 100) / 100) * 260;
  const smooth = Math.max(4, (clamp(config.smoothness, 0, 100) / 100) * 120);

  for (let i = 0; i < data.length; i += 4) {
    const dr = data[i] - kr;
    const dg = data[i + 1] - kg;
    const db = data[i + 2] - kb;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    if (dist < sim) {
      data[i + 3] = 0;
    } else if (dist < sim + smooth) {
      const alphaFactor = (dist - sim) / smooth;
      data[i + 3] = Math.round(data[i + 3] * alphaFactor);
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

export function seekVideo(
  video: HTMLVideoElement,
  targetTime: number,
): Promise<void> {
  return new Promise((resolve) => {
    const safeTarget = clamp(
      targetTime,
      0,
      Math.max(0, (video.duration || targetTime) - 0.01),
    );
    if (Math.abs(video.currentTime - safeTarget) < 0.008 && video.readyState >= 2) {
      resolve();
      return;
    }

    let settled = false;
    let timer = 0;
    const done = () => {
      if (settled) return;
      settled = true;
      if (timer) window.clearTimeout(timer);
      video.removeEventListener('seeked', done);
      resolve();
    };

    video.addEventListener('seeked', done, { once: true });
    timer = window.setTimeout(done, 1500);
    try {
      video.currentTime = safeTarget;
    } catch {
      done();
    }
  });
}

const SUPPORTED_VIDEO_EXT = /\.(mp4|mov|webm|m4v|mkv|avi|3gp)$/i;
const SUPPORTED_IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;
const SUPPORTED_AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|opus|flac|webm)$/i;
const MAX_MEDIA_FILE_BYTES = 4000 * 1024 * 1024; // 4 GB disk-backed File guard

export function validateMediaFile(file: File): {
  valid: boolean;
  kind: 'video' | 'image' | 'audio' | null;
  error?: string;
} {
  if (!file || file.size <= 0) {
    return {
      valid: false,
      kind: null,
      error: `ឯកសារ "${file?.name || 'unknown'}" ទទេ ឬមិនអាចអានបានទេ។`,
    };
  }
  if (file.size > MAX_MEDIA_FILE_BYTES) {
    return {
      valid: false,
      kind: null,
      error: `ឯកសារ "${file.name}" ធំពេក (>4GB) អាចធ្វើឱ្យអស់ Memory លើ Browser។`,
    };
  }

  const mime = (file.type || '').toLowerCase();
  const name = file.name || '';
  const isGenericMime =
    !mime || mime === 'application/octet-stream' || mime === 'binary/octet-stream';
  if (mime.startsWith('audio/') || (isGenericMime && SUPPORTED_AUDIO_EXT.test(name))) {
    return { valid: true, kind: 'audio' };
  }
  if (mime.startsWith('image/') || (isGenericMime && SUPPORTED_IMAGE_EXT.test(name))) {
    return { valid: true, kind: 'image' };
  }
  if (mime.startsWith('video/') || SUPPORTED_VIDEO_EXT.test(name)) {
    return { valid: true, kind: 'video' };
  }

  return {
    valid: false,
    kind: null,
    error: `មិនគាំទ្រទ្រង់ទ្រាយឯកសារ "${name}" (គាំទ្រ MP4, MOV, WebM, JPG, PNG, MP3, WAV)។`,
  };
}

export async function loadMediaSource(
  file: File,
  fixedId?: string,
): Promise<MediaSource> {
  const validation = validateMediaFile(file);
  if (!validation.valid || !validation.kind) {
    throw new Error(validation.error || 'Unsupported file format');
  }

  const id = fixedId || createId('src');
  const url = URL.createObjectURL(file);

  if (validation.kind === 'audio') {
    return new Promise((resolve, reject) => {
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      let settled = false;
      let timeoutId = 0;

      const finish = (durSec: number) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        audio.onloadedmetadata = null;
        audio.ondurationchange = null;
        audio.onerror = null;
        audio.removeAttribute('src');
        audio.load();
        resolve({
          id,
          name: file.name || 'ភ្លេង',
          kind: 'audio',
          file,
          url,
          duration: Number.isFinite(durSec) && durSec > 0 ? durSec : 10,
          width: 0,
          height: 0,
        });
      };

      const fail = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        audio.onloadedmetadata = null;
        audio.ondurationchange = null;
        audio.onerror = null;
        audio.removeAttribute('src');
        audio.load();
        URL.revokeObjectURL(url);
        reject(new Error(`មិនអាចអានឯកសារសំឡេង "${file.name}" បានទេ។`));
      };

      timeoutId = window.setTimeout(() => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          finish(audio.duration);
        } else {
          fail();
        }
      }, 10000);

      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          finish(audio.duration);
          return;
        }
        // WebM / VBR audio recordings sometimes report Infinity on loadedmetadata
        let resolvedViaSeek = false;
        const seekFallbackTimer = window.setTimeout(() => {
          if (!resolvedViaSeek) {
            resolvedViaSeek = true;
            finish(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 10);
          }
        }, 650);
        audio.ondurationchange = () => {
          if (Number.isFinite(audio.duration) && audio.duration > 0 && !resolvedViaSeek) {
            resolvedViaSeek = true;
            window.clearTimeout(seekFallbackTimer);
            finish(audio.duration);
          }
        };
        try {
          audio.currentTime = 1e7;
        } catch {
          // ignore
        }
      };
      audio.onerror = fail;
      audio.src = url;
    });
  }

  if (validation.kind === 'image') {
    return new Promise((resolve, reject) => {
      const img = new Image();
      let settled = false;
      let timeoutId = 0;

      const cleanup = () => {
        window.clearTimeout(timeoutId);
        img.onload = null;
        img.onerror = null;
      };

      const fail = (msg: string) => {
        if (settled) return;
        settled = true;
        cleanup();
        URL.revokeObjectURL(url);
        reject(new Error(msg));
      };

      timeoutId = window.setTimeout(() => {
        fail(`អស់ពេលក្នុងការផ្ទុករូបភាព "${file.name}"។`);
      }, 15000);

      img.onload = () => {
        if (settled) return;
        settled = true;
        cleanup();
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 180;
        const ctx = canvas.getContext('2d');
        let thumbnailUrl = '';
        if (ctx) {
          const fit = Math.max(
            canvas.width / Math.max(1, img.naturalWidth),
            canvas.height / Math.max(1, img.naturalHeight),
          );
          const w = img.naturalWidth * fit;
          const h = img.naturalHeight * fit;
          ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
          thumbnailUrl = canvas.toDataURL('image/jpeg', 0.72);
        }
        resolve({
          id,
          name: file.name || 'រូបភាព',
          kind: 'image',
          file,
          url,
          duration: 4,
          width: img.naturalWidth || 1080,
          height: img.naturalHeight || 1080,
          thumbnailUrl,
        });
      };
      img.onerror = () => {
        fail(`មិនអាចផ្ទុករូបភាព "${file.name}" បានទេ។`);
      };
      img.src = url;
    });
  }

  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    let settled = false;
    let timeoutId = 0;

    const cleanup = () => {
      window.clearTimeout(timeoutId);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
    };

    const fail = (msg: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      URL.revokeObjectURL(url);
      reject(new Error(msg));
    };

    timeoutId = window.setTimeout(() => {
      fail(`អស់ពេលក្នុងការអានវីដេអូ "${file.name}" (ឯកសារអាចខូច ឬ Codec មិនគាំទ្រ)។`);
    }, 20000);

    video.onloadedmetadata = async () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      video.onloadedmetadata = null;
      video.onerror = null;

      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;
      const duration =
        Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : 5;

      try {
        await seekVideo(video, Math.min(0.25, duration * 0.2));
      } catch {
        // ignore
      }

      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 180;
      const ctx = canvas.getContext('2d');
      let thumbnailUrl = '';
      if (ctx && video.readyState >= 2) {
        const fit = Math.max(canvas.width / width, canvas.height / height);
        const w = width * fit;
        const h = height * fit;
        ctx.drawImage(video, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
        thumbnailUrl = canvas.toDataURL('image/jpeg', 0.72);
      }

      cleanup();
      resolve({
        id,
        name: file.name || 'វីដេអូ',
        kind: 'video',
        file,
        url,
        duration,
        width,
        height,
        thumbnailUrl,
      });
    };

    video.onerror = () => {
      fail(`មិនអាចអានវីដេអូ "${file.name}" បានទេ។`);
    };

    video.src = url;
  });
}

export async function captureFreezeFrameSource(
  source: MediaSource,
  sourceTime: number,
): Promise<MediaSource> {
  if (source.kind === 'image') {
    const copyFile = new File([source.file], `${source.name}_freeze.png`, {
      type: source.file.type,
    });
    return loadMediaSource(copyFile);
  }

  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    let settled = false;
    let timeoutId = 0;

    const cleanup = () => {
      window.clearTimeout(timeoutId);
      video.onloadeddata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
    };

    const fail = (msg: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(msg));
    };

    timeoutId = window.setTimeout(() => {
      fail('អស់ពេលក្នុងការបង្កកស៊ុមវីដេអូ។');
    }, 15000);

    video.onloadeddata = async () => {
      if (settled) return;
      try {
        await seekVideo(video, sourceTime);
        const w = video.videoWidth || source.width || 1280;
        const h = video.videoHeight || source.height || 720;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          fail('មិនអាចបង្កើតរូបភាពបង្កកបានទេ។');
          return;
        }
        ctx.drawImage(video, 0, 0, w, h);
        cleanup();
        canvas.toBlob(async (blob) => {
          if (settled) return;
          if (!blob) {
            fail('មិនអាចបង្កើតរូបភាពបង្កកបានទេ។');
            return;
          }
          try {
            const file = new File([blob], `${source.name}_freeze.png`, {
              type: 'image/png',
            });
            const imgSource = await loadMediaSource(file);
            imgSource.duration = 3;
            settled = true;
            resolve(imgSource);
          } catch (err) {
            settled = true;
            reject(err instanceof Error ? err : new Error('បរាជ័យក្នុងការបង្កកស៊ុមវីដេអូ។'));
          }
        }, 'image/png');
      } catch {
        fail('បរាជ័យក្នុងការបង្កកស៊ុមវីដេអូ។');
      }
    };

    video.onerror = () => {
      fail('បរាជ័យក្នុងការបង្កកស៊ុមវីដេអូ។');
    };

    video.src = source.url;
  });
}

export async function renderAiSceneImageSource(scene: {
  titleKm: string;
  captionKm: string;
  durationSec: number;
  bgFrom: string;
  bgTo: string;
  accentColor: string;
  emoji: string;
}): Promise<MediaSource> {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 1080, 1920);
  grad.addColorStop(0, scene.bgFrom || '#0D1B2A');
  grad.addColorStop(1, scene.bgTo || '#134E4A');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1920);

  // Accent circle glow
  ctx.fillStyle = `${scene.accentColor || '#2DD4BF'}22`;
  ctx.beginPath();
  ctx.arc(540, 720, 260, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '180px sans-serif';
  ctx.fillText(scene.emoji || '🎬', 540, 720);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 62px "Noto Sans Khmer", sans-serif';
  ctx.fillText(scene.titleKm || '', 540, 1040, 920);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to render scene'))),
      'image/png',
    );
  });
  const file = new File([blob], `scene_${Date.now()}.png`, { type: 'image/png' });
  const loaded = await loadMediaSource(file);
  loaded.duration = Math.max(2, scene.durationSec || 4);
  return loaded;
}

export interface DetectedSceneCut {
  sourceTime: number;
  score: number;
}

export async function detectVideoSceneCuts(
  source: MediaSource,
  trimStart: number,
  trimEnd: number,
  onProgress?: (percent: number) => void,
): Promise<DetectedSceneCut[]> {
  if (source.kind !== 'video') return [];
  const start = Math.max(0, trimStart);
  const end = Math.min(source.duration, trimEnd);
  const span = end - start;
  if (span < 1.2) return [];

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = source.url;

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      video.onloadeddata = null;
      video.onerror = null;
      resolve();
    }, 4000);
    video.onloadeddata = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.onloadeddata = null;
      video.onerror = null;
      resolve();
    };
    video.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.onloadeddata = null;
      video.onerror = null;
      reject(new Error('Failed to decode video for scene detection'));
    };
  });

  const w = 64;
  const h = 36;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    video.removeAttribute('src');
    video.load();
    return [];
  }

  const stepSec = clamp(span / 45, 0.35, 1.0);
  const sampleTimes: number[] = [];
  for (let t = start + 0.2; t <= end - 0.2; t += stepSec) {
    sampleTimes.push(Number(t.toFixed(2)));
  }

  const cuts: DetectedSceneCut[] = [];
  let prevLuma: Float32Array | null = null;
  let prevMean = 0;

  try {
    for (let i = 0; i < sampleTimes.length; i++) {
      const t = sampleTimes[i];
      await seekVideo(video, t);
      ctx.drawImage(video, 0, 0, w, h);
      const pixels = ctx.getImageData(0, 0, w, h).data;
      const curLuma = new Float32Array(w * h);
      let sum = 0;
      for (let p = 0, q = 0; p < pixels.length; p += 4, q++) {
        const y = 0.299 * pixels[p] + 0.587 * pixels[p + 1] + 0.114 * pixels[p + 2];
        curLuma[q] = y;
        sum += y;
      }
      const curMean = sum / curLuma.length;

      if (prevLuma) {
        let diffSum = 0;
        for (let q = 0; q < curLuma.length; q++) {
          diffSum += Math.abs(curLuma[q] - prevLuma[q]);
        }
        const sadNorm = diffSum / (curLuma.length * 255);
        const meanShift = Math.abs(curMean - prevMean) / 255;
        const score = sadNorm * 0.8 + meanShift * 0.2;

        if (score >= 0.22) {
          const lastCut = cuts[cuts.length - 1];
          if (!lastCut || t - lastCut.sourceTime >= 1.0) {
            cuts.push({ sourceTime: t, score: Number(score.toFixed(3)) });
          }
        }
      }

      prevLuma = curLuma;
      prevMean = curMean;
      onProgress?.(Math.round(((i + 1) / sampleTimes.length) * 100));
    }
  } finally {
    video.removeAttribute('src');
    video.load();
  }

  return cuts;
}
