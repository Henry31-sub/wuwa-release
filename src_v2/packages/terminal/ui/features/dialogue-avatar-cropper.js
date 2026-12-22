/**
 * @file ui/features/dialogue-avatar-cropper.js
 * @description 头像弹窗内嵌交互式 Canvas 裁切器与 WYSIWYG 预设格模板（拖动平移 + 1x~4x 缩放 + WebP 导出）
 */

import { DisposableStore, escHtml, asElement } from '../../../../shared/utils/dom.js';
import { getLiveVideoBlobUrl, getLiveVideoPosterUrl } from '../../core/dialogue-media-cache.js';
import { isPortraitStaticUrl, isTransparentStandingUrl } from '../../core/dialogue-media-decision.js';

/** 构建头像弹窗缩略图内容（WYSIWYG 动态 MP4 + 同源首帧 poster 垫底 + 静态图 + 文字纹章衬底） */
export function buildAvatarTileMediaHtml(tile, profile) {
  const rgb = escHtml(profile?.accentRgb || '74, 158, 255');
  const mono = escHtml(profile?.monogram || String(profile?.displayName || '角').slice(0, 1));
  const fy = Number.isFinite(Number(tile?.focalY)) ? Number(tile.focalY) : 12;
  const imgs = Array.isArray(tile?.imageUrls) ? tile.imageUrls.filter(Boolean) : [];
  const vids = Array.isArray(tile?.videoUrls) ? tile.videoUrls.filter(Boolean) : [];
  const baseMono = `<span class="wuwa-avm-thumb-mono" style="background:rgb(${rgb});">${mono}</span>`;
  if (tile.mediaKind === 'video' && vids.length) {
    const role = String(tile.videoRole || tile.dynamicRole || profile?.videoRole || '').trim();
    const liveBlob = role ? getLiveVideoBlobUrl(role) : '';
    const posterUrl = role ? getLiveVideoPosterUrl(role) : '';
    const posterHtml = posterUrl
      ? `<img class="fx-ma-actor-poster is-loaded" src="${escHtml(posterUrl)}" alt="" style="object-position:50% ${fy}%;">`
      : '';
    const srcs = liveBlob ? '' : vids.map((u) => `<source src="${escHtml(u)}" type="video/mp4">`).join('');
    const videoTag = `<video class="wuwa-avm-thumb-video" autoplay muted loop playsinline preload="auto" data-video-source="${liveBlob ? 'blob' : 'stream'}" data-video-urls="${escHtml(JSON.stringify(vids))}" data-fallback-urls="${escHtml(JSON.stringify(imgs))}" style="object-position:50% ${fy}%;"${liveBlob ? ` src="${escHtml(liveBlob)}"` : ''}>${srcs}</video>`;
    return `${baseMono}<span class="fx-ma-thumb-shimmer" aria-hidden="true"></span>${posterHtml}${videoTag}`;
  }
  if (tile.mediaKind === 'image' && imgs.length) {
    const isCutout = tile.mode === 'standing' ||
      (tile.mode !== 'alt1' && tile.mode !== 'alt2' && isTransparentStandingUrl(imgs[0], profile?.standingUrls));
    const imgCls = `wuwa-avm-thumb-img${isCutout ? ' is-cutout-thumb' : ''}`;
    const posY = isCutout ? 6 : fy;
    return `${baseMono}<img class="${imgCls}" src="${escHtml(imgs[0])}" alt="${escHtml(tile.label)}" data-fallback-urls="${escHtml(JSON.stringify(imgs.slice(1)))}" style="object-position:50% ${posY}%;" loading="lazy" decoding="async">`;
  }
  return baseMono;
}

const UPLOAD_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>';

