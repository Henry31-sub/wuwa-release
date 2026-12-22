import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  WW_THEMES,
  WW_MUSIC_BY_THEME,
  WW_DEFAULT_THEME,
  WW_THEME_LS_KEY,
  WW_THEME_DEFAULT_VER_LS_KEY,
} from '../packages/regex-opening/data/constants.js';
import { state } from '../packages/regex-opening/core/state.js';
import {
  resolveInitialTheme,
  wwApplyTheme,
} from '../packages/regex-opening/ui/theme-agreement-begun.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OPENING_UI_DIR = path.resolve(__dirname, '..', 'packages', 'regex-opening', 'ui');

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, val) {
      map.set(key, String(val));
    },
    snapshot() {
      return Object.fromEntries(map.entries());
    },
  };
}

test('constants: WW_THEMES 与 WW_MUSIC_BY_THEME 严格一一对应且包含 v40 / v35', () => {
  assert.equal(WW_DEFAULT_THEME, 'v40');
  assert.equal(WW_THEME_DEFAULT_VER_LS_KEY, '~ww_theme_default_ver');

  assert.equal(WW_THEMES.v40, '永明穹境');
  assert.equal(WW_THEMES.v35, '此隙玄方');
  assert.equal(WW_MUSIC_BY_THEME.v40, '永明的烬焰.mp3');

  const themeKeys = Object.keys(WW_THEMES);
  const musicKeys = Object.keys(WW_MUSIC_BY_THEME);
  assert.equal(themeKeys.length, 10);
  assert.deepEqual(musicKeys.sort(), [...themeKeys].sort());
  for (const key of themeKeys) {
    assert.ok(
      typeof WW_MUSIC_BY_THEME[key] === 'string' && WW_MUSIC_BY_THEME[key].endsWith('.mp3'),
      `主题 ${key} 缺少有效配乐映射`
    );
  }
});

test('resolveInitialTheme: 全新空存储返回 v40 并写入默认版本印章', () => {
  const storage = createMemoryStorage();
  const theme = resolveInitialTheme(storage);
  assert.equal(theme, 'v40');
  assert.equal(storage.getItem(WW_THEME_DEFAULT_VER_LS_KEY), 'v40');
  assert.equal(storage.getItem(WW_THEME_LS_KEY), null);
});

test('resolveInitialTheme: 旧默认 v35 且无版本印章时一次性自动迁移至 v40', () => {
  const storage = createMemoryStorage({
    [WW_THEME_LS_KEY]: 'v35',
  });
  const theme = resolveInitialTheme(storage);
  assert.equal(theme, 'v40');
  assert.equal(storage.getItem(WW_THEME_LS_KEY), 'v40');
  assert.equal(storage.getItem(WW_THEME_DEFAULT_VER_LS_KEY), 'v40');
});

test('resolveInitialTheme: 旧默认 v35 且带旧版本印章（如 v30）时自动迁移至 v40', () => {
  const storage = createMemoryStorage({
    [WW_THEME_LS_KEY]: 'v35',
    [WW_THEME_DEFAULT_VER_LS_KEY]: 'v30',
  });
  const theme = resolveInitialTheme(storage);
  assert.equal(theme, 'v40');
  assert.equal(storage.getItem(WW_THEME_LS_KEY), 'v40');
  assert.equal(storage.getItem(WW_THEME_DEFAULT_VER_LS_KEY), 'v40');
});

test('resolveInitialTheme: 迁移后用户手动切回 v35（已带 v40 印章）保持 v35 不循环覆盖', () => {
  const storage = createMemoryStorage({
    [WW_THEME_LS_KEY]: 'v35',
    [WW_THEME_DEFAULT_VER_LS_KEY]: 'v40',
  });
  const theme = resolveInitialTheme(storage);
  assert.equal(theme, 'v35');
  assert.equal(storage.getItem(WW_THEME_LS_KEY), 'v35');
  assert.equal(storage.getItem(WW_THEME_DEFAULT_VER_LS_KEY), 'v40');
});

test('resolveInitialTheme: 未完成 v40 升级时无论原本选择何种主题均一次性强制切至 v40', () => {
  const previousThemes = [
    'v10',
    'v20',
    'v30',
    'v35',
    'jinhsi',
    'shouanren',
    'katixiya',
    'aimisi',
    'aimisi_ghost',
  ];
  for (const saved of previousThemes) {
    const storage = createMemoryStorage({
      [WW_THEME_LS_KEY]: saved,
    });
    const theme = resolveInitialTheme(storage);
    assert.equal(theme, 'v40', `原主题 ${saved} 升级首次进入应强制切换为 v40`);
    assert.equal(storage.getItem(WW_THEME_LS_KEY), 'v40');
    assert.equal(storage.getItem(WW_THEME_DEFAULT_VER_LS_KEY), 'v40');
  }
});

test('resolveInitialTheme: 完成 v40 升级后手动切回其他任意主题均保持不循环覆盖', () => {
  const otherThemes = [
    'v10',
    'v20',
    'v30',
    'v35',
    'jinhsi',
    'shouanren',
    'katixiya',
    'aimisi',
    'aimisi_ghost',
  ];
  for (const picked of otherThemes) {
    const storage = createMemoryStorage({
      [WW_THEME_LS_KEY]: picked,
      [WW_THEME_DEFAULT_VER_LS_KEY]: 'v40',
    });
    const theme = resolveInitialTheme(storage);
    assert.equal(theme, picked, `带 v40 印章后手动选择的 ${picked} 应保留`);
    assert.equal(storage.getItem(WW_THEME_LS_KEY), picked);
    assert.equal(storage.getItem(WW_THEME_DEFAULT_VER_LS_KEY), 'v40');
  }
});

