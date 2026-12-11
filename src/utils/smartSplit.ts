import {
  AudioClip,
  ClipPlacement,
  Keyframe,
  MediaSource,
  OverlayItem,
  ProjectSnapshot,
  ShapeItem,
  TextOverlay,
  TimelineClip,
  VideoEffectItem,
} from '../types/editor';
import { buildTimelinePlacements, clamp, evaluateKeyframes } from './time';

export type SelectionKind =
  | 'clip'
  | 'overlay'
  | 'text'
  | 'audio'
  | 'effect'
  | 'shape';

export type SplitTargetKind = SelectionKind;

export interface SmartSplitSelection {
  kind: SelectionKind;
  clipId?: string | null;
  overlayId?: string | null;
  textId?: string | null;
  audioId?: string | null;
  effectId?: string | null;
  shapeId?: string | null;
}

export interface SplitTargetCandidate {
  kind: SplitTargetKind;
  id: string;
  labelKm: string;
  labelEn: string;
  startTime: number;
  endTime: number;
}

export interface SmartSplitResult {
  ok: boolean;
  reason?: 'no-target-at-playhead' | 'too-close-to-edge';
  targetKind?: SplitTargetKind;
  leftId?: string;
  rightId?: string;
  snapshot: ProjectSnapshot;
  nextSelection?: {
    kind: SelectionKind;
    id: string;
  };
}

export const MIN_SPLIT_TIMELINE_MARGIN = 0.08; // seconds from either edge
export const MIN_AUDIO_SPLIT_MARGIN = 0.05;

export function roundSplitTime(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10000) / 10000;
}

function defaultIdFactory(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function clampFadeForDuration(
  fade: number | undefined,
  segmentDuration: number,
): number | undefined {
  if (fade === undefined) return undefined;
  return roundSplitTime(clamp(fade, 0, Math.max(0, segmentDuration)));
}

/**
 * Splits a keyframe track cleanly at `localSplitTime` (relative to clip/overlay/text start),
 * inserting an interpolated boundary keyframe on both sides so motion stays identical across the cut.
 */
export function partitionKeyframesAtSplit(
  keyframes: Keyframe[] | undefined,
  localSplitTime: number,
  defaults: {
    x: number;
    y: number;
    scale: number;
    rotation: number;
    opacity: number;
  },
  idFactory: (prefix: string) => string = defaultIdFactory,
): { leftKeyframes: Keyframe[]; rightKeyframes: Keyframe[] } {
  if (!keyframes || keyframes.length === 0) {
    return { leftKeyframes: [], rightKeyframes: [] };
  }

  const boundary = evaluateKeyframes(keyframes, localSplitTime, defaults);
  const eps = 0.002;
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);

  const leftKeyframes: Keyframe[] = sorted
    .filter((k) => k.time < localSplitTime - eps)
    .map((k) => ({ ...k, time: roundSplitTime(Math.max(0, k.time)) }));

  leftKeyframes.push({
    id: idFactory('kf'),
    time: roundSplitTime(localSplitTime),
    x: roundSplitTime(boundary.x),
    y: roundSplitTime(boundary.y),
    scale: roundSplitTime(boundary.scale),
    rotation: roundSplitTime(boundary.rotation),
    opacity: roundSplitTime(boundary.opacity),
  });

  const rightKeyframes: Keyframe[] = [
    {
      id: idFactory('kf'),
      time: 0,
      x: roundSplitTime(boundary.x),
      y: roundSplitTime(boundary.y),
      scale: roundSplitTime(boundary.scale),
      rotation: roundSplitTime(boundary.rotation),
      opacity: roundSplitTime(boundary.opacity),
    },
    ...sorted
      .filter((k) => k.time > localSplitTime + eps)
      .map((k) => ({
        ...k,
        id: idFactory('kf'),
        time: roundSplitTime(Math.max(0, k.time - localSplitTime)),
      })),
  ];

  return { leftKeyframes, rightKeyframes };
}