/** 构建已收藏头像条 HTML（IDB 项省略 src 并打 data-idb-pending="1" 防首帧自毁） */
export function buildFavoritesStripHtml(cur, profile) {
  const favs = Array.isArray(cur?.favorites) ? cur.favorites : [];
  if (!favs.length) return '';
  const isCustom = cur?.mode === 'custom-upload' || cur?.mode === 'custom-url';
  const rgb = escHtml(profile?.accentRgb || '74, 158, 255');
  const mono = escHtml(profile?.monogram || '图');
  const items = favs.map((fav) => {
    const active = isCustom && ((cur?.activeFavoriteId && cur.activeFavoriteId === fav.id) || (fav.idbKey && cur?.idbKey === fav.idbKey) || (fav.url && cur?.url === fav.url));
    const media = fav.url
      ? `<img class="wuwa-avm-thumb-img" src="${escHtml(fav.url)}" alt="${escHtml(fav.label || '收藏头像')}" loading="lazy" decoding="async">`
      : fav.idbKey
        ? `<img class="wuwa-avm-thumb-img" data-idb-key="${escHtml(fav.idbKey)}" data-idb-pending="1" alt="${escHtml(fav.label || '收藏头像')}" loading="lazy" decoding="async">`
        : `<span class="wuwa-avm-thumb-mono" style="background:rgb(${rgb});">${mono}</span>`;
    return `<div class="wuwa-avm-fav-item${active ? ' is-active' : ''}"><button type="button" class="wuwa-avm-fav-btn" data-action="avm-pick-fav" data-fav-id="${escHtml(fav.id)}" title="${escHtml(fav.label || '点击切换')}"><span class="wuwa-avm-thumb-box">${media}</span></button><button type="button" class="wuwa-avm-fav-del" data-action="avm-del-fav" data-fav-id="${escHtml(fav.id)}" aria-label="删除收藏" title="删除">×</button></div>`;
  }).join('');
  return `<div class="wuwa-avm-sec"><div class="wuwa-avm-sec-title">已收藏头像</div><div class="wuwa-avm-fav-strip">${items}</div></div>`;
}

/** 构建原地头像弹窗主体 HTML */
export function buildAvatarModalDialogHtml({ titleText, profile, cur, presets, isPresetActiveFn, swatches, curHex, urlInput, busyUpload, busyUrl, closeSvg, forceSquare = false }) {
  const tilesHtml = presets.map((t) => `<button type="button" class="wuwa-avm-preset-tile${isPresetActiveFn(t, cur) ? ' is-active' : ''}" data-action="avm-pick-preset" data-preset-id="${escHtml(t.id)}" title="${escHtml(t.label)}"><span class="wuwa-avm-thumb-box${!forceSquare && (t.avatarRatio === 'portrait' || t.mediaKind === 'video') ? ' is-portrait' : ''}" data-force-square="${forceSquare ? '1' : '0'}">${buildAvatarTileMediaHtml(t, profile)}</span><span class="wuwa-avm-tile-label">${escHtml(t.label)}</span></button>`).join('');
  const swatchesHtml = swatches.map((hex) => `<button type="button" class="wuwa-avm-swatch${curHex.toLowerCase() === hex.toLowerCase() ? ' is-active' : ''}" data-action="avm-set-color" data-val="${escHtml(hex)}" style="background:${escHtml(hex)};" aria-label="颜色 ${escHtml(hex)}"></button>`).join('');
  return (
    `<div class="wuwa-avm-head"><div class="wuwa-avm-title"><span class="wuwa-avm-dot" style="background:rgb(${escHtml(profile?.accentRgb || '74, 158, 255')});"></span><span>${escHtml(titleText)}</span></div><button type="button" class="wuwa-avm-close" data-action="avm-close" aria-label="关闭" title="关闭">${closeSvg}</button></div>` +
    '<div class="wuwa-avm-body">' +
    '  <div class="wuwa-avm-preview" id="wuwa-avm-preview" data-wuwa-dlg-preview="1" data-wuwa-dlg-preview-readonly="1"></div>' +
    `  <div class="wuwa-avm-sec"><div class="wuwa-avm-sec-title">可选形象</div><div class="wuwa-avm-preset-grid">${tilesHtml}</div></div>` +
    buildFavoritesStripHtml(cur, profile) +
    '  <div class="wuwa-avm-sec"><div class="wuwa-avm-sec-title">自定义图片</div><div class="wuwa-avm-custom-row">' +
    `    <button type="button" class="wuwa-avm-btn is-upload-drop" data-action="avm-pick-file"${busyUpload ? ' disabled' : ''}>${UPLOAD_SVG}<span>${busyUpload ? '上传中...' : '上传图片'}</span></button>` +
    '    <input type="file" id="wuwa-avm-file" accept="image/*" hidden data-action="avm-file-change">' +
    `    <div class="wuwa-avm-url-row"><input type="url" class="wuwa-avm-input" id="wuwa-avm-url" data-action="avm-url-input" placeholder="输入 https:// 图片链接" value="${escHtml(urlInput)}"><button type="button" class="wuwa-avm-btn is-primary" data-action="avm-apply-url"${busyUrl ? ' disabled' : ''}>${busyUrl ? '验证中' : '应用链接'}</button></div>` +
    '  </div><div class="wuwa-avm-crop-host" id="wuwa-avm-crop-host"></div></div>' +
    `  <div class="wuwa-avm-sec"><div class="wuwa-avm-sec-head"><span class="wuwa-avm-sec-title">主题色</span><button type="button" class="wuwa-avm-link-btn" data-action="avm-reset-color">默认色</button></div>` +
    `    <div class="wuwa-avm-swatches">${swatchesHtml}<input type="color" class="wuwa-avm-color-input" value="${escHtml(curHex)}" data-action="avm-color-input" aria-label="自定义主题色"></div></div>` +
    '</div>' +
    '<div class="wuwa-avm-foot"><button type="button" class="wuwa-avm-btn is-danger" data-action="avm-reset-all">恢复默认</button><button type="button" class="wuwa-avm-btn is-primary" data-action="avm-close">完成</button></div>'
  );
}

