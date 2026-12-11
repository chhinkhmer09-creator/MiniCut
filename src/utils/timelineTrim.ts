import { clamp } from './time';

export const MIN_CLIP_DURATION = 0.2;
export const MAX_IMAGE_CLIP_DURATION = 600; // 10 minutes max for main-track image clips

export interface MainClipTrimResult {
  trimStart: number;
  trimEnd: number;
  timelineDuration: number;
}

export function computeMainClipTrimUpdate(params: {
  edge: 'left' | 'right';
  deltaPx: number;
  pxPerSec: number;
  origStart: number;
  origEnd: number;
  speed: number;
  maxDur: number;
  isImage: boolean;
}): MainClipTrimResult {
  const safePx = Math.max(1, params.pxPerSec);
  const safeSpeed = Math.max(0.1, params.speed || 1);
  const minSourceSpan = MIN_CLIP_DURATION * safeSpeed;
  const dt = (params.deltaPx / safePx) * safeSpeed;

  if (params.edge === 'left') {
    const candidateStart = params.origStart + dt;
    if (params.isImage && candidateStart < 0) {
      // Images have no fixed start boundary: dragging left edge outward extends duration cleanly
      const maxEnd = Math.max(MAX_IMAGE_CLIP_DURATION, params.origEnd);
      const nextEnd = clamp(
        params.origEnd - candidateStart,
        minSourceSpan,
        maxEnd,
      );
      return {
        trimStart: 0,
        trimEnd: nextEnd,
        timelineDuration: nextEnd / safeSpeed,
      };
    }

    const nextStart = clamp(
      candidateStart,
      0,
      Math.max(0, params.origEnd - minSourceSpan),
    );
    return {
      trimStart: nextStart,
      trimEnd: params.origEnd,
      timelineDuration: Math.max(
        MIN_CLIP_DURATION,
        (params.origEnd - nextStart) / safeSpeed,
      ),
    };
  }

  const effectiveMax = params.isImage
    ? Math.max(MAX_IMAGE_CLIP_DURATION, params.origEnd)
    : Math.max(params.origEnd, params.maxDur);
  const nextEnd = clamp(
    params.origEnd + dt,
    params.origStart + minSourceSpan,
    effectiveMax,
  );
  return {
    trimStart: params.origStart,
    trimEnd: nextEnd,
    timelineDuration: Math.max(
      MIN_CLIP_DURATION,
      (nextEnd - params.origStart) / safeSpeed,
    ),
  };
}

export interface SpanDragResult {
  startTime: number;
  endTime: number;
  durationSec: number;
}

export function computeSpanDragUpdate(params: {
  mode: 'move' | 'left' | 'right';
  deltaPx: number;
  pxPerSec: number;
  origStart: number;
  origEnd: number;
  minDuration?: number;
}): SpanDragResult {
  const safePx = Math.max(1, params.pxPerSec);
  const minDur = Math.max(0.1, params.minDuration ?? MIN_CLIP_DURATION);
  const dt = params.deltaPx / safePx;

  if (params.mode === 'move') {
    const dur = Math.max(minDur, params.origEnd - params.origStart);
    const startTime = Math.max(0, params.origStart + dt);
    return {
      startTime,
      endTime: startTime + dur,
      durationSec: dur,
    };
  }

  if (params.mode === 'left') {
    const startTime = clamp(
      params.origStart + dt,
      0,
      Math.max(0, params.origEnd - minDur),
    );
    return {
      startTime,
      endTime: params.origEnd,
      durationSec: Math.max(minDur, params.origEnd - startTime),
    };
  }

  const endTime = Math.max(params.origStart + minDur, params.origEnd + dt);
  return {
    startTime: params.origStart,
    endTime,
    durationSec: Math.max(minDur, endTime - params.origStart),
  };
}

export interface AudioTrimResult {
  startTime: number;
  trimStart: number;
  trimEnd: number;
  durationSec: number;
}

export function computeAudioTrimUpdate(params: {
  mode: 'move' | 'left' | 'right';
  deltaPx: number;
  pxPerSec: number;
  origStartTime: number;
  origTrimStart: number;
  origTrimEnd: number;
  maxDur: number;
  minDuration?: number;
}): AudioTrimResult {
  const safePx = Math.max(1, params.pxPerSec);
  const minDur = Math.max(0.1, params.minDuration ?? MIN_CLIP_DURATION);
  const dt = params.deltaPx / safePx;

  if (params.mode === 'move') {
    const dur = Math.max(minDur, params.origTrimEnd - params.origTrimStart);
    return {
      startTime: Math.max(0, params.origStartTime + dt),
      trimStart: params.origTrimStart,
      trimEnd: params.origTrimEnd,
      durationSec: dur,
    };
  }

  if (params.mode === 'left') {
    const nextTrimStart = clamp(
      params.origTrimStart + dt,
      0,
      Math.max(0, params.origTrimEnd - minDur),
    );
    const delta = nextTrimStart - params.origTrimStart;
    return {
      startTime: Math.max(0, params.origStartTime + delta),
      trimStart: nextTrimStart,
      trimEnd: params.origTrimEnd,
      durationSec: Math.max(minDur, params.origTrimEnd - nextTrimStart),
    };
  }

  const effectiveMax = Math.max(params.origTrimEnd, params.maxDur);
  const nextTrimEnd = clamp(
    params.origTrimEnd + dt,
    params.origTrimStart + minDur,
    effectiveMax,
  );
  return {
    startTime: params.origStartTime,
    trimStart: params.origTrimStart,
    trimEnd: nextTrimEnd,
    durationSec: Math.max(minDur, nextTrimEnd - params.origTrimStart),
  };
}