function getMainClipAtTime(
  placements: ClipPlacement[],
  clipId: string | null | undefined,
  t: number,
): ClipPlacement | null {
  if (!clipId) return null;
  const p = placements.find((item) => item.clip.id === clipId);
  if (!p) return null;
  if (
    t > p.timelineStart + MIN_SPLIT_TIMELINE_MARGIN &&
    t < p.timelineEnd - MIN_SPLIT_TIMELINE_MARGIN
  ) {
    return p;
  }
  return null;
}

function isSpanSplittable(
  startTime: number,
  endTime: number,
  t: number,
  margin = MIN_SPLIT_TIMELINE_MARGIN,
): boolean {
  return endTime - startTime >= margin * 2 && t > startTime + margin && t < endTime - margin;
}

/**
 * Resolves which timeline item should be split at `playheadTime`:
 * 1. Currently selected item if playhead is strictly inside its splittable range.
 * 2. Fallback scan under playhead: Main clip -> Audio -> Overlay -> Text -> Effect -> Shape.
 */
export function resolveSmartSplitTarget(params: {
  snapshot: ProjectSnapshot;
  placements: ClipPlacement[];
  playheadTime: number;
  selection: SmartSplitSelection;
  sources?: Record<string, MediaSource>;
}): SplitTargetCandidate | null {
  const { snapshot, placements, playheadTime, selection, sources } = params;

  const isSubtitleText = (tx: TextOverlay) =>
    tx.id.startsWith('sub_') || tx.id.startsWith('srt_') || Boolean(tx.subtitleStyleId);

  const labelForMainClip = (p: ClipPlacement): { km: string; en: string } => {
    const kind = sources?.[p.clip.sourceId]?.kind ?? p.source.kind;
    return kind === 'image'
      ? { km: 'រូបភាព', en: 'Image' }
      : { km: 'វីដេអូ', en: 'Video' };
  };

  // 1. Selection-first resolution
  if (selection.kind === 'clip' && selection.clipId) {
    const p = getMainClipAtTime(placements, selection.clipId, playheadTime);
    if (p) {
      const lbl = labelForMainClip(p);
      return {
        kind: 'clip',
        id: p.clip.id,
        labelKm: lbl.km,
        labelEn: lbl.en,
        startTime: p.timelineStart,
        endTime: p.timelineEnd,
      };
    }
  } else if (selection.kind === 'audio' && selection.audioId) {
    const ac = snapshot.audioClips.find((a) => a.id === selection.audioId);
    if (ac) {
      const endT = ac.startTime + Math.max(0.1, ac.trimEnd - ac.trimStart);
      if (isSpanSplittable(ac.startTime, endT, playheadTime, MIN_AUDIO_SPLIT_MARGIN)) {
        return {
          kind: 'audio',
          id: ac.id,
          labelKm: 'សំឡេង',
          labelEn: 'Audio',
          startTime: ac.startTime,
          endTime: endT,
        };
      }
    }
  } else if (selection.kind === 'overlay' && selection.overlayId) {
    const ov = snapshot.overlays.find((o) => o.id === selection.overlayId);
    if (ov && isSpanSplittable(ov.startTime, ov.endTime, playheadTime)) {
      return {
        kind: 'overlay',
        id: ov.id,
        labelKm: ov.kind === 'sticker' ? 'ស្ទីកគ័រ' : 'ត្រួតគ្នា',
        labelEn: ov.kind === 'sticker' ? 'Sticker' : 'Overlay',
        startTime: ov.startTime,
        endTime: ov.endTime,
      };
    }
  } else if (selection.kind === 'text' && selection.textId) {
    const tx = snapshot.texts.find((item) => item.id === selection.textId);
    if (tx && isSpanSplittable(tx.startTime, tx.endTime, playheadTime)) {
      const sub = isSubtitleText(tx);
      return {
        kind: 'text',
        id: tx.id,
        labelKm: sub ? 'សាប់ថៃថល' : 'អក្សរ',
        labelEn: sub ? 'Subtitle' : 'Text',
        startTime: tx.startTime,
        endTime: tx.endTime,
      };
    }
  } else if (selection.kind === 'effect' && selection.effectId) {
    const ef = (snapshot.videoEffects || []).find((e) => e.id === selection.effectId);
    if (ef && isSpanSplittable(ef.startTime, ef.endTime, playheadTime)) {
      return {
        kind: 'effect',
        id: ef.id,
        labelKm: 'បែបផែន',
        labelEn: 'Effect',
        startTime: ef.startTime,
        endTime: ef.endTime,
      };
    }
  } else if (selection.kind === 'shape' && selection.shapeId) {
    const sh = (snapshot.shapes || []).find((s) => s.id === selection.shapeId);
    if (sh && isSpanSplittable(sh.startTime, sh.endTime, playheadTime)) {
      return {
        kind: 'shape',
        id: sh.id,
        labelKm: 'រូបរាង',
        labelEn: 'Shape',
        startTime: sh.startTime,
        endTime: sh.endTime,
      };
    }
  }

  // 2. Fallback scan under playhead
  const mainHit = placements.find(
    (p) =>
      playheadTime > p.timelineStart + MIN_SPLIT_TIMELINE_MARGIN &&
      playheadTime < p.timelineEnd - MIN_SPLIT_TIMELINE_MARGIN,
  );
  if (mainHit) {
    const lbl = labelForMainClip(mainHit);
    return {
      kind: 'clip',
      id: mainHit.clip.id,
      labelKm: lbl.km,
      labelEn: lbl.en,
      startTime: mainHit.timelineStart,
      endTime: mainHit.timelineEnd,
    };
  }

  for (const ac of snapshot.audioClips) {
    const endT = ac.startTime + Math.max(0.1, ac.trimEnd - ac.trimStart);
    if (isSpanSplittable(ac.startTime, endT, playheadTime, MIN_AUDIO_SPLIT_MARGIN)) {
      return {
        kind: 'audio',
        id: ac.id,
        labelKm: 'សំឡេង',
        labelEn: 'Audio',
        startTime: ac.startTime,
        endTime: endT,
      };
    }
  }

  for (const ov of snapshot.overlays) {
    if (isSpanSplittable(ov.startTime, ov.endTime, playheadTime)) {
      return {
        kind: 'overlay',
        id: ov.id,
        labelKm: ov.kind === 'sticker' ? 'ស្ទីកគ័រ' : 'ត្រួតគ្នា',
        labelEn: ov.kind === 'sticker' ? 'Sticker' : 'Overlay',
        startTime: ov.startTime,
        endTime: ov.endTime,
      };
    }
  }

  for (const tx of snapshot.texts) {
    if (isSpanSplittable(tx.startTime, tx.endTime, playheadTime)) {
      const sub = isSubtitleText(tx);
      return {
        kind: 'text',
        id: tx.id,
        labelKm: sub ? 'សាប់ថៃថល' : 'អក្សរ',
        labelEn: sub ? 'Subtitle' : 'Text',
        startTime: tx.startTime,
        endTime: tx.endTime,
      };
    }
  }

  for (const ef of snapshot.videoEffects || []) {
    if (isSpanSplittable(ef.startTime, ef.endTime, playheadTime)) {
      return {
        kind: 'effect',
        id: ef.id,
        labelKm: 'បែបផែន',
        labelEn: 'Effect',
        startTime: ef.startTime,
        endTime: ef.endTime,
      };
    }
  }

  for (const sh of snapshot.shapes || []) {
    if (isSpanSplittable(sh.startTime, sh.endTime, playheadTime)) {
      return {
        kind: 'shape',
        id: sh.id,
        labelKm: 'រូបរាង',
        labelEn: 'Shape',
        startTime: sh.startTime,
        endTime: sh.endTime,
      };
    }
  }

  return null;
}

