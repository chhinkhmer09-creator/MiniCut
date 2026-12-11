import {
  AudioClip,
  ClipPlacement,
  MediaSource,
  OverlayItem,
} from '../types/editor';
import { clamp } from './time';

export function encodeWavFromAudioBuffer(buffer: AudioBuffer): ArrayBuffer {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numSamples = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numSamples * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = clamp(buffer.getChannelData(ch)[i] || 0, -1, 1);
      view.setInt16(
        offset,
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
        true,
      );
      offset += 2;
    }
  }
  return arrayBuffer;
}

export function base64WavToFile(base64: string, filename: string): File {
  const clean = base64.includes(',') ? base64.split(',')[1] : base64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new File([bytes], filename, { type: 'audio/wav' });
}

export async function extractAudioForAi(
  file: File,
): Promise<{
  base64: string;
  mimeType: string;
  durationSec: number;
  speechSegments: Array<{ start: number; end: number }>;
}> {
  return blobToAudioForAi(file);
}

export async function detectSilentIntervals(
  file: File,
  trimStart: number,
  trimEnd: number,
): Promise<Array<{ start: number; end: number }>> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const arr = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr);
    const sr = decoded.sampleRate;
    const ch = decoded.getChannelData(0);
    const startSample = Math.max(0, Math.floor(trimStart * sr));
    const endSample = Math.min(ch.length, Math.floor(trimEnd * sr));
    const winSamples = Math.max(1, Math.floor(sr * 0.05));
    const threshold = 0.015;
    const minSilenceSec = 0.35;

    const silences: Array<{ start: number; end: number }> = [];
    let silenceStartSample: number | null = null;

    for (let i = startSample; i < endSample; i += winSamples) {
      const stop = Math.min(endSample, i + winSamples);
      let sumSq = 0;
      for (let j = i; j < stop; j++) {
        sumSq += ch[j] * ch[j];
      }
      const rms = Math.sqrt(sumSq / Math.max(1, stop - i));
      if (rms < threshold) {
        if (silenceStartSample === null) silenceStartSample = i;
      } else if (silenceStartSample !== null) {
        const s = silenceStartSample / sr;
        const e = i / sr;
        if (e - s >= minSilenceSec) silences.push({ start: s, end: e });
        silenceStartSample = null;
      }
    }

    if (silenceStartSample !== null) {
      const s = silenceStartSample / sr;
      const e = endSample / sr;
      if (e - s >= minSilenceSec) silences.push({ start: s, end: e });
    }

    return silences;
  } catch {
    return [];
  } finally {
    ctx.close().catch(() => {});
  }
}

