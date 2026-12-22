/**
 * @file dialogue-media-cache.js
 * @description 正文美化动态头像视频非阻塞 IndexedDB 加速器 + 自定义上传头像 Blob/IDB 存储池
 */

import { getHostWin } from './host-env.js';
import { validateImageBlob } from '../../../shared/utils/image-validation.js';
import { openIdbStore } from './services/idb-kit.js';
import { createManagedBlobUrlPool, fetchWithTimeout } from './services/http-cache.js';
import { fnv1aHex } from './services/text-id-kit.js';
import { compressLocalImageFile, readFileAsDataUrl } from './moments-media.js';

const ensureVideoDbStores = (db) => {
  if (!db.objectStoreNames?.contains?.('videos')) db.createObjectStore('videos');
  if (!db.objectStoreNames?.contains?.('posters')) db.createObjectStore('posters');
};
const VIDEO_DB_CONFIG = Object.freeze({ dbName: 'wuwaDialogueVideoCacheDB', version: 2, storeName: 'videos', onUpgrade: ensureVideoDbStores });
const POSTER_DB_CONFIG = Object.freeze({ dbName: 'wuwaDialogueVideoCacheDB', version: 2, storeName: 'posters', onUpgrade: ensureVideoDbStores });
const AVATAR_DB_CONFIG = Object.freeze({ dbName: 'wuwaDialogueAvatarsDB', version: 1, storeName: 'avatars' });
const UPLOAD_CH_NAME = 'wuwa-dialogue-avatars';
const MAX_LIVE_BLOB_URLS = 80;
const MAX_LIVE_POSTER_URLS = 90;
const MAX_CONCURRENT_VIDEO_FETCH = 3;
const VIDEO_FETCH_TIMEOUT_MS = 6000;
const MIN_VIDEO_BYTES = 256;
const MIN_POSTER_BYTES = 64;
const MAX_ANIMATED_BYTES = 5 * 1024 * 1024;
const MAX_STATIC_BYTES = 20 * 1024 * 1024;

const videoStore = openIdbStore(VIDEO_DB_CONFIG);
const videoBlobPool = createManagedBlobUrlPool();
const lruKeys = [];
const inflightMap = new Map();

const posterStore = openIdbStore(POSTER_DB_CONFIG);
const posterBlobPool = createManagedBlobUrlPool();
const posterLruKeys = [];

let activeVideoFetches = 0;
let cacheEpoch = 0;
const videoFetchQueue = [];

const avatarIdb = openIdbStore(AVATAR_DB_CONFIG);
const avatarBlobPool = createManagedBlobUrlPool();
const avatarBlobLru = [];

const normalizeCacheKey = (k) => String(k || '').trim();
const normalizePosterKey = (k) => { const n = normalizeCacheKey(k); return n ? `p34:${n}` : ''; };

function touchLru(list, pool, key, maxSize = MAX_LIVE_BLOB_URLS) {
  const idx = list.indexOf(key);
  if (idx !== -1) list.splice(idx, 1);
  list.push(key);
  while (list.length > maxSize) {
    const evicted = list.shift();
    if (evicted && evicted !== key) pool.revoke(evicted);
  }
}

function drainVideoFetchQueue() {
  while (videoFetchQueue.length > 0) {
    const queued = videoFetchQueue.shift();
    try { queued?.cancel?.(); } catch { /* ignore */ }
  }
}

function withVideoFetchSlot(task, epoch) {
  return new Promise((resolve, reject) => {
    const run = () => {
      if (epoch !== cacheEpoch) { resolve(''); return; }
      activeVideoFetches += 1;
      Promise.resolve().then(task).then(resolve, reject).finally(() => {
        activeVideoFetches = Math.max(0, activeVideoFetches - 1);
        const next = videoFetchQueue.shift();
        if (next) next.run();
      });
    };
    if (activeVideoFetches < MAX_CONCURRENT_VIDEO_FETCH) run();
    else videoFetchQueue.push({ run, cancel: () => resolve('') });
  });
}

function registerVideoBlob(key, mp4Blob) {
  const url = videoBlobPool.create(key, mp4Blob);
  if (!url) return '';
  touchLru(lruKeys, videoBlobPool, key);
  return url;
}

/** 校验 MP4 ISO BMFF 容器魔数（ftyp / moov / mdat / free / wide），拦截 HTML 报错页与截断响应 */
function hasValidMp4Magic(bytes) {
  if (!bytes || bytes.length < 12) return false;
  const check = (off) => {
    if (off + 4 > bytes.length) return false;
    const tag = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
    return tag === 'ftyp' || tag === 'moov' || tag === 'mdat' || tag === 'free' || tag === 'wide';
  };
  return check(4) || check(8);
}

