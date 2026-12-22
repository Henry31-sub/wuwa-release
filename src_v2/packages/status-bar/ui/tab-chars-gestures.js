/**
 * @file tab-chars-gestures.js
 * @description 角色页横向滑动切角、导航条拖拽/滚轮/溢出检测绑定（返回统一清理函数）
 */

import { asElement, DisposableStore } from '../../../shared/utils/dom.js';
import { getHostWindow } from '../../../shared/bridge/host.js';
import { q, qa, byId } from '../core/dom-scope.js';
import { state } from '../core/state-settings.js';

export const syncCharNavScrollEdges = (nav = byId('char-nav')) => {
  if (!nav) return;
  const scrollable = !state.isCharNavExpanded && nav.scrollWidth > nav.clientWidth + 2;
  nav.classList.toggle('is-scrolled-left', scrollable && nav.scrollLeft > 4);
  nav.classList.toggle('is-scrolled-right', scrollable && nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 4);
};

export const syncCharNavOverflow = (nav = byId('char-nav'), expandBtn = byId('char-nav-expand-btn')) => {
  if (!nav) return;
  const overflow = nav.scrollWidth > nav.clientWidth + 2;
  nav.classList.toggle('is-overflowing', overflow && !state.isCharNavExpanded);
  if (expandBtn) expandBtn.hidden = !(overflow || state.isCharNavExpanded);
  syncCharNavScrollEdges(nav);
};

export function bindCharSwipe(pageChars, cKeys, onSelectChar) {
  if (!pageChars || cKeys.length <= 1) return null;
  let startX = 0, startY = 0, lastX = 0, lastY = 0, tracking = false;
  const onStart = (e) => {
    const el = asElement(e.target) || asElement(e.target?.parentElement || e.target?.parentNode);
    const t = (!el || !el.closest('#char-nav, input, select, textarea')) && e.touches?.length === 1 && e.touches[0];
    tracking = Boolean(t);
    if (t) { startX = lastX = t.clientX; startY = lastY = t.clientY; }
  };
  const onMove = (e) => {
    if (!tracking) return;
    const t = e.touches?.[0];
    if (!t) { tracking = false; return; }
    lastX = t.clientX; lastY = t.clientY;
    if (Math.abs(lastY - startY) > 16 && Math.abs(lastY - startY) > Math.abs(lastX - startX) * 1.1) tracking = false;
  };
  const onEnd = (e) => {
    if (!tracking || cKeys.length <= 1) return;
    tracking = false;
    const t = e.changedTouches?.[0], dx = (t ? t.clientX : lastX) - startX, dy = (t ? t.clientY : lastY) - startY;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.35) return;
    const baseIdx = Math.max(0, cKeys.indexOf(state.currentActiveChar));
    const nextIdx = dx < 0 ? (baseIdx + 1) % cKeys.length : (baseIdx - 1 + cKeys.length) % cKeys.length;
    const nextKey = cKeys[nextIdx];
    if (!nextKey || nextKey === state.currentActiveChar) return;
    state.currentActiveChar = nextKey;
    qa('#char-nav .char-pill').forEach((p, i) => p.classList.toggle('active', i === nextIdx));
    const nav = byId('char-nav'), pill = qa('#char-nav .char-pill')[nextIdx];
    if (nav && pill) nav.scrollTo?.({ left: Math.max(0, (pill.offsetLeft || 0) - ((nav.clientWidth || 0) - (pill.offsetWidth || 0)) / 2), behavior: 'smooth' });
    onSelectChar(nextKey);
  };
  const store = new DisposableStore();
  store.listen(pageChars, 'touchstart', onStart, { passive: true });
  store.listen(pageChars, 'touchmove', onMove, { passive: true });
  store.listen(pageChars, 'touchend', onEnd, { passive: true });
  store.listen(pageChars, 'touchcancel', () => { tracking = false; }, { passive: true });
  return () => store.dispose();
}

export function bindCharNavDrag(nav, expandBtn) {
  if (!nav) return null;
  let isDown = false, dragged = false, startX = 0, startLeft = 0, blockUntil = 0;
  const doc = nav.ownerDocument, win = doc?.defaultView || getHostWindow();
  const onScroll = () => syncCharNavScrollEdges(nav);
  const onDown = (e) => { if (e.button === 0 && !state.isCharNavExpanded) { isDown = true; dragged = false; startX = e.clientX; startLeft = nav.scrollLeft; } };
  const onMove = (e) => { if (!isDown) return; const dx = e.clientX - startX; if (!dragged && Math.abs(dx) > 5) { dragged = true; nav.classList.add('is-dragging'); } if (dragged) { e.preventDefault(); nav.scrollLeft = startLeft - dx; syncCharNavScrollEdges(nav); } };
  const onUp = () => { if (!isDown) return; isDown = false; if (dragged) { blockUntil = Date.now() + 80; nav.classList.remove('is-dragging'); } dragged = false; };
  const onClickCapture = (e) => { if (Date.now() < blockUntil) { e.preventDefault(); e.stopPropagation(); } };
  const onWheel = (e) => { if (!state.isCharNavExpanded && e.deltaY !== 0) { e.preventDefault(); nav.scrollLeft += e.deltaY; syncCharNavScrollEdges(nav); } };
  const onResize = () => syncCharNavOverflow(nav, expandBtn);
  const store = new DisposableStore();
  const RO = win?.ResizeObserver || (typeof ResizeObserver === 'function' ? ResizeObserver : null);
  const ro = RO ? new RO(onResize) : null;
  ro?.observe(nav);
  store.add(() => { ro?.disconnect(); nav.classList.remove('is-dragging'); });
  store.listen(nav, 'scroll', onScroll, { passive: true });
  store.listen(nav, 'mousedown', onDown, false);
  store.listen(nav, 'click', onClickCapture, true);
  store.listen(nav, 'wheel', onWheel, { passive: false });
  store.listen(doc, 'mousemove', onMove, false);
  store.listen(doc, 'mouseup', onUp, false);
  store.listen(win, 'blur', onUp, false);
  store.listen(win, 'resize', onResize, false);
  syncCharNavOverflow(nav, expandBtn);
  return () => store.dispose();
}

export { q };