export function splitMainTimelineClip(
  clip: TimelineClip,
  placement: ClipPlacement,
  playheadTime: number,
  idFactory: (prefix: string) => string = defaultIdFactory,
): { left: TimelineClip; right: TimelineClip } | null {
  const speed = Math.max(0.1, clip.speed || 1);
  const localTimelineOffset = clamp(
    playheadTime - placement.timelineStart,
    MIN_SPLIT_TIMELINE_MARGIN,
    Math.max(MIN_SPLIT_TIMELINE_MARGIN, placement.timelineDuration - MIN_SPLIT_TIMELINE_MARGIN),
  );
  const minSourceSpan = Math.min(0.05 * speed, Math.max(0.01, (clip.trimEnd - clip.trimStart) * 0.2));
  if (clip.trimEnd - clip.trimStart < minSourceSpan * 2) return null;

  const rightTimelineDur = Math.max(0.05, placement.timelineDuration - localTimelineOffset);
  const { leftKeyframes, rightKeyframes } = partitionKeyframesAtSplit(
    clip.keyframes,
    localTimelineOffset,
    {
      x: clip.x ?? 0.5,
      y: clip.y ?? 0.5,
      scale: clip.scale ?? 1,
      rotation: clip.rotation ?? 0,
      opacity: 1,
    },
    idFactory,
  );

  let leftTrimStart: number;
  let leftTrimEnd: number;
  let rightTrimStart: number;
  let rightTrimEnd: number;

  if (clip.reversed) {
    // Reversed playback runs from trimEnd down to trimStart
    const splitPoint = roundSplitTime(
      clamp(
        clip.trimEnd - localTimelineOffset * speed,
        clip.trimStart + minSourceSpan,
        clip.trimEnd - minSourceSpan,
      ),
    );
    leftTrimStart = splitPoint;
    leftTrimEnd = clip.trimEnd;
    rightTrimStart = clip.trimStart;
    rightTrimEnd = splitPoint;
  } else {
    const splitPoint = roundSplitTime(
      clamp(
        clip.trimStart + localTimelineOffset * speed,
        clip.trimStart + minSourceSpan,
        clip.trimEnd - minSourceSpan,
      ),
    );
    leftTrimStart = clip.trimStart;
    leftTrimEnd = splitPoint;
    rightTrimStart = splitPoint;
    rightTrimEnd = clip.trimEnd;
  }

  const left: TimelineClip = {
    ...clip,
    trimStart: leftTrimStart,
    trimEnd: leftTrimEnd,
    fadeIn: clampFadeForDuration(clip.fadeIn, localTimelineOffset),
    fadeOut: 0,
    filters: { ...clip.filters },
    keyframes: leftKeyframes,
  };

  const right: TimelineClip = {
    ...clip,
    id: idFactory('clip'),
    trimStart: rightTrimStart,
    trimEnd: rightTrimEnd,
    fadeIn: 0,
    fadeOut: clampFadeForDuration(clip.fadeOut, rightTimelineDur),
    transitionIn: 'none',
    filters: { ...clip.filters },
    keyframes: rightKeyframes,
  };

  return { left, right };
}

