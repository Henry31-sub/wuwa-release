/**
 * @file miniapps-store.js
 * @description 终端小程序配置持久化（酒馆全局变量 + localStorage 镜像）、正文美化世界书联动与自定义头像/收藏夹存储
 */

import { safeLocalStorage, apiGetVariables, apiUpdateVariablesWith } from './host-env.js';
import { isRoverActorAlias, resolveCanonicalActorName } from '../../../shared/contracts/actor-identity.js';
import { WUWA_EVENTS, dispatchHostEvent } from '../../../shared/contracts/events.js';
import { enqueueWorldbookWrite, resolveTavernFn } from '../../../shared/bridge/tavern-api.js';
import { PLAYER_DIALOGUE_KEY, DIALOGUE_STYLE_PRESETS, DIALOGUE_STATIC_SOURCES } from '../data/dialogue-avatars-data.js';
import {
  sanitizeDialogueUploadPath, deleteDialogueAvatarBlob, uploadDialogueAvatarBlob,
  resolveDialogueAvatarBlobUrl, teardownDialogueAvatarBlobStore,
} from './dialogue-media-cache.js';

export const DIALOGUE_WORLDBOOK_ENTRY_NAME = '11_📌正文美化（可关）[mvu_plot]';
const DIALOGUE_WORLDBOOK_ENTRY_NAMES = new Set([
  DIALOGUE_WORLDBOOK_ENTRY_NAME, '11_📌正文美化（默认关）[mvu_plot]', '11_📌正文美化[mvu_plot]', '11_📌正文美化（默认开）[mvu_plot]',
]);
export const DEFAULT_DIALOGUE_BEAUTIFY_CFG = Object.freeze({
  enabled: true, stylePreset: 'theater', dynamicEnabled: true, defaultStaticSource: 'alt1',
  forceSquare: false, mergeConsecutive: true, fontScale: 100, themeMode: 'auto', customAvatars: Object.freeze({}),
});

