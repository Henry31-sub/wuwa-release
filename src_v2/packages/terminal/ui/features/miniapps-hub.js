/**
 * @file ui/features/miniapps-hub.js
 * @description 终端「小程序」通用容器控制器：纯插件式列表与详情页路由（复用原生 .fx-set-* 与顶栏转场体系）
 */

import { DisposableStore, escHtml, asElement } from '../../../../shared/utils/dom.js';
import { getHostDoc } from '../../core/host-env.js';
import { isPortraitStaticUrl } from '../../core/dialogue-media-decision.js';
import { uiState } from '../../core/state.js';
import { MINI_APPS, getMiniAppById } from '../../data/miniapps-registry.js';
import { syncHeaderAndViews } from '../shell-layout.js';
import { setHeaderState } from '../shell/shell-header.js';
import { getNavStack } from '../shell/shell-router.js';
import { resolveViewShowBack } from '../shell/nav-topology.js';
import { VIEW_ANIM_CLASS_LIST, armAnimClassCleanup } from '../kit/anim-cleanup.js';
import { MINIAPPS_DISCOVER_CELL_HTML } from '../templates/index.js';
import { showToast } from '../kit/toast.js';

const CHEVRON_SVG = '<svg class="fx-me-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
const EXTERNAL_ARROW_SVG = '<svg class="fx-me-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>';

let fallbackStore = null;
let renderSeq = 0;
const hubState = { page: 'hub', appId: '', directEntry: false };

function releaseViewVideos(viewEl) {
  viewEl?.querySelectorAll?.('video')?.forEach((vid) => {
    try {
      vid.pause?.();
      vid.removeAttribute?.('src');
      vid.querySelectorAll?.('source')?.forEach((s) => s.remove?.());
      vid.load?.();
    } catch { /* ignore */ }
  });
}

function cleanupCurrentApp() {
  if (hubState.page !== 'detail' || !hubState.appId) return;
  try { getMiniAppById(hubState.appId)?.cleanupPage?.(); } catch { /* ignore */ }
}

/** 切离小程序路由或关闭终端时释放详情页视口与视频解码器 */
export function cleanupMiniappsView() {
  cleanupCurrentApp();
  releaseViewVideos(getHostDoc()?.getElementById?.('fx-view-miniapps'));
}

/** 重置小程序大厅与各插件内部临时状态 */
export function resetMiniappsHubState() {
  cleanupCurrentApp();
  Object.assign(hubState, { page: 'hub', appId: '', directEntry: false });
  const viewEl = getHostDoc()?.getElementById?.('fx-view-miniapps');
  if (viewEl) {
    releaseViewVideos(viewEl);
    viewEl.classList?.remove?.('fx-ma-in-detail');
  }
  for (const app of MINI_APPS) {
    try { app.cleanupPage?.(); } catch { /* ignore */ }
    try { app.resetState?.(); } catch { /* ignore */ }
  }
}

/** 获取当前小程序顶栏标题 */
export function getMiniappsHeaderTitle() {
  if (hubState.page === 'detail') return getMiniAppById(hubState.appId)?.title || '小程序';
  return '小程序';
}

/** 兼容旧调用点（发现页小程序入口已保持极简无状态胶囊） */
export function syncDiscoverMiniappsPill() {
  // no-op: 发现页入口不展示开关摘要胶囊
}

function syncMiniappsHeader({ animateTitle = false } = {}) {
  if (uiState.activeOverlayView || uiState.activeRootTab !== 'discover' || uiState.activeDiscoverSubView !== 'miniapps') return;
  const inDetail = hubState.page === 'detail';
  setHeaderState({
    title: getMiniappsHeaderTitle(),
    animateTitle,
    visibleSelectors: [],
    showBack: resolveViewShowBack('discover:miniapps', { miniappsInDetail: inDetail }),
  });
}

