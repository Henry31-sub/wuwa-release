/**
 * @file index.js
 * @description 浪潮状态栏 V2 独立脚本装配入口（Shadow DOM 楼层注入、按需懒渲染、事件委托与完整幂等生命周期）
 */

import { ALLOWED_GLOBAL_KEYS } from '../../shared/contracts/registry.js';
import { WUWA_EVENTS, dispatchHostEvent } from '../../shared/contracts/events.js';
import { getHostWindow, mountSingletonRuntime, publishGlobalContract, unpublishGlobalContract } from '../../shared/bridge/host.js';
import { bindRuntimeUnload } from '../../shared/bridge/lifecycle.js';
import { DisposableStore } from '../../shared/utils/dom.js';
import { isBondChar } from './data/portraits.js';
import { attachImageRetryGuard } from '../../shared/utils/cdn-image.js';
import { getShadowRoot, getSbRoot, getHostDocument, hostRaf, q, qa, byId } from './core/dom-scope.js';
import { createFloorInjector } from './core/floor-injector.js';
import { bindHeaderInteractions, clearHeaderInteractionState, createActionDelegates } from './core/action-handlers.js';
import { dispatchOpenPlotTrail } from './core/plot-entry.js';
import * as settings from './core/state-settings.js';
import { openPortraitDB, closePortraitDB, abortAllPortraitCaching, loadAllCustomPortraits } from './core/portrait-db.js';
import { bindPortraitResize, getPortraitStage, matchPortrait, portraitToBlobUrl, predecodePortrait } from './core/portrait-pool-edges.js';
import { getData } from './core/mvu-service.js';
import { invalidateProfileCache, resetProfileStore } from './core/profile-store.js';
import {
  activateTabPage, applyThemeClass, collapseCard, resetNavIndicatorCache, showTabRenderError,
  syncFloatBtnActive, syncGearActive, syncHostVisualFlags, syncNavIndicator, syncUiChromeState,
} from './core/nav-chrome.js';
import {
  markTabRenderedSig, resetRenderSignatures, shouldSkipFloatUpdate, shouldSkipHeaderRender, shouldSkipTabRender,
} from './core/render-signatures.js';
import { MAIN_CSS_TEXT, FLOAT_CSS_TEXT, applyShadowStyles } from './ui/styles/index.js';
import templateHtml from './ui/template.html';
import { renderHeader, syncHeaderLayoutMode, resetHeaderDockState } from './ui/header-dock.js';
import { renderUserTab, renderStoryTab } from './ui/tab-user-story.js';
import { renderRecordsTab, countActiveRecords } from './ui/tab-records.js';
import { renderCharsTab, disposeCharsTab, resetCharsTabState } from './ui/tab-chars.js';
import * as optSettings from './ui/tab-opt-settings.js';
import { createFloatingHud } from './ui/floating-hud.js';
import { disposeEditModal } from './ui/edit-modal.js';

const { state } = settings;
const TAB_THEME_DEFAULT = { 'page-user': 'theme-blue', 'page-story': 'theme-purple', 'page-records': 'theme-amber', 'page-chars': 'theme-pink', 'page-opt': 'theme-green', 'page-settings': 'theme-yellow' };
const READY_KEY = ALLOWED_GLOBAL_KEYS.WUWA_STATUS_BAR_READY || '__WUWA_STATUS_BAR_READY__';

let disposables = null, floorInjector = null, floatingHud = null, readyApiRef = null;
let isDisposed = false, mountSeq = 0, didInitialPrewarm = false;
let idlePrewarmHandle = null, idlePrewarmUsesRic = false;
let lastRecordsBadgeCount = -1, lastRecordsBadgeText = '', lastRecordsBadgeHidden = null;

const TAB_RENDERERS = {
  'page-user': (sd) => renderUserTab(sd),
  'page-story': (sd) => renderStoryTab(sd),
  'page-records': (sd) => renderRecordsTab(sd),
  'page-chars': (sd) => renderCharsTab(sd),
  'page-opt': () => optSettings.renderOptTab(),
  'page-settings': () => optSettings.renderSettingsTab(),
};

