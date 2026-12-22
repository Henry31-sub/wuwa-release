/**
 * @file dialogue-card-renderer.js
 * @description 正文美化卡片 DOM 渲染器（3 套忠实参考预设：剧场光脊/笺页典藏/轻盈气泡、直连流式视频与原位差分文本同步）
 */

import * as mediaCache from './dialogue-media-cache.js';
import * as miniappsStore from './miniapps-store.js';
import { resolveEffectiveAvatarMedia, computeDefaultAvatarFraming } from './dialogue-media-decision.js';
import { mkEl, renderSpeechContent, createMonogramEl, createStaticImgEl } from './dialogue-dom-nodes.js';
import { fnv1aHex } from './services/text-id-kit.js';

const STYLE_PRESETS = new Set(['theater', 'folio', 'bubble']);
const TRAILING_FORM_RE = /(?:（([^（）]{1,12})）|\(([^()]{1,12})\)|【([^【】]{1,12})】)$/;

const clamp = (n, min, max, fallback) => (Number.isFinite(Number(n)) ? Math.max(min, Math.min(max, Number(n))) : fallback);
export const normalizeStylePreset = (cfg) => (STYLE_PRESETS.has(String(cfg?.stylePreset || '').trim()) ? String(cfg.stylePreset).trim() : 'theater');

/** 创世回廊 6.2 原版 lightenColor(color, 50) 的 RGB 三元组等价实现 */
function lightenRgbTriple(rgbStr, amount = 50) {
  const parts = String(rgbStr || '120, 152, 196').split(',').map((n) => Number(n.trim()));
  if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return '170, 202, 246';
  return parts.slice(0, 3).map((ch) => Math.min(255, Math.max(0, Math.round(ch + amount)))).join(', ');
}

function syncCardBustMode(card, nextUrl, nextKind = nextUrl ? 'image' : 'monogram', framing = null) {
  if (!card) return;
  const stylePreset = card.getAttribute('data-style') || 'theater';
  const forceSquare = card.getAttribute('data-force-square') === '1';
  const squareMode = stylePreset === 'bubble' ? 'circle' : stylePreset === 'folio' ? 'rounded-square' : 'square';
  const f = framing || computeDefaultAvatarFraming(nextUrl, nextKind, { stylePreset, forceSquare });
  card.setAttribute('data-media-kind', nextKind);
  card.setAttribute('data-avatar-ratio', f.avatarRatio);
  card.setAttribute('data-bust-cutout', f.isBust ? '1' : '0');
  card.setAttribute('data-cutout-box', f.isCutoutInBox ? '1' : '0');
  card.setAttribute('data-transparent-cutout', f.isTransparentMedia ? '1' : '0');
  card.setAttribute('data-avatar-mode', f.isBust ? 'bust' : (f.avatarRatio === 'portrait' ? 'portrait' : squareMode));
}

function getNextElementSiblingSafe(el) {
  if (!el) return null;
  if ('nextElementSibling' in el) return el.nextElementSibling;
  const siblings = Array.from(el.parentNode?.childNodes || []);
  for (let i = siblings.indexOf(el) + 1; i > 0 && i < siblings.length; i++) if (siblings[i]?.nodeType === 1) return siblings[i];
  return null;
}

function parseJsonStringArray(raw) {
  try { const p = JSON.parse(raw || '[]'); return Array.isArray(p) ? p.filter((u) => typeof u === 'string' && u) : []; } catch { return []; }
}

function buildPositionStyle(focalX, focalY, zoom, transformOrigin = '') {
  const objectPosition = `${focalX}% ${focalY}%`;
  return { objectPosition, transform: zoom !== 1 ? `scale(${zoom.toFixed(3)})` : '', transformOrigin: zoom !== 1 ? (transformOrigin || objectPosition) : '' };
}

function applyMediaPos(el, posStyle) {
  if (!el?.style || !posStyle) return;
  el.style.objectPosition = posStyle.objectPosition;
  el.style.transform = posStyle.transform || '';
  el.style.transformOrigin = posStyle.transform ? (posStyle.transformOrigin || posStyle.objectPosition) : '';
}