export async function mixTimelineAudioToBuffer(options: {
  totalDuration: number;
  placements: ClipPlacement[];
  overlays: OverlayItem[];
  audioClips: AudioClip[];
  sources: Record<string, MediaSource>;
  originalAudioVolume: number;
  originalAudioMuted: boolean;
  sampleRate?: number;
  channels?: 1 | 2;
  ignoreMute?: boolean;
}): Promise<AudioBuffer | null> {
  const {
    totalDuration,
    placements,
    overlays,
    audioClips,
    sources,
    originalAudioVolume,
    originalAudioMuted,
    sampleRate = 48000,
    channels = 2,
    ignoreMute = false,
  } = options;

  if (totalDuration <= 0) return null;

  const totalSamples = Math.max(1, Math.ceil(totalDuration * sampleRate));
  const offline = new OfflineAudioContext(channels, totalSamples, sampleRate);
  const decodedCache = new Map<string, AudioBuffer | null>();

  const decodeSource = async (src: MediaSource): Promise<AudioBuffer | null> => {
    if (decodedCache.has(src.id)) return decodedCache.get(src.id) || null;
    if (src.kind === 'image') {
      decodedCache.set(src.id, null);
      return null;
    }
    try {
      const arr = await src.file.arrayBuffer();
      const buf = await offline.decodeAudioData(arr);
      decodedCache.set(src.id, buf);
      return buf;
    } catch {
      decodedCache.set(src.id, null);
      return null;
    }
  };

  let scheduledAny = false;

  // Main track clips
  if (ignoreMute || (!originalAudioMuted && originalAudioVolume > 0)) {
    for (const p of placements) {
      if (
        p.source.kind !== 'video' ||
        (!ignoreMute && (p.clip.muted || p.clip.volume <= 0 || p.clip.reversed))
      ) {
        continue;
      }
      const buf = await decodeSource(p.source);
      if (!buf) continue;
      const node = offline.createBufferSource();
      node.buffer = buf;
      const spd = clamp(p.clip.speed || 1, 0.1, 10);
      node.playbackRate.value = spd;
      const gain = offline.createGain();
      const baseVol = ignoreMute
        ? 1
        : clamp(p.clip.volume * originalAudioVolume, 0, 2);
      const srcDur = Math.max(0.05, p.clip.trimEnd - p.clip.trimStart);
      const actualSrcDur = Math.min(srcDur, Math.max(0.05, buf.duration - p.clip.trimStart));
      const timelineDur = actualSrcDur / spd;
      const tStart = p.timelineStart;
      const tEnd = tStart + timelineDur;
      const fadeIn = !ignoreMute ? clamp(p.clip.fadeIn || 0, 0, timelineDur * 0.45) : 0;
      const fadeOut = !ignoreMute ? clamp(p.clip.fadeOut || 0, 0, timelineDur * 0.45) : 0;

      if (fadeIn > 0.02) {
        gain.gain.setValueAtTime(0, tStart);
        gain.gain.linearRampToValueAtTime(baseVol, tStart + fadeIn);
      } else {
        gain.gain.setValueAtTime(baseVol, tStart);
      }
      if (fadeOut > 0.02) {
        gain.gain.setValueAtTime(baseVol, Math.max(tStart + fadeIn, tEnd - fadeOut));
        gain.gain.linearRampToValueAtTime(0, tEnd);
      }

      node.connect(gain);
      gain.connect(offline.destination);
      node.start(
        tStart,
        clamp(p.clip.trimStart, 0, buf.duration),
        actualSrcDur,
      );
      scheduledAny = true;
    }
  }

  // Video overlays audio
  for (const ov of overlays) {
    if (ov.kind !== 'media' || !ov.sourceId) continue;
    const src = sources[ov.sourceId];
    if (!src || src.kind !== 'video') continue;
    const buf = await decodeSource(src);
    if (!buf) continue;
    const node = offline.createBufferSource();
    node.buffer = buf;
    const gain = offline.createGain();
    gain.gain.value = 0.8;
    node.connect(gain);
    gain.connect(offline.destination);
    const ovOffset = Math.max(0, ov.trimStart || 0);
    const dur = Math.max(
      0.05,
      Math.min(ov.endTime - ov.startTime, Math.max(0.05, buf.duration - ovOffset)),
    );
    node.start(Math.max(0, ov.startTime), ovOffset, dur);
    scheduledAny = true;
  }

  // Audio track clips (supports pitch detune + fadeIn + fadeOut)
  for (const ac of audioClips) {
    if (!ignoreMute && (ac.muted || ac.volume <= 0)) continue;
    const src = sources[ac.sourceId];
    if (!src) continue;
    const buf = await decodeSource(src);
    if (!buf) continue;
    const node = offline.createBufferSource();
    node.buffer = buf;
    if (!ignoreMute && typeof ac.pitch === 'number' && ac.pitch !== 0) {
      node.detune.value = clamp(ac.pitch, -12, 12) * 100;
    }
    const gain = offline.createGain();
    const baseVol = ignoreMute ? 1 : clamp(ac.volume, 0, 2);
    const dur = Math.max(
      0.05,
      Math.min(ac.trimEnd - ac.trimStart, buf.duration - ac.trimStart),
    );
    const tStart = Math.max(0, ac.startTime);
    const tEnd = tStart + dur;
    const fadeIn = !ignoreMute ? clamp(ac.fadeIn || 0, 0, dur * 0.45) : 0;
    const fadeOut = !ignoreMute ? clamp(ac.fadeOut || 0, 0, dur * 0.45) : 0;

    if (fadeIn > 0.02) {
      gain.gain.setValueAtTime(0, tStart);
      gain.gain.linearRampToValueAtTime(baseVol, tStart + fadeIn);
    } else {
      gain.gain.setValueAtTime(baseVol, tStart);
    }
    if (fadeOut > 0.02) {
      gain.gain.setValueAtTime(baseVol, Math.max(tStart + fadeIn, tEnd - fadeOut));
      gain.gain.linearRampToValueAtTime(0, tEnd);
    }

    node.connect(gain);
    gain.connect(offline.destination);
    node.start(tStart, Math.max(0, ac.trimStart), dur);
    scheduledAny = true;
  }

  if (!scheduledAny) return null;

  return offline.startRendering();
}