function resetRecordsBadgeCache() {
  lastRecordsBadgeCount = -1;
  lastRecordsBadgeText = '';
  lastRecordsBadgeHidden = null;
}

function syncFloatingHudActiveTab() {
  const isExpanded = Boolean(q('.tide-card')?.classList.contains('expanded'));
  const activeTabId = q('.tab-page.active')?.id || '';
  floatingHud?.setActiveTab?.(isExpanded && activeTabId && activeTabId !== 'page-settings' ? activeTabId : '');
}

function syncRecordsBadge(sd) {
  const count = Math.max(0, Number(countActiveRecords(sd, Boolean(state.minimalMode))) || 0);
  floatingHud?.setRecordsDot?.(count > 0);
  const badge = byId('nav-records-badge');
  if (!badge) return;
  const hidden = count <= 0;
  const text = count > 99 ? '99+' : (count > 0 ? String(count) : '');
  if (lastRecordsBadgeHidden !== hidden) {
    lastRecordsBadgeHidden = hidden;
    badge.hidden = hidden;
  }
  if (lastRecordsBadgeText !== text) {
    lastRecordsBadgeText = text;
    badge.textContent = text;
  }
  if (lastRecordsBadgeCount !== count) {
    lastRecordsBadgeCount = count;
    if (count > 0) badge.setAttribute('aria-label', `${count} 项待处理记录`);
    else badge.removeAttribute('aria-label');
  }
}

function doRenderTab(tabId, sd) {
  try {
    const p = TAB_RENDERERS[tabId]?.(sd);
    state.tabRendered[tabId] = true;
    markTabRenderedSig(tabId, sd);
    syncHostVisualFlags(floatingHud);
    if (p && typeof p.catch === 'function') p.catch((err) => showTabRenderError(tabId, err));
  } catch (err) {
    showTabRenderError(tabId, err);
  }
}

function cancelIdlePrewarm() {
  if (idlePrewarmHandle == null) return;
  const cic = getHostWindow()?.cancelIdleCallback || (typeof cancelIdleCallback === 'function' ? cancelIdleCallback : null);
  if (idlePrewarmUsesRic) { try { cic?.(idlePrewarmHandle); } catch { /* ignore */ } }
  else clearTimeout(idlePrewarmHandle);
  idlePrewarmHandle = null;
  idlePrewarmUsesRic = false;
}

async function prewarmActivePortrait(charName, seq) {
  try {
    const sd = getData();
    const url = await matchPortrait(charName, sd);
    if (isDisposed || seq !== mountSeq || !url) return;
    const blobUrl = await portraitToBlobUrl(url);
    if (isDisposed || seq !== mountSeq) return;
    await predecodePortrait(blobUrl || url);
  } catch { /* ignore */ }
}

/** 仅在首次挂载后轻度预热当前角色立绘解码（按需懒渲染，不再重绘 4 个隐藏 Tab） */
function scheduleInitialPortraitPrewarm() {
  if (didInitialPrewarm || isDisposed) return;
  didInitialPrewarm = true;
  if (!state.showCharPortrait || !state.currentActiveChar) return;
  cancelIdlePrewarm();
  const myMountSeq = mountSeq;
  const runPrewarm = () => {
    idlePrewarmHandle = null;
    idlePrewarmUsesRic = false;
    if (!isDisposed && myMountSeq === mountSeq && state.showCharPortrait && state.currentActiveChar) {
      void prewarmActivePortrait(state.currentActiveChar, myMountSeq);
    }
  };
  const ric = getHostWindow()?.requestIdleCallback || (typeof requestIdleCallback === 'function' ? requestIdleCallback : null);
  idlePrewarmUsesRic = typeof ric === 'function';
  idlePrewarmHandle = idlePrewarmUsesRic ? ric(runPrewarm, { timeout: 600 }) : setTimeout(runPrewarm, 180);
}

