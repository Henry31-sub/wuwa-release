/**
 * @file chat-motion.js
 * @description 飞讯消息逐条显现、支付返回与输入提示交接。只管理当前聊天区的短时动效。
 */
import { uiState } from '../core/state.js';
import { buildTypingRowHtml, resolveTypingBubbleTarget } from './chat-view-render.js';
import { cancelChatGlide, canFollowChat, clearPinBottomSchedule, followChat } from './chat-view-scroll.js';

const ENTER_MS = 260;
const EXIT_MS = 135;
const THREAD_FADE_MS = 170;
const animations = new Map();
let threadAnims = [];
let pendingTyping = null;
let nextStart = 0;
let payment = null;

const canAnimate = (area) => typeof area?.animate === 'function' &&
  !area.ownerDocument?.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

function cancelTyping() {
  if (pendingTyping) clearTimeout(pendingTyping.timer);
  pendingTyping = null;
}

export function cancelThreadSwitch() {
  while (threadAnims.length) {
    try { threadAnims.pop()?.cancel?.(); } catch { /* ignore */ }
  }
}

export function animateThreadSwitch(areaEl, relBarEl = null) {
  cancelThreadSwitch();
  if (!areaEl || !canAnimate(areaEl)) return null;
  const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const main = areaEl.animate(
    [
      { opacity: 0.18, transform: 'translate3d(0, 4px, 0)' },
      { opacity: 1, transform: 'translate3d(0, 0, 0)' },
    ],
    { duration: THREAD_FADE_MS, easing }
  );
  const track = (anim) => {
    if (!anim) return;
    threadAnims.push(anim);
    const drop = () => { const i = threadAnims.indexOf(anim); if (i >= 0) threadAnims.splice(i, 1); };
    anim.finished?.then?.(drop, drop);
  };
  track(main);
  if (relBarEl && relBarEl.style?.display !== 'none' && typeof relBarEl.animate === 'function') {
    track(relBarEl.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' }));
  }
  return main;
}

export function resetChatMotion() {
  cancelTyping();
  cancelThreadSwitch();
  clearPinBottomSchedule();
  nextStart = 0;
  payment = null;
  for (const anim of animations.values()) anim.cancel();
  animations.clear();
}

// 支付过程中日志可能被多次刷新。只合并当前聊天区的重绘，账本与生成队列照常运行。
export function holdPaymentRender(charKey) {
  if (!charKey || uiState.currentChatChar !== charKey) return () => false;
  const token = { charKey };
  payment = token;
  return () => {
    if (payment !== token) return false;
    payment = null;
    if (uiState.currentChatChar !== charKey) return false;
    nextStart = Date.now() + 95;
    return true;
  };
}

export function paymentCoversChat(charKey) {
  return Boolean(payment && payment.charKey === charKey);
}

function fade(el, from, to, duration, delay = 0) {
  animations.get(el)?.cancel();
  const anim = el.animate([{ opacity: from }, { opacity: to }], {
    duration, delay, fill: 'backwards', easing: to ? 'cubic-bezier(.22,.7,.3,1)' : 'ease-out',
  });
  animations.set(el, anim);
  const clear = () => { if (animations.get(el) === anim) animations.delete(el); };
  anim.finished.then(clear, clear);
  return anim;
}

// 行内容更新等本行淡入完成再合并，避免新消息改变上一条的操作按钮时打断动画。
export function deferChatPatch(row, patch) {
  const anim = animations.get(row);
  if (!anim) return false;
  if (!anim.pendingPatch) {
    anim.pendingPatch = true;
    anim.finished.then(patch, () => {});
  }
  return true;
}

export function enterChatRows(area, nodes, delay = 0) {
  const rows = Array.from(nodes).filter(el => el.classList?.contains('fx-chat-enter'));
  if (!rows.length) return;
  const motion = canAnimate(area);
  const now = Date.now();
  const start = Math.max(delay, nextStart - now);
  const step = Math.min(90, (540 - start) / Math.max(1, rows.length - 1));
  rows.forEach((row, i) => {
    row.classList.remove('fx-chat-enter');
    if (!motion) return;
    const wait = start + Math.round(i * step);
    const divider = row.previousElementSibling;
    if (divider?.classList.contains('fx-time-divider')) fade(divider, 0, 1, ENTER_MS, wait);
    fade(row, 0, 1, ENTER_MS, wait);
    nextStart = now + Math.min(540, wait + 90);
  });
}

// 消息接替输入提示时，让旧提示在原位淡出，立即让出高度与列表间距。
export function retireTyping(area, inserted = []) {
  cancelTyping();
  const row = area?.querySelector?.('.fx-typing-row') ||
    (inserted.length ? area?.querySelector?.('.fx-typing-fading:not(.fx-typing-exit)') : null);
  if (!row) return 0;
  const win = area.ownerDocument.defaultView;
  const opacity = canAnimate(area) ? Number(win.getComputedStyle(row).opacity) : 0;
  if (!opacity) { animations.get(row)?.cancel(); row.remove(); return 0; }
  if (inserted.length) {
    const { offsetTop, offsetLeft, offsetWidth } = row;
    const maxHeight = inserted.at(-1).offsetTop + inserted.at(-1).offsetHeight - inserted[0].offsetTop;
    row.classList.add('fx-typing-exit');
    Object.assign(row.style, {
      top: offsetTop + 'px', left: offsetLeft + 'px', width: offsetWidth + 'px', maxHeight: maxHeight + 'px',
    });
  } else if (area.scrollTo && canFollowChat(area) && area.scrollTop > 0) {
    cancelChatGlide();
    const gap = parseFloat(win.getComputedStyle(area).rowGap) || 0;
    const top = area.scrollHeight - area.clientHeight - row.offsetHeight - gap;
    area.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }
  row.classList.remove('fx-typing-row');
  row.classList.add('fx-typing-fading');
  const anim = fade(row, opacity, 0, EXIT_MS);
  const remove = () => { if (!animations.has(row)) row.remove(); };
  anim.finished.then(remove, remove);
  return 36;
}

export function syncChatTyping($area, charKey, delayed = true, autoScroll = true) {
  const area = $area?.[0];
  if (!area || paymentCoversChat(charKey)) return;
  const target = uiState.batchMode ? null : resolveTypingBubbleTarget(charKey);
  const row = area.querySelector?.('.fx-typing-row');
  if (!target) { retireTyping(area); return; }
  const name = String(target.tName);
  if (row?.dataset?.typingKey === charKey && row.dataset.typingName === name) return;
  if (pendingTyping?.area === area && pendingTyping.charKey === charKey && pendingTyping.name === name) return;
  retireTyping(area);
  const show = () => {
    pendingTyping = null;
    if (area.isConnected === false || uiState.currentChatChar !== charKey || uiState.batchMode || paymentCoversChat(charKey)) return;
    if (resolveTypingBubbleTarget(charKey)?.tName !== target.tName) return;
    const follow = autoScroll && canFollowChat(area);
    $area.append(buildTypingRowHtml(charKey));
    const added = area.querySelector?.('.fx-typing-row');
    if (added && canAnimate(area)) fade(added, 0, 1, 245);
    if (follow) followChat(area, true);
  };
  const delay = canAnimate(area) ? Math.max(delayed ? 150 : 0, nextStart - Date.now() + 155) : 0;
  if (!delay) { show(); return; }
  const timer = setTimeout(show, delay);
  pendingTyping = { area, charKey, name, timer };
}