test('resolveInitialTheme: 损坏或未知的主题键回退为 v40', () => {
  for (const badKey of ['unknown_theme', '', 'toString', '__proto__']) {
    const storage = createMemoryStorage({
      [WW_THEME_LS_KEY]: badKey,
    });
    const theme = resolveInitialTheme(storage);
    assert.equal(theme, 'v40', `异常键值 "${badKey}" 应回退至 v40`);
    assert.equal(storage.getItem(WW_THEME_DEFAULT_VER_LS_KEY), 'v40');
  }
});

test('resolveInitialTheme: 存储抛出 SecurityError 或为空时安全回退 v40', () => {
  const throwingStorage = {
    getItem() {
      const err = new Error('The operation is insecure.');
      err.name = 'SecurityError';
      throw err;
    },
    setItem() {
      const err = new Error('The operation is insecure.');
      err.name = 'SecurityError';
      throw err;
    },
  };
  assert.equal(resolveInitialTheme(throwingStorage), 'v40');
  assert.equal(resolveInitialTheme(null), 'v40');
  assert.equal(resolveInitialTheme(undefined), 'v40');
});

test('resolveInitialTheme: 迁移写入 ~ww_theme 失败时不提前落版本印章且仍安全返回 v40', () => {
  const map = new Map([[WW_THEME_LS_KEY, 'v35']]);
  const partialFailStorage = {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, val) {
      if (key === WW_THEME_LS_KEY) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(key, String(val));
    },
  };

  assert.equal(resolveInitialTheme(partialFailStorage), 'v40');
  assert.equal(map.get(WW_THEME_LS_KEY), 'v35');
  assert.equal(map.has(WW_THEME_DEFAULT_VER_LS_KEY), false);
});

test('wwApplyTheme: 手动选择 v35 同时持久化主题与 v40 版本印章并触发配乐切换', () => {
  const prevWindow = globalThis.window;
  const prevLocalStorage = globalThis.localStorage;
  const prevOnSwitch = state.onThemeMusicSwitch;

  const storage = createMemoryStorage();
  const domState = { attrTheme: null, labelText: null, activeFilter: null };
  const switched = [];

  const mockJQuery = (selector) => ({
    attr(name, val) {
      if (selector === '#ww-app' && name === 'data-theme') domState.attrTheme = val;
      return this;
    },
    text(val) {
      if (selector === '#ww-theme-name') domState.labelText = val;
      return this;
    },
    removeClass() {
      return this;
    },
    filter(expr) {
      return {
        addClass(cls) {
          if (cls === 'active') domState.activeFilter = expr;
          return this;
        },
      };
    },
  });

  try {
    globalThis.localStorage = storage;
    globalThis.window = { jQuery: mockJQuery, localStorage: storage };
    state.onThemeMusicSwitch = (t) => switched.push(t);

    wwApplyTheme('v35', true);

    assert.equal(domState.attrTheme, 'v35');
    assert.equal(domState.labelText, '此隙玄方');
    assert.equal(domState.activeFilter, '[data-t="v35"]');
    assert.deepEqual(switched, ['v35']);
    assert.equal(storage.getItem(WW_THEME_LS_KEY), 'v35');
    assert.equal(storage.getItem(WW_THEME_DEFAULT_VER_LS_KEY), 'v40');
    assert.equal(resolveInitialTheme(storage), 'v35');
  } finally {
    state.onThemeMusicSwitch = prevOnSwitch;
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
    if (prevLocalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevLocalStorage;
  }
});

test('static regression guard: 00-themes-vars.css 与 template.html 关键主题契约不回退', () => {
  const cssText = fs.readFileSync(path.join(OPENING_UI_DIR, 'styles', '00-themes-vars.css'), 'utf8');
  const wwAppMatch = cssText.match(/^\.ww-app\s*\{([\s\S]*?)\r?\n\}/m);
  assert.ok(wwAppMatch, '00-themes-vars.css 必须包含 .ww-app 基础规则块');
  const wwAppBody = wwAppMatch[1];
  assert.match(wwAppBody, /\bcolor:\s*var\(--text\);/, '.ww-app 必须显式声明 color: var(--text)');
  assert.match(wwAppBody, /--line:\s*color-mix\(/, '.ww-app 必须显式声明派生 --line');
  assert.match(wwAppBody, /--line-soft:\s*color-mix\(/, '.ww-app 必须显式声明派生 --line-soft');
  assert.match(wwAppBody, /--glow-gold:\s*/, '.ww-app 必须显式声明派生 --glow-gold');
  assert.match(wwAppBody, /--glow-cyan:\s*/, '.ww-app 必须显式声明派生 --glow-cyan');

  const tplText = fs.readFileSync(path.join(OPENING_UI_DIR, 'template.html'), 'utf8');
  assert.match(
    tplText,
    /<div\b[^>]*\bid="ww-app"[^>]*\bdata-theme="v40"/,
    'template.html 默认主容器必须设置 data-theme="v40"'
  );
  const v40DotMatch = tplText.match(/<span\b[^>]*\btp-v40\b[^>]*>/);
  assert.ok(v40DotMatch, 'template.html 必须包含 .tp-v40 主题色点');
  assert.equal(
    /\btitle=/.test(v40DotMatch[0]),
    false,
    '.tp-v40 不应带原生 title 属性以免与内置 .tip 悬浮提示重叠'
  );
});
