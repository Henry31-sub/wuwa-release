/**
 * @file custom-portrait-panel.js
 * @description 设置页自定义立绘列表渲染、上传替换与全量恢复默认
 */

import { escHtml } from '../../../shared/utils/dom.js';
import { buildAssetFallbackChain } from '../../../shared/utils/cdn-image.js';
import { PORTRAIT_MAP, ROVER_GENDER_PORTRAITS, findAltPortrait } from '../data/portraits.js';
import { ROVER_CUSTOM_KEYS } from '../core/portrait-rover.js';
import { byId, getHostDocument } from '../core/dom-scope.js';
import { state, saveSettings, toast } from '../core/state-settings.js';
import { openConfirmModal } from './edit-modal.js';
import {
  getCustomPortraitArray,
  saveCustomPortrait,
  deleteCustomPortrait,
  clearPortraitCache,
  updateCacheStatus,
} from '../core/portrait-db.js';
import { disposePortraitCache, portraitToBlobUrl } from '../core/portrait-pool-edges.js';
import { invalidateTabSignature } from '../core/render-signatures.js';

let previewSeq = 0;

function getSelectablePortraitLabel(key) {
  return key === '漂泊者' ? '漂泊者（旧版通用）' : key;
}

export function getSelectablePortraitKeys() {
  const keys = [];
  for (const key of Object.keys(PORTRAIT_MAP)) {
    if (key === '漂泊者') {
      keys.push(ROVER_CUSTOM_KEYS.m, ROVER_CUSTOM_KEYS.f);
      if (state.customPortraitConfig?.['漂泊者']) keys.push('漂泊者');
    } else if (!keys.includes(key)) {
      keys.push(key);
    }
  }
  return keys;
}

export function getDefaultPortraitPreviewUrl(name) {
  if (name === ROVER_CUSTOM_KEYS.m) return ROVER_GENDER_PORTRAITS.m;
  if (name === ROVER_CUSTOM_KEYS.f) return ROVER_GENDER_PORTRAITS.f;
  return PORTRAIT_MAP[name] || '';
}

function resolveDefaultThumbSrc(name) {
  const raw = getDefaultPortraitPreviewUrl(name);
  if (!raw) return '';
  const chain = buildAssetFallbackChain(raw);
  return chain[0] || raw;
}

function pickLatestCustomMedia(key) {
  const cached = key && state.customPortraitCache?.[key];
  if (Array.isArray(cached) && cached.length > 0) return cached[cached.length - 1];
  return cached || null;
}

function hydrateCustomThumb(img, customKey, fallbackSrc, seq) {
  if (!img) return;
  const applyMedia = async (media) => {
    if (seq !== previewSeq || !img.isConnected) return;
    if (!media) {
      if (fallbackSrc) { img.src = fallbackSrc; img.hidden = false; }
      else img.hidden = true;
      return;
    }
    const url = await portraitToBlobUrl(media);
    if (seq !== previewSeq || !img.isConnected) return;
    if (url) { img.src = url; img.hidden = false; }
    else if (fallbackSrc) { img.src = fallbackSrc; img.hidden = false; }
    else img.hidden = true;
  };
  const cached = pickLatestCustomMedia(customKey);
  if (cached) { void applyMedia(cached); return; }
  void getCustomPortraitArray(customKey).then((arr) => {
    const media = Array.isArray(arr) && arr.length > 0 ? arr[arr.length - 1] : null;
    return applyMedia(media);
  });
}