export { syncNavIndicator, dispatchOpenPlotTrail };

export function render(forcedData) {
  try {
    const sd = forcedData || getData();
    if (!shouldSkipHeaderRender(sd)) renderHeader(sd);
    syncRecordsBadge(sd);
    const activeTabId = q('.tab-page.active')?.id;
    const isExpanded = Boolean(q('.tide-card')?.classList.contains('expanded'));
    if (activeTabId && activeTabId !== 'page-settings') {
      if (!shouldSkipTabRender(activeTabId, sd)) doRenderTab(activeTabId, sd);
    } else if (activeTabId === 'page-settings' && !state.tabRendered['page-settings']) {
      doRenderTab('page-settings', sd);
    }
    syncHostVisualFlags(floatingHud);
    syncFloatingHudActiveTab();
    if (isExpanded) syncNavIndicator();
    if (floatingHud?.isOpen?.() && !shouldSkipFloatUpdate(sd)) floatingHud.update(sd);
    if (!didInitialPrewarm && floorInjector?.getMountHost()?.style.display !== 'none') scheduleInitialPortraitPrewarm();
  } catch (e) { console.error('[StatusBar] Render Error:', e); }
}

export function switchTab(id = 'page-user', btn = null, theme = '', opts = {}) {
  const card = q('.tide-card');
  if (!card) return;
  const targetBtn = /** @type {HTMLElement | null} */ (btn || q(`.nav-btn[data-tab="${id}"]`));
  const collapse = !opts?.forceExpand && Boolean(targetBtn?.classList.contains('active')) && card.classList.contains('expanded');
  state.lastActiveTabBtn = targetBtn;
  if (collapse) { collapseCard(card); syncFloatingHudActiveTab(); return; }
  activateTabPage(id);
  for (const b of qa('.nav-btn')) if (b !== targetBtn) b.classList.remove('active');
  const baseTheme = theme || targetBtn?.dataset?.theme || TAB_THEME_DEFAULT[id] || 'theme-blue';
  applyThemeClass(id === 'page-chars' && state.charSubTab === 'companion' ? 'theme-slate' : baseTheme, floatingHud);
  syncGearActive(false);
  const sd = getData();
  if (!shouldSkipTabRender(id, sd)) doRenderTab(id, sd);
  card.classList.add('expanded');
  targetBtn?.classList.add('active');
  syncUiChromeState();
  syncFloatingHudActiveTab();
}

export function openSettings(e) {
  if (e) e.stopPropagation();
  const card = q('.tide-card'), gear = byId('gear-settings-btn');
  if (!card) return;
  state.lastActiveTabBtn = null;
  if (gear?.classList.contains('active') && card.classList.contains('expanded')) { collapseCard(card); syncFloatingHudActiveTab(); return; }
  activateTabPage('page-settings');
  for (const b of qa('.nav-btn')) b.classList.remove('active');
  applyThemeClass('theme-yellow', floatingHud);
  card.classList.add('expanded');
  syncGearActive(true);
  if (!state.tabRendered['page-settings']) doRenderTab('page-settings', getData());
  syncUiChromeState();
  syncFloatingHudActiveTab();
}

function toggleHeaderExpand() {
  const card = q('.tide-card');
  if (!card) return;
  if (card.classList.contains('expanded')) { collapseCard(card); syncFloatingHudActiveTab(); return; }
  const rem = state.lastActiveTabBtn;
  const remValid = Boolean(rem && rem.isConnected && !(rem.id === 'nav-action' && !state.actionUiEnabled));
  const btnEl = /** @type {HTMLElement | null} */ ((remValid ? rem : null) || q('.nav-btn'));
  if (btnEl) switchTab(btnEl.dataset.tab || 'page-user', btnEl, btnEl.dataset.theme || 'theme-blue');
}