export function splitAudioTrackClip(
  ac: AudioClip,
  playheadTime: number,
  idFactory: (prefix: string) => string = defaultIdFactory,
): { left: AudioClip; right: AudioClip } | null {
  const dur = Math.max(0.1, ac.trimEnd - ac.trimStart);
  const startT = ac.startTime;
  const endT = startT + dur;
  if (!isSpanSplittable(startT, endT, playheadTime, MIN_AUDIO_SPLIT_MARGIN)) {
    return null;
  }
  const offset = playheadTime - startT;
  const splitTrim = roundSplitTime(
    clamp(ac.trimStart + offset, ac.trimStart + 0.04, ac.trimEnd - 0.04),
  );
  const rightDur = Math.max(0.04, endT - playheadTime);

  const left: AudioClip = {
    ...ac,
    trimEnd: splitTrim,
    fadeIn: clampFadeForDuration(ac.fadeIn, offset),
    fadeOut: 0,
  };
  const right: AudioClip = {
    ...ac,
    id: idFactory('aud'),
    startTime: roundSplitTime(playheadTime),
    trimStart: splitTrim,
    trimEnd: ac.trimEnd,
    fadeIn: 0,
    fadeOut: clampFadeForDuration(ac.fadeOut, rightDur),
  };
  return { left, right };
}