function appendVideoSources(doc, vid, urls) {
  for (const url of urls) vid.appendChild(mkEl(doc, 'source', '', null, { src: url, type: 'video/mp4' }));
}

/** 构建直连流式 `<video><source>` 动态头像元素（忠实还原鸣潮轻前端：零阻塞、零 poster、零 opacity:0） */
export function buildDialogueVideoElement(doc, profile, options = {}) {
  const videoUrls = (Array.isArray(profile?.videoUrls) ? profile.videoUrls : Array.isArray(profile?.dynamicVideoUrls) ? profile.dynamicVideoUrls : []).filter(Boolean);
  const staticUrls = (Array.isArray(profile?.staticUrls) ? profile.staticUrls : Array.isArray(profile?.staticFallbackUrls) ? profile.staticFallbackUrls : []).filter(Boolean);
  const cacheKey = String(profile?.videoRole || profile?.dynamicRole || profile?.actorKey || profile?.canonicalKey || '').trim();
  const displayName = String(profile?.displayName || profile?.canonicalKey || '').trim();
  const mono = String(profile?.monogram || displayName.slice(0, 1) || '话').slice(0, 1);
  const focalX = Math.round(clamp(profile?.focalX, 0, 100, 50));
  const focalY = Math.round(clamp(profile?.focalY, 0, 100, 12));
  const zoom = clamp(profile?.zoom, 1, 4, 1);

  const vid = mkEl(doc, 'video', 'wuwa-dlg-avatar-video', null, {
    autoplay: '', muted: '', loop: '', playsinline: '', preload: 'auto', alt: displayName,
    'data-fallback-urls': JSON.stringify(staticUrls), 'data-video-urls': JSON.stringify(videoUrls),
    'data-monogram': mono, 'data-video-role': cacheKey,
    'data-pos-x': String(focalX), 'data-pos-y': String(focalY), 'data-pos-zoom': String(zoom),
  });
  vid.muted = true; vid.autoplay = true; vid.loop = true; vid.playsInline = true;
  applyMediaPos(vid, buildPositionStyle(focalX, focalY, zoom));

  const posterUrl = typeof mediaCache.getLiveVideoPosterUrl === 'function' ? mediaCache.getLiveVideoPosterUrl(cacheKey) : '';
  if (posterUrl) { vid.poster = posterUrl; vid.setAttribute?.('poster', posterUrl); }
  const liveBlobUrl = typeof mediaCache.getLiveVideoBlobUrl === 'function' ? mediaCache.getLiveVideoBlobUrl(cacheKey) : '';
  if (liveBlobUrl) {
    vid.src = liveBlobUrl;
    vid.setAttribute('data-video-source', 'blob');
  } else {
    appendVideoSources(doc, vid, videoUrls);
    vid.setAttribute('data-video-source', 'stream');
  }
  if (Number(vid.readyState) >= 2) vid.classList?.add?.('is-loaded');

  if (!options.skipVideoWarm && cacheKey && videoUrls.length > 0 && typeof mediaCache.warmVideoInBackground === 'function') {
    try {
      const p = mediaCache.warmVideoInBackground(cacheKey, videoUrls, (readyBlobUrl) => {
        if (!readyBlobUrl || !vid.isConnected || vid.getAttribute('data-video-source') !== 'stream' || Number(vid.readyState) >= 2) return;
        for (const child of Array.from(vid.childNodes || [])) if (child.nodeType === 1 && child.tagName === 'SOURCE') child.remove();
        vid.setAttribute('data-video-source', 'blob');
        vid.src = readyBlobUrl;
        try { vid.play?.()?.catch?.(() => {}); } catch { /* ignore */ }
      });
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* ignore */ }
  }
  if (options.observeVideo !== false) options.videoIo?.observe?.(vid);
  return vid;
}