function handleOpenFeixun(e) {
  e?.stopPropagation?.();
  const { defaultPrevented } = dispatchHostEvent(WUWA_EVENTS.TERMINAL, { tab: 'feixun' }, { cancelable: true });
  if (defaultPrevented) return;
  const ball = getHostDocument()?.getElementById('fx-floating-ball');
  if (ball && typeof ball.click === 'function') ball.click();
  else settings.toast('终端脚本未就绪', 'warning');
}

export function toggleFloatHud(e) {
  e?.stopPropagation?.();
  if (!floatingHud) return;
  floatingHud.toggle();
  const openNow = floatingHud.isOpen();
  syncFloatBtnActive(openNow);
  if (openNow) {
    syncFloatingHudActiveTab();
    syncRecordsBadge(getData());
  }
}

function jumpToTab(tabId, theme) {
  floorInjector?.syncNow(null, false);
  const hostEl = floorInjector?.getMountHost();
  if (!hostEl || !hostEl.isConnected || hostEl.style.display === 'none') return false;
  switchTab(tabId || 'page-user', null, theme || '', { forceExpand: true });
  hostRaf(() => { if (!isDisposed) floorInjector?.scrollIntoView(); });
  return true;
}

function jumpToChar(charName) {
  if (!charName) return false;
  const role = getData()?.角色?.[charName];
  if (!role || typeof role !== 'object') return false;
  state.charSubTabUserPicked = true;
  state.charSubTab = isBondChar(role) ? 'bond' : 'companion';
  state.currentActiveChar = charName;
  state.tabRendered['page-chars'] = false;
  switchTab('page-chars', null, state.charSubTab === 'companion' ? 'theme-slate' : 'theme-pink', { forceExpand: true });
  return true;
}

export function teardown() {
  isDisposed = true;
  mountSeq++;
  cancelIdlePrewarm();
  didInitialPrewarm = false;
  resetNavIndicatorCache();
  resetRenderSignatures();
  resetRecordsBadgeCache();
  settings.registerRerenderHook(null);
  settings.registerMinimalChangeHook(null);
  void settings.flushSettings();
  clearHeaderInteractionState();
  resetHeaderDockState();
  for (const fn of [resetCharsTabState, disposeCharsTab, disposeEditModal, () => floatingHud?.destroy(), abortAllPortraitCaching, closePortraitDB, resetProfileStore]) {
    try { fn?.(); } catch { /* ignore */ }
  }
  floatingHud = null;
  syncFloatBtnActive(false);
  disposables?.dispose();
  disposables = floorInjector = null;
  if (readyApiRef) { unpublishGlobalContract(READY_KEY, readyApiRef); readyApiRef = null; }
}

