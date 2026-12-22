/**
 * @file core/miniapps-wiring.js
 * @description 小程序运行时装配、世界书开关对账、正文原地头像弹窗调度与热重载清理
 */

import { WUWA_EVENTS, listenHostEvent } from '../../../shared/contracts/events.js';
import { resolveTavernFn } from '../../../shared/bridge/tavern-api.js';
import * as hostEnv from './host-env.js';
import { getFxUserProfile } from './storage-config.js';
import { registerTerminalUiHooks, uiState } from './state.js';
import { getStoryWeight, readMvuSnapshot } from './services/mvu-bridge.js';
import {
  loadMiniappsConfig,
  getDialogueBeautifyConfig,
  updateDialogueBeautifyConfig,
  syncDialogueWorldbookToggle,
  teardownMiniappsStore,
} from './miniapps-store.js';
import { teardownDialogueMediaCache } from './dialogue-media-cache.js';
import {
  initDialogueBeautifyRuntime,
  refreshDialogueBeautify,
  teardownDialogueBeautifyRuntime,
} from './dialogue-beautify.js';
import {
  renderMiniappsView,
  handleMiniappsBack,
  getMiniappsHeaderTitle,
  openMiniappsSubView,
  syncDiscoverMiniappsPill,
  resetMiniappsHubState,
  cleanupMiniappsView,
} from '../ui/features/miniapps-hub.js';
import {
  openDialogueAvatarModal,
  closeDialogueAvatarModal,
  isDialogueAvatarModalOpen,
  teardownDialogueAvatarModal,
} from '../ui/features/dialogue-avatar-editor.js';

let themeObserver = null;
let themeDebounceTimer = null;
let themeCleanups = [];

const detectHostThemeSafe = () => (typeof hostEnv.detectHostChatTheme === 'function' ? hostEnv.detectHostChatTheme() : 'dark');

function disconnectThemeObserver() {
  if (themeDebounceTimer) {
    clearTimeout(themeDebounceTimer);
    themeDebounceTimer = null;
  }
  if (themeObserver) {
    try { themeObserver.disconnect(); } catch { /* ignore */ }
    themeObserver = null;
  }
  for (const fn of themeCleanups) {
    try { fn(); } catch { /* ignore */ }
  }
  themeCleanups = [];
}

function isMiniappsViewVisible() {
  return Boolean(
    !uiState.activeOverlayView &&
    uiState.activeRootTab === 'discover' &&
    uiState.activeDiscoverSubView === 'miniapps'
  );
}

/**
 * 初始化小程序与正文美化运行时，并在终端外壳登记相关 uiHooks
 */