function wrapAsMp4Blob(raw) {
  if (!raw) return null;
  if (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) return new Blob([raw], { type: 'video/mp4' });
  if (typeof Blob !== 'undefined' && raw instanceof Blob) {
    return raw.type === 'video/mp4' ? raw : new Blob([raw], { type: 'video/mp4' });
  }
  return new Blob([raw], { type: 'video/mp4' });
}

function isAcceptableContentType(res) {
  const ct = String(res?.headers?.get?.('content-type') || '').toLowerCase();
  if (!ct) return true;
  if (ct.includes('text/html') || ct.includes('text/plain') || ct.includes('application/json') || ct.includes('xml')) return false;
  return ct.includes('video/') || ct.includes('octet-stream') || ct.includes('mp4');
}

function safeInvoke(cb, blobUrl) {
  if (typeof cb === 'function' && blobUrl) try { cb(blobUrl); } catch { /* ignore */ }
}

/** 同步 O(1) 查询内存 LRU 池中的动态视频 Blob URL（命中即 0ms 瞬开） */
export function getLiveVideoBlobUrl(cacheKey) {
  const key = normalizeCacheKey(cacheKey);
  if (!key || !videoBlobPool.has(key)) return '';
  touchLru(lruKeys, videoBlobPool, key);
  return videoBlobPool.get(key) || '';
}

/** 后台非阻塞预热与 IDB 缓存升级（绝不抛错、失败绝不影响正在流式播放的 <video><source>） */
export async function warmVideoInBackground(cacheKey, urls = [], onReadyBlobUrl, options = {}) {
  const key = normalizeCacheKey(cacheKey);
  if (!key) return '';

  const liveUrl = getLiveVideoBlobUrl(key);
  if (liveUrl) {
    safeInvoke(onReadyBlobUrl, liveUrl);
    return liveUrl;
  }

  const existing = inflightMap.get(key);
  if (existing) {
    if (typeof onReadyBlobUrl === 'function') existing.listeners.add(onReadyBlobUrl);
    return existing.promise;
  }

  const listeners = new Set();
  if (typeof onReadyBlobUrl === 'function') listeners.add(onReadyBlobUrl);
  const notifyAll = (blobUrl) => {
    if (!blobUrl) return;
    for (const cb of listeners) safeInvoke(cb, blobUrl);
    listeners.clear();
  };

  const epoch = cacheEpoch;
  const promise = (async () => {
    try {
      const cached = await videoStore.get(key);
      if (epoch !== cacheEpoch) return '';
      if (cached && typeof cached === 'object') {
        const size = Number(cached.size ?? cached.byteLength ?? 0);
        if (Number.isFinite(size) && size >= MIN_VIDEO_BYTES) {
          const mp4Blob = wrapAsMp4Blob(cached);
          const blobUrl = mp4Blob ? registerVideoBlob(key, mp4Blob) : '';
          if (blobUrl) { notifyAll(blobUrl); return blobUrl; }
        }
      }
    } catch { /* ignore IDB read errors */ }

    const mirrorList = Array.from(
      new Set((Array.isArray(urls) ? urls : []).map((u) => String(u || '').trim()).filter(Boolean))
    );
    if (mirrorList.length === 0 || epoch !== cacheEpoch) return '';
    const timeoutMs = Number.isFinite(options?.timeoutMs) ? options.timeoutMs : VIDEO_FETCH_TIMEOUT_MS;

    return await withVideoFetchSlot(async () => {
      for (const url of mirrorList) {
        if (epoch !== cacheEpoch) return '';
        try {
          const mp4Blob = await fetchWithTimeout(url, { timeoutMs, fetchFn: options?.fetchFn }, async (res) => {
            if (!res?.ok) throw new Error(`HTTP ${res?.status || 0}`);
            if (!isAcceptableContentType(res)) throw new Error('invalid_video_ct');
            const buf = await res.arrayBuffer();
            if (!buf || buf.byteLength < MIN_VIDEO_BYTES) throw new Error('video_too_small');
            if (!hasValidMp4Magic(new Uint8Array(buf, 0, Math.min(32, buf.byteLength)))) throw new Error('invalid_mp4_magic');
            return new Blob([buf], { type: 'video/mp4' });
          });
          if (epoch !== cacheEpoch) return '';
          try { await videoStore.put(key, mp4Blob); } catch { /* ignore IDB write error */ }
          if (epoch !== cacheEpoch) return '';
          const blobUrl = registerVideoBlob(key, mp4Blob);
          if (blobUrl) { notifyAll(blobUrl); return blobUrl; }
        } catch { /* 静默尝试下一镜像，绝不抛错 */ }
      }
      return '';
    }, epoch);
  })();

  const entry = { promise, listeners };
  inflightMap.set(key, entry);
  try { return await promise; } catch { return ''; } finally {
    if (inflightMap.get(key) === entry) inflightMap.delete(key);
  }
}