export function splitOverlayTrackItem(
  ov: OverlayItem,
  playheadTime: number,
  idFactory: (prefix: string) => string = defaultIdFactory,
): { left: OverlayItem; right: OverlayItem } | null {
  if (!isSpanSplittable(ov.startTime, ov.endTime, playheadTime)) return null;
  const cutT = roundSplitTime(playheadTime);
  const localSplit = roundSplitTime(cutT - ov.startTime);

  const { leftKeyframes, rightKeyframes } = partitionKeyframesAtSplit(
    ov.keyframes,
    localSplit,
    {
      x: ov.x,
      y: ov.y,
      scale: ov.scale,
      rotation: ov.rotation,
      opacity: ov.opacity,
    },
    idFactory,
  );

  // Clear one-shot intro animations on the right half so there is no jump at the split seam
  const introAnims = new Set(['flyIn', 'zoomOut', 'fadeInOut']);
  const rightAnim =
    ov.animation && introAnims.has(ov.animation) ? 'none' : ov.animation;

  const left: OverlayItem = {
    ...ov,
    endTime: cutT,
    chromaKey: { ...ov.chromaKey },
    keyframes: leftKeyframes,
  };

  const right: OverlayItem = {
    ...ov,
    id: idFactory('ov'),
    startTime: cutT,
    endTime: ov.endTime,
    trimStart: roundSplitTime((ov.trimStart || 0) + localSplit),
    animation: rightAnim,
    chromaKey: { ...ov.chromaKey },
    keyframes: rightKeyframes,
  };

  return { left, right };
}

export function splitTextTrackItem(
  tx: TextOverlay,
  playheadTime: number,
  idFactory: (prefix: string) => string = defaultIdFactory,
): { left: TextOverlay; right: TextOverlay } | null {
  if (!isSpanSplittable(tx.startTime, tx.endTime, playheadTime)) return null;
  const cutT = roundSplitTime(playheadTime);
  const localSplit = roundSplitTime(cutT - tx.startTime);

  const { leftKeyframes, rightKeyframes } = partitionKeyframesAtSplit(
    tx.keyframes || [],
    localSplit,
    {
      x: tx.x,
      y: tx.y,
      scale: tx.scale,
      rotation: tx.rotation,
      opacity: tx.opacity ?? 1,
    },
    idFactory,
  );

  const isSub =
    tx.id.startsWith('sub_') || tx.id.startsWith('srt_') || Boolean(tx.subtitleStyleId);
  const rightPrefix = isSub ? 'sub' : 'txt';

  const left: TextOverlay = {
    ...tx,
    endTime: cutT,
    keyframes: leftKeyframes,
  };
  const right: TextOverlay = {
    ...tx,
    id: idFactory(rightPrefix),
    startTime: cutT,
    endTime: tx.endTime,
    keyframes: rightKeyframes,
  };
  return { left, right };
}

export function splitVideoEffectItem(
  ef: VideoEffectItem,
  playheadTime: number,
  idFactory: (prefix: string) => string = defaultIdFactory,
): { left: VideoEffectItem; right: VideoEffectItem } | null {
  if (!isSpanSplittable(ef.startTime, ef.endTime, playheadTime)) return null;
  const cutT = roundSplitTime(playheadTime);
  return {
    left: { ...ef, endTime: cutT },
    right: { ...ef, id: idFactory('fx'), startTime: cutT, endTime: ef.endTime },
  };
}

export function splitShapeTrackItem(
  sh: ShapeItem,
  playheadTime: number,
  idFactory: (prefix: string) => string = defaultIdFactory,
): { left: ShapeItem; right: ShapeItem } | null {
  if (!isSpanSplittable(sh.startTime, sh.endTime, playheadTime)) return null;
  const cutT = roundSplitTime(playheadTime);
  return {
    left: { ...sh, endTime: cutT },
    right: { ...sh, id: idFactory('shp'), startTime: cutT, endTime: sh.endTime },
  };
}

/**
 * Executes MiniCut Smart Split cleanly on a ProjectSnapshot, returning the updated
 * snapshot and next selection target (selecting the right segment so repeated cuts flow smoothly).
 */