function renderHubList(viewEl) {
  releaseViewVideos(viewEl);
  const cardsHtml = MINI_APPS.map((app) => {
    const idAttr = escHtml(app.id);
    const hasToggle = typeof app.getToggleState === 'function' && typeof app.onToggle === 'function';
    const isDirectLaunch = typeof app.renderPage !== 'function' && typeof app.onLaunch === 'function';
    const on = hasToggle ? Boolean(app.getToggleState()) : false;
    const rawTone = String(app.iconTone || 'is-indigo');
    const toneCls = rawTone.startsWith('is-') ? rawTone : `is-${rawTone}`;
    const desc = app.subtitle || app.summary || '';
    const trailSvg = isDirectLaunch ? EXTERNAL_ARROW_SVG : CHEVRON_SVG;
    const innerHtml =
      `    <span class="fx-ma-app-icon ${escHtml(toneCls)}">${app.iconSvg || ''}</span>` +
      '    <span class="fx-ma-app-info">' +
      `      <span class="fx-ma-app-title">${escHtml(app.title)}</span>` +
      (desc ? `<span class="fx-ma-app-desc">${escHtml(desc)}</span>` : '') +
      '    </span>';
    if (!hasToggle) {
      return (
        `<div class="fx-set-card fx-ma-hub-card"><button type="button" class="fx-ma-card fx-ma-card-btn" data-ma-card="${idAttr}" data-action="ma-open-app" data-app-id="${idAttr}" aria-label="打开${escHtml(app.title)}">` +
        innerHtml +
        `  <span class="fx-ma-card-side"><span class="fx-ma-card-chevron" aria-hidden="true">${trailSvg}</span></span>` +
        '</button></div>'
      );
    }
    const toggleHtml = `<label class="fx-toggle" aria-label="切换 ${escHtml(app.title)}"><input type="checkbox" data-action="ma-quick-toggle" data-toggle-app="${idAttr}"${on ? ' checked' : ''}><span class="fx-slider"></span></label>`;
    return (
      `<div class="fx-set-card fx-ma-hub-card"><div class="fx-ma-card" data-ma-card="${idAttr}">` +
      `  <button type="button" class="fx-ma-card-main" data-action="ma-open-app" data-app-id="${idAttr}">${innerHtml}</button>` +
      `  <div class="fx-ma-card-side">${toggleHtml}<button type="button" class="fx-ma-card-chevron" data-action="ma-open-app" data-app-id="${idAttr}" aria-label="进入${escHtml(app.title)}">${trailSvg}</button></div>` +
      '</div></div>'
    );
  }).join('');

  viewEl.innerHTML = `<div class="fx-set-sub-scroll fx-set-body"><div class="fx-set-sec"><div class="fx-ma-grid${MINI_APPS.length === 1 ? ' is-single' : ''}">${cardsHtml}</div></div></div>`;
}

/** 渲染当前小程序视图（支持保留滚动位置与 Hub ↔ Detail 原生转场） */
export function renderMiniappsView({ preserveScroll = false, transition = '' } = {}) {
  const doc = getHostDoc();
  const viewEl = doc?.getElementById?.('fx-view-miniapps');
  if (!viewEl) return;
  renderSeq += 1;
  const prevScrollEl = viewEl.querySelector?.('.fx-set-sub-scroll') || viewEl;
  const prevScroll = preserveScroll ? prevScrollEl.scrollTop : 0;

  const activeApp = hubState.page === 'detail' ? getMiniAppById(hubState.appId) : null;
  const inDetail = Boolean(activeApp && typeof activeApp.renderPage === 'function');
  viewEl.classList?.toggle?.('fx-ma-in-detail', inDetail);
  if (inDetail) {
    cleanupCurrentApp();
    releaseViewVideos(viewEl);
    activeApp.renderPage(viewEl, { doc, rerender: (keep = true) => renderMiniappsView({ preserveScroll: keep }) });
  } else {
    hubState.page = 'hub';
    hubState.appId = '';
    hubState.directEntry = false;
    renderHubList(viewEl);
  }

  const nextScrollEl = viewEl.querySelector?.('.fx-set-sub-scroll') || viewEl;
  nextScrollEl.scrollTop = preserveScroll ? prevScroll : 0;

  const isTransition = transition === 'push' || transition === 'back';
  syncMiniappsHeader({ animateTitle: isTransition });
  if (isTransition && viewEl.classList) {
    const animCls = transition === 'push' ? 'fx-anim-slide-in' : 'fx-anim-slide-back';
    viewEl.classList.remove(...VIEW_ANIM_CLASS_LIST);
    void viewEl.offsetWidth;
    viewEl.classList.add(animCls);
    armAnimClassCleanup(viewEl, animCls, 380);
  }
}