/** 兼容旧调用签名 */
export function getCachedVideoBlobUrl(roleKey, mirrorUrls = [], options = {}) {
  return warmVideoInBackground(roleKey, mirrorUrls, null, options);
}

/** 读取已缓存动态头像视频数量与总字节数 */
export async function getVideoCacheStats() {
  try {
    const items = await videoStore.getAll();
    let count = 0;
    let totalBytes = 0;
    for (const item of items || []) {
      const sz = Number(item?.size ?? item?.byteLength ?? 0);
      if (Number.isFinite(sz) && sz > 0) { count += 1; totalBytes += sz; }
    }
    return { count, totalBytes };
  } catch { return { count: 0, totalBytes: 0 }; }
}

function toPosterBlob(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const size = Number(raw.size ?? raw.byteLength ?? 0);
  if (!Number.isFinite(size) || size < MIN_POSTER_BYTES) return null;
  return raw instanceof ArrayBuffer || ArrayBuffer.isView(raw) ? new Blob([raw], { type: 'image/webp' }) : raw;
}

function registerPosterBlob(key, blob) {
  const url = posterBlobPool.create(key, blob);
  if (!url) return '';
  touchLru(posterLruKeys, posterBlobPool, key, MAX_LIVE_POSTER_URLS);
  return url;
}

/** 同步 O(1) 查询内存 LRU 池中的动态视频首帧 Poster Blob URL */
export function getLiveVideoPosterUrl(roleKey) {
  const key = normalizePosterKey(roleKey);
  if (!key || !posterBlobPool.has(key)) return '';
  touchLru(posterLruKeys, posterBlobPool, key, MAX_LIVE_POSTER_URLS);
  return posterBlobPool.get(key) || '';
}

/** 异步查询动态视频首帧 Poster Blob URL（内存优先 → IDB posters store） */
export async function getCachedVideoPosterUrl(roleKey) {
  const key = normalizePosterKey(roleKey);
  if (!key) return '';
  const live = getLiveVideoPosterUrl(roleKey);
  if (live) return live;
  const epoch = cacheEpoch;
  try {
    const outBlob = toPosterBlob(await posterStore.get(key));
    if (outBlob && epoch === cacheEpoch) return registerPosterBlob(key, outBlob);
  } catch { /* ignore IDB read errors */ }
  return '';
}

/** 落盘动态视频首帧 Poster Blob 至 IDB 并注册内存 LRU 池 */
export async function saveVideoPosterBlob(roleKey, blob) {
  const key = normalizePosterKey(roleKey);
  const outBlob = key ? toPosterBlob(blob) : null;
  if (!outBlob) return '';
  const epoch = cacheEpoch;
  try { await posterStore.put(key, outBlob); } catch { /* ignore IDB write error */ }
  return epoch === cacheEpoch ? registerPosterBlob(key, outBlob) : '';
}

function resetVideoMemoryState() {
  cacheEpoch += 1;
  drainVideoFetchQueue();
  inflightMap.clear();
  lruKeys.length = 0;
  videoBlobPool.revokeAll();
  posterLruKeys.length = 0;
  posterBlobPool.revokeAll();
}

/** 清空全部已缓存的动态头像视频、首帧缩略图与内存 ObjectURL */
export async function clearVideoCache() {
  resetVideoMemoryState();
  const [vOk, pOk] = await Promise.all([videoStore.clear().catch(() => false), posterStore.clear().catch(() => false)]);
  return Boolean(vOk || pOk);
}

/** 卸载时回收所有动态视频与首帧 ObjectURL 并关闭 IDB 连接 */
export function teardownDialogueMediaCache() {
  resetVideoMemoryState();
  videoStore.close().catch(() => {});
  posterStore.close().catch(() => {});
}

// ============================================================
// 自定义上传头像（服务器上传 / 本地 IDB 持久化与受控 Blob 池）
// ============================================================

export function sanitizeDialogueUploadPath(input) {
  const p = String(input || '').trim().replace(/^\/?/, '/');
  return /^\/user\/images\/wuwa-dialogue-avatars\/[\w.-]+\.(?:webp|gif|jpe?g|png)$/i.test(p) ? p : '';
}

async function isAnimatedWebpBlob(blob) {
  try {
    const b = new Uint8Array(await (typeof blob.slice === 'function' ? blob.slice(0, 4096) : blob).arrayBuffer());
    if (b.length < 16 || b[0] !== 0x52 || b[1] !== 0x49 || b[2] !== 0x46 || b[3] !== 0x46 ||
        b[8] !== 0x57 || b[9] !== 0x45 || b[10] !== 0x42 || b[11] !== 0x50) return false;
    if (b.length >= 21 && b[12] === 0x56 && b[13] === 0x50 && b[14] === 0x38 && b[15] === 0x58 && (b[20] & 0x02)) return true;
    for (let i = 12; i <= b.length - 4; i++) {
      if (b[i] === 0x41 && b[i + 1] === 0x4e && b[i + 2] === 0x49 && b[i + 3] === 0x4d) return true;
    }
  } catch { /* ignore */ }
  return false;
}

