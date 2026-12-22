/**
 * @file ui/features/dialogue-avatar-editor.js
 * @description 正文美化头像选择器（双模式：终端内嵌 #fx-main-panel + overlay-stack / 正文楼层宿主弹窗）
 */

import { DisposableStore, asElement } from '../../../../shared/utils/dom.js';
import { resolveCanonicalActorName } from '../../../../shared/contracts/actor-identity.js';
import { validateImageSource } from '../../../../shared/utils/image-validation.js';
import * as hostEnv from '../../core/host-env.js';
import { getFxUserProfile } from '../../core/storage-config.js';
import { uiHooks } from '../../core/state.js';
import { cgState } from '../../core/cg-store.js';
import { getStoryWeight, readMvuSnapshot } from '../../core/services/mvu-bridge.js';
import * as avatarResolver from '../../core/dialogue-avatar-resolver.js';
import * as miniappsStore from '../../core/miniapps-store.js';
import { renderDialogueCardElement } from '../../core/dialogue-beautify.js';
import { injectDialogueBeautifyStyles, injectDialogueAvatarModalStyles } from '../styles-bundle.js';
import { attachBackdropClickGuard, CLOSE_X_SVG } from '../kit/dialog.js';
import { pushOverlay, closeOverlay } from '../kit/overlay-stack.js';
import { showToast } from '../kit/toast.js';
import { isAnimatedImageFile, mountAvatarCropper, buildAvatarModalDialogHtml, handleAvatarTileMediaError } from './dialogue-avatar-cropper.js';