/** 内部返回栈：directEntry 有可退栈帧时直出上级，否则 detail -> hub -> 交还路由返回上级 */
export function handleMiniappsBack(ctx = null) {
  if (hubState.page === 'detail') {
    if (hubState.directEntry) {
      const canPopRoute = Boolean(ctx?.prev || getNavStack().length > 1 || uiState.activeRootTab === 'home');
      if (canPopRoute) {
        cleanupMiniappsView();
        Object.assign(hubState, { page: 'hub', appId: '', directEntry: false });
        getHostDoc()?.getElementById?.('fx-view-miniapps')?.classList?.remove?.('fx-ma-in-detail');
        return false;
      }
    }
    cleanupCurrentApp();
    Object.assign(hubState, { page: 'hub', appId: '', directEntry: false });
    renderMiniappsView({ transition: 'back' });
    return true;
  }
  return false;
}

/** 打开小程序大厅或指定小程序页面 */
export function openMiniappsSubView(opts = {}) {
  const { appId = '', direct = false, ...navOpts } = opts || {};
  const targetApp = appId ? getMiniAppById(appId) : null;
  const enteringDetail = Boolean(targetApp && typeof targetApp.renderPage === 'function');
  if (!enteringDetail || hubState.appId !== appId) cleanupCurrentApp();
  if (enteringDetail) {
    Object.assign(hubState, { page: 'detail', appId, directEntry: Boolean(direct) });
  } else {
    Object.assign(hubState, { page: 'hub', appId: '', directEntry: false });
  }
  const viewEl = getHostDoc()?.getElementById?.('fx-view-miniapps');
  viewEl?.classList?.toggle?.('fx-ma-in-detail', hubState.page === 'detail');

  uiState.activeOverlayView = null;
  uiState.activeRootTab = 'discover';
  uiState.activeDiscoverSubView = 'miniapps';
  const beforeSeq = renderSeq;
  syncHeaderAndViews(navOpts);
  if (renderSeq === beforeSeq) renderMiniappsView();
}

function fallbackVideoElement(vid) {
  let urls = [];
  try { urls = JSON.parse(vid.getAttribute('data-fallback-urls') || '[]'); } catch { urls = []; }
  const box = vid.parentElement;
  if (urls.length > 0 && vid.ownerDocument) {
    const img = vid.ownerDocument.createElement('img');
    img.src = urls[0];
    img.alt = vid.getAttribute('aria-label') || '';
    img.setAttribute('data-fallback-urls', JSON.stringify(urls.slice(1)));
    if (vid.style?.objectPosition) img.style.objectPosition = vid.style.objectPosition;
    if (box?.classList?.contains?.('fx-ma-actor-thumb') && !isPortraitStaticUrl(urls[0])) box.classList.remove('is-portrait');
    vid.replaceWith(img);
  } else {
    if (box?.classList?.contains?.('fx-ma-actor-thumb')) box.classList.remove('is-portrait');
    vid.remove();
  }
}

function handleThumbMediaError(ev) {
  const el = asElement(ev?.target);
  if (!el || el.closest?.('.wuwa-dlg-card')) return;
  if (el.classList?.contains?.('fx-ma-actor-poster')) {
    el.remove();
    return;
  }
  if (el.tagName === 'SOURCE') {
    if (el.nextElementSibling) return;
    const vid = el.parentElement;
    if (vid && vid.tagName === 'VIDEO') fallbackVideoElement(vid);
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
    fallbackVideoElement(el);
    return;
  }
  if (el.tagName !== 'IMG') return;
  if (el.getAttribute('data-idb-pending') === '1') return;
  let urls = [];
  try { urls = JSON.parse(el.getAttribute('data-fallback-urls') || '[]'); } catch { urls = []; }
  if (urls.length > 0) {
    const next = urls.shift();
    el.setAttribute('data-fallback-urls', JSON.stringify(urls));
    if (next) {
      const box = el.parentElement;
      if (box?.classList?.contains?.('fx-ma-actor-thumb') && !isPortraitStaticUrl(next)) {
        box.classList.remove('is-portrait');
        el.style.transform = '';
        el.style.transformOrigin = '';
      }
      el.src = next;
      return;
    }
  }
  if (el.parentElement?.classList?.contains?.('fx-ma-actor-thumb')) el.remove();
}