function stampPosAttrs(el, focalX, focalY, zoom, customCrop) {
  el.setAttribute('data-pos-x', String(focalX)); el.setAttribute('data-pos-y', String(focalY));
  el.setAttribute('data-pos-zoom', String(zoom)); el.setAttribute('data-custom-crop', customCrop ? '1' : '0');
  return el;
}

function downgradeMediaNode(mediaEl, doc, videoIo) {
  const frame = mediaEl?.parentElement;
  if (!frame) return;
  const card = frame.closest?.('.wuwa-dlg-card');
  const mono = mediaEl.getAttribute('data-monogram') || '话';
  const alt = mediaEl.getAttribute('alt') || card?.getAttribute('data-wuwa-dlg-name') || card?.getAttribute('data-wuwa-dlg-actor') || '';
  const fallbacks = parseJsonStringArray(mediaEl.getAttribute('data-fallback-urls'));
  const hasCustomCrop = mediaEl.getAttribute('data-custom-crop') === '1' || card?.getAttribute('data-custom-crop') === '1';
  const nextUrl = fallbacks[0] || '';
  const nextFraming = nextUrl
    ? computeDefaultAvatarFraming(nextUrl, 'image', { stylePreset: card?.getAttribute('data-style') || 'theater', forceSquare: card?.getAttribute('data-force-square') === '1' })
    : null;
  const f = !hasCustomCrop && nextFraming
    ? nextFraming
    : { focalX: clamp(mediaEl.getAttribute('data-pos-x'), 0, 100, 50), focalY: clamp(mediaEl.getAttribute('data-pos-y'), 0, 100, 15), zoom: clamp(mediaEl.getAttribute('data-pos-zoom'), 1, 4, 1), transformOrigin: '' };
  const posStyle = buildPositionStyle(f.focalX, f.focalY, f.zoom, f.transformOrigin);
  if (mediaEl.tagName === 'VIDEO') {
    videoIo?.unobserve?.(mediaEl);
    if (fallbacks.length) { mediaEl.replaceWith(stampPosAttrs(createStaticImgEl(doc, fallbacks, alt, mono, posStyle), f.focalX, f.focalY, f.zoom, hasCustomCrop)); syncCardBustMode(card, nextUrl, 'image', nextFraming); }
    else { mediaEl.remove(); syncCardBustMode(card, '', 'monogram'); }
    return;
  }
  if (fallbacks.length) {
    mediaEl.classList?.remove('is-loaded');
    mediaEl.setAttribute('data-fallback-urls', JSON.stringify(fallbacks.slice(1)));
    applyMediaPos(mediaEl, posStyle);
    stampPosAttrs(mediaEl, f.focalX, f.focalY, f.zoom, hasCustomCrop);
    mediaEl.setAttribute('src', nextUrl);
    syncCardBustMode(card, nextUrl, 'image', nextFraming);
    return;
  }
  mediaEl.remove();
  syncCardBustMode(card, '', 'monogram');
}

/** 捕获阶段媒体报错处理：<source> 仅末源耗尽降级；blob: 视频失败先切直连 <source> 重试一次；返回是否已由卡片接管 */
export function handleDialogueMediaError(el, doc, videoIo) {
  if (!el || !el.closest?.('.wuwa-dlg-card')) return false;
  if (el.tagName === 'SOURCE') {
    const vid = el.parentElement;
    if (vid?.tagName === 'VIDEO' && !getNextElementSiblingSafe(el)) downgradeMediaNode(vid, doc, videoIo);
    return true;
  }
  if (el.tagName === 'VIDEO') {
    if (el.getAttribute('data-video-source') === 'blob' && el.getAttribute('data-blob-retried') !== '1') {
      const videoUrls = parseJsonStringArray(el.getAttribute('data-video-urls'));
      if (videoUrls.length > 0) {
        el.setAttribute('data-blob-retried', '1');
        el.setAttribute('data-video-source', 'stream');
        el.removeAttribute('src');
        appendVideoSources(doc, el, videoUrls);
        try { el.load?.(); el.play?.()?.catch?.(() => {}); } catch { /* ignore */ }
        return true;
      }
    }
    downgradeMediaNode(el, doc, videoIo);
    return true;
  }
  if (el.tagName === 'IMG') {
    if (el.hasAttribute?.('data-wuwa-dlg-idb-key') && !el.getAttribute('src')) return true;
    downgradeMediaNode(el, doc, videoIo);
    return true;
  }
  return false;
}