export function renderCustomCharPanel(name) {
  const panel = byId('custom-char-panel');
  if (!panel) return;
  const mySeq = ++previewSeq;
  if (!name) {
    panel.innerHTML = '';
    return;
  }
  const hasCustom = Boolean(state.customPortraitConfig[name]);
  const isLegacyInherited =
    !hasCustom &&
    (name === ROVER_CUSTOM_KEYS.m || name === ROVER_CUSTOM_KEYS.f) &&
    Boolean(state.customPortraitConfig['漂泊者']);
  const stateText = hasCustom ? '已自定义' : (isLegacyInherited ? '沿用旧版通用立绘' : '默认立绘');
  const safeName = escHtml(name);
  const safeLabel = escHtml(getSelectablePortraitLabel(name));
  const defaultSrc = resolveDefaultThumbSrc(name);
  const customKey = hasCustom ? name : (isLegacyInherited ? '漂泊者' : '');
  const cachedMedia = customKey ? pickLatestCustomMedia(customKey) : null;
  const initialSrc = typeof cachedMedia === 'string' ? cachedMedia : (customKey ? '' : defaultSrc);

  let actionsHtml = '';
  if (hasCustom) {
    actionsHtml += `<span class="custom-upload-btn" data-action="upload-custom-portrait" data-char="${safeName}">重新上传</span>`;
    actionsHtml += `<span class="custom-reset-btn" data-action="reset-custom-portrait" data-char="${safeName}">恢复默认</span>`;
  } else {
    actionsHtml += `<span class="custom-upload-btn" data-action="upload-custom-portrait" data-char="${safeName}">上传图片</span>`;
  }

  panel.innerHTML =
    `<div class="custom-portrait-preview-card">` +
      `<img class="custom-portrait-thumb" src="${escHtml(initialSrc)}" alt=""${initialSrc ? '' : ' hidden'}>` +
      `<div class="custom-portrait-meta">` +
        `<span class="custom-portrait-name">${safeLabel}</span>` +
        `<span class="custom-portrait-state">${stateText}</span>` +
      `</div>` +
      `<div class="custom-portrait-actions">${actionsHtml}</div>` +
    `</div>`;

  const img = /** @type {HTMLImageElement | null} */ (panel.querySelector('.custom-portrait-thumb'));
  if (img) {
    img.addEventListener('error', () => { img.hidden = true; }, { once: true });
    if (customKey && typeof cachedMedia !== 'string') {
      hydrateCustomThumb(img, customKey, defaultSrc, mySeq);
    }
  }
}

export function renderCustomPortraitList() {
  const builtInKeys = getSelectablePortraitKeys();
  const sel = /** @type {HTMLSelectElement | null} */ (byId('custom-char-select'));
  const curVal = sel?.value || '';
  if (sel) {
    let opts = '<option value="">-- 选择角色 --</option>';
    for (const name of builtInKeys) {
      const label = getSelectablePortraitLabel(name);
      opts += `<option value="${escHtml(name)}">${escHtml(label)}${state.customPortraitConfig[name] ? ' ✦' : ''}</option>`;
    }
    sel.innerHTML = opts;
    sel.value = builtInKeys.includes(curVal) ? curVal : '';
  }

  const fitMode = /** @type {HTMLSelectElement | null} */ (byId('portrait-fit-mode'));
  if (fitMode) fitMode.value = state.portraitFitMode;
  renderCustomCharPanel(String(sel ? sel.value : curVal));

  let addedHtml = '';
  for (const trigger of Object.keys(state.customAddedPortraits)) {
    const safeTrig = escHtml(trigger);
    addedHtml += '<div class="custom-portrait-row">';
    addedHtml += `<input type="text" class="custom-trigger-input" value="${safeTrig}" disabled style="opacity:0.7">`;
    addedHtml += `<span class="custom-upload-btn" data-action="replace-custom-added" data-trigger="${safeTrig}">重新上传</span>`;
    addedHtml += `<span class="custom-delete-btn" data-action="delete-custom-added" data-trigger="${safeTrig}">删除</span>`;
    addedHtml += '</div>';
  }
  const addedList = byId('custom-added-list');
  if (addedList) addedList.innerHTML = addedHtml;
}

export function onCustomCharSelect(e) {
  if (e) e.stopPropagation();
  renderCustomCharPanel(/** @type {HTMLSelectElement} */ (e.target).value);
}

export function filterCustomCharSelect(e) {
  if (e) e.stopPropagation();
  const query = (/** @type {HTMLInputElement} */ (e.target).value || '').trim();
  const builtInKeys = getSelectablePortraitKeys();
  const sel = /** @type {HTMLSelectElement | null} */ (byId('custom-char-select'));
  if (!sel) return;
  const curVal = sel.value || '';
  let opts = '<option value="">-- 选择角色 --</option>';
  for (const name of builtInKeys) {
    const label = getSelectablePortraitLabel(name);
    if (!query || name.indexOf(query) >= 0 || label.indexOf(query) >= 0) {
      opts += `<option value="${escHtml(name)}">${escHtml(label)}${state.customPortraitConfig[name] ? ' ✦' : ''}</option>`;
    }
  }
  sel.innerHTML = opts;
  sel.value = curVal;
}

