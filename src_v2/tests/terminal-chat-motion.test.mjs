import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { canFollowChat, followChat, scrollPagState } from '../packages/terminal/ui/chat-view-scroll.js';
import { sharedQueue, uiState } from '../packages/terminal/core/state.js';
import {
  enterChatRows, deferChatPatch, holdPaymentRender, paymentCoversChat,
  resetChatMotion, retireTyping, syncChatTyping,
} from '../packages/terminal/ui/chat-motion.js';

afterEach(() => {
  resetChatMotion();
  sharedQueue.isQueueRunning = false;
  sharedQueue.generationQueue = [];
  uiState.currentChatChar = null;
});

function element(...names) {
  const classes = new Set(names);
  return {
    classList: { contains: k => classes.has(k), add: k => classes.add(k), remove: k => classes.delete(k) },
    style: {}, removed: false,
    remove() { this.removed = true; },
    animate(frames, options) {
      const { promise, resolve, reject } = Promise.withResolvers();
      return this.anim = { frames, options, finished: promise, finish: resolve, cancel: reject };
    },
  };
}

test('飞讯连发按行错峰，时间条跟随首条，追加或更新不重播旧行', async () => {
  const area = element();
  const rows = Array.from({ length: 3 }, () => element('fx-chat-enter'));
  const divider = rows[0].previousElementSibling = element('fx-time-divider');
  enterChatRows(area, rows);
  const anims = rows.map(row => row.anim);
  const delays = anims.map(a => a.options.delay);
  assert.equal(divider.anim.options.delay, delays[0]);
  assert.ok(delays[0] < delays[1] && delays[1] < delays[2]);
  assert.ok(anims.every(a => a.options.fill === 'backwards'));
  enterChatRows(area, rows);
  rows.forEach((row, i) => assert.equal(row.anim, anims[i]));
  let patched = 0;
  const patch = () => patched++;
  assert.ok(deferChatPatch(rows[2], patch));
  assert.ok(deferChatPatch(rows[2], patch));
  assert.equal(patched, 0);
  anims[2].finish();
  await anims[2].finished;
  assert.equal(patched, 1);
  assert.equal(deferChatPatch(rows[2], patch), false);
});

test('飞讯支付只暂缓当前会话，关闭后红包与后续消息按顺序出现，旧回调不能影响新会话', () => {
  uiState.currentChatChar = 'group_1';
  const release = holdPaymentRender('group_1');
  assert.equal(paymentCoversChat('group_1'), true);
  assert.equal(paymentCoversChat('group_2'), false);
  assert.ok(release());
  assert.equal(paymentCoversChat('group_1'), false);
  const rp = element('fx-chat-enter'), reply = element('fx-chat-enter');
  enterChatRows(element(), [rp, reply]);
  assert.ok(rp.anim.options.delay > 0 && reply.anim.options.delay > rp.anim.options.delay);
  const stale = holdPaymentRender('group_1');
  resetChatMotion();
  assert.equal(stale(), false);
});

test('飞讯正在输入被回复接替时，旧提示在原处淡出，不占一整行或超出新消息高度', async () => {
  const row = Object.assign(element('fx-typing-row'), { offsetTop: 320, offsetWidth: 280, offsetLeft: 15 });
  const area = Object.assign(element(), {
    querySelector: () => row,
    ownerDocument: { defaultView: { getComputedStyle: () => ({ opacity: '.6' }) } },
  });
  const delay = retireTyping(area, [{ offsetTop: 400, offsetHeight: 48 }]);
  assert.ok(delay > 0 && delay < row.anim.options.duration);
  assert.deepEqual(row.anim.frames, [{ opacity: .6 }, { opacity: 0 }]);
  assert.ok(row.classList.contains('fx-typing-exit'));
  assert.equal(row.style.maxHeight, '48px');
  assert.equal(row.style.top, '320px');
  row.anim.finish();
  await row.anim.finished;
  assert.ok(row.removed);
});

test('飞讯快速取消、切换会话时未出现的输入提示不会闪现', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  uiState.currentChatChar = 'group_1';
  sharedQueue.isQueueRunning = true;
  sharedQueue.generationQueue = [{ type: 'group', charKey: 'group_1', payload: { currentSpeaker: '秧秧' } }];
  const area = { 0: element(), append: () => assert.fail('过期的输入提示') };
  syncChatTyping(area, 'group_1');
  sharedQueue.isQueueRunning = false;
  syncChatTyping(area, 'group_1');
  t.mock.timers.tick(600);
  sharedQueue.isQueueRunning = true;
  syncChatTyping(area, 'group_1');
  uiState.currentChatChar = 'group_2';
  t.mock.timers.tick(600);
});

test('飞讯减少动态效果时立即显示消息，无遗留标记或等待中的行更新', () => {
  const area = Object.assign(element(), { ownerDocument: { defaultView: { matchMedia: () => ({ matches: true }) } } });
  const row = element('fx-chat-enter');
  enterChatRows(area, [row]);
  assert.equal(row.anim, undefined);
  assert.equal(row.classList.contains('fx-chat-enter'), false);
  assert.equal(deferChatPatch(row, () => {}), false);
});

function simulatedScroll() {
  const frames = new Map();
  let id = 0, time = 0, resize;
  const win = {
    requestAnimationFrame(cb) { frames.set(++id, cb); return id; },
    cancelAnimationFrame(key) { frames.delete(key); },
    ResizeObserver: class {
      constructor(cb) { resize = cb; }
      observe() {}
      disconnect() { resize = null; }
    },
  };
  const area = {
    ownerDocument: { defaultView: win }, lastElementChild: { isConnected: true },
    clientHeight: 320, scrollHeight: 640, scrollTop: 320,
  };
  function advance(count) {
    for (let i = 0; i < count; i++) {
      time += 16;
      assert.ok(frames.size <= 1, '多个事件不应各自启动滚动');
      const batch = Array.from(frames.values());
      frames.clear();
      for (const cb of batch) cb(time);
    }
  }
  uiState.currentChatChar = '秧秧';
  return { area, advance, resize: () => resize() };
}

test('三个点入场期间多次刷新和连发超过一屏，共用滚动且按最终高度沉底', () => {
  const { area, advance, resize } = simulatedScroll();
  area.scrollHeight += 73;
  followChat(area, true);
  advance(5);
  assert.ok(area.scrollTop > 320 && area.scrollTop < 393);
  const current = area.scrollTop;
  area.scrollHeight += 460;
  resize();
  assert.ok(canFollowChat(area));
  followChat(area, true);
  assert.equal(area.scrollTop, current);
  advance(8);
  assert.ok(area.scrollTop > current && area.scrollTop < 853);
  advance(40);
  assert.equal(area.scrollTop, 853);
  assert.equal(scrollPagState.glide, null);
});

test('最后一条显示后再次变高也能平滑补滚，切换会话立即取消', () => {
  const { area, advance, resize } = simulatedScroll();
  followChat(area, true);
  area.scrollHeight += 174;
  resize();
  advance(30);
  assert.equal(area.scrollTop, 494);
  area.scrollHeight += 120;
  resize();
  advance(5);
  uiState.currentChatChar = '白芷';
  const before = area.scrollTop;
  advance(35);
  assert.equal(area.scrollTop, before);
  assert.equal(scrollPagState.glide, null);
});