function hydrateCustomIdbImage(img, idbKey, doc, videoIo) {
  const resolver = miniappsStore.readCustomAvatarBlobUrl || miniappsStore.resolveCustomAvatarBlobUrl;
  if (typeof resolver !== 'function') { downgradeMediaNode(img, doc, videoIo); return; }
  resolver(idbKey).then((blobUrl) => {
    if (!img.isConnected) return;
    if (!blobUrl) { downgradeMediaNode(img, doc, videoIo); return; }
    img.src = blobUrl;
    if (img.complete && Number(img.naturalWidth) > 0) img.classList.add('is-loaded');
  }).catch(() => { if (img.isConnected) downgradeMediaNode(img, doc, videoIo); });
}

function buildAvatarOverlayNode(doc, spec, profile, cfg, options) {
  const posStyle = buildPositionStyle(spec.focalX, spec.focalY, spec.zoom, spec.transformOrigin);
  const posAttrs = (el) => stampPosAttrs(el, spec.focalX, spec.focalY, spec.zoom, spec.hasCustomCrop);
  if (spec.customIdbKey && !spec.customUrl) {
    const img = posAttrs(createStaticImgEl(doc, ['', ...spec.staticUrls], spec.headerName, spec.mono, posStyle));
    img.setAttribute('data-wuwa-dlg-idb-key', spec.customIdbKey);
    hydrateCustomIdbImage(img, spec.customIdbKey, doc, options.videoIo);
    return img;
  }
  if (spec.mediaKind === 'video' && spec.videoUrls.length > 0) {
    const vid = buildDialogueVideoElement(doc, {
      ...profile, displayName: spec.headerName, monogram: spec.mono, videoRole: spec.videoRole,
      videoUrls: spec.videoUrls, staticUrls: spec.staticUrls, focalX: spec.focalX, focalY: spec.focalY, zoom: spec.zoom,
    }, options);
    vid.setAttribute('data-custom-crop', spec.hasCustomCrop ? '1' : '0');
    return vid;
  }
  const imgUrls = spec.customUrl ? [spec.customUrl, ...spec.staticUrls.filter((u) => u !== spec.customUrl)] : spec.staticUrls;
  return imgUrls.length ? posAttrs(createStaticImgEl(doc, imgUrls, spec.headerName, spec.mono, posStyle)) : null;
}