function pickLocalImageFile(onPicked) {
  const doc = getHostDocument() || document;
  const input = doc.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.addEventListener('change', async (ev) => {
    const file = /** @type {HTMLInputElement} */ (ev.target).files?.[0];
    if (!file) return;
    await onPicked(file);
  });
  input.click();
}

export function uploadCustomPortrait(e, name) {
  if (e) e.stopPropagation();
  if (!name) return;
  pickLocalImageFile(async (file) => {
    try {
      await saveCustomPortrait(name, file);
      state.customPortraitConfig[name] = true;
      if (!findAltPortrait(name)) state.portraitSwitchIndex[name] = 1;
      invalidateTabSignature('page-chars');
      saveSettings();
      renderCustomPortraitList();
      toast.success(`已更新「${name}」立绘`);
    } catch (err) {
      toast.error('上传失败：' + (err.message || err));
    }
  });
}

export async function resetCustomPortrait(e, name) {
  if (e) e.stopPropagation();
  if (!name) return;
  const ok = await openConfirmModal({
    title: '恢复默认立绘',
    message: `确定清除「${name}」的自定义立绘并恢复默认吗？`,
    confirmText: '恢复默认',
    danger: true,
  });
  if (!ok) return;
  await deleteCustomPortrait(name);
  delete state.customPortraitConfig[name];
  if (state.portraitSwitchIndex[name] && !findAltPortrait(name)) state.portraitSwitchIndex[name] = 0;
  invalidateTabSignature('page-chars');
  saveSettings();
  renderCustomPortraitList();
  toast.success(`已恢复「${name}」默认立绘`);
}

export function addCustomPortraitBtn(e) {
  if (e) e.stopPropagation();
  const triggerInput = /** @type {HTMLInputElement | null} */ (byId('new-custom-trigger'));
  const trigger = String(triggerInput?.value || '').trim();
  if (!trigger) {
    toast.warning('请输入触发词');
    return;
  }
  if (state.customAddedPortraits[trigger]) {
    toast.warning('该触发词已存在');
    return;
  }
  pickLocalImageFile(async (file) => {
    try {
      await saveCustomPortrait(trigger, file);
      state.customAddedPortraits[trigger] = true;
      saveSettings();
      if (triggerInput) triggerInput.value = '';
      renderCustomPortraitList();
      toast.success('自定义立绘已添加');
    } catch (err) {
      toast.error('上传失败：' + (err.message || err));
    }
  });
}

export function replaceCustomAdded(e, trigger) {
  if (e) e.stopPropagation();
  if (!trigger) return;
  pickLocalImageFile(async (file) => {
    try {
      await saveCustomPortrait(trigger, file);
      toast.success('立绘已替换');
    } catch (err) {
      toast.error('上传失败：' + (err.message || err));
    }
  });
}

export async function deleteCustomAdded(e, trigger) {
  if (e) e.stopPropagation();
  if (!trigger) return;
  const ok = await openConfirmModal({
    title: '删除自定义立绘',
    message: `确定删除触发词「${trigger}」的自定义立绘吗？`,
    confirmText: '删除',
    danger: true,
  });
  if (!ok) return;
  await deleteCustomPortrait(trigger);
  delete state.customAddedPortraits[trigger];
  saveSettings();
  renderCustomPortraitList();
  toast.success('已删除自定义立绘');
}

export async function resetAllSettingsBtn(e) {
  if (e) e.stopPropagation();
  const ok = await openConfirmModal({
    title: '清除缓存并恢复默认设置',
    message: '确定清除图片缓存并恢复默认设置吗？\n\n此操作将删除所有自定义立绘、自定义角色和图片缓存，不可撤销。',
    confirmText: '确认清除',
    danger: true,
  });
  if (!ok) return;
  await clearPortraitCache();
  disposePortraitCache();
  state.customPortraitCache = {};
  state.customPortraitConfig = {};
  state.portraitSwitchIndex = {};
  state.portraitStageChoice = {};
  state.customAddedPortraits = {};
  state.tabRendered['page-chars'] = false;
  invalidateTabSignature('page-chars');
  saveSettings();
  renderCustomPortraitList();
  await updateCacheStatus();
  toast.success('已清除缓存并恢复默认设置');
}