export function initMiniappsWiring({ disposables, ensureApp, openDiscoverEntry } = {}) {
  const openSubViewWrapped = (opts = {}) => {
    if (typeof openDiscoverEntry === 'function') {
      return openDiscoverEntry('miniapps', (finalOpts) => openMiniappsSubView(finalOpts), opts);
    }
    ensureApp?.('miniapps');
    return openMiniappsSubView(opts);
  };

  /** 点击正文头像：直接在宿主文档原地弹出轻量头像选择窗，不打开或打断终端 */
  const openAvatarEditorInPlace = (actorKey, displayName = '') => {
    const cleanKey = String(actorKey || '').trim();
    if (!cleanKey) return false;
    return openDialogueAvatarModal(cleanKey, {
      displayName: String(displayName || '').trim(),
      hostMode: 'host',
      onChanged: () => {
        if (isMiniappsViewVisible()) renderMiniappsView({ preserveScroll: true });
      },
    });
  };

  registerTerminalUiHooks({
    renderMiniappsView,
    handleMiniappsBack,
    getMiniappsHeaderTitle,
    openMiniappsSubView: openSubViewWrapped,
    openMiniappsAvatarEditor: openAvatarEditorInPlace,
    closeDialogueAvatarModal,
    isDialogueAvatarModalOpen,
    syncDiscoverMiniappsPill,
    cleanupMiniappsView: () => cleanupMiniappsView(),
  });

  const loaded = loadMiniappsConfig();
  const initialEnabled = Boolean(loaded?.dialogueBeautify?.enabled ?? getDialogueBeautifyConfig()?.enabled);
  let lastTheme = detectHostThemeSafe();

  initDialogueBeautifyRuntime({
    onOpenActorEditor: openAvatarEditorInPlace,
    onAvatarClick: openAvatarEditorInPlace,
    getThemeMode: (force = false) => {
      if (force || !lastTheme) lastTheme = detectHostThemeSafe();
      return lastTheme;
    },
    getMvuSnapshot: () => readMvuSnapshot()?.statData || null,
    getChatProfile: () => hostEnv.getChatProtagonistProfile?.() || null,
    getChatProtagonistProfile: () => hostEnv.getChatProtagonistProfile?.() || null,
    getFxUserAvatar: () => getFxUserProfile()?.avatar || '',
    getPersonaAvatar: () => hostEnv.getTavernUserPersonaAvatar?.() || '',
    getPersonaAvatarUrl: () => hostEnv.getTavernUserPersonaAvatar?.() || '',
    getPlotWeight: () => getStoryWeight(),
    getUserName: () => hostEnv.getPlayerName(),
  });

  syncDialogueWorldbookToggle(initialEnabled).catch(() => {});

  listenHostEvent(disposables, WUWA_EVENTS.WORLDBOOK_SYNCED, () => {
    if (uiState.disposed) return;
    const latest = getDialogueBeautifyConfig();
    syncDialogueWorldbookToggle(Boolean(latest?.enabled)).catch(() => {});
  });

  listenHostEvent(disposables, WUWA_EVENTS.DIALOGUE_BEAUTIFY_CHANGED, (ev) => {
    if (uiState.disposed) return;
    const detail = ev?.detail;
    if (detail && !detail.config) {
      const patch = {};
      for (const k of ['enabled', 'stylePreset', 'dynamicEnabled', 'defaultStaticSource', 'forceSquare', 'mergeConsecutive', 'fontScale', 'themeMode']) {
        if (detail[k] !== undefined) patch[k] = detail[k];
      }
      if (Object.keys(patch).length > 0) {
        updateDialogueBeautifyConfig(patch);
        return;
      }
    }
    const inPanelModalOpen = Boolean(hostEnv.getHostDoc()?.querySelector?.('#wuwa-dlg-avatar-modal.is-in-panel.is-open'));
    if (!detail?.skipPanelRerender && !inPanelModalOpen && isMiniappsViewVisible()) renderMiniappsView({ preserveScroll: true });
  });

  disconnectThemeObserver();
  const hw = hostEnv.getHostWin();
  const doc = hostEnv.getHostDoc();
  const scheduleThemeSync = () => {
    if (uiState.disposed) return;
    if (themeDebounceTimer) clearTimeout(themeDebounceTimer);
    themeDebounceTimer = setTimeout(() => {
      themeDebounceTimer = null;
      if (uiState.disposed) return;
      const nextTheme = detectHostThemeSafe();
      if (nextTheme === lastTheme) return;
      lastTheme = nextTheme;
      if (getDialogueBeautifyConfig()?.themeMode === 'auto') {
        refreshDialogueBeautify(true);
        if (isMiniappsViewVisible()) renderMiniappsView({ preserveScroll: true });
      }
    }, 120);
  };
  if (doc && hw?.MutationObserver) {
    themeObserver = new hw.MutationObserver(scheduleThemeSync);
    const opts = { attributes: true };
    if (doc.documentElement) themeObserver.observe(doc.documentElement, opts);
    if (doc.body) themeObserver.observe(doc.body, opts);
  }
  const stCtx = hw?.SillyTavern?.getContext?.() || globalThis.SillyTavern?.getContext?.();
  const evName = stCtx?.event_types?.SETTINGS_UPDATED || stCtx?.eventTypes?.SETTINGS_UPDATED || 'settings_updated';
  const eventOn = resolveTavernFn('eventOn');
  const eventRemove = resolveTavernFn('eventRemoveListener');
  if (eventOn) {
    try {
      const sub = eventOn(evName, scheduleThemeSync);
      themeCleanups.push(() => { try { sub?.stop ? sub.stop() : eventRemove?.(evName, scheduleThemeSync); } catch { /* ignore */ } });
    } catch { /* ignore */ }
  } else if (stCtx?.eventSource?.on) {
    stCtx.eventSource.on(evName, scheduleThemeSync);
    themeCleanups.push(() => { try { stCtx.eventSource.removeListener?.(evName, scheduleThemeSync) ?? stCtx.eventSource.off?.(evName, scheduleThemeSync); } catch { /* ignore */ } });
  }
  const mq = hw?.matchMedia?.('(prefers-color-scheme: dark)');
  if (mq?.addEventListener) {
    mq.addEventListener('change', scheduleThemeSync);
    themeCleanups.push(() => mq.removeEventListener('change', scheduleThemeSync));
  } else if (mq?.addListener) {
    mq.addListener(scheduleThemeSync);
    themeCleanups.push(() => mq.removeListener(scheduleThemeSync));
  }
  disposables?.add?.(disconnectThemeObserver);
}

/** 卸载小程序与正文美化运行时（随终端 teardown 全量释放） */
export function teardownMiniappsWiring() {
  disconnectThemeObserver();
  try { teardownDialogueAvatarModal(); } catch { /* ignore */ }
  try { teardownDialogueBeautifyRuntime(); } catch { /* ignore */ }
  try { teardownDialogueMediaCache(); } catch { /* ignore */ }
  try { teardownMiniappsStore(); } catch { /* ignore */ }
  try { resetMiniappsHubState(); } catch { /* ignore */ }
}