export function extractCardSpec(groupItem, profile, cfg, theme) {
  const rawSpeaker = String(groupItem?.rawSpeaker || groupItem?.speaker || groupItem?.canonicalKey || '').trim();
  const actorKey = String(profile?.actorKey || profile?.canonicalKey || groupItem?.canonicalKey || rawSpeaker).trim();
  const displayName = String(profile?.displayName || groupItem?.speaker || actorKey).trim();
  const isPlayer = Boolean(profile?.isPlayer ?? groupItem?.isPlayer);
  const stylePreset = normalizeStylePreset(cfg);
  const defaultStaticSource = String(cfg?.defaultStaticSource || 'alt1').trim() || 'alt1';
  const forceSquare = Boolean(cfg?.forceSquare);
  const scale = clamp((Number(cfg?.fontScale) || 100) / 100, 0.8, 1.5, 1);
  const media = resolveEffectiveAvatarMedia(profile, {
    stylePreset, dynamicEnabled: cfg?.dynamicEnabled !== false, defaultStaticSource, forceSquare,
  });
  const mediaKind = String(media.mediaKind || 'monogram');
  const videoUrls = Array.isArray(media.videoUrls) ? media.videoUrls : [];
  const staticUrls = Array.isArray(media.staticUrls) ? media.staticUrls : [];
  const videoRole = String(media.videoRole || actorKey).trim();
  const customUrl = String(media.customUrl || '').trim();
  const customIdbKey = String(media.customIdbKey || '').trim();
  const focalX = Math.round(clamp(media.focalX, 0, 100, 50));
  const focalY = Math.round(clamp(media.focalY, 0, 100, mediaKind === 'video' ? 12 : 15));
  const zoom = clamp(media.zoom, 1, 4, 1);
  const transformOrigin = String(media.transformOrigin || `${focalX}% ${focalY}%`);
  const hasCustomCrop = Boolean(media.hasCustomCrop);
  const useBustCutout = Boolean(media.useBustCutout);
  const isCutoutInBox = Boolean(media.isCutoutInBox);
  const isTransparentMedia = Boolean(media.isTransparentMedia);
  const avatarMode = media.avatarMode || (stylePreset === 'folio' ? 'rounded-square' : stylePreset === 'bubble' ? 'circle' : 'square');
  const avatarRatio = media.avatarRatio || (forceSquare ? 'square' : mediaKind === 'video' ? 'portrait' : 'square');
  const mono = String(profile?.monogram || displayName.slice(0, 1) || '话').slice(0, 1);
  const accentRgb = String(profile?.accentRgb || '120, 152, 196');
  const formMatch = rawSpeaker.match(TRAILING_FORM_RE);
  const formLabel = String(profile?.formLabel || (formMatch ? (formMatch[1] || formMatch[2] || formMatch[3] || '').trim() : '')).trim();
  const headerName = formLabel ? (displayName.replace(TRAILING_FORM_RE, '').trim() || displayName) : displayName;

  const visualSig = [
    stylePreset, defaultStaticSource, forceSquare ? 1 : 0, avatarMode, avatarRatio, useBustCutout ? 1 : 0, isCutoutInBox ? 1 : 0,
    isTransparentMedia ? 1 : 0, theme, scale.toFixed(2), actorKey, headerName, formLabel,
    isPlayer ? 1 : 0, accentRgb, mediaKind, cfg?.dynamicEnabled === false ? 0 : 1,
    videoRole, customIdbKey, customUrl, staticUrls[0] || '', focalX, focalY, zoom.toFixed(2),
  ].join('|');

  return {
    rawSpeaker, actorKey, displayName, headerName, formLabel, isPlayer, stylePreset, defaultStaticSource, forceSquare,
    avatarMode, avatarRatio, useBustCutout, isCutoutInBox, isTransparentMedia, hasCustomCrop, transformOrigin, theme, scale,
    accentRgb, mono, mediaKind, videoRole, videoUrls, staticUrls, customIdbKey, customUrl, focalX, focalY, zoom, visualSig,
  };
}

export function computeUtterancesTextSig(utterances) {
  const parts = (utterances || []).map((utt) => {
    const beats = Array.isArray(utt?.beats) && utt.beats.length > 0 ? utt.beats : [utt];
    const beatSig = beats.map((b) => {
      const pSig = Array.isArray(b?.speechPieces) ? b.speechPieces.map((p) => `${(p.tagStack || []).join('.')}:${p.text}`).join('|') : String(b?.speech || '');
      return `${b?.preAction || ''}#${pSig}#${b?.translation || ''}#${b?.postAction || ''}`;
    }).join(';;');
    return `${utt?.preAction || ''}|${beatSig}|${utt?.postAction || ''}`;
  });
  const raw = parts.join('\n');
  return `${raw.length}:${fnv1aHex(raw)}`;
}

