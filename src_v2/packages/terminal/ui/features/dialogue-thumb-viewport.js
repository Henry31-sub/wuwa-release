/**
 * @file ui/features/dialogue-thumb-viewport.js
 * @description 角色头像网格 WYSIWYG 视口动态视频调度器与同源 Blob 首帧 WebP 缩略图截帧器
 */

import {
  getLiveVideoBlobUrl,
  warmVideoInBackground,
  getLiveVideoPosterUrl,
  getCachedVideoPosterUrl,
  saveVideoPosterBlob,
} from '../../core/dialogue-media-cache.js';

const POSTER_W = 120;
const POSTER_H = 160;
const DEFAULT_FOCAL_Y = 12;
const parseSlotFocalY = (slot) => {
  const v = slot?.getAttribute?.('data-focal-y');
  return v !== '' && v != null && Number.isFinite(Number(v)) ? Number(v) : DEFAULT_FOCAL_Y;
};
const MAX_VIEWPORT_VIDEOS = 16;
const ENTER_DEBOUNCE_MS = 60;
const OFFSCREEN_TIMEOUT_MS = 4000;

const capturingRoles = new Set();

function releaseVideoEl(vid) {
  if (!vid) return;
  try {
    vid.pause?.();
    vid.removeAttribute?.('src');
    vid.querySelectorAll?.('source')?.forEach((s) => s.remove?.());
    vid.load?.();
    vid.remove?.();
  } catch { /* ignore */ }
}

function ensureSlotPosterImg(slot, posterUrl, focalY, doc) {
  if (!slot || !slot.isConnected || !posterUrl) return;
  let img = slot.querySelector?.('img.fx-ma-actor-poster');
  if (!img && doc?.createElement) {
    img = doc.createElement('img');
    img.className = 'fx-ma-actor-poster is-loaded';
    img.alt = '';
    img.style.objectPosition = `50% ${focalY}%`;
    const vid = slot.querySelector?.('video.fx-ma-actor-video');
    if (vid && slot.insertBefore) slot.insertBefore(img, vid);
    else slot.appendChild?.(img);
  }
  if (img) {
    if (img.src !== posterUrl) img.src = posterUrl;
    img.classList?.add?.('is-loaded');
  }
}

/** 从已解码的同源 Blob `<video>` 截第 0 帧 120×160（3:4）WebP 缩略图并存入 IDB posters store */
export function captureVideoFramePoster(roleKey, videoEl, { focalY = DEFAULT_FOCAL_Y, doc } = {}) {
  const key = String(roleKey || '').trim();
  if (!key || !videoEl || capturingRoles.has(key)) return Promise.resolve('');
  const existing = getLiveVideoPosterUrl(key);
  if (existing) return Promise.resolve(existing);
  if (videoEl.getAttribute?.('data-video-source') !== 'blob') return Promise.resolve('');
  const vw = Number(videoEl.videoWidth) || 0;
  const vh = Number(videoEl.videoHeight) || 0;
  if ((Number(videoEl.readyState) || 0) < 2 || vw <= 0 || vh <= 0) return Promise.resolve('');
  const hostDoc = doc || videoEl.ownerDocument;
  if (!hostDoc?.createElement) return Promise.resolve('');

  capturingRoles.add(key);
  return new Promise((resolve) => {
    try {
      const canvas = hostDoc.createElement('canvas');
      canvas.width = POSTER_W;
      canvas.height = POSTER_H;
      const ctx = canvas.getContext?.('2d');
      if (!ctx || typeof canvas.toBlob !== 'function') { capturingRoles.delete(key); resolve(''); return; }
      const targetRatio = POSTER_W / POSTER_H;
      let sx = 0, sy = 0, sw = vw, sh = vh;
      if (vw / vh > targetRatio) {
        sw = vh * targetRatio;
        sx = (vw - sw) / 2;
      } else {
        sh = vw / targetRatio;
        const fy = Math.max(0, Math.min(100, Number.isFinite(Number(focalY)) ? Number(focalY) : DEFAULT_FOCAL_Y));
        sy = Math.max(0, Math.min(vh - sh, (vh - sh) * (fy / 100)));
      }
      ctx.drawImage(videoEl, sx, sy, sw, sh, 0, 0, POSTER_W, POSTER_H);

      let blobDone = false;
      const blobTimer = setTimeout(() => {
        if (blobDone) return;
        blobDone = true;
        capturingRoles.delete(key);
        resolve('');
      }, 5000);
      const finishBlob = (blob) => {
        if (blobDone) return;
        blobDone = true;
        clearTimeout(blobTimer);
        if (!blob || blob.size < 64) { capturingRoles.delete(key); resolve(''); return; }
        Promise.resolve(saveVideoPosterBlob(key, blob))
          .then((url) => { capturingRoles.delete(key); resolve(url || ''); })
          .catch(() => { capturingRoles.delete(key); resolve(''); });
      };
      canvas.toBlob((webpBlob) => {
        if (webpBlob && webpBlob.size >= 64) { finishBlob(webpBlob); return; }
        canvas.toBlob((jpgBlob) => finishBlob(jpgBlob), 'image/jpeg', 0.8);
      }, 'image/webp', 0.78);
    } catch {
      capturingRoles.delete(key);
      resolve('');
    }
  });
}

