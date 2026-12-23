import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isPhoneFloatMode, MOBILE_WINDOW_MODE_KEY, readMobileWindowMode, setMobileWindowMode } from '../packages/terminal/ui/shell/mobile-window-mode.js';

test('手机首次打开和旧版铺满改用遮罩悬浮，保留无遮罩及以后手动选择的铺满', t => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => { if (prior) Object.defineProperty(globalThis, 'window', prior); else delete globalThis.window; });
  const values = new Map();
  const localStorage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) };
  globalThis.window = { localStorage, matchMedia: () => ({ matches: true }) };
  assert.equal(readMobileWindowMode(), 'float-mask');
  values.set(MOBILE_WINDOW_MODE_KEY, 'float-free');
  assert.equal(readMobileWindowMode(), 'float-free');
  values.set(MOBILE_WINDOW_MODE_KEY, 'screen');
  assert.equal(readMobileWindowMode(), 'float-mask');
  assert.equal(values.get(MOBILE_WINDOW_MODE_KEY), 'float-mask');
  const panel = { dataset: {}, querySelector: () => null };
  for (const mode of ['screen', 'float-mask', 'float-free', 'screen']) {
    setMobileWindowMode(panel, mode);
    assert.equal(readMobileWindowMode(), mode);
    assert.equal(isPhoneFloatMode(panel, true), mode !== 'screen');
  }
  localStorage.getItem = () => { throw new Error('denied'); };
  assert.equal(readMobileWindowMode(), 'float-mask');
});

test('关于角色卡检查更新与查看日志须先立即退出终端', () => {
  const source = fs.readFileSync(new URL('../packages/terminal/ui/me-tab-ui.js', import.meta.url), 'utf8');
  for (const [button, method] of [['check-update', 'runSyncCheck'], ['changelog', 'openChangelogViewer']]) {
    const handler = source.split(`'fx-about-${button}':`)[1].split("'fx-about-")[0];
    const close = handler.indexOf('await executeCloseTerminal({ immediate: true })');
    assert.ok(close >= 0 && close < handler.indexOf(`await hub.${method}(`), button);
  }
});