function fallbackTileVideo(vid) {
  let urls = []; try { urls = JSON.parse(vid.getAttribute('data-fallback-urls') || '[]'); } catch { urls = []; }
  const box = vid.parentElement;
  if (urls.length && vid.ownerDocument) {
    const img = vid.ownerDocument.createElement('img');
    const isCutout = isTransparentStandingUrl(urls[0]);
    img.className = `wuwa-avm-thumb-img${isCutout ? ' is-cutout-thumb' : ''}`; img.src = urls[0];
    img.alt = vid.getAttribute('aria-label') || '';
    if (vid.style?.objectPosition) img.style.objectPosition = isCutout ? '50% 6%' : vid.style.objectPosition;
    img.setAttribute('data-fallback-urls', JSON.stringify(urls.slice(1)));
    box?.classList?.toggle?.('is-portrait', box?.getAttribute?.('data-force-square') !== '1' && isPortraitStaticUrl(urls[0]));
    vid.replaceWith(img);
  } else { box?.classList?.remove?.('is-portrait'); vid.remove(); }
}

/** 处理弹窗缩略图 `<source>` / `<video>` 末源降级与 `<img>` 备选链切换 */
export function handleAvatarTileMediaError(ev) {
  const el = asElement(ev?.target);
  if (!el || el.closest?.('.wuwa-dlg-card')) return;
  if (el.classList?.contains?.('fx-ma-actor-poster')) { el.remove(); return; }
  if (el.tagName === 'SOURCE') {
    if (el.nextElementSibling || el.parentElement?.tagName !== 'VIDEO') return;
    fallbackTileVideo(el.parentElement);
    return;
  }
  if (el.tagName === 'VIDEO') {
    if (el.getAttribute('data-video-source') === 'blob') {
      let directUrls = [];
      try { directUrls = JSON.parse(el.getAttribute('data-video-urls') || '[]'); } catch { directUrls = []; }
      if (directUrls.length > 0 && el.ownerDocument) {
        el.setAttribute('data-video-source', 'stream');
        el.removeAttribute('src');
        el.querySelectorAll?.('source')?.forEach((s) => s.remove?.());
        for (const u of directUrls) {
          const srcEl = el.ownerDocument.createElement('source');
          srcEl.src = u; srcEl.type = 'video/mp4';
          el.appendChild(srcEl);
        }
        try { el.load?.(); el.play?.()?.catch?.(() => {}); } catch { /* ignore */ }
        return;
      }
    }
    fallbackTileVideo(el);
    return;
  }
  if (el.tagName !== 'IMG') return;
  if (el.getAttribute('data-idb-pending') === '1' || (el.hasAttribute('data-idb-key') && !el.getAttribute('src'))) return;
  let urls = []; try { urls = JSON.parse(el.getAttribute('data-fallback-urls') || '[]'); } catch { urls = []; }
  if (urls.length) {
    const next = urls.shift(); el.setAttribute('data-fallback-urls', JSON.stringify(urls));
    if (next) {
      const box = el.parentElement;
      const isCutout = isTransparentStandingUrl(next);
      el.classList?.toggle?.('is-cutout-thumb', isCutout);
      el.style.objectPosition = isCutout ? '50% 6%' : '';
      box?.classList?.toggle?.('is-portrait', box?.getAttribute?.('data-force-square') !== '1' && isPortraitStaticUrl(next));
      el.src = next; return;
    }
  }
  el.remove();
}