export function performSmartSplit(params: {
  snapshot: ProjectSnapshot;
  sources: Record<string, MediaSource>;
  placements?: ClipPlacement[];
  playheadTime: number;
  selection: SmartSplitSelection;
  idFactory?: (prefix: string) => string;
}): SmartSplitResult {
  const {
    snapshot,
    sources,
    playheadTime,
    selection,
    idFactory = defaultIdFactory,
  } = params;

  const placements =
    params.placements ?? buildTimelinePlacements(snapshot.clips, sources).placements;

  const target = resolveSmartSplitTarget({
    snapshot,
    placements,
    playheadTime,
    selection,
    sources,
  });

  if (!target) {
    // Distinguish whether playhead is near the edge of an existing item
    const anyNearEdge =
      placements.some((p) => playheadTime >= p.timelineStart && playheadTime <= p.timelineEnd) ||
      snapshot.audioClips.some((ac) => {
        const endT = ac.startTime + Math.max(0.1, ac.trimEnd - ac.trimStart);
        return playheadTime >= ac.startTime && playheadTime <= endT;
      }) ||
      snapshot.overlays.some((ov) => playheadTime >= ov.startTime && playheadTime <= ov.endTime) ||
      snapshot.texts.some((tx) => playheadTime >= tx.startTime && playheadTime <= tx.endTime);

    return {
      ok: false,
      reason: anyNearEdge ? 'too-close-to-edge' : 'no-target-at-playhead',
      snapshot,
    };
  }

  if (target.kind === 'clip') {
    const placement = placements.find((p) => p.clip.id === target.id);
    if (!placement) return { ok: false, reason: 'no-target-at-playhead', snapshot };
    const split = splitMainTimelineClip(placement.clip, placement, playheadTime, idFactory);
    if (!split) return { ok: false, reason: 'too-close-to-edge', snapshot };
    return {
      ok: true,
      targetKind: 'clip',
      leftId: split.left.id,
      rightId: split.right.id,
      nextSelection: { kind: 'clip', id: split.right.id },
      snapshot: {
        ...snapshot,
        clips: snapshot.clips.flatMap((c) =>
          c.id === target.id ? [split.left, split.right] : [c],
        ),
      },
    };
  }

  if (target.kind === 'audio') {
    const ac = snapshot.audioClips.find((a) => a.id === target.id);
    if (!ac) return { ok: false, reason: 'no-target-at-playhead', snapshot };
    const split = splitAudioTrackClip(ac, playheadTime, idFactory);
    if (!split) return { ok: false, reason: 'too-close-to-edge', snapshot };
    return {
      ok: true,
      targetKind: 'audio',
      leftId: split.left.id,
      rightId: split.right.id,
      nextSelection: { kind: 'audio', id: split.right.id },
      snapshot: {
        ...snapshot,
        audioClips: snapshot.audioClips.flatMap((a) =>
          a.id === target.id ? [split.left, split.right] : [a],
        ),
      },
    };
  }

  if (target.kind === 'overlay') {
    const ov = snapshot.overlays.find((o) => o.id === target.id);
    if (!ov) return { ok: false, reason: 'no-target-at-playhead', snapshot };
    const split = splitOverlayTrackItem(ov, playheadTime, idFactory);
    if (!split) return { ok: false, reason: 'too-close-to-edge', snapshot };
    return {
      ok: true,
      targetKind: 'overlay',
      leftId: split.left.id,
      rightId: split.right.id,
      nextSelection: { kind: 'overlay', id: split.right.id },
      snapshot: {
        ...snapshot,
        overlays: snapshot.overlays.flatMap((o) =>
          o.id === target.id ? [split.left, split.right] : [o],
        ),
      },
    };
  }

  if (target.kind === 'text') {
    const tx = snapshot.texts.find((item) => item.id === target.id);
    if (!tx) return { ok: false, reason: 'no-target-at-playhead', snapshot };
    const split = splitTextTrackItem(tx, playheadTime, idFactory);
    if (!split) return { ok: false, reason: 'too-close-to-edge', snapshot };
    return {
      ok: true,
      targetKind: 'text',
      leftId: split.left.id,
      rightId: split.right.id,
      nextSelection: { kind: 'text', id: split.right.id },
      snapshot: {
        ...snapshot,
        texts: snapshot.texts.flatMap((item) =>
          item.id === target.id ? [split.left, split.right] : [item],
        ),
      },
    };
  }

  if (target.kind === 'effect') {
    const ef = (snapshot.videoEffects || []).find((e) => e.id === target.id);
    if (!ef) return { ok: false, reason: 'no-target-at-playhead', snapshot };
    const split = splitVideoEffectItem(ef, playheadTime, idFactory);
    if (!split) return { ok: false, reason: 'too-close-to-edge', snapshot };
    return {
      ok: true,
      targetKind: 'effect',
      leftId: split.left.id,
      rightId: split.right.id,
      nextSelection: { kind: 'effect', id: split.right.id },
      snapshot: {
        ...snapshot,
        videoEffects: (snapshot.videoEffects || []).flatMap((e) =>
          e.id === target.id ? [split.left, split.right] : [e],
        ),
      },
    };
  }

  if (target.kind === 'shape') {
    const sh = (snapshot.shapes || []).find((s) => s.id === target.id);
    if (!sh) return { ok: false, reason: 'no-target-at-playhead', snapshot };
    const split = splitShapeTrackItem(sh, playheadTime, idFactory);
    if (!split) return { ok: false, reason: 'too-close-to-edge', snapshot };
    return {
      ok: true,
      targetKind: 'shape',
      leftId: split.left.id,
      rightId: split.right.id,
      nextSelection: { kind: 'shape', id: split.right.id },
      snapshot: {
        ...snapshot,
        shapes: (snapshot.shapes || []).flatMap((s) =>
          s.id === target.id ? [split.left, split.right] : [s],
        ),
      },
    };
  }

  return { ok: false, reason: 'no-target-at-playhead', snapshot };
}

