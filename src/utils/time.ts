import {
  AspectRatioPreset,
  ClipPlacement,
  Keyframe,
  MediaSource,
  TimelineClip,
} from '../types/editor';

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatPreciseTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function getAspectRatioNumber(preset: AspectRatioPreset): number {
  switch (preset) {
    case '9:16':
      return 9 / 16;
    case '16:9':
      return 16 / 9;
    case '1:1':
      return 1;
    case '4:5':
      return 4 / 5;
  }
}

export function buildTimelinePlacements(
  clips: TimelineClip[],
  sources: Record<string, MediaSource>,
): { placements: ClipPlacement[]; totalDuration: number } {
  const placements: ClipPlacement[] = [];
  let cursor = 0;

  for (const clip of clips) {
    const source = sources[clip.sourceId];
    if (!source) continue;
    const rawDur = Math.max(0.1, clip.trimEnd - clip.trimStart);
    const speed = Math.max(0.1, clip.speed || 1);
    const timelineDuration = rawDur / speed;
    placements.push({
      clip,
      source,
      timelineStart: cursor,
      timelineEnd: cursor + timelineDuration,
      timelineDuration,
    });
    cursor += timelineDuration;
  }

  return { placements, totalDuration: cursor };
}

export function findPlacementAtTime(
  placements: ClipPlacement[],
  time: number,
): ClipPlacement | null {
  if (placements.length === 0) return null;
  for (const p of placements) {
    if (time >= p.timelineStart && time < p.timelineEnd) {
      return p;
    }
  }
  return placements[placements.length - 1];
}

export function evaluateKeyframes(
  keyframes: Keyframe[] | undefined,
  localTime: number,
  defaults: {
    x: number;
    y: number;
    scale: number;
    rotation: number;
    opacity: number;
  },
): { x: number; y: number; scale: number; rotation: number; opacity: number } {
  if (!keyframes || keyframes.length === 0) return defaults;

  const sorted = [...keyframes].sort((a, b) => a.time - b.time);

  const interpProp = (
    prop: 'x' | 'y' | 'scale' | 'rotation' | 'opacity',
    fallback: number,
  ): number => {
    const pts = sorted.filter((k) => k[prop] !== undefined);
    if (pts.length === 0) return fallback;
    if (localTime <= pts[0].time) return pts[0][prop]!;
    if (localTime >= pts[pts.length - 1].time) return pts[pts.length - 1][prop]!;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (localTime >= a.time && localTime <= b.time) {
        const span = Math.max(0.0001, b.time - a.time);
        const t = clamp((localTime - a.time) / span, 0, 1);
        return a[prop]! + (b[prop]! - a[prop]!) * t;
      }
    }
    return fallback;
  };

  return {
    x: interpProp('x', defaults.x),
    y: interpProp('y', defaults.y),
    scale: interpProp('scale', defaults.scale),
    rotation: interpProp('rotation', defaults.rotation),
    opacity: interpProp('opacity', defaults.opacity),
  };
}

export interface TimeChannel {
  getTime: () => number;
  setTime: (t: number) => void;
  subscribe: (fn: (t: number) => void) => () => void;
}

export function createTimeChannel(initialTime = 0): TimeChannel {
  let current = initialTime;
  const listeners = new Set<(t: number) => void>();

  return {
    getTime: () => current,
    setTime: (t: number) => {
      current = t;
      listeners.forEach((fn) => fn(t));
    },
    subscribe: (fn: (t: number) => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