const CROP_VIEW_PX = 240;
const CROP_EXPORT_PX = 360;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

/** 检测图片文件是否为 GIF 或动态 WebP（动图应直传保留帧，不走静态裁切） */
export async function isAnimatedImageFile(file) {
  if (!file) return false;
  const mime = String(file.type || '').toLowerCase();
  if (mime === 'image/gif') return true;
  if (mime !== 'image/webp') return false;
  try {
    const slice = typeof file.slice === 'function' ? file.slice(0, 4096) : file;
    const bytes = new Uint8Array(await slice.arrayBuffer());
    if (bytes.length < 16) return false;
    const isRiff = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
    const isWebp = bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    if (!isRiff || !isWebp) return false;
    if (bytes.length >= 21 && bytes[12] === 0x56 && bytes[13] === 0x50 && bytes[14] === 0x38 && bytes[15] === 0x58 && (bytes[20] & 0x02)) {
      return true;
    }
    for (let i = 12; i <= bytes.length - 4; i++) {
      if (bytes[i] === 0x41 && bytes[i + 1] === 0x4e && bytes[i + 2] === 0x49 && bytes[i + 3] === 0x4d) return true;
    }
  } catch { /* ignore */ }
  return false;
}

function loadImageFromFile(file, win) {
  return new Promise((resolve, reject) => {
    const UrlApi = win?.URL || globalThis.URL;
    const ImgCtor = win?.Image || globalThis.Image;
    if (!ImgCtor) { reject(new Error('当前环境不支持图片裁切')); return; }
    let objectUrl = '';
    const cleanup = () => {
      if (objectUrl && UrlApi?.revokeObjectURL) {
        try { UrlApi.revokeObjectURL(objectUrl); } catch { /* ignore */ }
        objectUrl = '';
      }
    };
    const img = new ImgCtor();
    img.addEventListener('load', () => {
      const w = Number(img.naturalWidth || img.width) || 0;
      const h = Number(img.naturalHeight || img.height) || 0;
      if (w <= 0 || h <= 0) { cleanup(); reject(new Error('无法读取图片尺寸')); return; }
      resolve({ img, width: w, height: h, cleanup });
    }, { once: true });
    img.addEventListener('error', () => { cleanup(); reject(new Error('图片加载失败')); }, { once: true });
    if (UrlApi?.createObjectURL) {
      objectUrl = UrlApi.createObjectURL(file);
      img.src = objectUrl;
    } else if (typeof FileReader !== 'undefined') {
      const reader = new FileReader();
      reader.addEventListener('load', () => { img.src = String(reader.result || ''); }, { once: true });
      reader.addEventListener('error', () => reject(new Error('图片读取失败')), { once: true });
      reader.readAsDataURL(file);
    } else {
      reject(new Error('无法读取本地图片'));
    }
  });
}

function exportCroppedBlob(canvas, doc) {
  return new Promise((resolve, reject) => {
    const out = doc.createElement('canvas');
    out.width = CROP_EXPORT_PX;
    out.height = CROP_EXPORT_PX;
    const ctx = out.getContext?.('2d');
    if (!ctx) { reject(new Error('画布初始化失败')); return; }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, CROP_EXPORT_PX, CROP_EXPORT_PX);
    if (typeof out.toBlob !== 'function') { reject(new Error('当前浏览器不支持裁切导出')); return; }
    out.toBlob((webpBlob) => {
      if (webpBlob && webpBlob.size > 0) { resolve(webpBlob); return; }
      out.toBlob((pngBlob) => {
        if (pngBlob && pngBlob.size > 0) resolve(pngBlob);
        else reject(new Error('裁切导出失败'));
      }, 'image/png');
    }, 'image/webp', 0.9);
  });
}