function buildCrestElement(doc, spec, firstPreAction) {
  const crest = mkEl(doc, 'div', 'wuwa-dlg-crest');
  if (spec.stylePreset === 'folio') {
    const nameEl = mkEl(doc, 'span', 'wuwa-dlg-name');
    const chars = Array.from(spec.headerName || '');
    if (chars.length > 0) {
      nameEl.appendChild(mkEl(doc, 'span', 'wuwa-dlg-name-lead', chars[0]));
      if (chars.length > 1) nameEl.appendChild(mkEl(doc, 'span', 'wuwa-dlg-name-rest', chars.slice(1).join('')));
    }
    crest.appendChild(nameEl);
  } else {
    crest.appendChild(mkEl(doc, 'span', 'wuwa-dlg-name', spec.headerName));
  }
  if (spec.formLabel) crest.appendChild(mkEl(doc, 'span', 'wuwa-dlg-form', spec.formLabel));
  if (firstPreAction && spec.stylePreset === 'theater') crest.appendChild(mkEl(doc, 'span', 'wuwa-dlg-crest-act', firstPreAction, { 'data-wuwa-dlg-action': 'before' }));
  else if (firstPreAction && spec.stylePreset === 'bubble') crest.appendChild(mkEl(doc, 'span', 'wuwa-dlg-crest-pill', firstPreAction, { 'data-wuwa-dlg-action': 'before' }));
  return crest;
}

function buildUtteranceBody(doc, spec, utterances) {
  const body = mkEl(doc, 'div', 'wuwa-dlg-body');
  const wrapQuotes = spec.stylePreset !== 'bubble';
  const liftFirstPre = spec.stylePreset === 'theater' || spec.stylePreset === 'bubble';
  utterances.forEach((utt, uttIdx) => {
    const uttEl = mkEl(doc, 'div', 'wuwa-dlg-utt');
    const beats = Array.isArray(utt?.beats) && utt.beats.length > 0
      ? utt.beats : [{ preAction: utt?.preAction || '', speech: utt?.speech || '', speechPieces: utt?.speechPieces, translation: utt?.translation || '', postAction: utt?.postAction || '' }];
    beats.forEach((beat, bIdx) => {
      if (beat.preAction && !(liftFirstPre && uttIdx === 0 && bIdx === 0)) {
        uttEl.appendChild(mkEl(doc, 'div', bIdx > 0 ? 'wuwa-dlg-act is-mid' : 'wuwa-dlg-act is-pre', beat.preAction));
      }
      const rawSpeech = String(beat?.speech || '').trim();
      const hasLeadQuote = (wrapQuotes && rawSpeech.length > 0) || rawSpeech.startsWith('「') || rawSpeech.startsWith('“');
      const speechEl = mkEl(doc, 'div', hasLeadQuote ? 'wuwa-dlg-speech has-lead-quote' : 'wuwa-dlg-speech');
      renderSpeechContent(doc, beat, speechEl, wrapQuotes);
      uttEl.appendChild(speechEl);
      if (beat.translation) uttEl.appendChild(mkEl(doc, 'div', 'wuwa-dlg-trans', beat.translation));
      if (beat.postAction) uttEl.appendChild(mkEl(doc, 'div', 'wuwa-dlg-act is-post', beat.postAction, { 'data-wuwa-dlg-action': 'after' }));
    });
    body.appendChild(uttEl);
  });
  return body;
}

/** 原位更新已渲染卡片的台词与前置动作，绝不触碰头像与 `<video>` DOM 节点 */
export function syncCardUtterancesInPlace(doc, cardEl, spec, utterances) {
  const nextTextSig = computeUtterancesTextSig(utterances);
  if (cardEl.getAttribute('data-wuwa-dlg-text-sig') === nextTextSig) return false;
  cardEl.classList.toggle('is-merged', utterances.length > 1);
  const firstPre = String(utterances[0]?.beats?.[0]?.preAction || utterances[0]?.preAction || '').trim();
  const col = cardEl.querySelector?.('.wuwa-dlg-col');
  col?.querySelector?.('.wuwa-dlg-crest')?.replaceWith(buildCrestElement(doc, spec, firstPre));
  col?.querySelector?.('.wuwa-dlg-curtain')?.querySelector?.('.wuwa-dlg-body')?.replaceWith(buildUtteranceBody(doc, spec, utterances));
  cardEl.setAttribute('data-wuwa-dlg-text-sig', nextTextSig);
  return true;
}