/** 懒挂载 #fx-view-miniapps DOM 与统一插件事件委托 */
export function mountAndBindMiniappsUI(disposables = null) {
  const doc = getHostDoc();
  if (!doc) return;
  if (!disposables?.add) {
    if (fallbackStore) fallbackStore.dispose();
    fallbackStore = new DisposableStore();
  }
  const store = disposables?.add ? disposables : fallbackStore;

  const discView = doc.getElementById('fx-view-discover');
  if (discView && !doc.getElementById('fx-discover-open-miniapps')) {
    discView.querySelector('.fx-discover-empty')?.remove();
    const cellHtml = MINIAPPS_DISCOVER_CELL_HTML.replace(' data-lazy-placeholder="1"', '');
    const listEl = discView.querySelector('.fx-discover-list');
    if (listEl) listEl.insertAdjacentHTML('beforeend', cellHtml);
    else discView.insertAdjacentHTML('beforeend', `<div class="fx-discover-list">${cellHtml}</div>`);
  }

  const openBtn = doc.getElementById('fx-discover-open-miniapps');
  if (openBtn) store.listen(openBtn, 'click', () => openMiniappsSubView());

  let viewEl = doc.getElementById('fx-view-miniapps');
  if (!viewEl) {
    doc.getElementById('fx-bottom-tabs')?.insertAdjacentHTML(
      'beforebegin',
      '<div class="fx-view fx-set-scope fx-set-view fx-ma-view" id="fx-view-miniapps" data-theme="light" data-swipe-back="1"></div>',
    );
    viewEl = doc.getElementById('fx-view-miniapps');
  }
  if (!viewEl) return;
  viewEl.setAttribute('data-theme', doc.getElementById('fx-main-panel')?.getAttribute('data-theme') || 'light');

  const rerender = (preserveScroll = true) => renderMiniappsView({ preserveScroll });
  const getActiveApp = () => (hubState.page === 'detail' ? getMiniAppById(hubState.appId) : null);

  store.listen(viewEl, 'error', handleThumbMediaError, true);

  store.listen(viewEl, 'click', (ev) => {
    const target = asElement(ev.target);
    if (!target || !viewEl.contains(target)) return;
    const actEl = target.closest('[data-action]');
    const action = actEl && viewEl.contains(actEl) ? (actEl.getAttribute('data-action') || '') : '';
    if (action === 'ma-open-app') {
      const appId = actEl.getAttribute('data-app-id') || '';
      const targetApp = getMiniAppById(appId);
      if (!targetApp) return;
      if (typeof targetApp.onLaunch === 'function' && typeof targetApp.renderPage !== 'function') {
        Promise.resolve(targetApp.onLaunch({ triggerEl: actEl, containerEl: viewEl, doc, rerender })).catch(() => {});
        return;
      }
      if (typeof targetApp.renderPage === 'function') {
        Object.assign(hubState, { page: 'detail', appId, directEntry: false });
        renderMiniappsView({ transition: 'push' });
      }
      return;
    }
    const app = getActiveApp();
    if (app?.handleAction) {
      Promise.resolve(app.handleAction(action, actEl || target, { containerEl: viewEl, doc, rerender, event: ev })).catch(() => {});
    }
  });

  store.listen(viewEl, 'change', (ev) => {
    const actEl = asElement(ev.target)?.closest?.('[data-action]');
    if (!actEl || !viewEl.contains(actEl)) return;
    const action = actEl.getAttribute('data-action') || '';
    if (action === 'ma-quick-toggle') {
      const app = getMiniAppById(actEl.getAttribute('data-toggle-app') || actEl.getAttribute('data-app-id'));
      if (!app?.onToggle) return;
      const next = Boolean(actEl.checked);
      Promise.resolve(app.onToggle(next)).then(() => {
        showToast(next ? `已开启${app.title}` : `已关闭${app.title}`, { type: next ? 'success' : 'info' });
        rerender(true);
      }).catch(() => rerender(true));
      return;
    }
    const app = getActiveApp();
    if (app?.handleInput) {
      Promise.resolve(app.handleInput(action, actEl, { containerEl: viewEl, doc, rerender, eventType: 'change', event: ev })).catch(() => {});
    }
  });

  store.listen(viewEl, 'input', (ev) => {
    const actEl = asElement(ev.target)?.closest?.('[data-action]');
    if (!actEl || !viewEl.contains(actEl)) return;
    const app = getActiveApp();
    if (app?.handleInput) {
      Promise.resolve(app.handleInput(actEl.getAttribute('data-action') || '', actEl, { containerEl: viewEl, doc, rerender, eventType: 'input', event: ev })).catch(() => {});
    }
  });

  store.listen(viewEl, 'keydown', (ev) => {
    const app = getActiveApp();
    app?.handleKeydown?.(ev, { containerEl: viewEl, doc, rerender });
  });
}