/**
 * 在指定容器内挂载交互式 Canvas 裁切面板
 * @param {File|Blob} file
 * @param {{ doc: Document, mountEl: HTMLElement, onConfirm: (blob: Blob) => Promise<void>|void, onCancel: () => void }} opts
 * @returns {{ dispose: () => void }}
 */
export function mountAvatarCropper(file, { doc, mountEl, onConfirm, onCancel, onError } = {}) {
  const store = new DisposableStore();
  let disposed = false;
  let imgCleanup = null;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    store.dispose();
    if (imgCleanup) { imgCleanup(); imgCleanup = null; }
    if (mountEl) mountEl.textContent = '';
  };

  if (!doc || !mountEl || !file) {
    return { dispose };
  }

  mountEl.innerHTML =
    '<div class="wuwa-avm-crop-card">' +
    '  <div class="wuwa-avm-crop-head"><span>拖动调整画面，滚轮或滑块缩放</span><button type="button" class="wuwa-avm-link-btn" data-crop-act="reset">重置</button></div>' +
    '  <div class="wuwa-avm-crop-stage">' +
    `    <canvas class="wuwa-avm-crop-canvas" width="${CROP_EXPORT_PX}" height="${CROP_EXPORT_PX}" style="width:${CROP_VIEW_PX}px;height:${CROP_VIEW_PX}px;"></canvas>` +
    '    <div class="wuwa-avm-crop-guide" aria-hidden="true"></div>' +
    '  </div>' +
    '  <div class="wuwa-avm-crop-zoom">' +
    '    <button type="button" class="wuwa-avm-step-btn" data-crop-act="zoom-out" aria-label="缩小">−</button>' +
    `    <input type="range" class="wuwa-avm-slider" min="${MIN_ZOOM}" max="${MAX_ZOOM}" step="0.05" value="1" data-crop-role="zoom" aria-label="缩放倍数">` +
    '    <button type="button" class="wuwa-avm-step-btn" data-crop-act="zoom-in" aria-label="放大">+</button>' +
    '    <span class="wuwa-avm-zoom-val" data-crop-role="zoom-val">1.0x</span>' +
    '  </div>' +
    '  <div class="wuwa-avm-crop-actions">' +
    '    <button type="button" class="wuwa-avm-btn" data-crop-act="cancel">取消</button>' +
    '    <button type="button" class="wuwa-avm-btn is-primary" data-crop-act="confirm">确认使用</button>' +
    '  </div>' +
    '</div>';

  const canvas = mountEl.querySelector('.wuwa-avm-crop-canvas');
  const zoomInput = mountEl.querySelector('[data-crop-role="zoom"]');
  const zoomValEl = mountEl.querySelector('[data-crop-role="zoom-val"]');
  const confirmBtn = mountEl.querySelector('[data-crop-act="confirm"]');
  const ctx = canvas?.getContext?.('2d');
  const win = doc.defaultView || (typeof window !== 'undefined' ? window : globalThis);

  const state = { img: null, natW: 1, natH: 1, baseScale: 1, zoom: 1, offsetX: 0, offsetY: 0, busy: false };

  const clampOffsets = () => {
    const drawW = state.natW * state.baseScale * state.zoom;
    const drawH = state.natH * state.baseScale * state.zoom;
    const maxX = Math.max(0, (drawW - CROP_EXPORT_PX) / 2);
    const maxY = Math.max(0, (drawH - CROP_EXPORT_PX) / 2);
    state.offsetX = Math.max(-maxX, Math.min(maxX, state.offsetX));
    state.offsetY = Math.max(-maxY, Math.min(maxY, state.offsetY));
  };

  const redraw = () => {
    if (!ctx || !state.img) return;
    clampOffsets();
    const drawW = state.natW * state.baseScale * state.zoom;
    const drawH = state.natH * state.baseScale * state.zoom;
    const dx = (CROP_EXPORT_PX - drawW) / 2 + state.offsetX;
    const dy = (CROP_EXPORT_PX - drawH) / 2 + state.offsetY;
    ctx.clearRect(0, 0, CROP_EXPORT_PX, CROP_EXPORT_PX);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(state.img, dx, dy, drawW, drawH);
    if (zoomInput && Number(zoomInput.value) !== state.zoom) zoomInput.value = String(state.zoom);
    if (zoomValEl) zoomValEl.textContent = `${state.zoom.toFixed(1)}x`;
  };

  const setZoom = (nextZoom) => {
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(Number(nextZoom) * 20) / 20));
    if (!Number.isFinite(clamped)) return;
    const ratio = clamped / (state.zoom || 1);
    state.zoom = clamped;
    state.offsetX *= ratio;
    state.offsetY *= ratio;
    redraw();
  };

  const resetView = () => {
    state.zoom = 1;
    state.offsetX = 0;
    state.offsetY = 0;
    redraw();
  };

  let drag = null;
  if (canvas) {
    store.listen(canvas, 'pointerdown', (ev) => {
      if (!state.img || state.busy) return;
      ev.preventDefault?.();
      try { canvas.setPointerCapture?.(ev.pointerId); } catch { /* ignore */ }
      drag = { x: Number(ev.clientX) || 0, y: Number(ev.clientY) || 0, ox: state.offsetX, oy: state.offsetY };
    });
    store.listen(canvas, 'pointermove', (ev) => {
      if (!drag) return;
      const ratio = CROP_EXPORT_PX / CROP_VIEW_PX;
      state.offsetX = drag.ox + ((Number(ev.clientX) || 0) - drag.x) * ratio;
      state.offsetY = drag.oy + ((Number(ev.clientY) || 0) - drag.y) * ratio;
      redraw();
    });
    const endDrag = () => { drag = null; };
    store.listen(canvas, 'pointerup', endDrag);
    store.listen(canvas, 'pointercancel', endDrag);
    store.listen(canvas, 'wheel', (ev) => {
      if (!state.img || state.busy) return;
      ev.preventDefault?.();
      const delta = (Number(ev.deltaY) || 0) < 0 ? 0.15 : -0.15;
      setZoom(state.zoom + delta);
    }, { passive: false });
  }

  if (zoomInput) {
    store.listen(zoomInput, 'input', () => setZoom(zoomInput.value));
  }

  store.listen(mountEl, 'click', (ev) => {
    const btn = ev.target?.closest?.('[data-crop-act]');
    if (!btn || state.busy) return;
    const act = btn.getAttribute('data-crop-act');
    if (act === 'reset') { resetView(); return; }
    if (act === 'zoom-out') { setZoom(state.zoom - 0.2); return; }
    if (act === 'zoom-in') { setZoom(state.zoom + 0.2); return; }
    if (act === 'cancel') { dispose(); onCancel?.(); return; }
    if (act === 'confirm' && canvas && state.img) {
      state.busy = true;
      if (confirmBtn) { confirmBtn.disabled = true; confirmBtn.textContent = '处理中...'; }
      exportCroppedBlob(canvas, doc)
        .then((blob) => { if (!disposed) return onConfirm?.(blob); })
        .catch(() => {
          state.busy = false;
          if (confirmBtn && !disposed) { confirmBtn.disabled = false; confirmBtn.textContent = '确认使用'; }
        });
    }
  });

  loadImageFromFile(file, win).then(({ img, width, height, cleanup }) => {
    if (disposed) { cleanup(); return; }
    imgCleanup = cleanup;
    state.img = img;
    state.natW = width;
    state.natH = height;
    state.baseScale = Math.max(CROP_EXPORT_PX / width, CROP_EXPORT_PX / height);
    if (height > width) {
      const drawH = height * state.baseScale;
      state.offsetY = Math.min((drawH - CROP_EXPORT_PX) / 2, (drawH - CROP_EXPORT_PX) * 0.25);
    }
    redraw();
  }).catch((err) => {
    if (!disposed) { dispose(); onError?.(err); onCancel?.(); }
  });

  return { dispose };
}
