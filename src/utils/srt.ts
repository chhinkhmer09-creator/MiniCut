import { TextOverlay } from '../types/editor';
import { createId } from './video';

export function formatSrtTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const pad3 = (n: number) => String(Math.min(999, Math.max(0, n))).padStart(3, '0');
  return `${pad2(h)}:${pad2(m)}:${pad2(s)},${pad3(ms)}`;
}

export function parseSrtTimestamp(raw: string): number | null {
  const m = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/.exec(raw.trim());
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const s = parseInt(m[3], 10);
  const ms = parseInt(m[4].padEnd(3, '0').slice(0, 3), 10);
  return h * 3600 + min * 60 + s + ms / 1000;
}

export function exportOverlaysToSrt(texts: TextOverlay[]): string {
  const sorted = [...texts]
    .filter((t) => t.text && t.text.trim())
    .sort((a, b) => a.startTime - b.startTime);

  return sorted
    .map((item, idx) => {
      const start = formatSrtTimestamp(item.startTime);
      const end = formatSrtTimestamp(Math.max(item.startTime + 0.25, item.endTime));
      return `${idx + 1}\n${start} --> ${end}\n${item.text.trim()}`;
    })
    .join('\n\n');
}

export function exportOverlaysToTxt(
  texts: TextOverlay[],
  includeTimestamps = false,
): string {
  const sorted = [...texts]
    .filter((t) => t.text && t.text.trim())
    .sort((a, b) => a.startTime - b.startTime);

  return sorted
    .map((item) => {
      const line = item.text.replace(/\s*\n\s*/g, ' ').trim();
      if (!includeTimestamps) return line;
      return `[${formatSrtTimestamp(item.startTime)} --> ${formatSrtTimestamp(
        Math.max(item.startTime + 0.25, item.endTime),
      )}] ${line}`;
    })
    .join('\n');
}

function buildOverlayFromCue(
  text: string,
  startTime: number,
  endTime: number,
  prefix: string,
  style?: Partial<TextOverlay>,
): TextOverlay {
  return {
    id: createId(prefix),
    text,
    x: 0.5,
    y: 0.83,
    scale: 1,
    rotation: 0,
    fontFamily: '"Noto Sans Khmer", sans-serif',
    fontSize: 40,
    fontWeight: 700,
    color: '#FFFFFF',
    strokeColor: '#000000',
    strokeWidth: 2,
    shadowEnabled: true,
    bgEnabled: true,
    bgColor: 'rgba(10,13,17,0.75)',
    align: 'center',
    animation: 'pop',
    ...style,
    startTime: Math.max(0, Number(startTime.toFixed(2))),
    endTime: Math.max(startTime + 0.3, Number(endTime.toFixed(2))),
  };
}

export function parseSrtToOverlays(
  srtContent: string,
  style?: Partial<TextOverlay>,
): TextOverlay[] {
  const normalized = srtContent
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const blocks = normalized.split(/\n\s*\n/);
  const out: TextOverlay[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    if (lines.length === 0) continue;

    const timingIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingIdx === -1) continue;

    const parts = lines[timingIdx].split('-->');
    if (parts.length < 2) continue;
    const startTime = parseSrtTimestamp(parts[0]);
    const endTime = parseSrtTimestamp(parts[1]);
    if (startTime === null || endTime === null) continue;

    const text = lines
      .slice(timingIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!text) continue;

    out.push(buildOverlayFromCue(text, startTime, endTime, 'srt', style));
  }

  return out;
}

export function parseTxtToOverlays(
  txtContent: string,
  totalDuration: number,
  style?: Partial<TextOverlay>,
): TextOverlay[] {
  const normalized = txtContent
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const bracketRe =
    /^\[(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)(?:\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?))?\]\s*(.+)$/;

  const lines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const hasAnyTimestamp = lines.some((l) => bracketRe.test(l));

  // If the file looks like standard SRT content (not bracketed TXT lines), parse as SRT first
  if (!hasAnyTimestamp && normalized.includes('-->')) {
    const maybeSrt = parseSrtToOverlays(normalized, style);
    if (maybeSrt.length > 0) return maybeSrt;
  }

  // Support optional [mm:ss] or [hh:mm:ss,ms --> hh:mm:ss,ms] prefixed lines
  const parseFlexTime = (raw: string): number | null => {
    const full = parseSrtTimestamp(raw);
    if (full !== null) return full;
    const m = /^(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/.exec(raw.trim());
    if (!m) return null;
    const min = parseInt(m[1], 10);
    const sec = parseInt(m[2], 10);
    const ms = m[3] ? parseInt(m[3].padEnd(3, '0').slice(0, 3), 10) : 0;
    return min * 60 + sec + ms / 1000;
  };

  const out: TextOverlay[] = [];

  if (hasAnyTimestamp) {
    lines.forEach((line, idx) => {
      const m = bracketRe.exec(line);
      if (m) {
        const s = parseFlexTime(m[1]) ?? idx * 2.5;
        const explicitEnd = m[2] ? parseFlexTime(m[2]) : null;
        const nextMatch = idx + 1 < lines.length ? bracketRe.exec(lines[idx + 1]) : null;
        const nextStart = nextMatch ? parseFlexTime(nextMatch[1]) : null;
        const e =
          explicitEnd !== null
            ? Math.max(s + 0.4, explicitEnd)
            : nextStart !== null && nextStart > s + 0.4
              ? nextStart
              : s + 2.6;
        out.push(buildOverlayFromCue(m[3].trim(), s, e, 'txt', style));
      } else {
        const prevEnd = out.length > 0 ? out[out.length - 1].endTime : 0;
        out.push(buildOverlayFromCue(line, prevEnd, prevEnd + 2.5, 'txt', style));
      }
    });
    return out;
  }

  const span = totalDuration > 0.8 ? totalDuration : lines.length * 2.6;
  const perLine = Math.max(0.9, Math.min(4.2, span / lines.length));
  lines.forEach((line, idx) => {
    const start = idx * perLine;
    const end = idx === lines.length - 1 && totalDuration > start + 0.4
      ? Math.min(totalDuration, start + perLine)
      : start + perLine;
    out.push(buildOverlayFromCue(line, start, end, 'txt', style));
  });

  return out;
}
