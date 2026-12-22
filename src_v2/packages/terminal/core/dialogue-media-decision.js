/**
 * @file dialogue-media-decision.js
 * @description 正文美化 5 处单一真源头像媒体与容器形态决策（方案 2A：动态 MP4 绝不进下摆渐隐框）
 */

import { TRANSPARENT_AVATAR_FILES } from '../../../shared/contracts/character-assets.js';

export const TRUE_CUTOUT_RE = /(?:^|\/)(?:StandingIllus\/[^/?#]+|OpeningLogos\/Rover(?:Male|Female)\.webp)(?:[?#]|$)/i;
export const ALT1_STATIC_RE = /(?:^|\/)SFW\/(?:通用|%E9%80%9A%E7%94%A8)\/1\.webp(?:[?#]|$)/i;
export const ALT2_STATIC_RE = /(?:^|\/)SFW\/(?:通用|%E9%80%9A%E7%94%A8)\/2\.webp(?:[?#]|$)/i;
export const ALT_STATIC_RE = /(?:^|\/)SFW\/(?:通用|%E9%80%9A%E7%94%A8)\/[12]\.webp(?:[?#]|$)/i;
export const PORTRAIT_STATIC_RE =
  /(?:^|\/)(?:StandingIllus\/[^/?#]+|OpeningLogos\/Rover(?:Male|Female)\.webp|SFW\/(?:通用|%E9%80%9A%E7%94%A8)\/[12]\.webp)(?:[?#]|$)/i;

const ROVER_PORTRAIT_AVATAR_RE = /(?:^|\/)JourneyArt\/atlas\/rover_portrait_[mf]\.webp(?:[?#]|$)/i;
const OFFICIAL_AVATAR_FILE_RE = /(?:^|\/)Avatars\/([^/?#]+)(?:[?#]|$)/i;

const STATIC_SOURCE_PRIORITY_MAP = Object.freeze({
  alt1: Object.freeze(['alt1', 'alt2', 'standing', 'avatar']),
  alt2: Object.freeze(['alt2', 'alt1', 'standing', 'avatar']),
  standing: Object.freeze(['standing', 'alt1', 'alt2', 'avatar']),
  avatar: Object.freeze(['avatar', 'alt1', 'alt2', 'standing']),
});

function dedupeList(list) {
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const s = String(item || '').trim();
    if (s && !seen.has(s)) { seen.add(s); out.push(s); }
  }
  return out;
}

/**
 * 返回指定默认静态头像来源对应的优先级链
 * @param {string} [defaultStaticSource]
 * @returns {readonly string[]}
 */
export function getStaticSourcePriority(defaultStaticSource = 'alt1') {
  return Object.hasOwn(STATIC_SOURCE_PRIORITY_MAP, defaultStaticSource)
    ? STATIC_SOURCE_PRIORITY_MAP[defaultStaticSource]
    : STATIC_SOURCE_PRIORITY_MAP.alt1;
}

/**
 * 按指定默认静态头像优先级拼接去重后的静态 URL 候选链
 * @param {{ alt1Url?: string, alt2Url?: string, standingUrls?: string[], avatarUrls?: string[] }} [pools]
 * @param {string} [defaultStaticSource]
 * @returns {string[]}
 */
export function buildOrderedStaticUrls(
  { alt1Url = '', alt2Url = '', standingUrls = [], avatarUrls = [] } = {},
  defaultStaticSource = 'alt1'
) {
  const map = {
    alt1: alt1Url ? [alt1Url] : [],
    alt2: alt2Url ? [alt2Url] : [],
    standing: Array.isArray(standingUrls) ? standingUrls : [],
    avatar: Array.isArray(avatarUrls) ? avatarUrls : [],
  };
  const ordered = [];
  for (const key of getStaticSourcePriority(defaultStaticSource)) {
    ordered.push(...map[key]);
  }
  return dedupeList(ordered);
}

/**
 * 判定给定 URL 是否为真透明抠图立绘（StandingIllus/* 或 OpeningLogos/Rover*.webp）
 * @param {string} url
 * @param {string[]} [standingUrls]
 * @returns {boolean}
 */
export function isTransparentStandingUrl(url, standingUrls = []) {
  const u = String(url || '').trim();
  if (!u) return false;
  if (Array.isArray(standingUrls) && standingUrls.includes(u)) return true;
  return TRUE_CUTOUT_RE.test(u);
}

/**
 * 判定给定 URL 是否为经审计的透明通道官方头像（63 项 Avatars/* 或漂泊者半身头像）
 * @param {string} url
 * @returns {boolean}
 */
export function isTransparentAvatarUrl(url) {
  const u = String(url || '').trim();
  if (!u) return false;
  if (ROVER_PORTRAIT_AVATAR_RE.test(u)) return true;
  const match = u.match(OFFICIAL_AVATAR_FILE_RE);
  if (!match) return false;
  return TRANSPARENT_AVATAR_FILES.has(match[1].toLowerCase());
}

/**
 * 判定给定 URL 是否为透明通道媒体（透明立绘或透明官方头像）
 * @param {string} url
 * @param {string[]} [standingUrls]
 * @returns {boolean}
 */
export function isTransparentMediaUrl(url, standingUrls = []) {
  return isTransparentStandingUrl(url, standingUrls) || isTransparentAvatarUrl(url);
}

/**
 * 判定给定静态 URL 是否为竖版 3:4 / 2:3 立绘（透明立绘或 R2 竖版插图）
 * @param {string} url
 * @param {string[] | { standingUrls?: string[], alt1Url?: string, alt2Url?: string }} [opts]
 * @returns {boolean}
 */
export function isPortraitStaticUrl(url, opts = []) {
  const u = String(url || '').trim();
  if (!u) return false;
  const standingUrls = Array.isArray(opts) ? opts : (Array.isArray(opts?.standingUrls) ? opts.standingUrls : []);
  const alt1Url = !Array.isArray(opts) && opts?.alt1Url ? String(opts.alt1Url).trim() : '';
  const alt2Url = !Array.isArray(opts) && opts?.alt2Url ? String(opts.alt2Url).trim() : '';
  if ((alt1Url && u === alt1Url) || (alt2Url && u === alt2Url)) return true;
  if (isTransparentStandingUrl(u, standingUrls)) return true;
  return PORTRAIT_STATIC_RE.test(u);
}

/**
 * 计算无自定义裁剪时，指定媒体 URL 在当前风格与 forceSquare 下的默认构图参数
 * @param {string} url
 * @param {string} [mediaKind]
 * @param {{ stylePreset?: string, forceSquare?: boolean, standingUrls?: string[], alt1Url?: string, alt2Url?: string }} [opts]
 */
export function computeDefaultAvatarFraming(
  url,
  mediaKind = 'image',
  { stylePreset = 'theater', forceSquare = false, standingUrls = [], alt1Url = '', alt2Url = '' } = {}
) {
  const normPreset = stylePreset === 'theater' || stylePreset === 'bubble' || stylePreset === 'folio' ? stylePreset : 'theater';
  const normForceSquare = Boolean(forceSquare);
  const u = String(url || '').trim();
  const isCutout = Boolean(mediaKind === 'image' && u && isTransparentStandingUrl(u, standingUrls));
  const isTransparentMedia = Boolean(mediaKind === 'image' && u && isTransparentMediaUrl(u, standingUrls));
  const isAlt = Boolean(
    mediaKind === 'image' && u && ((alt1Url && u === alt1Url) || (alt2Url && u === alt2Url) || ALT_STATIC_RE.test(u))
  );
  const isBust = Boolean(!normForceSquare && normPreset === 'theater' && isCutout);
  const isPortrait = Boolean(
    !normForceSquare && (mediaKind === 'video' || (mediaKind === 'image' && u && isPortraitStaticUrl(u, { standingUrls, alt1Url, alt2Url })))
  );
  const avatarRatio = isPortrait ? 'portrait' : 'square';
  const isCutoutInBox = Boolean(isCutout && normPreset !== 'theater');
  const isTheaterSquareStanding = Boolean(isCutout && normPreset === 'theater' && !isBust);
  let focalY = 15;
  if (mediaKind === 'video') focalY = avatarRatio === 'square' ? 4 : 12;
  else if (isCutoutInBox || isTheaterSquareStanding) focalY = 12;
  else if (isAlt) focalY = 0;
  else if (isBust || (avatarRatio === 'portrait' && mediaKind === 'image')) focalY = 12;
  const zoom = isCutoutInBox ? (avatarRatio === 'square' ? 1.22 : 1.14) : isTheaterSquareStanding ? 1.16 : 1;
  const transformOrigin = isCutoutInBox ? '50% 22%' : isTheaterSquareStanding ? '50% 14%' : `50% ${focalY}%`;
  return { focalX: 50, focalY, zoom, transformOrigin, isCutoutInBox, isBust, isTransparentMedia, avatarRatio };
}

/**
 * 统一决策最终头像媒体类型、候选静态链、焦距与容器形态（单一真源）
 * @param {Record<string, any> | null} profile
 * @param {{ stylePreset?: string, dynamicEnabled?: boolean, defaultStaticSource?: string, forceSquare?: boolean }} [opts]
 */
export function resolveEffectiveAvatarMedia(
  profile,
  { stylePreset = 'theater', dynamicEnabled = true, defaultStaticSource = 'alt1', forceSquare = false } = {}
) {
  const p = profile && typeof profile === 'object' ? profile : {};
  const normPreset = stylePreset === 'theater' || stylePreset === 'bubble' || stylePreset === 'folio'
    ? stylePreset
    : 'theater';
  const normStaticSource = Object.hasOwn(STATIC_SOURCE_PRIORITY_MAP, defaultStaticSource)
    ? defaultStaticSource
    : 'alt1';
  const normForceSquare = Boolean(forceSquare);

  const profileMode = String(p.activeMode || 'default').trim() || 'default';
  const isCustomAssetMode = profileMode === 'custom-upload' || profileMode === 'custom-url';
  const customIdbKey = isCustomAssetMode ? String(p.customIdbKey || '').trim() : '';
  const customUrl = isCustomAssetMode ? String(p.customUrl || '').trim() : '';
  const standingUrls = Array.isArray(p.standingUrls) ? dedupeList(p.standingUrls) : [];
  const avatarUrls = Array.isArray(p.avatarUrls) ? dedupeList(p.avatarUrls) : [];
  const baseStaticUrls = Array.isArray(p.staticUrls) ? dedupeList(p.staticUrls) : [];
  const rawVideoUrls = Array.isArray(p.videoUrls) ? dedupeList(p.videoUrls) : [];

  const canUseVideo = Boolean(
    p.mediaKind === 'video' &&
    rawVideoUrls.length > 0 &&
    (dynamicEnabled !== false || profileMode === 'dynamic')
  );

  let renderKind = 'monogram';
  if (p.mediaKind === 'monogram') {
    renderKind = 'monogram';
  } else if (canUseVideo) {
    renderKind = 'video';
  } else if (customIdbKey && !customUrl) {
    renderKind = 'idb-image';
  } else if (baseStaticUrls.length > 0 || customUrl) {
    renderKind = 'image';
  }

  const mediaKind = renderKind === 'idb-image' ? 'image' : renderKind;
  const staticUrls = renderKind === 'monogram'
    ? []
    : dedupeList([...(customUrl ? [customUrl] : []), ...baseStaticUrls]);

  const topUrl = renderKind === 'image' ? (staticUrls[0] || '') : '';
  const isTransparentCutout = Boolean(
    renderKind === 'image' &&
    !customIdbKey &&
    isTransparentStandingUrl(topUrl, standingUrls)
  );
  const isTransparentMedia = Boolean(
    renderKind === 'image' &&
    !customIdbKey &&
    isTransparentMediaUrl(topUrl, standingUrls)
  );
  const isAlt1Image = Boolean(
    renderKind === 'image' &&
    !customIdbKey &&
    topUrl &&
    ((p.alt1Url && topUrl === p.alt1Url) || ALT1_STATIC_RE.test(topUrl))
  );
  const isAlt2Image = Boolean(
    renderKind === 'image' &&
    !customIdbKey &&
    topUrl &&
    ((p.alt2Url && topUrl === p.alt2Url) || ALT2_STATIC_RE.test(topUrl))
  );
  const isAltImage = isAlt1Image || isAlt2Image;
  const isPortraitImage = Boolean(
    renderKind === 'image' &&
    !customIdbKey &&
    isPortraitStaticUrl(topUrl, { standingUrls, alt1Url: p.alt1Url, alt2Url: p.alt2Url })
  );

  const squareMode = normPreset === 'bubble'
    ? 'circle'
    : normPreset === 'folio'
      ? 'rounded-square'
      : 'square';

  let avatarRatio = 'square';
  let useBustCutout = false;
  let avatarMode = squareMode;

  if (!normForceSquare) {
    if (renderKind === 'video') {
      avatarRatio = 'portrait';
      avatarMode = 'portrait';
    } else if (isTransparentCutout) {
      avatarRatio = 'portrait';
      if (normPreset === 'theater') {
        useBustCutout = true;
        avatarMode = 'bust';
      } else {
        avatarMode = 'portrait';
      }
    } else if (isPortraitImage) {
      avatarRatio = 'portrait';
      avatarMode = 'portrait';
    }
  }

  const isCutoutInBox = Boolean(isTransparentCutout && normPreset !== 'theater');
  const isTheaterSquareStanding = Boolean(isTransparentCutout && normPreset === 'theater' && !useBustCutout);
  const hasCustomFocalX =
    p.customEntry?.focalX !== undefined && p.customEntry?.focalX !== null && p.customEntry?.focalX !== '';
  const hasCustomFocalY =
    p.customEntry?.focalY !== undefined && p.customEntry?.focalY !== null && p.customEntry?.focalY !== '';
  const hasCustomZoom =
    p.customEntry?.zoom !== undefined && p.customEntry?.zoom !== null && p.customEntry?.zoom !== '';
  const hasCustomCrop = Boolean(hasCustomFocalX || hasCustomFocalY || hasCustomZoom);
  const focalX = Number.isFinite(Number(p.focalX)) ? Number(p.focalX) : 50;
  const baseFocalY = Number.isFinite(Number(p.focalY)) ? Number(p.focalY) : (renderKind === 'video' ? 12 : 15);
  let focalY = baseFocalY;
  if (!hasCustomFocalY) {
    if (renderKind === 'video') focalY = avatarRatio === 'square' ? 4 : 12;
    else if (isCutoutInBox || isTheaterSquareStanding) focalY = 12;
    else if (isAltImage) focalY = 0;
    else if (useBustCutout || (avatarRatio === 'portrait' && renderKind === 'image')) focalY = 12;
  }
  const baseZoom = Number.isFinite(Number(p.zoom)) && Number(p.zoom) >= 1 ? Number(p.zoom) : 1;
  const zoom = !hasCustomZoom
    ? (isCutoutInBox ? (avatarRatio === 'square' ? 1.22 : 1.14) : isTheaterSquareStanding ? 1.16 : baseZoom)
    : baseZoom;
  const transformOrigin = !hasCustomFocalX && !hasCustomFocalY
    ? (isCutoutInBox ? '50% 22%' : isTheaterSquareStanding ? '50% 14%' : `${focalX}% ${focalY}%`)
    : `${focalX}% ${focalY}%`;

  let autoLabel = '自动 · 立绘';
  if (renderKind === 'video') autoLabel = '自动 · 动态';
  else if (renderKind === 'monogram') autoLabel = '自动 · 徽章';
  else if (p.isPlayer && p.isUserProvidedAvatar) autoLabel = '自动 · 人设';
  else if (isAlt1Image) autoLabel = '自动 · 插图1';
  else if (isAlt2Image) autoLabel = '自动 · 插图2';
  else if (isTransparentCutout) autoLabel = '自动 · 立绘';
  else if (topUrl && avatarUrls.includes(topUrl)) autoLabel = '自动 · 头像';

  return {
    stylePreset: normPreset,
    defaultStaticSource: normStaticSource,
    forceSquare: normForceSquare,
    avatarMode,
    avatarRatio,
    renderKind,
    mediaKind,
    videoRole: renderKind === 'video' ? String(p.videoRole || '') : '',
    videoUrls: renderKind === 'video' ? rawVideoUrls : [],
    staticUrls,
    topUrl,
    customIdbKey: renderKind === 'idb-image' ? customIdbKey : '',
    customUrl,
    focalX,
    focalY,
    zoom,
    transformOrigin,
    hasCustomCrop,
    isTransparentCutout,
    isTransparentMedia,
    isCutoutInBox,
    useBustCutout,
    autoLabel,
  };
}