const MODAL_ID = 'wuwa-dlg-avatar-modal';
const PRESET_COLORS = ['#4A9EFF', '#38BDF8', '#2F9E8F', '#6366F1', '#A855F7', '#EC4899', '#F59E0B', '#EF4444'];
const URL_ALLOWED_RE = /^(?:https?:\/\/[^\s"'<>]+|\/(?:user\/images|User Avatars)\/[^\s"'<>]+)$/i;

const modalState = {
  open: false, mountInPanel: false, mutated: false, charKey: '', displayName: '', doc: null, rootEl: null, prevFocus: null,
  store: null, cropper: null, presets: [], urlInput: '', busyUpload: false, busyUrl: false,
  onChanged: null, sessionSeq: 0, colorTimer: null, removeTimer: null, pausedBgVideos: [],
};

const getPlayerKey = () => avatarResolver.PLAYER_DIALOGUE_KEY || '__PLAYER__';
const disposeCropper = () => { if (modalState.cropper) { modalState.cropper.dispose(); modalState.cropper = null; } };
function releaseModalVideos(el) {
  el?.querySelectorAll?.('video')?.forEach((v) => { try { v.pause?.(); v.removeAttribute?.('src'); v.querySelectorAll?.('source')?.forEach((s) => s.remove?.()); v.load?.(); } catch { /* ignore */ } });
}
const lightenRgbTriple = (rgbStr, amount = 50) => {
  const p = String(rgbStr || '').split(',').map((n) => Number(n.trim()));
  return p.length >= 3 && p.every(Number.isFinite) ? p.slice(0, 3).map((c) => Math.min(255, Math.max(0, Math.round(c + amount)))).join(', ') : '';
};
const clearTimers = () => { if (modalState.colorTimer) { clearTimeout(modalState.colorTimer); modalState.colorTimer = null; } if (modalState.removeTimer) { clearTimeout(modalState.removeTimer); modalState.removeTimer = null; } };
const showModalNotice = (type, msg) => { const t = String(msg || '').trim(); if (t) { if (modalState.mountInPanel) showToast(t, { type }); else hostEnv.notify?.(type, t); } };
function buildContext(cfg, charKey = modalState.charKey) {
  return {
    customAvatars: cfg?.customAvatars || {}, dynamicEnabled: cfg?.dynamicEnabled !== false,
    stylePreset: cfg?.stylePreset || 'theater', defaultStaticSource: cfg?.defaultStaticSource || 'alt1', forceSquare: Boolean(cfg?.forceSquare),
    mvuSnapshot: readMvuSnapshot()?.statData || null, chatProfile: hostEnv.getChatProtagonistProfile?.() || null,
    userName: hostEnv.getPlayerName?.() || '', fxUserAvatar: getFxUserProfile()?.avatar || '',
    personaAvatarUrl: hostEnv.getTavernUserPersonaAvatar?.() || '', plotWeight: getStoryWeight(),
    ...(charKey && charKey !== getPlayerKey() ? { forceActorSlot: true } : {}),
  };
}

function resolveEditableKey(rawKey, cfg) {
  const clean = String(rawKey || '').trim();
  if (!clean) return '';
  const ctx = buildContext(cfg, '');
  if (typeof avatarResolver.resolveEditableActorKey === 'function') return avatarResolver.resolveEditableActorKey(clean, ctx) || clean;
  const pk = getPlayerKey();
  return (clean === pk || clean === '我' || clean === '主角' || clean === '玩家' || clean === '{{user}}' || (ctx.userName && clean === ctx.userName)) ? pk : (resolveCanonicalActorName(clean) || clean);
}

function resolveShellTheme(doc, mountInPanel) {
  if (!mountInPanel) return typeof hostEnv.detectHostChatTheme === 'function' ? hostEnv.detectHostChatTheme(doc) : 'dark';
  const p = doc?.getElementById?.('fx-main-panel')?.getAttribute?.('data-theme');
  return (p === 'dark' || p === 'light') ? p : (cgState.theme === 'dark' ? 'dark' : 'light');
}
const resolvePreviewTheme = (cfg, doc) => (typeof hostEnv.resolveDialogueTheme === 'function' ? hostEnv.resolveDialogueTheme(cfg, { doc }) : (cfg?.themeMode === 'light' ? 'light' : 'dark'));
const loadPresets = (charKey, ctx) => (avatarResolver.listCharacterAvatarPresets?.(charKey, ctx) || []).map((t, i) => ({
  ...t, id: String(t?.id || `${t?.mode || 'default'}_${i}`), mode: String(t?.mode || 'default'), label: String(t?.label || '默认').trim(),
}));

function isPresetActive(tile, cur) {
  const mode = String(cur?.mode || 'default');
  if (mode === 'custom-upload' || mode === 'custom-url' || tile.mode !== mode) return false;
  if (mode === 'default') return true;
  if (String(tile.formId || '') !== String(cur?.formId || '')) return false;
  if (tile.r2Form && String(cur?.r2Form || '默认') !== String(tile.r2Form || '默认')) return false;
  return !(tile.dynamicRole && cur?.dynamicRole && String(tile.dynamicRole) !== String(cur.dynamicRole));
}

const buildEntryKeepingMeta = (prev, patch) => ({
  ...patch,
  ...(!('accentHex' in patch) && prev?.accentHex ? { accentHex: prev.accentHex } : {}),
  ...(!('accentRgb' in patch) && prev?.accentRgb ? { accentRgb: prev.accentRgb } : {}),
  ...(!('favorites' in patch) && Array.isArray(prev?.favorites) && prev.favorites.length ? { favorites: prev.favorites.map((f) => ({ ...f })) } : {}),
});
function commitChange(toastMsg = '', toastType = 'success') {
  modalState.mutated = true; renderModalBody();
  if (!modalState.mountInPanel) { try { modalState.onChanged?.(); } catch { /* ignore */ } }
  if (toastMsg) showModalNotice(toastType, toastMsg);
}
function mountPreviewCard(rootEl, doc, cfg, ctx, profile) {
  const stage = rootEl?.querySelector?.('#wuwa-avm-preview');
  if (!stage || !doc) return;
  const theme = resolvePreviewTheme(cfg, doc);
  stage.setAttribute('data-wuwa-dlg-theme', theme); stage.textContent = '';
  const isPlayer = Boolean(profile?.isPlayer || modalState.charKey === getPlayerKey());
  const grp = {
    speaker: profile?.displayName || modalState.displayName || modalState.charKey,
    rawSpeaker: modalState.charKey, canonicalKey: profile?.canonicalKey || modalState.charKey, isPlayer,
    utterances: [{ preAction: '', speech: isPlayer ? '好，正好我也有些话想说。' : '风停了，先坐下歇息片刻吧。', translation: '', postAction: '' }],
  };
  const previewOpts = { ...ctx, profile, ...(modalState.charKey && modalState.charKey !== getPlayerKey() ? { forceActorSlot: true } : {}), theme, themeMode: theme, preview: true, observeVideo: false };
  const card = renderDialogueCardElement(doc, grp, { ...cfg, enabled: true }, previewOpts);
  if (card) stage.appendChild(card);
}

function saveFavoriteAndApply(charKey, { kind, url = '', idbKey = '', animated = false, label = '' }) {
  miniappsStore.addDialogueAvatarFavorite(charKey, { id: `fav_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, label: label || (kind === 'upload' ? '本地上传' : '网络图片'), kind, url, idbKey, animated: Boolean(animated), activate: true, createdAt: Date.now() });
}
function renderModalBody() {
  const { rootEl, doc, charKey, mountInPanel } = modalState;
  const dialogEl = rootEl?.querySelector?.('.wuwa-avm-dialog');
  if (!rootEl || !doc || !charKey || !dialogEl) return;
  const cfg = miniappsStore.getDialogueBeautifyConfig();
  const ctx = buildContext(cfg, charKey);
  rootEl.setAttribute('data-theme', resolveShellTheme(doc, mountInPanel));
  const profile = avatarResolver.resolveDialogueSpeakerProfile(charKey, ctx);
  const cur = cfg.customAvatars?.[charKey] || null;
  const presets = loadPresets(charKey, ctx);
  modalState.presets = presets;
  const isPlayer = charKey === getPlayerKey();
  const rawName = modalState.displayName || profile?.displayName || charKey;
  const cleanPlayerName = rawName && !/^我（.+）$/.test(rawName) ? rawName : '主角';
  const titleText = isPlayer ? `更换头像 · 我（${cleanPlayerName}）` : `更换头像 · ${rawName}`;
  const baseHex = profile?.accentHex || avatarResolver.rgbTupleToHex?.(profile?.accentRgb) || '#4A9EFF';
  const curHex = cur?.accentHex || baseHex;
  const swatches = [baseHex, ...PRESET_COLORS].filter((v, i, arr) => v && arr.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === i);
  releaseModalVideos(dialogEl);
  dialogEl.innerHTML = buildAvatarModalDialogHtml({
    titleText, profile, cur, presets, isPresetActiveFn: isPresetActive, swatches, curHex,
    urlInput: modalState.urlInput, busyUpload: modalState.busyUpload, busyUrl: modalState.busyUrl, closeSvg: CLOSE_X_SVG, forceSquare: Boolean(cfg.forceSquare),
  });
  dialogEl.querySelectorAll?.('.wuwa-avm-thumb-video')?.forEach((v) => { if ((Number(v.readyState) || 0) >= 2) v.classList?.add?.('is-loaded'); });
  dialogEl.querySelectorAll?.('.wuwa-avm-thumb-img')?.forEach((i) => { if (i.complete && (Number(i.naturalWidth) || 0) > 0) i.classList?.add?.('is-loaded'); });
  mountPreviewCard(rootEl, doc, cfg, ctx, profile);
  rootEl.querySelectorAll?.('img[data-idb-key]')?.forEach((img) => {
    const key = img.getAttribute('data-idb-key');
    if (!key) return;
    miniappsStore.resolveCustomAvatarBlobUrl(key).then((u) => {
      if (!img.isConnected) return;
      img.removeAttribute?.('data-idb-pending');
      if (u) img.src = u; else { img.removeAttribute?.('data-idb-key'); img.remove?.(); }
    }).catch(() => { if (img.isConnected) { img.removeAttribute?.('data-idb-pending'); img.removeAttribute?.('data-idb-key'); img.remove?.(); } });
  });
}

async function handleUploadBlob(fileOrBlob, { animated = false, label = '本地上传' } = {}) {
  const { charKey, sessionSeq } = modalState;
  if (!charKey || !fileOrBlob) return;
  modalState.busyUpload = true; renderModalBody();
  try {
    const res = await miniappsStore.uploadCustomDialogueAvatarFile(charKey, fileOrBlob);
    if (!modalState.open || modalState.sessionSeq !== sessionSeq) {
      if (res?.idbKey) Promise.resolve(miniappsStore.deleteCustomAvatarBlob?.(res.idbKey)).catch(() => {});
      return;
    }
    saveFavoriteAndApply(charKey, { kind: 'upload', url: String(res?.url || ''), idbKey: String(res?.idbKey || ''), animated: Boolean(res?.animated || animated), label });
    modalState.busyUpload = false;
    commitChange(animated ? '已应用动态图片' : '已应用自定义头像');
  } catch (err) {
    if (!modalState.open || modalState.sessionSeq !== sessionSeq) return;
    modalState.busyUpload = false; renderModalBody();
    const msg = String(err?.message || '').trim();
    showModalNotice('warning', /[\u4e00-\u9fff]/.test(msg) ? msg : '图片上传失败，请重试');
  }
}

async function handleModalAction(action, actEl) {
  const { charKey, rootEl } = modalState;
  if (!charKey) return;
  if (action === 'avm-close') { closeDialogueAvatarModal(); return; }
  if (action === 'avm-pick-preset') {
    const tile = modalState.presets.find((t) => t.id === (actEl?.getAttribute?.('data-preset-id') || ''));
    if (!tile) return;
    modalState.sessionSeq += 1; modalState.busyUrl = false; disposeCropper();
    const prev = miniappsStore.getDialogueBeautifyConfig().customAvatars?.[charKey] || null;
    const nextMode = tile.mode || 'default';
    miniappsStore.setCustomDialogueAvatar(charKey, buildEntryKeepingMeta(prev, {
      mode: nextMode, ...(tile.formId ? { formId: tile.formId } : {}), ...(tile.dynamicRole ? { dynamicRole: tile.dynamicRole } : {}),
      ...(tile.r2Form ? { r2Form: tile.r2Form } : {}),
    }), { replace: true });
    commitChange(`已切换为${tile.label}`);
    return;
  }
  if (action === 'avm-pick-fav') {
    const prev = miniappsStore.getDialogueBeautifyConfig().customAvatars?.[charKey] || null;
    const fav = (prev?.favorites || []).find((f) => f.id === (actEl?.getAttribute?.('data-fav-id') || ''));
    if (!fav) return;
    modalState.sessionSeq += 1; modalState.busyUrl = false; disposeCropper();
    miniappsStore.setCustomDialogueAvatar(charKey, buildEntryKeepingMeta(prev, {
      mode: fav.kind === 'upload' ? 'custom-upload' : 'custom-url',
      ...(fav.url ? { url: fav.url, customUrl: fav.url } : {}), ...(fav.idbKey ? { idbKey: fav.idbKey } : {}), ...(fav.animated ? { animated: true } : {}),
      activeFavoriteId: fav.id,
    }), { replace: true });
    commitChange('已切换收藏头像');
    return;
  }
  if (action === 'avm-del-fav') {
    const favId = actEl?.getAttribute?.('data-fav-id') || '';
    if (!favId) return;
    if (typeof miniappsStore.removeDialogueAvatarFavorite === 'function') miniappsStore.removeDialogueAvatarFavorite(charKey, favId);
    else {
      const prev = miniappsStore.getDialogueBeautifyConfig().customAvatars?.[charKey] || null;
      const target = (prev?.favorites || []).find((f) => f.id === favId);
      if (prev) {
        const nextFavs = (prev.favorites || []).filter((f) => f.id !== favId);
        const wasActive = prev.activeFavoriteId === favId || (target?.idbKey && prev.idbKey === target.idbKey);
        miniappsStore.setCustomDialogueAvatar(charKey, wasActive ? buildEntryKeepingMeta(prev, { mode: 'default', favorites: nextFavs }) : { ...prev, favorites: nextFavs }, { replace: true });
        if (target?.idbKey) Promise.resolve(miniappsStore.deleteCustomAvatarBlob(target.idbKey)).catch(() => {});
      }
    }
    commitChange('已移除该收藏', 'info');
    return;
  }
  if (action === 'avm-pick-file') { rootEl?.querySelector?.('#wuwa-avm-file')?.click?.(); return; }
  if (action === 'avm-apply-url') {
    const rawUrl = String(modalState.urlInput || rootEl?.querySelector?.('#wuwa-avm-url')?.value || '').trim();
    let hasCreds = false;
    if (/^https?:\/\//i.test(rawUrl)) { try { const u = new URL(rawUrl); hasCreds = Boolean(u.username || u.password); } catch { hasCreds = true; } }
    if (!rawUrl || rawUrl.includes('..') || hasCreds || !URL_ALLOWED_RE.test(rawUrl)) { showModalNotice('warning', '请输入有效的图片链接'); return; }
    const seq = modalState.sessionSeq;
    modalState.busyUrl = true; renderModalBody();
    const ok = await validateImageSource(rawUrl, { timeoutMs: 5000 });
    if (!modalState.open || modalState.sessionSeq !== seq) return;
    modalState.busyUrl = false;
    if (!ok) { renderModalBody(); showModalNotice('warning', '图片链接无法加载，请检查地址后重试'); return; }
    saveFavoriteAndApply(charKey, { kind: 'url', url: rawUrl, label: '网络图片' });
    modalState.urlInput = ''; commitChange('已应用图片链接');
    return;
  }
  if (action === 'avm-set-color' || action === 'avm-reset-color') {
    const next = { ...(miniappsStore.getDialogueBeautifyConfig().customAvatars?.[charKey] || { mode: 'default' }) };
    if (action === 'avm-reset-color') { delete next.accentHex; delete next.accentRgb; }
    else {
      const hex = String(actEl?.getAttribute?.('data-val') || '').trim();
      if (!hex) return;
      next.accentHex = hex;
      const rgb = avatarResolver.hexToRgbTuple?.(hex);
      if (rgb) next.accentRgb = rgb;
    }
    miniappsStore.setCustomDialogueAvatar(charKey, next, { replace: true });
    commitChange(action === 'avm-reset-color' ? '已恢复默认主题色' : '已更新主题色');
    return;
  }
  if (action === 'avm-reset-all') { modalState.sessionSeq += 1; modalState.busyUrl = false; disposeCropper(); miniappsStore.resetCustomDialogueAvatar(charKey); modalState.urlInput = ''; commitChange('已恢复默认形象'); }
}

function cleanupModalState() {
  clearTimers(); disposeCropper(); releaseModalVideos(modalState.rootEl);
  const { mountInPanel, mutated, pausedBgVideos, onChanged } = modalState;
  pausedBgVideos.forEach((v) => { try { if (v.isConnected) v.play?.()?.catch?.(() => {}); } catch { /* ignore */ } });
  if (modalState.store) { modalState.store.dispose(); modalState.store = null; }
  Object.assign(modalState, { open: false, mountInPanel: false, mutated: false, charKey: '', displayName: '', doc: null, rootEl: null, prevFocus: null, presets: [], urlInput: '', busyUpload: false, busyUrl: false, onChanged: null, pausedBgVideos: [] });
  if (mountInPanel && mutated) { try { onChanged?.(); uiHooks.renderMiniappsView?.({ preserveScroll: true }); } catch { /* ignore */ } }
}

export const isDialogueAvatarModalOpen = () => Boolean(modalState.open && modalState.rootEl?.isConnected);
export function teardownDialogueAvatarModal() { closeDialogueAvatarModal({ immediate: true }); try { hostEnv.getHostDoc()?.getElementById?.(MODAL_ID)?.remove?.(); } catch { /* ignore */ } }

export function closeDialogueAvatarModal({ immediate = false } = {}) {
  clearTimers();
  if (!modalState.open && !modalState.rootEl) return false;
  modalState.sessionSeq += 1;
  const { mountInPanel, rootEl, prevFocus, doc } = modalState;
  const syncRemove = Boolean(immediate || typeof doc?.defaultView?.getComputedStyle !== 'function');
  if (mountInPanel) {
    closeOverlay(MODAL_ID, { immediate: syncRemove, reason: 'close' });
    if (modalState.open || modalState.rootEl) cleanupModalState();
    return true;
  }
  cleanupModalState();
  if (rootEl) {
    rootEl.classList?.remove?.('is-open');
    if (syncRemove) rootEl.remove?.();
    else modalState.removeTimer = setTimeout(() => { modalState.removeTimer = null; rootEl.remove?.(); }, 260);
  }
  try { prevFocus?.focus?.(); } catch { /* ignore */ }
  return true;
}

function persistColorChoice(hex) {
  if (!modalState.open || !modalState.charKey || !hex) return;
  const prev = miniappsStore.getDialogueBeautifyConfig().customAvatars?.[modalState.charKey] || { mode: 'default' };
  const rgb = avatarResolver.hexToRgbTuple?.(hex);
  miniappsStore.setCustomDialogueAvatar(modalState.charKey, { ...prev, accentHex: hex, ...(rgb ? { accentRgb: rgb } : {}) }, { replace: true });
  modalState.mutated = true; if (!modalState.mountInPanel) { try { modalState.onChanged?.(); } catch { /* ignore */ } }
}

function bindModalEvents(backdrop, doc, store, mountInPanel) {
  const guard = attachBackdropClickGuard(backdrop, { store });
  store.listen(backdrop, 'error', handleAvatarTileMediaError, true);
  store.listen(backdrop, 'loadeddata', (ev) => { const el = asElement(ev?.target); if (el?.classList?.contains?.('wuwa-avm-thumb-video')) el.classList.add('is-loaded'); }, true);
  store.listen(backdrop, 'load', (ev) => { const el = asElement(ev?.target); if (el?.classList?.contains?.('wuwa-avm-thumb-img') || el?.classList?.contains?.('fx-ma-actor-poster')) el.classList.add('is-loaded'); }, true);
  store.listen(backdrop, 'click', (ev) => {
    if (ev.target === backdrop) { ev.stopPropagation(); if (guard.consume(ev)) closeDialogueAvatarModal(); return; }
    const actEl = asElement(ev.target)?.closest?.('[data-action]');
    if (actEl && backdrop.contains(actEl)) { ev.stopPropagation(); handleModalAction(actEl.getAttribute('data-action') || '', actEl).catch(() => {}); }
  });
  store.listen(backdrop, 'input', (ev) => {
    const actEl = asElement(ev.target)?.closest?.('[data-action]');
    const action = actEl?.getAttribute?.('data-action');
    if (action === 'avm-url-input') { modalState.urlInput = String(actEl.value || ''); return; }
    if (action !== 'avm-color-input') return;
    const hex = String(actEl.value || '').trim();
    if (!hex) return;
    const rgb = avatarResolver.hexToRgbTuple?.(hex);
    if (rgb) {
      const cardStyle = backdrop.querySelector?.('#wuwa-avm-preview .wuwa-dlg-card')?.style;
      cardStyle?.setProperty?.('--wuwa-c-rgb', rgb);
      const darkRgb = lightenRgbTriple(rgb, 50);
      if (darkRgb) cardStyle?.setProperty?.('--wuwa-c-dark-rgb', darkRgb);
      const dot = backdrop.querySelector?.('.wuwa-avm-dot');
      if (dot?.style) dot.style.background = `rgb(${rgb})`;
    }
    if (modalState.colorTimer) clearTimeout(modalState.colorTimer);
    const seq = modalState.sessionSeq;
    modalState.colorTimer = setTimeout(() => { modalState.colorTimer = null; if (modalState.open && modalState.sessionSeq === seq) persistColorChoice(hex); }, 120);
  });
  store.listen(backdrop, 'change', (ev) => {
    const colorEl = asElement(ev.target)?.closest?.('[data-action="avm-color-input"]');
    if (colorEl) {
      if (modalState.colorTimer) { clearTimeout(modalState.colorTimer); modalState.colorTimer = null; }
      const hex = String(colorEl.value || '').trim();
      if (hex) persistColorChoice(hex);
      return;
    }
    const actEl = asElement(ev.target)?.closest?.('[data-action="avm-file-change"]');
    const file = actEl?.files?.[0];
    if (actEl) actEl.value = '';
    if (!file) return;
    const seq = modalState.sessionSeq;
    isAnimatedImageFile(file).then((animated) => {
      if (!modalState.open || modalState.sessionSeq !== seq) return;
      if (animated) { handleUploadBlob(file, { animated: true, label: '本地动图' }); return; }
      const host = backdrop.querySelector('#wuwa-avm-crop-host');
      if (!host) { handleUploadBlob(file, { animated: false }); return; }
      disposeCropper();
      modalState.cropper = mountAvatarCropper(file, {
        doc, mountEl: host,
        onConfirm: async (blob) => { disposeCropper(); await handleUploadBlob(blob, { animated: false, label: '裁切头像' }); },
        onCancel: () => disposeCropper(),
        onError: () => showModalNotice('warning', '无法读取该图片，请换一张重试'),
      });
    }).catch(() => { if (modalState.open && modalState.sessionSeq === seq) handleUploadBlob(file, { animated: false }); });
  });
  store.listen(doc, 'keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    if (mountInPanel) { if (modalState.cropper) { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation?.(); disposeCropper(); } }
    else if (isDialogueAvatarModalOpen()) { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation?.(); if (modalState.cropper) disposeCropper(); else closeDialogueAvatarModal(); }
  }, true);
}

/** 打开角色头像选择与裁切弹窗（panel 态归回 #fx-main-panel，host 态原地浮于正文） */
export function openDialogueAvatarModal(charKey, { displayName = '', doc: customDoc = null, onChanged = null, hostMode = 'auto' } = {}) {
  clearTimers();
  const doc = customDoc || hostEnv.getHostDoc();
  const cleanKey = resolveEditableKey(charKey, miniappsStore.getDialogueBeautifyConfig());
  if (!cleanKey || !doc?.body) return false;
  const prevFocus = doc.activeElement || null;
  closeDialogueAvatarModal({ immediate: true });
  doc.getElementById?.(MODAL_ID)?.remove?.();
  injectDialogueBeautifyStyles(doc); injectDialogueAvatarModalStyles(doc);

  const panelEl = doc.getElementById?.('fx-main-panel');
  const panelShown = Boolean(panelEl && panelEl.isConnected && panelEl.style?.display !== 'none');
  const mountInPanel = hostMode === 'panel' ? Boolean(panelEl) : hostMode === 'auto' && panelShown && !panelEl.hasAttribute?.('data-pc-companion');
  const fxBackdrop = doc.getElementById?.('fx-backdrop');
  const container = mountInPanel ? panelEl : (fxBackdrop?.classList?.contains?.('fx-screen') ? fxBackdrop : doc.body);

  const backdrop = doc.createElement('div');
  backdrop.id = MODAL_ID; backdrop.inert = false;
  backdrop.className = `fx-modal fx-set-scope wuwa-avm-backdrop ${mountInPanel ? 'is-in-panel' : 'is-host-body'}`;
  backdrop.setAttribute('data-wuwa-dlg-modal', '1'); backdrop.setAttribute('data-dlg-size', 'lg');
  backdrop.setAttribute('role', 'dialog'); backdrop.setAttribute('aria-modal', 'true');
  backdrop.innerHTML = '<div class="fx-modal-content wuwa-avm-dialog" tabindex="-1"></div>';
  container.appendChild(backdrop);

  const store = new DisposableStore(); modalState.sessionSeq += 1;
  Object.assign(modalState, { open: true, mountInPanel, mutated: false, charKey: cleanKey, displayName: String(displayName || '').trim(), doc, rootEl: backdrop, prevFocus, store, urlInput: '', busyUpload: false, busyUrl: false, onChanged });
  renderModalBody(); bindModalEvents(backdrop, doc, store, mountInPanel);
  if (mountInPanel) {
    modalState.pausedBgVideos = [...(panelEl?.querySelectorAll?.('#fx-view-miniapps video') || [])].filter((v) => { if (v.paused) return false; try { v.pause?.(); return true; } catch { return false; } });
    pushOverlay({ id: MODAL_ID, el: backdrop, kind: 'modal', layer: 'modal', dismissible: true, closeOnBackdrop: true, removeOnClose: true, lockScrollEl: panelEl.querySelector?.('#fx-view-miniapps .fx-set-sub-scroll') || null, returnFocusEl: prevFocus, disposables: store, onClose: cleanupModalState });
  } else { backdrop.getBoundingClientRect?.(); backdrop.classList?.add?.('is-open'); }
  try { backdrop.querySelector?.('.wuwa-avm-dialog')?.focus?.(); } catch { /* ignore */ }
  return true;
}