function trackAvatarLru(idbKey, blobUrl) {
  if (!idbKey || !blobUrl) return '';
  touchLru(avatarBlobLru, avatarBlobPool, idbKey);
  return blobUrl;
}

/** 清理自定义头像 IDB Blob 与受控 URL（始终返回 Promise<boolean>） */
export function deleteDialogueAvatarBlob(idbKey) {
  if (!idbKey || typeof idbKey !== 'string') return Promise.resolve(false);
  avatarBlobPool.revoke(idbKey);
  const idx = avatarBlobLru.indexOf(idbKey);
  if (idx !== -1) avatarBlobLru.splice(idx, 1);
  return avatarIdb.delete(idbKey).then(() => true).catch(() => false);
}

/** 上传自定义角色头像（GIF/动态 WebP 保留原帧；静态图限幅 512px WebP；优先服务器上传，回退 IDB） */
export async function uploadDialogueAvatarBlob(charKey, file) {
  if (!file || !/^image\//i.test(file.type || '')) throw new Error('请选择图片文件');
  if (!(await validateImageBlob(file))) throw new Error('无法读取该图片，请换一张重试');

  const mime = String(file.type || '').toLowerCase();
  const animated = mime === 'image/gif' || (mime === 'image/webp' && (await isAnimatedWebpBlob(file)));
  let uploadBlob = file;
  if (animated) {
    if (file.size > MAX_ANIMATED_BYTES) throw new Error('动图超过 5 MB，请选择更小的文件');
  } else {
    if (file.size > MAX_STATIC_BYTES) throw new Error('图片超过 20 MB，请选择更小的文件');
    try {
      const { blob, previewUrl } = await compressLocalImageFile(file, { maxSide: 512, quality: 0.88 });
      try { URL.revokeObjectURL(previewUrl); } catch { /* ignore */ }
      if (blob && blob.size > 0) uploadBlob = blob;
    } catch {
      if (file.size > MAX_ANIMATED_BYTES) throw new Error('图片处理失败，请换一张更小的图片');
    }
  }

  const finalMime = uploadBlob.type || mime || 'image/webp';
  const format = finalMime.includes('gif') ? 'gif' : finalMime.includes('png') ? 'png' : /jpe?g/.test(finalMime) ? 'jpg' : 'webp';
  const host = getHostWin();
  const ctx = host?.SillyTavern?.getContext?.();
  if (ctx?.getRequestHeaders && typeof host?.fetch === 'function') {
    try {
      const dataUrl = await readFileAsDataUrl(uploadBlob);
      const image = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const filename = `dlg-${fnv1aHex(charKey)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const res = await host.fetch('/api/images/upload', {
        method: 'POST', headers: ctx.getRequestHeaders(),
        body: JSON.stringify({ ch_name: UPLOAD_CH_NAME, filename, image, format }),
      });
      if (res?.ok) {
        const savedPath = sanitizeDialogueUploadPath((await res.json())?.path);
        if (savedPath) return { mode: 'custom-upload', url: savedPath, customUrl: savedPath, idbKey: '', mimeType: finalMime, animated };
      }
    } catch { /* fall through to IDB */ }
  }

  const idbKey = `dlg_av_${fnv1aHex(charKey)}_${Date.now().toString(36)}`;
  if (!(await avatarIdb.put(idbKey, uploadBlob))) throw new Error('头像保存失败，请重试');
  trackAvatarLru(idbKey, avatarBlobPool.create(idbKey, uploadBlob));
  return { mode: 'custom-upload', url: '', customUrl: '', idbKey, mimeType: finalMime, animated };
}

/** 按 IDB 键读取自定义上传头像的受控 Blob URL */
export async function resolveDialogueAvatarBlobUrl(idbKey) {
  if (!idbKey || typeof idbKey !== 'string') return '';
  if (avatarBlobPool.has(idbKey)) return trackAvatarLru(idbKey, avatarBlobPool.get(idbKey) || '');
  try {
    const blob = await avatarIdb.get(idbKey);
    if (!blob) return '';
    return trackAvatarLru(idbKey, typeof blob === 'string' ? avatarBlobPool.track(idbKey, blob) : avatarBlobPool.create(idbKey, blob));
  } catch { return ''; }
}

/** 卸载自定义头像 Blob 池并关闭 IDB */
export function teardownDialogueAvatarBlobStore() {
  avatarBlobPool.revokeAll();
  avatarBlobLru.length = 0;
  avatarIdb.close().catch(() => {});
}
