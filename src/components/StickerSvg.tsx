import React from 'react';
import {
  BUILTIN_STICKER_CATALOG,
  buildStickerSvgMarkup,
  getStickerSvgDataUrl,
  STICKER_BY_ID,
} from '../utils/stickerCatalog';

export const BUILTIN_STICKERS = BUILTIN_STICKER_CATALOG.map((s) => ({
  id: s.id,
  label: s.labelKm,
}));

const badgeOnlyCache = new Map<string, string>();
function getBadgeOnlyUrl(stickerId: string): string {
  const existing = badgeOnlyCache.get(stickerId);
  if (existing) return existing;
  const markup = buildStickerSvgMarkup(stickerId, { includeKhmerText: false });
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  badgeOnlyCache.set(stickerId, url);
  return url;
}

export const StickerSvg: React.FC<{
  stickerId: string;
  customUrl?: string;
  className?: string;
}> = ({ stickerId, customUrl, className = 'w-12 h-12' }) => {
  if (customUrl) {
    return (
      <img
        src={customUrl}
        alt=""
        draggable={false}
        className={`${className} object-contain select-none pointer-events-none`}
      />
    );
  }

  const item = STICKER_BY_ID[stickerId];
  if (item?.khmerTextSpec) {
    const spec = item.khmerTextSpec;
    const badgeUrl = getBadgeOnlyUrl(stickerId);
    const y = (spec.yRatio ?? 0.56) * 128;
    const fontSize = Math.round(spec.fontSize * 1.15);
    return (
      <svg
        viewBox="0 0 128 128"
        className={`${className} select-none pointer-events-none`}
        aria-hidden="true"
      >
        <image href={badgeUrl} x="0" y="0" width="128" height="128" />
        <text
          x="64"
          y={y}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={fontSize}
          fontWeight="800"
          fontFamily={spec.fontFamily}
          fill={spec.color}
          stroke={spec.strokeColor}
          strokeWidth="3.8"
          paintOrder="stroke"
          strokeLinejoin="round"
        >
          {spec.text}
        </text>
      </svg>
    );
  }

  return (
    <img
      src={getStickerSvgDataUrl(stickerId)}
      alt={item?.labelKm || stickerId}
      draggable={false}
      className={`${className} object-contain select-none pointer-events-none`}
    />
  );
};