export type AudioSliceExtractor = (
  source: MediaSource,
  startSec: number,
  durSec: number,
  sampleRate: number,
) => Promise<AudioBuffer | null>;

export interface StreamingAudioMixer {
  readonly hasAudio: boolean;
  readonly sampleRate: number;
  readonly totalSamples: number;
  mixWindow: (startSample: number, endSample: number) => Promise<AudioBuffer>;
  dispose: () => void;
}

function createSilentAudioBuffer(
  channels: number,
  numSamples: number,
  sampleRate: number,
): AudioBuffer {
  const OfflineCtor =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  const ctx = new OfflineCtor(channels, Math.max(1, numSamples), sampleRate);
  return ctx.createBuffer(channels, Math.max(1, numSamples), sampleRate);
}

function evalEnvelopeGain(
  t: number,
  tStart: number,
  tEnd: number,
  baseVol: number,
  fadeIn: number,
  fadeOut: number,
): number {
  let mult = 1;
  if (fadeIn > 0.02 && t < tStart + fadeIn) {
    mult = Math.min(mult, clamp((t - tStart) / fadeIn, 0, 1));
  }
  if (fadeOut > 0.02 && t > tEnd - fadeOut) {
    mult = Math.min(mult, clamp((tEnd - t) / fadeOut, 0, 1));
  }
  return baseVol * mult;
}