/**
 * Deletes any selected item cleanly from a ProjectSnapshot and returns the next snapshot + cleared selection.
 */
export function performDeleteSelected(params: {
  snapshot: ProjectSnapshot;
  selection: SmartSplitSelection;
  fallbackClipId?: string | null;
}): {
  deletedKind: SelectionKind | null;
  snapshot: ProjectSnapshot;
} {
  const { snapshot, selection, fallbackClipId } = params;

  if (selection.kind === 'overlay' && selection.overlayId) {
    return {
      deletedKind: 'overlay',
      snapshot: {
        ...snapshot,
        overlays: snapshot.overlays.filter((o) => o.id !== selection.overlayId),
      },
    };
  }
  if (selection.kind === 'text' && selection.textId) {
    return {
      deletedKind: 'text',
      snapshot: {
        ...snapshot,
        texts: snapshot.texts.filter((t) => t.id !== selection.textId),
      },
    };
  }
  if (selection.kind === 'audio' && selection.audioId) {
    return {
      deletedKind: 'audio',
      snapshot: {
        ...snapshot,
        audioClips: snapshot.audioClips.filter((a) => a.id !== selection.audioId),
      },
    };
  }
  if (selection.kind === 'effect' && selection.effectId) {
    return {
      deletedKind: 'effect',
      snapshot: {
        ...snapshot,
        videoEffects: (snapshot.videoEffects || []).filter(
          (e) => e.id !== selection.effectId,
        ),
      },
    };
  }
  if (selection.kind === 'shape' && selection.shapeId) {
    return {
      deletedKind: 'shape',
      snapshot: {
        ...snapshot,
        shapes: (snapshot.shapes || []).filter((s) => s.id !== selection.shapeId),
      },
    };
  }
  const clipToRemove = selection.clipId || fallbackClipId;
  if (clipToRemove && snapshot.clips.some((c) => c.id === clipToRemove)) {
    return {
      deletedKind: 'clip',
      snapshot: {
        ...snapshot,
        clips: snapshot.clips.filter((c) => c.id !== clipToRemove),
      },
    };
  }
  return { deletedKind: null, snapshot };
}