/** 为角色头像网格挂载视口动态视频调度与同源首帧 Poster 水合，返回 dispose() */
export function mountActorThumbViewport(gridEl, scrollRootEl, { doc } = {}) {
  if (!gridEl) return () => {};
  const hostDoc = doc || gridEl.ownerDocument;
  const win = hostDoc?.defaultView || (typeof window !== 'undefined' ? window : globalThis);
  let disposed = false;
  const activeVideos = new Map();
  const pendingTimers = new Map();
  const visibleSlots = new Set();
  const offscreenQueue = [];
  const queuedOffscreenRoles = new Set();
  let offscreenBusy = false;
  let activeDetachedVid = null;
  let activeDetachedTimer = null;

  const pumpOffscreenQueue = () => {
    if (disposed || offscreenBusy || !offscreenQueue.length || !hostDoc?.createElement) return;
    const job = offscreenQueue.shift();
    if (!job) { pumpOffscreenQueue(); return; }
    if (getLiveVideoPosterUrl(job.role)) { queuedOffscreenRoles.delete(job.role); pumpOffscreenQueue(); return; }
    const liveUrl = getLiveVideoBlobUrl(job.role) || job.blobUrl;
    if (!liveUrl) { queuedOffscreenRoles.delete(job.role); pumpOffscreenQueue(); return; }
    offscreenBusy = true;
    const tv = hostDoc.createElement('video');
    tv.muted = true;
    tv.playsInline = true;
    tv.preload = 'auto';
    tv.setAttribute('data-video-source', 'blob');
    activeDetachedVid = tv;
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      queuedOffscreenRoles.delete(job.role);
      if (activeDetachedTimer) { clearTimeout(activeDetachedTimer); activeDetachedTimer = null; }
      releaseVideoEl(tv);
      if (activeDetachedVid === tv) activeDetachedVid = null;
      offscreenBusy = false;
      pumpOffscreenQueue();
    };
    activeDetachedTimer = setTimeout(done, OFFSCREEN_TIMEOUT_MS);
    tv.addEventListener?.('loadeddata', () => {
      if (disposed) { done(); return; }
      captureVideoFramePoster(job.role, tv, { focalY: job.focalY, doc: hostDoc }).then((posterUrl) => {
        if (!disposed && posterUrl) ensureSlotPosterImg(job.slot, posterUrl, job.focalY, hostDoc);
        done();
      }).catch(done);
    }, { once: true });
    tv.addEventListener?.('error', done, { once: true });
    tv.src = liveUrl;
    try { tv.load?.(); } catch { done(); }
  };

  const unmountSlotVideo = (slot) => {
    const t = pendingTimers.get(slot);
    if (t) { clearTimeout(t); pendingTimers.delete(slot); }
    const vid = activeVideos.get(slot);
    if (!vid) return;
    activeVideos.delete(slot);
    const role = slot.getAttribute?.('data-video-role') || '';
    const fy = parseSlotFocalY(slot);
    if (role && !getLiveVideoPosterUrl(role) && vid.getAttribute?.('data-video-source') === 'blob' && (Number(vid.readyState) || 0) >= 2) {
      captureVideoFramePoster(role, vid, { focalY: fy, doc: hostDoc }).then((url) => {
        if (!disposed && url) ensureSlotPosterImg(slot, url, fy, hostDoc);
      }).catch(() => {});
    }
    releaseVideoEl(vid);
  };

  const evictIfNeeded = () => {
    while (activeVideos.size >= MAX_VIEWPORT_VIDEOS) {
      let victim = null;
      for (const slot of activeVideos.keys()) {
        if (!visibleSlots.has(slot)) { victim = slot; break; }
      }
      if (!victim) victim = activeVideos.keys().next().value;
      if (!victim) break;
      unmountSlotVideo(victim);
    }
  };

  const mountSlotVideo = (slot) => {
    if (disposed || !slot?.isConnected || activeVideos.has(slot) || !hostDoc?.createElement) return;
    const role = slot.getAttribute?.('data-video-role') || '';
    let videoUrls = [];
    try { videoUrls = JSON.parse(slot.getAttribute?.('data-video-urls') || '[]'); } catch { videoUrls = []; }
    if (!videoUrls.length) return;
    evictIfNeeded();

    const fy = parseSlotFocalY(slot);
    const fallbackJson = slot.getAttribute?.('data-fallback-urls') || '[]';
    const label = slot.getAttribute?.('data-label') || '';
    const vid = hostDoc.createElement('video');
    vid.className = 'fx-ma-actor-video';
    vid.autoplay = true;
    vid.muted = true;
    vid.loop = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.setAttribute('autoplay', '');
    vid.setAttribute('muted', '');
    vid.setAttribute('loop', '');
    vid.setAttribute('playsinline', '');
    if (label) vid.setAttribute('aria-label', label);
    vid.setAttribute('data-video-urls', slot.getAttribute?.('data-video-urls') || '[]');
    vid.setAttribute('data-fallback-urls', fallbackJson);
    vid.style.objectPosition = `50% ${fy}%`;

    const onLoaded = () => {
      if (disposed || !vid.isConnected) return;
      vid.classList?.add?.('is-loaded');
      if (role && vid.getAttribute?.('data-video-source') === 'blob') {
        captureVideoFramePoster(role, vid, { focalY: fy, doc: hostDoc }).then((posterUrl) => {
          if (!disposed && posterUrl) ensureSlotPosterImg(slot, posterUrl, fy, hostDoc);
        }).catch(() => {});
      }
    };
    vid.addEventListener?.('loadeddata', onLoaded, { once: true });

    const liveBlob = role ? getLiveVideoBlobUrl(role) : '';
    if (liveBlob) {
      vid.setAttribute('data-video-source', 'blob');
      vid.src = liveBlob;
    } else {
      vid.setAttribute('data-video-source', 'stream');
      for (const u of videoUrls) {
        const srcEl = hostDoc.createElement('source');
        srcEl.src = u;
        srcEl.type = 'video/mp4';
        vid.appendChild(srcEl);
      }
      if (role) {
        warmVideoInBackground(role, videoUrls, (blobUrl) => {
          if (disposed || !blobUrl) return;
          if (vid.isConnected && (Number(vid.readyState) || 0) < 2 && vid.getAttribute?.('data-video-source') === 'stream') {
            vid.querySelectorAll?.('source')?.forEach((s) => s.remove?.());
            vid.setAttribute('data-video-source', 'blob');
            vid.src = blobUrl;
            try { vid.load?.(); vid.play?.()?.catch?.(() => {}); } catch { /* ignore */ }
          } else if (!getLiveVideoPosterUrl(role) && !queuedOffscreenRoles.has(role)) {
            queuedOffscreenRoles.add(role);
            offscreenQueue.push({ role, blobUrl, focalY: fy, slot });
            pumpOffscreenQueue();
          }
        });
      }
    }

    slot.appendChild(vid);
    activeVideos.set(slot, vid);
    if ((Number(vid.readyState) || 0) >= 2) onLoaded();
    try { vid.play?.()?.catch?.(() => {}); } catch { /* ignore */ }
  };

  const slots = Array.from(gridEl.querySelectorAll?.('.fx-ma-actor-thumb.is-video-slot[data-video-role]') || []);
  for (const slot of slots) {
    const role = slot.getAttribute?.('data-video-role') || '';
    const fy = parseSlotFocalY(slot);
    if (!role || slot.querySelector?.('img.fx-ma-actor-poster')) continue;
    Promise.resolve(getCachedVideoPosterUrl(role)).then((posterUrl) => {
      if (!disposed && posterUrl) ensureSlotPosterImg(slot, posterUrl, fy, hostDoc);
    }).catch(() => {});
  }

  let io = null;
  const IOCtor = win?.IntersectionObserver || globalThis.IntersectionObserver;
  if (typeof IOCtor === 'function' && slots.length) {
    io = new IOCtor((entries) => {
      if (disposed) return;
      if (!gridEl.isConnected) { dispose(); return; }
      for (const entry of entries || []) {
        const slot = entry?.target;
        if (!slot) continue;
        if (entry.isIntersecting) {
          visibleSlots.add(slot);
          if (!activeVideos.has(slot) && !pendingTimers.has(slot)) {
            const timer = setTimeout(() => {
              pendingTimers.delete(slot);
              if (!disposed && visibleSlots.has(slot)) mountSlotVideo(slot);
            }, ENTER_DEBOUNCE_MS);
            pendingTimers.set(slot, timer);
          }
        } else {
          visibleSlots.delete(slot);
          unmountSlotVideo(slot);
        }
      }
    }, { root: scrollRootEl || null, rootMargin: '80px 0px', threshold: 0.01 });
    for (const slot of slots) io.observe(slot);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try { io?.disconnect?.(); } catch { /* ignore */ }
    io = null;
    for (const t of pendingTimers.values()) clearTimeout(t);
    pendingTimers.clear();
    visibleSlots.clear();
    offscreenQueue.length = 0;
    queuedOffscreenRoles.clear();
    if (activeDetachedTimer) { clearTimeout(activeDetachedTimer); activeDetachedTimer = null; }
    if (activeDetachedVid) { releaseVideoEl(activeDetachedVid); activeDetachedVid = null; }
    for (const vid of activeVideos.values()) releaseVideoEl(vid);
    activeVideos.clear();
  }

  return dispose;
}