export function createStreamingAudioMixer(options: {
  totalDuration: number;
  placements: ClipPlacement[];
  overlays: OverlayItem[];
  audioClips: AudioClip[];
  sources: Record<string, MediaSource>;
  originalAudioVolume: number;
  originalAudioMuted: boolean;
  sampleRate?: number;
  channels?: 1 | 2;
  sliceExtractor?: AudioSliceExtractor;
}): StreamingAudioMixer {
  const {
    totalDuration,
    placements,
    overlays,
    audioClips,
    sources,
    originalAudioVolume,
    originalAudioMuted,
    sampleRate = 48000,
    channels = 2,
    sliceExtractor,
  } = options;

  const totalSamples = Math.max(1, Math.ceil(Math.max(0, totalDuration) * sampleRate));

  const mainAudible =
    !originalAudioMuted &&
    originalAudioVolume > 0 &&
    placements.some(
      (p) =>
        p.source.kind === 'video' &&
        !p.clip.muted &&
        p.clip.volume > 0 &&
        !p.clip.reversed,
    );

  const overlayAudible = overlays.some(
    (ov) =>
      ov.kind === 'media' &&
      ov.sourceId &&
      sources[ov.sourceId]?.kind === 'video',
  );

  const trackAudible = audioClips.some(
    (ac) => !ac.muted && ac.volume > 0 && Boolean(sources[ac.sourceId]),
  );

  const hasAudio = totalDuration > 0 && (mainAudible || overlayAudible || trackAudible);

  // Bounded LRU cache (max 2 full decoded buffers for short/medium sources <= 55MB & <= 240s)
  const FULL_DECODE_MAX_BYTES = 55 * 1024 * 1024;
  const FULL_DECODE_MAX_DUR = 240;
  const lruCache = new Map<string, AudioBuffer | null>();

  const putLru = (key: string, buf: AudioBuffer | null) => {
    if (lruCache.has(key)) lruCache.delete(key);
    lruCache.set(key, buf);
    while (lruCache.size > 2) {
      const oldestKey = lruCache.keys().next().value;
      if (oldestKey === undefined) break;
      lruCache.delete(oldestKey);
    }
  };

  const decodeFullSource = async (
    src: MediaSource,
    ctx: OfflineAudioContext,
  ): Promise<AudioBuffer | null> => {
    if (lruCache.has(src.id)) {
      const val = lruCache.get(src.id) || null;
      putLru(src.id, val);
      return val;
    }
    if (src.kind === 'image') {
      putLru(src.id, null);
      return null;
    }
    try {
      const arr = await src.file.arrayBuffer();
      const buf = await ctx.decodeAudioData(arr);
      putLru(src.id, buf);
      return buf;
    } catch {
      putLru(src.id, null);
      return null;
    }
  };

  const getAudioSliceForClip = async (
    src: MediaSource,
    srcStart: number,
    srcDur: number,
    ctx: OfflineAudioContext,
  ): Promise<{ buffer: AudioBuffer; bufferOffset: number } | null> => {
    const isLargeOrLong =
      src.duration > FULL_DECODE_MAX_DUR || src.file.size > FULL_DECODE_MAX_BYTES;

    if (isLargeOrLong && sliceExtractor) {
      const padBefore = Math.min(0.05, Math.max(0, srcStart));
      const extractStart = Math.max(0, srcStart - padBefore);
      const extractDur = Math.max(0.2, srcDur + padBefore + 0.15);
      try {
        const sliceBuf = await sliceExtractor(src, extractStart, extractDur, sampleRate);
        if (sliceBuf) {
          return {
            buffer: sliceBuf,
            bufferOffset: Math.max(0, srcStart - extractStart),
          };
        }
      } catch {
        // Fallback to full decode if file fits
      }
    }

    if (src.file.size > 220 * 1024 * 1024 && isLargeOrLong) {
      // Too large to decode whole file safely into RAM without sliceExtractor
      return null;
    }

    const fullBuf = await decodeFullSource(src, ctx);
    if (!fullBuf) return null;
    return {
      buffer: fullBuf,
      bufferOffset: clamp(srcStart, 0, Math.max(0, fullBuf.duration - 0.01)),
    };
  };

  const scheduleGainEnvelope = (
    gain: GainNode,
    winStart: number,
    overlapStart: number,
    overlapEnd: number,
    tStart: number,
    tEnd: number,
    baseVol: number,
    fadeIn: number,
    fadeOut: number,
  ) => {
    const gStart = evalEnvelopeGain(overlapStart, tStart, tEnd, baseVol, fadeIn, fadeOut);
    const gEnd = evalEnvelopeGain(overlapEnd, tStart, tEnd, baseVol, fadeIn, fadeOut);
    const local0 = Math.max(0, overlapStart - winStart);
    const localEnd = Math.max(local0 + 0.001, overlapEnd - winStart);

    gain.gain.setValueAtTime(gStart, local0);

    const points: number[] = [];
    if (fadeIn > 0.02) {
      const pIn = tStart + fadeIn;
      if (pIn > overlapStart && pIn < overlapEnd) points.push(pIn);
    }
    if (fadeOut > 0.02) {
      const pOut = tEnd - fadeOut;
      if (pOut > overlapStart && pOut < overlapEnd) points.push(pOut);
    }
    points.sort((a, b) => a - b);

    for (const pt of points) {
      const val = evalEnvelopeGain(pt, tStart, tEnd, baseVol, fadeIn, fadeOut);
      gain.gain.linearRampToValueAtTime(val, Math.max(local0, pt - winStart));
    }
    gain.gain.linearRampToValueAtTime(gEnd, localEnd);
  };

  return {
    hasAudio,
    sampleRate,
    totalSamples,
    async mixWindow(startSample: number, endSample: number): Promise<AudioBuffer> {
      const clampedEnd = Math.min(totalSamples, endSample);
      const winSamples = Math.max(1, clampedEnd - startSample);
      if (!hasAudio) {
        return createSilentAudioBuffer(channels, winSamples, sampleRate);
      }

      const winStart = startSample / sampleRate;
      const winEnd = clampedEnd / sampleRate;
      const OfflineCtor =
        window.OfflineAudioContext ||
        (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
          .webkitOfflineAudioContext;
      const offline = new OfflineCtor(channels, winSamples, sampleRate);

      let scheduledAny = false;

      // 1. Main video track audio
      if (!originalAudioMuted && originalAudioVolume > 0) {
        for (const p of placements) {
          if (
            p.source.kind !== 'video' ||
            p.clip.muted ||
            p.clip.volume <= 0 ||
            p.clip.reversed
          ) {
            continue;
          }
          const spd = clamp(p.clip.speed || 1, 0.1, 10);
          const rawSrcDur = Math.max(0.05, p.clip.trimEnd - p.clip.trimStart);
          const timelineDur = rawSrcDur / spd;
          const tStart = p.timelineStart;
          const tEnd = tStart + timelineDur;
          if (tEnd <= winStart || tStart >= winEnd) continue;

          const overlapStart = Math.max(winStart, tStart);
          const overlapEnd = Math.min(winEnd, tEnd);
          const overlapTimelineDur = overlapEnd - overlapStart;
          if (overlapTimelineDur <= 0.002) continue;

          const srcStart = p.clip.trimStart + (overlapStart - tStart) * spd;
          const srcDur = overlapTimelineDur * spd;
          const slice = await getAudioSliceForClip(p.source, srcStart, srcDur, offline);
          if (!slice) continue;

          const availSrcDur = Math.max(
            0.01,
            Math.min(srcDur, slice.buffer.duration - slice.bufferOffset),
          );
          const node = offline.createBufferSource();
          node.buffer = slice.buffer;
          node.playbackRate.value = spd;

          const gain = offline.createGain();
          const baseVol = clamp(p.clip.volume * originalAudioVolume, 0, 2);
          const fadeIn = clamp(p.clip.fadeIn || 0, 0, timelineDur * 0.45);
          const fadeOut = clamp(p.clip.fadeOut || 0, 0, timelineDur * 0.45);
          scheduleGainEnvelope(
            gain,
            winStart,
            overlapStart,
            overlapEnd,
            tStart,
            tEnd,
            baseVol,
            fadeIn,
            fadeOut,
          );

          node.connect(gain);
          gain.connect(offline.destination);
          node.start(
            Math.max(0, overlapStart - winStart),
            slice.bufferOffset,
            availSrcDur,
          );
          scheduledAny = true;
        }
      }

      // 2. Video overlay audio
      for (const ov of overlays) {
        if (ov.kind !== 'media' || !ov.sourceId) continue;
        const src = sources[ov.sourceId];
        if (!src || src.kind !== 'video') continue;
        const ovOffset = Math.max(0, ov.trimStart || 0);
        const tStart = Math.max(0, ov.startTime);
        const tEnd = Math.min(ov.endTime, tStart + Math.max(0, src.duration - ovOffset));
        if (tEnd <= winStart || tStart >= winEnd) continue;

        const overlapStart = Math.max(winStart, tStart);
        const overlapEnd = Math.min(winEnd, tEnd);
        const overlapDur = overlapEnd - overlapStart;
        if (overlapDur <= 0.002) continue;

        const srcStart = ovOffset + (overlapStart - tStart);
        const slice = await getAudioSliceForClip(src, srcStart, overlapDur, offline);
        if (!slice) continue;

        const availDur = Math.max(
          0.01,
          Math.min(overlapDur, slice.buffer.duration - slice.bufferOffset),
        );
        const node = offline.createBufferSource();
        node.buffer = slice.buffer;
        const gain = offline.createGain();
        gain.gain.value = 0.8;
        node.connect(gain);
        gain.connect(offline.destination);
        node.start(Math.max(0, overlapStart - winStart), slice.bufferOffset, availDur);
        scheduledAny = true;
      }

      // 3. Dedicated audio tracks (music & voice-over)
      for (const ac of audioClips) {
        if (ac.muted || ac.volume <= 0) continue;
        const src = sources[ac.sourceId];
        if (!src) continue;
        const dur = Math.max(
          0.05,
          Math.min(ac.trimEnd - ac.trimStart, src.duration - ac.trimStart),
        );
        const tStart = Math.max(0, ac.startTime);
        const tEnd = tStart + dur;
        if (tEnd <= winStart || tStart >= winEnd) continue;

        const overlapStart = Math.max(winStart, tStart);
        const overlapEnd = Math.min(winEnd, tEnd);
        const overlapDur = overlapEnd - overlapStart;
        if (overlapDur <= 0.002) continue;

        const srcStart = Math.max(0, ac.trimStart) + (overlapStart - tStart);
        const slice = await getAudioSliceForClip(src, srcStart, overlapDur, offline);
        if (!slice) continue;

        const availDur = Math.max(
          0.01,
          Math.min(overlapDur, slice.buffer.duration - slice.bufferOffset),
        );
        const node = offline.createBufferSource();
        node.buffer = slice.buffer;
        if (typeof ac.pitch === 'number' && ac.pitch !== 0) {
          node.detune.value = clamp(ac.pitch, -12, 12) * 100;
        }
        const gain = offline.createGain();
        const baseVol = clamp(ac.volume, 0, 2);
        const fadeIn = clamp(ac.fadeIn || 0, 0, dur * 0.45);
        const fadeOut = clamp(ac.fadeOut || 0, 0, dur * 0.45);
        scheduleGainEnvelope(
          gain,
          winStart,
          overlapStart,
          overlapEnd,
          tStart,
          tEnd,
          baseVol,
          fadeIn,
          fadeOut,
        );

        node.connect(gain);
        gain.connect(offline.destination);
        node.start(Math.max(0, overlapStart - winStart), slice.bufferOffset, availDur);
        scheduledAny = true;
      }

      if (!scheduledAny) {
        return offline.createBuffer(channels, winSamples, sampleRate);
      }
      return offline.startRendering();
    },
    dispose() {
      lruCache.clear();
    },
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function audioBufferToBase64Wav(buffer: AudioBuffer): string {
  return bytesToBase64(new Uint8Array(encodeWavFromAudioBuffer(buffer)));
}

function detectSpeechSegmentsFromPcm(
  samples: Float32Array,
  sampleRate: number,
  totalDuration: number,
): Array<{ start: number; end: number }> {
  const winSize = Math.max(1, Math.floor(sampleRate * 0.03)); // 30ms windows
  const numWins = Math.floor(samples.length / winSize);
  if (numWins <= 0) return [];

  const rmsList = new Float32Array(numWins);
  let maxRms = 0;
  for (let w = 0; w < numWins; w++) {
    const startIdx = w * winSize;
    let sumSq = 0;
    for (let j = 0; j < winSize; j++) {
      const s = samples[startIdx + j];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / winSize);
    rmsList[w] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  if (maxRms < 0.002) return [];

  const threshold = Math.max(0.008, maxRms * 0.08);
  const rawSegments: Array<{ start: number; end: number }> = [];
  let segStartW: number | null = null;

  for (let w = 0; w < numWins; w++) {
    if (rmsList[w] >= threshold) {
      if (segStartW === null) segStartW = w;
    } else if (segStartW !== null) {
      rawSegments.push({
        start: (segStartW * winSize) / sampleRate,
        end: (w * winSize) / sampleRate,
      });
      segStartW = null;
    }
  }
  if (segStartW !== null) {
    rawSegments.push({
      start: (segStartW * winSize) / sampleRate,
      end: totalDuration,
    });
  }

  // Merge tiny pauses (< 0.22s)
  const merged: Array<{ start: number; end: number }> = [];
  for (const seg of rawSegments) {
    const prev = merged[merged.length - 1];
    if (prev && seg.start - prev.end < 0.22) {
      prev.end = seg.end;
    } else {
      merged.push({ ...seg });
    }
  }

  // Filter blips & subdivide long continuous speech (> 2.4s) at quietest dip
  const finalSegs: Array<{ start: number; end: number }> = [];
  for (const seg of merged) {
    if (seg.end - seg.start < 0.18) continue;
    let curStart = seg.start;
    while (seg.end - curStart > 2.4) {
      const minW = Math.floor(((curStart + 1.1) * sampleRate) / winSize);
      const maxW = Math.min(
        numWins - 1,
        Math.floor(((curStart + 2.3) * sampleRate) / winSize),
      );
      let bestW = minW;
      let bestRms = Infinity;
      for (let w = minW; w <= maxW; w++) {
        if (rmsList[w] < bestRms) {
          bestRms = rmsList[w];
          bestW = w;
        }
      }
      const splitT = Number(((bestW * winSize) / sampleRate).toFixed(2));
      if (splitT <= curStart + 0.4) break;
      finalSegs.push({
        start: Number(Math.max(0, curStart - 0.04).toFixed(2)),
        end: splitT,
      });
      curStart = splitT;
    }
    finalSegs.push({
      start: Number(Math.max(0, curStart - 0.04).toFixed(2)),
      end: Number(Math.min(totalDuration, seg.end + 0.06).toFixed(2)),
    });
  }

  return finalSegs;
}

export async function blobToAudioForAi(
  blob: Blob,
): Promise<{
  base64: string;
  mimeType: string;
  durationSec: number;
  speechSegments: Array<{ start: number; end: number }>;
}> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const arr = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr);
    const targetRate = 16000;
    const offline = new OfflineAudioContext(
      1,
      Math.max(1, Math.ceil(decoded.duration * targetRate)),
      targetRate,
    );
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    const speechSegments = detectSpeechSegmentsFromPcm(
      rendered.getChannelData(0),
      targetRate,
      rendered.duration,
    );
    return {
      base64: audioBufferToBase64Wav(rendered),
      mimeType: 'audio/wav',
      durationSec: decoded.duration,
      speechSegments,
    };
  } finally {
    ctx.close().catch(() => {});
  }
}

export async function extractTimelineAudioForAi(options: {
  totalDuration: number;
  placements: ClipPlacement[];
  overlays: OverlayItem[];
  audioClips: AudioClip[];
  sources: Record<string, MediaSource>;
  originalAudioVolume: number;
  originalAudioMuted: boolean;
}): Promise<{
  base64: string;
  mimeType: string;
  durationSec: number;
  speechSegments: Array<{ start: number; end: number }>;
} | null> {
  const sampleRate =
    options.totalDuration > 240 ? 8000 : options.totalDuration > 120 ? 12000 : 16000;

  const mono = await mixTimelineAudioToBuffer({
    ...options,
    sampleRate,
    channels: 1,
    ignoreMute: true,
  });

  if (mono) {
    const ch = mono.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < ch.length; i += 48) {
      const v = Math.abs(ch[i]);
      if (v > peak) peak = v;
    }
    if (peak < 0.002) return null;

    const speechSegments = detectSpeechSegmentsFromPcm(
      ch,
      sampleRate,
      mono.duration,
    );

    return {
      base64: audioBufferToBase64Wav(mono),
      mimeType: 'audio/wav',
      durationSec: mono.duration,
      speechSegments,
    };
  }

  // Fallback for video containers whose audio track decodeAudioData cannot decode in-browser
  const firstVideo = options.placements.find((p) => p.source.kind === 'video');
  if (firstVideo && firstVideo.source.file.size <= 14 * 1024 * 1024) {
    const bytes = new Uint8Array(await firstVideo.source.file.arrayBuffer());
    return {
      base64: bytesToBase64(bytes),
      mimeType: firstVideo.source.file.type || 'video/mp4',
      durationSec: options.totalDuration || firstVideo.source.duration,
      speechSegments: [],
    };
  }

  return null;
}

export async function mixTimelineAudioToWav(options: {
  totalDuration: number;
  placements: ClipPlacement[];
  overlays: OverlayItem[];
  audioClips: AudioClip[];
  sources: Record<string, MediaSource>;
  originalAudioVolume: number;
  originalAudioMuted: boolean;
}): Promise<Uint8Array | null> {
  const rendered = await mixTimelineAudioToBuffer({
    ...options,
    sampleRate: 44100,
    channels: 2,
  });
  if (!rendered) return null;
  return new Uint8Array(encodeWavFromAudioBuffer(rendered));
}