const GLOBAL_SCOPE = Object.freeze({ type: 'global' });
const GLOBAL_VAR_KEY = 'wuwa_miniapps_config';
const LS_MIRROR_KEY = 'wuwa_miniapps_config_v1';
const MAX_FAVORITES_PER_CHAR = 12;
const VALID_STYLES = new Set(DIALOGUE_STYLE_PRESETS);
const VALID_STATIC_SOURCES = new Set(DIALOGUE_STATIC_SOURCES);
const VALID_THEMES = new Set(['auto', 'dark', 'light']);
const VALID_MODES = new Set(['default', 'dynamic', 'alt1', 'alt2', 'standing', 'avatar', 'persona', 'feixun-user', 'custom-upload', 'custom-url', 'monogram']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const STR_ENTRY_FIELDS = [
  ['form', 64], ['formId', 64], ['r2Form', 64], ['dynamicRole', 64],
  ['assetPath', 240], ['idbKey', 128], ['mimeType', 64], ['displayName', 48], ['activeFavoriteId', 64],
];

let cachedConfig = null;
let loadedOnce = false;
let lastPersistPromise = Promise.resolve();

const normalizeActorStoreKey = (k) => {
  const t = String(k || '').trim();
  return !t || t === PLAYER_DIALOGUE_KEY ? t : t === '漂泊者' ? PLAYER_DIALOGUE_KEY : isRoverActorAlias(t) ? t : resolveCanonicalActorName(t) || t;
};
const isSafeKey = (k) => {
  if (typeof k !== 'string') return false;
  const t = k.trim();
  if (!t || t.length > 120 || FORBIDDEN_KEYS.has(t)) return false;
  const norm = normalizeActorStoreKey(t);
  return Boolean(norm && norm.length <= 120 && !FORBIDDEN_KEYS.has(norm));
};
const ownAvatar = (map, key) => (map && Object.hasOwn(map, key) ? map[key] : undefined);
const isNonDefaultEntry = (e) => Boolean(e && (e.mode !== 'default' || e.customUrl || e.idbKey || e.accentHex || e.accentRgb || e.formId || e.r2Form || e.dynamicRole || e.favorites?.length));

function sanitizeImageUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const uploaded = sanitizeDialogueUploadPath(raw);
  if (uploaded) return uploaded;
  const relPath = raw.replace(/^\/?/, '/');
  if (raw.startsWith('/') && !relPath.includes('..') && !/[<>"'\r\n\\]/.test(relPath)) {
    if (/^\/user\/images\/(?:[\w.-]+\/)*[\w.-]+\.(?:webp|gif|jpe?g|png|avif)$/i.test(relPath)) return relPath;
    if (/^\/User Avatars\/[^?#/]+$/i.test(relPath)) return relPath;
  }
  if (!/^https?:\/\//i.test(raw)) return '';
  try { const u = new URL(raw); return u.username || u.password ? '' : u.href; } catch { return ''; }
}

function sanitizeFavoriteItem(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const url = typeof raw.url === 'string' ? sanitizeImageUrl(raw.url) : '';
  const idbKey = typeof raw.idbKey === 'string' ? raw.idbKey.trim().slice(0, 128) : '';
  if (!url && !idbKey) return null;
  const id = typeof raw.id === 'string' && raw.id.trim()
    ? raw.id.trim().slice(0, 64)
    : `fav_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id, url, idbKey,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 40) : '自定义头像',
    kind: raw.kind === 'upload' || (idbKey && !url) ? 'upload' : 'url',
    createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : Date.now(),
  };
}

function sanitizeCustomAvatarEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const entry = { mode: VALID_MODES.has(raw.mode) ? raw.mode : 'default' };
  for (const [f, max] of STR_ENTRY_FIELDS) {
    if (typeof raw[f] === 'string' && raw[f].trim()) entry[f] = raw[f].trim().slice(0, max);
  }
  const cleanUrl = sanitizeImageUrl(typeof raw.customUrl === 'string' && raw.customUrl ? raw.customUrl : raw.url);
  if (cleanUrl) { entry.url = cleanUrl; entry.customUrl = cleanUrl; }
  if (typeof raw.animated === 'boolean') entry.animated = raw.animated;
  for (const [k, min, max, isInt] of [['focalX', 0, 100, true], ['focalY', 0, 100, true], ['zoom', 1, 4, false]]) {
    if (raw[k] !== undefined && raw[k] !== null && raw[k] !== '') {
      const n = Number(raw[k]);
      if (Number.isFinite(n)) { const c = Math.max(min, Math.min(max, n)); entry[k] = isInt ? Math.round(c) : Math.round(c * 100) / 100; }
    }
  }
  if (typeof raw.accentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.accentHex.trim())) entry.accentHex = raw.accentHex.trim().toLowerCase();
  if (typeof raw.accentRgb === 'string' && /^\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}$/.test(raw.accentRgb.trim())) entry.accentRgb = raw.accentRgb.trim();
  if (Array.isArray(raw.favorites)) {
    const favs = [], seen = new Set();
    for (const item of raw.favorites) {
      const clean = sanitizeFavoriteItem(item);
      if (clean && !seen.has(clean.id)) { seen.add(clean.id); favs.push(clean); }
      if (favs.length >= MAX_FAVORITES_PER_CHAR) break;
    }
    if (favs.length > 0) entry.favorites = favs;
    if (entry.activeFavoriteId && !seen.has(entry.activeFavoriteId)) delete entry.activeFavoriteId;
  } else delete entry.activeFavoriteId;
  if (Number.isFinite(Number(raw.updatedAt))) entry.updatedAt = Number(raw.updatedAt);
  return entry;
}

function normalizeDialogueConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const scaleRaw = Number(src.fontScale);
  const customAvatars = {};
  const rawAvatars = src.customAvatars && typeof src.customAvatars === 'object' && !Array.isArray(src.customAvatars) ? src.customAvatars : {};
  const exactKeys = new Set();
  for (const [k, v] of Object.entries(rawAvatars)) {
    const clean = isSafeKey(k) ? sanitizeCustomAvatarEntry(v) : null;
    if (!clean) continue;
    const trimmed = k.trim(), norm = normalizeActorStoreKey(trimmed), isExact = trimmed === norm, prev = ownAvatar(customAvatars, norm);
    if (!prev || (isExact && !exactKeys.has(norm) && (isNonDefaultEntry(clean) || !isNonDefaultEntry(prev))) || (!isNonDefaultEntry(prev) && isNonDefaultEntry(clean))) {
      customAvatars[norm] = clean;
      if (isExact) exactKeys.add(norm);
    }
  }
  return {
    enabled: src.enabled !== false,
    stylePreset: VALID_STYLES.has(src.stylePreset) ? src.stylePreset : 'theater',
    dynamicEnabled: src.dynamicEnabled !== false,
    defaultStaticSource: VALID_STATIC_SOURCES.has(src.defaultStaticSource) ? src.defaultStaticSource : 'alt1',
    forceSquare: Boolean(src.forceSquare),
    mergeConsecutive: src.mergeConsecutive !== false,
    fontScale: Number.isFinite(scaleRaw) ? Math.max(80, Math.min(150, Math.round(scaleRaw))) : 100,
    themeMode: VALID_THEMES.has(src.themeMode) ? src.themeMode : 'auto',
    customAvatars,
  };
}

function cloneDialogueConfig(cfg) {
  const customAvatars = {};
  for (const [k, v] of Object.entries(cfg.customAvatars || {})) {
    customAvatars[k] = { ...v, ...(Array.isArray(v.favorites) ? { favorites: v.favorites.map((f) => ({ ...f })) } : {}) };
  }
  return { ...cfg, customAvatars };
}

function writeLocalMirror(cfg) {
  try { safeLocalStorage()?.setItem(LS_MIRROR_KEY, JSON.stringify({ dialogueBeautify: cfg })); } catch { /* ignore */ }
}

function readLocalMirror() {
  try {
    const raw = safeLocalStorage()?.getItem(LS_MIRROR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed.dialogueBeautify && typeof parsed.dialogueBeautify === 'object' ? parsed.dialogueBeautify : parsed;
  } catch { /* ignore */ }
  return null;
}

function readTavernGlobalPayload() {
  try {
    const vars = apiGetVariables(GLOBAL_SCOPE);
    if (vars && typeof vars === 'object' && !('then' in vars)) {
      const p = vars[GLOBAL_VAR_KEY];
      if (p && typeof p === 'object') return p.dialogueBeautify && typeof p.dialogueBeautify === 'object' ? p.dialogueBeautify : p;
    }
  } catch { /* ignore */ }
  return null;
}

function persistTavernGlobal(cfg) {
  const snapshot = cloneDialogueConfig(cfg);
  const task = (async () => {
    try {
      await apiUpdateVariablesWith((vars) => {
        const base = vars && typeof vars === 'object' ? { ...vars } : {};
        const prev = base[GLOBAL_VAR_KEY] && typeof base[GLOBAL_VAR_KEY] === 'object' ? { ...base[GLOBAL_VAR_KEY] } : {};
        prev.dialogueBeautify = snapshot;
        base[GLOBAL_VAR_KEY] = prev;
        return base;
      }, GLOBAL_SCOPE);
    } catch { /* ignore */ }
  })();
  lastPersistPromise = task;
  return task;
}

function commitConfig(nextCfg, eventMeta = null) {
  cachedConfig = normalizeDialogueConfig(nextCfg);
  loadedOnce = true;
  writeLocalMirror(cachedConfig);
  persistTavernGlobal(cachedConfig);
  const snapshot = cloneDialogueConfig(cachedConfig);
  const detail = eventMeta?.skipPanelRerender ? { config: snapshot, skipPanelRerender: true } : { config: snapshot };
  dispatchHostEvent(WUWA_EVENTS.DIALOGUE_BEAUTIFY_CHANGED || 'wuwa:dialogue-beautify-changed', detail);
  return cloneDialogueConfig(cachedConfig);
}

/** 加载小程序持久化配置（首次安装默认开启正文美化） */
export function loadMiniappsConfig() {
  const fromTavern = readTavernGlobalPayload();
  cachedConfig = normalizeDialogueConfig(fromTavern || readLocalMirror() || null);
  loadedOnce = true;
  if (fromTavern) writeLocalMirror(cachedConfig);
  return { dialogueBeautify: cloneDialogueConfig(cachedConfig) };
}

/** 获取当前正文美化配置（零拷贝只读快路径） */
export function peekDialogueBeautifyConfig() {
  if (!loadedOnce || !cachedConfig) loadMiniappsConfig();
  return cachedConfig;
}

/** 获取当前正文美化配置快照 */
export function getDialogueBeautifyConfig() {
  return cloneDialogueConfig(peekDialogueBeautifyConfig());
}

/** 更新正文美化配置并派发变更事件 */
export function updateDialogueBeautifyConfig(patch, opts = null) {
  const cur = getDialogueBeautifyConfig();
  const p = patch && typeof patch === 'object' ? { ...patch } : {};
  let customAvatars = cur.customAvatars;
  if (p.customAvatars && typeof p.customAvatars === 'object' && !Array.isArray(p.customAvatars)) {
    customAvatars = { ...cur.customAvatars };
    for (const [k, v] of Object.entries(p.customAvatars)) {
      if (!isSafeKey(k)) continue;
      const norm = normalizeActorStoreKey(k);
      if (v == null) delete customAvatars[norm];
      else customAvatars[norm] = v;
    }
  }
  return commitConfig({ ...cur, ...p, customAvatars }, opts);
}

/** 同步正文美化世界书提示词条目启用状态（串行写队列，非酒馆环境安全空操作） */
export async function syncDialogueWorldbookToggle(enabled) {
  const desired = Boolean(enabled);
  const getCharWb = resolveTavernFn('getCharWorldbookNames');
  const updateWb = resolveTavernFn('updateWorldbookWith');
  if (!getCharWb || !updateWb) return false;
  let bookName = '';
  try { bookName = String(getCharWb('current')?.primary || '').trim(); } catch { return false; }
  if (!bookName) return false;

  return enqueueWorldbookWrite(async () => {
    try {
      const getWb = resolveTavernFn('getWorldbook');
      if (getWb) {
        const entries = await getWb(bookName);
        if (Array.isArray(entries)) {
          const targets = entries.filter((e) => e && DIALOGUE_WORLDBOOK_ENTRY_NAMES.has(e.name));
          if (!targets.length) return false;
          if (targets.every((e) => Boolean(e.enabled) === desired)) return true;
        }
      }
      let matched = false;
      await updateWb(bookName, (wb) => {
        if (!Array.isArray(wb)) return wb;
        let changed = false;
        const next = wb.map((e) => {
          if (!e || !DIALOGUE_WORLDBOOK_ENTRY_NAMES.has(e.name)) return e;
          matched = true;
          if (Boolean(e.enabled) === desired) return e;
          changed = true;
          return { ...e, enabled: desired };
        });
        return changed ? next : wb;
      }, { render: 'immediate' });
      return matched;
    } catch { return false; }
  });
}
export { syncDialogueWorldbookToggle as syncDialogueWorldbookEnabled };

/** 切换正文美化主开关并同步世界书提示词条目 */
export async function setDialogueBeautifyEnabled(enabled) {
  const desired = Boolean(enabled);
  updateDialogueBeautifyConfig({ enabled: desired });
  await lastPersistPromise;
  return { ok: true, enabled: desired, worldbookSynced: await syncDialogueWorldbookToggle(desired) };
}

function collectEntryIdbKeys(entry) {
  const keys = new Set();
  if (entry?.idbKey) keys.add(entry.idbKey);
  if (Array.isArray(entry?.favorites)) for (const f of entry.favorites) if (f?.idbKey) keys.add(f.idbKey);
  return keys;
}

/** 清理未保存或已废弃的自定义头像 IDB Blob 与受控 URL（始终返回 Promise<boolean>） */
export function deleteCustomAvatarBlob(idbKey) { return deleteDialogueAvatarBlob(idbKey); }

export function setCustomDialogueAvatar(charKey, overridePatch, { replace = false } = {}) {
  if (!isSafeKey(charKey)) return getDialogueBeautifyConfig();
  const key = normalizeActorStoreKey(charKey);
  const cur = getDialogueBeautifyConfig();
  const prev = ownAvatar(cur.customAvatars, key) || {};
  const source = replace ? { ...(overridePatch || {}), updatedAt: Date.now() } : { ...prev, ...(overridePatch || {}), updatedAt: Date.now() };
  const nextEntry = sanitizeCustomAvatarEntry(source);
  const retained = collectEntryIdbKeys(nextEntry);
  for (const oldKey of collectEntryIdbKeys(prev)) if (!retained.has(oldKey)) deleteDialogueAvatarBlob(oldKey);
  const nextAvatars = { ...cur.customAvatars };
  if (nextEntry) nextAvatars[key] = nextEntry; else delete nextAvatars[key];
  return commitConfig({ ...cur, customAvatars: nextAvatars });
}

export function addDialogueAvatarFavorite(charKey, fav) {
  if (!isSafeKey(charKey)) return getDialogueBeautifyConfig();
  const key = normalizeActorStoreKey(charKey);
  const cleanFav = sanitizeFavoriteItem(fav);
  if (!cleanFav) return getDialogueBeautifyConfig();
  const cur = getDialogueBeautifyConfig();
  const prev = ownAvatar(cur.customAvatars, key) || { mode: 'default' };
  const list = Array.isArray(prev.favorites) ? prev.favorites.filter((f) => f && f.id !== cleanFav.id) : [];
  list.unshift(cleanFav);
  const evicted = list.splice(MAX_FAVORITES_PER_CHAR);
  const patch = {
    ...prev, favorites: list,
    ...(fav?.activate !== false ? { mode: cleanFav.kind === 'upload' ? 'custom-upload' : 'custom-url', url: cleanFav.url, customUrl: cleanFav.url, idbKey: cleanFav.idbKey, activeFavoriteId: cleanFav.id } : {}),
  };
  const next = setCustomDialogueAvatar(key, patch, { replace: true });
  const retained = collectEntryIdbKeys(ownAvatar(next.customAvatars, key));
  for (const item of evicted) if (item?.idbKey && !retained.has(item.idbKey)) deleteDialogueAvatarBlob(item.idbKey);
  return next;
}

export function removeDialogueAvatarFavorite(charKey, favId) {
  if (!isSafeKey(charKey) || !favId) return getDialogueBeautifyConfig();
  const key = normalizeActorStoreKey(charKey);
  const cur = getDialogueBeautifyConfig();
  const prev = ownAvatar(cur.customAvatars, key);
  if (!prev || !Array.isArray(prev.favorites)) return cur;
  const nextFavs = prev.favorites.filter((f) => f && f.id !== favId);
  const patch = { ...prev, favorites: nextFavs };
  if (prev.activeFavoriteId === favId) {
    const fb = nextFavs[0] || null;
    if (fb) {
      Object.assign(patch, { activeFavoriteId: fb.id, mode: fb.kind === 'upload' ? 'custom-upload' : 'custom-url', url: fb.url, customUrl: fb.url, idbKey: fb.idbKey });
    } else {
      delete patch.activeFavoriteId; delete patch.url; delete patch.customUrl; delete patch.idbKey;
      if (patch.mode === 'custom-upload' || patch.mode === 'custom-url') patch.mode = 'default';
    }
  }
  return setCustomDialogueAvatar(key, patch, { replace: true });
}

export function resetCustomDialogueAvatar(charKey) {
  if (!isSafeKey(charKey)) return getDialogueBeautifyConfig();
  const key = normalizeActorStoreKey(charKey);
  const cur = getDialogueBeautifyConfig();
  for (const k of collectEntryIdbKeys(ownAvatar(cur.customAvatars, key))) deleteDialogueAvatarBlob(k);
  const nextAvatars = { ...cur.customAvatars };
  delete nextAvatars[key];
  return commitConfig({ ...cur, customAvatars: nextAvatars });
}
export { resetCustomDialogueAvatar as clearCustomDialogueAvatar };

export function resetAllCustomDialogueAvatars(opts = null) {
  const cur = getDialogueBeautifyConfig();
  for (const entry of Object.values(cur.customAvatars || {})) for (const k of collectEntryIdbKeys(entry)) deleteDialogueAvatarBlob(k);
  return commitConfig({ ...cur, customAvatars: {} }, opts);
}

export async function uploadCustomDialogueAvatarFile(charKey, file) {
  if (!isSafeKey(charKey)) throw new Error('无效的角色名称');
  return uploadDialogueAvatarBlob(normalizeActorStoreKey(charKey), file);
}
export { uploadCustomDialogueAvatarFile as uploadCustomDialogueAvatar };

export function resolveCustomAvatarBlobUrl(idbKey) { return resolveDialogueAvatarBlobUrl(idbKey); }
export { resolveCustomAvatarBlobUrl as readCustomAvatarBlobUrl };

/** 卸载小程序存储运行时资源 */
export function teardownMiniappsStore() {
  teardownDialogueAvatarBlobStore();
  cachedConfig = null;
  loadedOnce = false;
}