export async function mount() {
  const mySeq = ++mountSeq, hostWin = getHostWindow();
  isDisposed = false;
  await mountSingletonRuntime('status-bar', { teardown });
  if (isDisposed || mySeq !== mountSeq) return;

  const store = (disposables = new DisposableStore());
  resetRecordsBadgeCache();
  settings.registerRerenderHook(render);
  settings.registerMinimalChangeHook(() => { if (!isDisposed) syncRecordsBadge(getData()); });
  for (const step of [openPortraitDB, loadAllCustomPortraits, settings.loadSettings]) {
    try { await step(); } catch { /* ignore */ }
    if (isDisposed || mySeq !== mountSeq) return;
  }

  floorInjector = createFloorInjector({
    cssText: MAIN_CSS_TEXT,
    applyStyles: (sr) => applyShadowStyles(sr, MAIN_CSS_TEXT, 'status-bar-main'),
    templateHtml,
    disposables: store,
    onFloorChange: ({ visible, chatChanged }) => {
      if (isDisposed || (!chatChanged && visible !== false)) return;
      state.currentActiveChar = null;
      state.charSubTabUserPicked = false;
      if (chatChanged) {
        resetRenderSignatures();
        resetRecordsBadgeCache();
      }
      q('.tide-card')?.classList.remove('portrait-focus');
      floatingHud?.close();
    },
    onSync: (forcedData) => { if (!isDisposed) render(forcedData); },
  });

  attachImageRetryGuard(floorInjector.shadowRoot, store);
  applyThemeClass('theme-blue', floatingHud);
  activateTabPage('page-user');
  for (const b of qa('.nav-btn')) b.classList.remove('active');
  state.lastActiveTabBtn = /** @type {HTMLElement | null} */ (q('.nav-btn'));
  [settings.applyDayNight, settings.applyPortraitFitMode, settings.applyViewportHeight, settings.applyOverlayOpacity, settings.applyUiOffset, settings.applyActionUiNav, settings.applyMinimal].forEach((fn) => fn());

  floatingHud = createFloatingHud({ cssText: FLOAT_CSS_TEXT, getStateData: getData, onJumpTab: jumpToTab, onOpenFeixun: () => handleOpenFeixun(), onOpenPlotTrail: (view) => dispatchOpenPlotTrail(view), onCloseChange: (isOpen) => syncFloatBtnActive(isOpen) });
  syncHostVisualFlags(floatingHud);

  const root = /** @type {HTMLElement | null} */ (getSbRoot() || getShadowRoot());
  if (root) {
    const delegates = createActionDelegates({ switchTab, openSettings, openFeixun: handleOpenFeixun, openPlotTrail: (view, e) => { e?.stopPropagation?.(); return dispatchOpenPlotTrail(view); }, toggleFloatHud, syncHostVisualFlags: () => syncHostVisualFlags(floatingHud), updateFloatingHud: () => floatingHud?.update(getData()), jumpToChar });
    for (const ev of ['click', 'input', 'change']) store.delegateActions(root, ev, delegates[ev]);
  }
  bindPortraitResize(store);
  bindHeaderInteractions(store, { isDisposed: () => isDisposed, onToggleExpand: toggleHeaderExpand });

  const headerEl = q('.tide-header'), navEl = q('.tide-nav');
  const RO = hostWin?.ResizeObserver || (typeof ResizeObserver === 'function' ? ResizeObserver : null);
  let lastHeaderWidth = -1;
  const onHeaderResize = () => {
    if (!headerEl) return;
    const w = headerEl.clientWidth;
    if (w === lastHeaderWidth) return;
    lastHeaderWidth = w;
    syncHeaderLayoutMode();
  };
  if ((headerEl || navEl) && RO) {
    if (headerEl) { const headerRo = new RO(onHeaderResize); headerRo.observe(headerEl); store.add(() => headerRo.disconnect()); }
    if (navEl) { const navRo = new RO(syncNavIndicator), firstNavBtn = navEl.querySelector('.nav-btn'); navRo.observe(navEl); if (firstNavBtn) navRo.observe(firstNavBtn); store.add(() => navRo.disconnect()); }
  } else store.listen(hostWin, 'resize', () => { onHeaderResize(); syncNavIndicator(); });
  if (navEl) store.listen(navEl, 'transitionend', (ev) => { if (ev.target?.id === 'nav-action') syncNavIndicator(); });

  floorInjector.syncNow(null, true);
  syncNavIndicator();
  if (!didInitialPrewarm && floorInjector.getMountHost()?.style.display !== 'none') scheduleInitialPortraitPrewarm();
  floorInjector.bindWatchers();
  if (hostWin?.addEventListener) store.listen(hostWin, WUWA_EVENTS.MVU_UPDATED, (ev) => { if (!isDisposed && ev?.detail?.source !== 'status-bar') invalidateProfileCache(); });
  const hostDoc = getHostDocument();
  if (hostDoc?.readyState === 'loading') store.listen(hostDoc, 'DOMContentLoaded', () => floorInjector?.syncNow(null, true), { once: true });
  bindRuntimeUnload(store, () => teardown());

  readyApiRef = Object.freeze({ version: '2.1.0', rerender: render, switchTab, openSettings, toggleFloatHud, getPortraitStage, getMountHost: () => floorInjector?.getMountHost() || null });
  publishGlobalContract(READY_KEY, readyApiRef);
}

void mount();