/** 渲染单张正文对话美化卡片（严格遵循 3 套参考卡 DOM 结构，无 `更换` 遮脸胶囊，零 innerHTML） */
export function createDialogueCardNode(doc, spec, profile, cfg, utterances, options = {}) {
  const textSig = computeUtterancesTextSig(utterances);
  const firstPre = String(utterances[0]?.beats?.[0]?.preAction || utterances[0]?.preAction || '').trim();
  const cardCls = `wuwa-dlg-card is-style-${spec.stylePreset}${spec.forceSquare ? ' is-force-square' : ''}${spec.isPlayer ? ' is-player' : ''}${utterances.length > 1 ? ' is-merged' : ''}`;
  const card = mkEl(doc, 'div', cardCls, null, {
    'data-wuwa-dlg-card': '1', 'data-wuwa-dlg-generated': '1', 'data-style': spec.stylePreset,
    'data-force-square': spec.forceSquare ? '1' : '0', 'data-avatar-mode': spec.avatarMode, 'data-avatar-ratio': spec.avatarRatio,
    'data-media-kind': spec.mediaKind, 'data-bust-cutout': spec.useBustCutout ? '1' : '0',
    'data-cutout-box': spec.isCutoutInBox ? '1' : '0', 'data-transparent-cutout': spec.isTransparentMedia ? '1' : '0',
    'data-custom-crop': spec.hasCustomCrop ? '1' : '0',
    'data-wuwa-dlg-theme': spec.theme, 'data-wuwa-dlg-actor': spec.actorKey, 'data-wuwa-dlg-name': spec.headerName,
    'data-wuwa-dlg-sig': spec.visualSig, 'data-wuwa-dlg-text-sig': textSig,
  });
  card.style.setProperty('--wuwa-c-rgb', spec.accentRgb);
  card.style.setProperty('--wuwa-c-dark-rgb', lightenRgbTriple(spec.accentRgb, 50));
  card.style.setProperty('--wuwa-dlg-focal-x', `${spec.focalX}%`);
  card.style.setProperty('--wuwa-dlg-focal-y', `${spec.focalY}%`);
  card.style.setProperty('--wuwa-dlg-zoom', spec.zoom.toFixed(3));
  card.style.setProperty('--wuwa-dlg-scale', spec.scale.toFixed(2));

  const avatarBtn = mkEl(doc, 'button', 'wuwa-dlg-avatar-btn', null, {
    type: 'button', 'data-wuwa-dlg-actor': spec.actorKey, 'data-wuwa-dlg-name': spec.headerName,
    'aria-label': `更换 ${spec.headerName} 头像`, title: '点击更换头像',
  });
  const frameEl = mkEl(doc, 'div', 'wuwa-dlg-avatar-frame');
  frameEl.appendChild(createMonogramEl(doc, spec.mono, spec.isPlayer));
  const mediaEl = buildAvatarOverlayNode(doc, spec, profile, cfg, options);
  if (mediaEl) frameEl.appendChild(mediaEl);
  avatarBtn.appendChild(frameEl);

  const col = mkEl(doc, 'div', 'wuwa-dlg-col');
  col.appendChild(buildCrestElement(doc, spec, firstPre));
  const curtain = mkEl(doc, 'div', 'wuwa-dlg-curtain');
  curtain.appendChild(buildUtteranceBody(doc, spec, utterances));
  col.appendChild(curtain);

  if (spec.stylePreset === 'folio') {
    const inner = mkEl(doc, 'div', 'wuwa-dlg-folio-inner');
    inner.appendChild(avatarBtn);
    inner.appendChild(col);
    card.appendChild(inner);
  } else {
    card.appendChild(avatarBtn);
    card.appendChild(col);
  }
  return card;
}
