import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  STANDING_ILLUS_PATHS,
  ROVER_STANDING_PATHS,
  toGithubAssetUrl,
} from '../shared/contracts/character-assets.js';
import { resolveCanonicalActorKey } from '../shared/contracts/actor-identity.js';
import {
  PORTRAIT_MAP,
  ROVER_GENDER_PORTRAITS,
  findBuiltinPortraitKey,
} from '../packages/status-bar/data/portraits.js';
import {
  ROVER_CUSTOM_KEYS,
  isRoverPortraitName,
  extractRoleGender,
  resolveRoverGenderVariant,
  resolveRoverOfficialPortraitUrl,
  getRoverCustomKeyCandidates,
} from '../packages/status-bar/core/portrait-rover.js';
import {
  hasPortraitSync,
  getPortraitCountSync,
  getPortraitCount,
  getPortraitPool,
  matchPortrait,
  precacheAllPortraits,
  switchPortraitIndex,
  disposePortraitCache,
} from '../packages/status-bar/core/portrait-pool-edges.js';
import {
  cacheAllPortraits,
  countCachedPortraits,
  closePortraitDB,
} from '../packages/status-bar/core/portrait-db.js';
import {
  getSelectablePortraitKeys,
  getDefaultPortraitPreviewUrl,
  renderCustomPortraitList,
  renderCustomCharPanel,
  filterCustomCharSelect,
  resetAllSettingsBtn,
} from '../packages/status-bar/ui/custom-portrait-panel.js';
import {
  renderCharDetail,
  syncPortraitActive,
  disposeCharsTab,
} from '../packages/status-bar/ui/tab-chars.js';
import { setShadowRoot } from '../packages/status-bar/core/dom-scope.js';
import { state } from '../packages/status-bar/core/state-settings.js';
import { disposeEditModal } from '../packages/status-bar/ui/edit-modal.js';
import { WUWA_STANDING_ILLUS_MAP } from '../packages/terminal/data/dialogue-avatars-data.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MALE_RESONATORS = [
  ['凌阳', 'lingyang.webp'], ['莫特斐', 'motefei.webp'], ['布兰特', 'bulante.webp'],
  ['景燃', 'jingran.webp'], ['卡卡罗', 'kakaluo.webp'], ['渊武', 'yuanwu.webp'],
  ['相里要', 'xiangliyao.webp'], ['秋水', 'qiushui.webp'], ['忌炎', 'jiyan.webp'],
  ['仇远', 'qiuyuan.webp'], ['陆·赫斯', 'luhesi.webp'],
];

function createMockEl(tag = 'DIV', id = '', classes = []) {
  const cls = new Set(classes);
  const attrs = new Map();
  const listeners = new Map();
  let _innerHTML = '';
  const el = {
    tagName: tag.toUpperCase(),
    id,
    value: '',
    hidden: false,
    src: '',
    open: false,
    isConnected: true,
    parentNode: null,
    children: [],
    style: {
      backgroundImage: '',
      setProperty(k, v) { this[k] = v; },
      removeProperty(k) { delete this[k]; },
    },
    classList: {
      add: (...xs) => xs.forEach((x) => cls.add(x)),
      remove: (...xs) => xs.forEach((x) => cls.delete(x)),
      toggle: (x, force) => (force === undefined ? (cls.has(x) ? (cls.delete(x), false) : (cls.add(x), true)) : (force ? cls.add(x) : cls.delete(x), Boolean(force))),
      contains: (x) => cls.has(x),
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    hasAttribute: (k) => attrs.has(k),
    removeAttribute: (k) => attrs.delete(k),
    addEventListener: (t, fn) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t).add(fn); },
    removeEventListener: (t, fn) => listeners.get(t)?.delete(fn),
    dispatchEvent: (ev) => { for (const fn of [...(listeners.get(ev.type) || [])]) fn(ev); },
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; },
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((c) => c !== this); this.parentNode = null; },
    showModal() { this.open = true; },
    close() { this.open = false; },
    querySelector(sel) {
      if (sel === '.custom-portrait-thumb' && _innerHTML.includes('custom-portrait-thumb')) {
        if (!this._thumb) {
          this._thumb = createMockEl('IMG', '', ['custom-portrait-thumb']);
          const m = _innerHTML.match(/<img[^>]*class="custom-portrait-thumb"[^>]*src="([^"]*)"/);
          this._thumb.src = m ? m[1] : '';
          this._thumb.hidden = /<img[^>]*class="custom-portrait-thumb"[^>]*\bhidden\b/.test(_innerHTML);
        }
        return this._thumb;
      }
      return null;
    },
    querySelectorAll: () => [],
    get innerHTML() { return _innerHTML; },
    set innerHTML(v) { _innerHTML = String(v || ''); this._thumb = null; if (_innerHTML) this.children = [{}]; else this.children = []; },
    get offsetWidth() { return 100; },
  };
  return el;
}

function createMockShadowRoot(elements) {
  const byIdMap = new Map(Object.entries(elements).filter(([k]) => !k.startsWith('.')));
  return {
    host: createMockEl('DIV', 'sb-host'),
    getElementById: (id) => byIdMap.get(id) || null,
    querySelector: (sel) => {
      if (sel.startsWith('#')) return byIdMap.get(sel.slice(1)) || null;
      if (elements[sel]) return elements[sel];
      return null;
    },
    querySelectorAll: () => [],
    appendChild(child) { child.parentNode = this; return child; },
  };
}

function withMockPortraitFetch(fn, { failUrls = null } = {}) {
  const origFetch = globalThis.fetch;
  const requested = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    requested.push(u);
    if (failUrls && failUrls(u)) return { ok: false, status: 500 };
    return { ok: true, blob: async () => new Blob([new Uint8Array(256)], { type: 'image/webp' }) };
  };
  return Promise.resolve().then(() => fn(requested)).finally(() => { globalThis.fetch = origFetch; });
}

function installMockIndexedDb(keys, { useCursor = false } = {}) {
  const origIdb = globalThis.indexedDB;
  const store = useCursor
    ? {
      openKeyCursor() {
        const req = { addEventListener(t, fn) { if (t === 'success') setTimeout(() => {
          let i = 0;
          const step = () => fn({ target: { result: i < keys.length ? { key: keys[i], continue: () => { i++; step(); } } : null } });
          step();
        }, 0); } };
        return req;
      },
    }
    : {
      getAllKeys() {
        const req = { result: [...keys], addEventListener(t, fn) { if (t === 'success') setTimeout(() => fn({ target: req }), 0); } };
        return req;
      },
    };
  const fakeDb = {
    objectStoreNames: { contains: () => true },
    transaction: () => ({ objectStore: () => store }),
    close: () => {},
  };
  globalThis.indexedDB = {
    open() {
      const req = { result: fakeDb, addEventListener(t, fn) { if (t === 'success') setTimeout(() => fn({ target: req }), 0); } };
      return req;
    },
  };
  closePortraitDB();
  return () => { closePortraitDB(); globalThis.indexedDB = origIdb; };
}

test('11 male Resonators: StandingIllus/*.webp exist as 524x720 VP8X+alpha WebP and Traditional Chinese aliases resolve', () => {
  for (const [name, filename] of MALE_RESONATORS) {
    const relPath = `StandingIllus/${filename}`;
    assert.equal(STANDING_ILLUS_PATHS[name], relPath);
    const buf = fs.readFileSync(path.join(ROOT_DIR, relPath));
    assert.ok(buf.length >= 30);
    assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
    assert.equal(buf.toString('ascii', 8, 12), 'WEBP');
    assert.equal(buf.toString('ascii', 12, 16), 'VP8X');
    assert.equal(Boolean(buf[20] & 0x10), true, `${relPath} missing alpha`);
    assert.equal((buf[24] | (buf[25] << 8) | (buf[26] << 16)) + 1, 524);
    assert.equal((buf[27] | (buf[28] << 8) | (buf[29] << 16)) + 1, 720);
  }
  for (const [alias, canonical] of [
    ['凌陽', '凌阳'], ['布蘭特', '布兰特'], ['卡卡羅', '卡卡罗'],
    ['淵武', '渊武'], ['仇遠', '仇远'], ['陸·赫斯', '陆·赫斯'], ['陸赫斯', '陆·赫斯'],
    ['陆赫斯', '陆·赫斯'], ['陆・赫斯', '陆·赫斯'], ['景然', '景燃'],
  ]) {
    assert.equal(resolveCanonicalActorKey(alias, STANDING_ILLUS_PATHS), canonical);
    assert.equal(findBuiltinPortraitKey(alias), canonical);
  }
});

test('11 male Resonators: trigger across PORTRAIT_MAP, terminal map, pool, matchPortrait, precacheAllPortraits, and selector', async () => {
  const selectableKeys = getSelectablePortraitKeys();
  await withMockPortraitFetch(async (requested) => {
    for (const [name, filename] of MALE_RESONATORS) {
      const relPath = `StandingIllus/${filename}`;
      const expectedUrl = toGithubAssetUrl(relPath);
      assert.equal(PORTRAIT_MAP[name], expectedUrl);
      assert.equal(WUWA_STANDING_ILLUS_MAP[name], relPath);
      assert.equal(findBuiltinPortraitKey(name), name);
      assert.equal(hasPortraitSync(name), true);
      assert.equal(getPortraitCountSync(name), 1);
      assert.equal(await getPortraitCount(name), 1);
      assert.ok(selectableKeys.includes(name));
      assert.equal(getDefaultPortraitPreviewUrl(name), expectedUrl);
      assert.deepEqual((await getPortraitPool(name)).map((x) => x.remote), [expectedUrl]);

      const beforeLen = requested.length;
      const matched = await matchPortrait(name);
      assert.ok(matched && typeof matched === 'object' && matched.size >= 200);
      assert.equal(requested[beforeLen], expectedUrl);
    }
    const beforePrecache = requested.length;
    await precacheAllPortraits('景然');
    assert.equal(requested[beforePrecache], PORTRAIT_MAP['景燃']);
  });
});

test('portrait-db: official cache list has exactly 61 URLs (no legacy piaobozhe.webp) and countCachedPortraits ignores stale keys', async () => {
  assert.equal(ROVER_GENDER_PORTRAITS.m, toGithubAssetUrl(ROVER_STANDING_PATHS.m));
  assert.equal(ROVER_GENDER_PORTRAITS.f, toGithubAssetUrl(ROVER_STANDING_PATHS.f));
  let officialUrls = [];
  await withMockPortraitFetch(async (requested) => {
    let lastTotal = 0;
    await cacheAllPortraits((_done, total) => { lastTotal = total; });
    assert.equal(lastTotal, 61);
    officialUrls = [...new Set(requested)];
    assert.equal(officialUrls.length, 61);
    const urlSet = new Set(officialUrls);
    assert.equal(urlSet.has(PORTRAIT_MAP['漂泊者']), false, 'legacy piaobozhe.webp must be excluded');
    for (const [name] of MALE_RESONATORS) assert.ok(urlSet.has(PORTRAIT_MAP[name]));
    assert.ok(urlSet.has(ROVER_GENDER_PORTRAITS.m));
    assert.ok(urlSet.has(ROVER_GENDER_PORTRAITS.f));
  });

  // Stale legacy piaobozhe.webp + custom_* keys in IDB must NEVER overflow 61/61 to 62/61
  const dbKeysWithStale = [...officialUrls, PORTRAIT_MAP['漂泊者'], 'custom_漂泊者'];
  let restore = installMockIndexedDb(dbKeysWithStale, { useCursor: false });
  try { assert.equal(await countCachedPortraits(), 61); } finally { restore(); }
  restore = installMockIndexedDb(dbKeysWithStale, { useCursor: true });
  try { assert.equal(await countCachedPortraits(), 61); } finally { restore(); }
});

test('portrait-rover: strict variable-gender-only resolution, expanded variants, false positives, and empty unknown custom keys', async () => {
  const maleUrl = ROVER_GENDER_PORTRAITS.m;
  const femaleUrl = ROVER_GENDER_PORTRAITS.f;
  assert.equal(resolveRoverOfficialPortraitUrl('漂泊者', { 性别: '男' }, ROVER_GENDER_PORTRAITS), maleUrl);
  assert.equal(resolveRoverOfficialPortraitUrl('漂泊者', { 性别: '女' }, ROVER_GENDER_PORTRAITS), femaleUrl);
  assert.equal(resolveRoverOfficialPortraitUrl('男漂泊者', { 性别: '女' }, ROVER_GENDER_PORTRAITS), femaleUrl);
  assert.equal(resolveRoverOfficialPortraitUrl('女漂泊者', { 性别: '男' }, ROVER_GENDER_PORTRAITS), maleUrl);

  const sdConflictF = { 玩家: { 性别: '男' }, 世界: { NPC漂泊者: { 性别: '男' } }, 角色: { 男漂泊者: { 性别: '女' } } };
  const sdConflictM = { 玩家: { 性别: '女' }, 世界: { NPC漂泊者: { 性别: '女' } }, 角色: { 女漂泊者: { 性别: '男' } } };
  assert.equal(extractRoleGender('男漂泊者', sdConflictF), '女');
  assert.equal(resolveRoverOfficialPortraitUrl('男漂泊者', sdConflictF, ROVER_GENDER_PORTRAITS), femaleUrl);
  assert.equal(extractRoleGender('女漂泊者', sdConflictM), '男');
  assert.equal(resolveRoverOfficialPortraitUrl('女漂泊者', sdConflictM, ROVER_GENDER_PORTRAITS), maleUrl);

  for (const ctx of [undefined, null, {}, { 性别: '' }, { 性别: '未知' }, { 玩家: { 性别: '男' }, 角色: { 男漂泊者: { 性别: '未知' } } }]) {
    assert.equal(hasPortraitSync('男漂泊者', ctx), false);
    assert.equal(resolveRoverOfficialPortraitUrl('男漂泊者', ctx, ROVER_GENDER_PORTRAITS), null);
    assert.deepEqual(await getPortraitPool('男漂泊者', ctx), []);
    assert.deepEqual(getRoverCustomKeyCandidates('男漂泊者', ctx), []);
  }
  assert.deepEqual(getRoverCustomKeyCandidates('漂泊者', { 性别: '男' }), ['漂泊者（男）', '漂泊者']);
  assert.deepEqual(getRoverCustomKeyCandidates('漂泊者', { 性别: '女' }), ['漂泊者（女）', '漂泊者']);

  for (const s of ['男', '男性', 'male', 'Male', 'M', '  m  ']) assert.equal(resolveRoverGenderVariant('漂泊者', { 性别: s }), 'm');
  for (const s of ['女', '女性', 'female', 'Female', 'F', '  f  ']) assert.equal(resolveRoverGenderVariant('漂泊者', { 性别: s }), 'f');

  const positiveAliases = [
    '漂泊者', '男漂泊者', '女漂泊者', '漂泊者（男）', '漂泊者（女）', '漂泊者(男)', '漂泊者(女)',
    '漂泊者【男】', '漂泊者·男', '男漂', '女漂', '阿漂', 'NPC漂泊者', 'NPC男漂泊者', 'NPC女漂泊者',
    'NPC漂泊者（女）', '男 漂泊者', '男·漂泊者', '男漂泊者（今州）', '漂泊者（ 男 ）', '漂泊者（衍射男）',
    '漂泊者（衍射/男）', 'Rover', 'Male Rover', 'Female Rover', 'Rover (M)', 'Rover(F)', 'Rover（女）',
    'Spectro Rover', '衍射漂泊者', '衍射男漂泊者', '漂泊者·气动', '漂泊者·衍射（男）', '湮灭女漂泊者',
  ];
  for (const alias of positiveAliases) {
    assert.equal(isRoverPortraitName(alias), true, `expected Rover alias: ${alias}`);
    assert.equal(findBuiltinPortraitKey(alias), '漂泊者');
  }
  for (const bad of ['漂泊者的朋友', '像漂泊者的人', 'Land Rover', '假漂泊者', '忌炎', '卡卡罗']) {
    assert.equal(isRoverPortraitName(bad), false, `unexpected Rover match: ${bad}`);
  }
});

test('portrait-pool-edges: switchPortraitIndex Rover isolation, legacy fallback, alias normalization & getPortraitCount/precacheAllPortraits', async () => {
  const prevCfg = { ...state.customPortraitConfig };
  const prevCache = { ...state.customPortraitCache };
  const prevIdx = { ...state.portraitSwitchIndex };
  try {
    state.customPortraitConfig = { '漂泊者（男）': true, '漂泊者（女）': true, 漂泊者: true, 景燃: true };
    state.customPortraitCache = {
      '漂泊者（男）': ['data:image/webp;base64,maleA'],
      '漂泊者（女）': ['data:image/webp;base64,femaleA'],
      漂泊者: ['data:image/webp;base64,legacyA'],
      景燃: ['data:image/webp;base64,jrA'],
    };
    state.portraitSwitchIndex = { 漂泊者: 1 };
    const origIdb = globalThis.indexedDB;
    const storeMap = new Map([
      ['custom_漂泊者（男）', ['data:image/webp;base64,maleA']],
      ['custom_漂泊者（女）', ['data:image/webp;base64,femaleA']],
      ['custom_漂泊者', ['data:image/webp;base64,legacyA']],
      ['custom_景燃', ['data:image/webp;base64,jrA']],
    ]);
    const fakeDb = {
      objectStoreNames: { contains: () => true },
      transaction: () => ({ objectStore: () => ({ get: (k) => ({ result: storeMap.get(k), addEventListener(t, fn) { if (t === 'success') setTimeout(() => fn({ target: this }), 0); } }) }) }),
      close: () => {},
    };
    globalThis.indexedDB = { open: () => ({ result: fakeDb, addEventListener(t, fn) { if (t === 'success') setTimeout(() => fn({ target: this }), 0); } }) };
    closePortraitDB();
    try {
      const maleSd = { 角色: { 漂泊者: { 性别: '男' } } };
      const femaleSd = { 角色: { 漂泊者: { 性别: '女' } } };
      assert.equal(await getPortraitCount('漂泊者', 0, maleSd), 2);
      // Legacy portraitSwitchIndex['漂泊者'] === 1 fallback when gendered key unset
      assert.equal(await matchPortrait('漂泊者', 0, maleSd), 'data:image/webp;base64,maleA');
      // 4-arg switch isolates 漂泊者（男） from 漂泊者（女）
      assert.equal(await switchPortraitIndex('漂泊者', 1, 0, maleSd), true);
      assert.equal(state.portraitSwitchIndex['漂泊者（男）'], 0);
      assert.equal(state.portraitSwitchIndex['漂泊者（女）'], undefined);
      // Legacy 2-arg switch (name, sd)
      assert.equal(await switchPortraitIndex('漂泊者', femaleSd), true);
      assert.equal(state.portraitSwitchIndex['漂泊者（女）'], 0);
      // Non-Rover alias 景然 normalizes index key to 景燃
      assert.equal(await switchPortraitIndex('景然', 1, 0), true);
      assert.equal(state.portraitSwitchIndex['景燃'], 1);
      assert.equal(state.portraitSwitchIndex['景然'], undefined);
      // precacheAllPortraits forwards roleOrSd for Rover
      await withMockPortraitFetch(async (requested) => {
        await precacheAllPortraits('漂泊者', 0, maleSd);
        assert.deepEqual(requested, [ROVER_GENDER_PORTRAITS.m]);
      });
    } finally { closePortraitDB(); globalThis.indexedDB = origIdb; }
  } finally {
    state.customPortraitConfig = prevCfg;
    state.customPortraitCache = prevCache;
    state.portraitSwitchIndex = prevIdx;
  }
});

test('tab-chars.js runtime mock-DOM: renderCharDetail & syncPortraitActive switch 男 -> 女 -> 未知 and clear retry state', async () => {
  const origMvu = globalThis.Mvu;
  const origShow = state.showCharPortrait;
  const origActive = state.currentActiveChar;
  let currentSd = { 角色: { 漂泊者: { 性别: '男', 归属: '同伴', 是否在场: 'true' } } };
  globalThis.Mvu = { getMvuData: () => ({ stat_data: currentSd }) };

  const card = createMockEl('DIV', '', ['tide-card', 'expanded']);
  const pageChars = createMockEl('DIV', 'page-chars', ['tab-page', 'active']);
  const layer = createMockEl('DIV', '', ['char-portrait-layer']);
  const prevLayer = createMockEl('DIV', '', ['char-portrait-layer-prev']);
  const retryBtn = createMockEl('BUTTON', 'portrait-retry-btn');
  const switchBtn = createMockEl('BUTTON', 'portrait-switch-btn');
  const eyeBtn = createMockEl('BUTTON', 'portrait-eye-btn');
  const detailEl = createMockEl('DIV', 'char-detail');
  retryBtn.hidden = true;
  setShadowRoot(createMockShadowRoot({
    'page-chars': pageChars, 'portrait-retry-btn': retryBtn, 'portrait-switch-btn': switchBtn,
    'portrait-eye-btn': eyeBtn, 'char-detail': detailEl,
    '.tide-card': card, '.tab-page.active': pageChars,
    '.char-portrait-layer': layer, '.char-portrait-layer-prev': prevLayer,
  }));
  state.showCharPortrait = true;
  state.currentActiveChar = '漂泊者';

  try {
    await withMockPortraitFetch(async (requested) => {
      await renderCharDetail('漂泊者', currentSd.角色['漂泊者'], currentSd);
      assert.equal(requested[requested.length - 1], ROVER_GENDER_PORTRAITS.m);
      assert.equal(card.classList.contains('char-has-portrait'), true);
      assert.ok(layer.style.backgroundImage.includes('url('));

      // Switch gender 男 -> 女: syncPortraitActive detects genderToken change and reloads Female Rover
      currentSd = { 角色: { 漂泊者: { 性别: '女', 归属: '同伴', 是否在场: 'true' } } };
      const beforeFemale = requested.length;
      syncPortraitActive();
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(requested[beforeFemale], ROVER_GENDER_PORTRAITS.f);
      assert.equal(card.classList.contains('char-has-portrait'), true);

      // Switch gender 女 -> 未知: syncPortraitActive clears portrait stage classes
      currentSd = { 角色: { 漂泊者: { 性别: '未知', 归属: '同伴', 是否在场: 'true' } } };
      syncPortraitActive();
      assert.equal(card.classList.contains('char-has-portrait'), false);
    });

    // Failed Male Rover shows retry button, then switching to 未知 clears failed state & hides retry button
    currentSd = { 角色: { 漂泊者: { 性别: '男', 归属: '同伴', 是否在场: 'true' } } };
    await withMockPortraitFetch(async () => {
      await renderCharDetail('漂泊者', currentSd.角色['漂泊者'], currentSd);
      assert.equal(retryBtn.hidden, false);
      currentSd = { 角色: { 漂泊者: { 性别: '未知', 归属: '同伴', 是否在场: 'true' } } };
      syncPortraitActive();
      assert.equal(retryBtn.hidden, true);
    }, { failUrls: () => true });
  } finally {
    disposeCharsTab();
    disposePortraitCache();
    setShadowRoot(null);
    state.showCharPortrait = origShow;
    state.currentActiveChar = origActive;
    globalThis.Mvu = origMvu;
  }
});

test('custom-portrait-panel.js runtime: preview card, legacy 漂泊者（旧版通用）, inherited status, and resetAllSettingsBtn', async () => {
  const prevCfg = { ...state.customPortraitConfig };
  const prevIdx = { ...state.portraitSwitchIndex };
  const origDoc = globalThis.document;
  const sbRoot = createMockEl('DIV', 'sb-root');
  const sel = createMockEl('SELECT', 'custom-char-select');
  const panel = createMockEl('DIV', 'custom-char-panel');
  const addedList = createMockEl('DIV', 'custom-added-list');
  const fitMode = createMockEl('SELECT', 'portrait-fit-mode');
  setShadowRoot(createMockShadowRoot({
    'sb-root': sbRoot, 'custom-char-select': sel, 'custom-char-panel': panel,
    'custom-added-list': addedList, 'portrait-fit-mode': fitMode, '#sb-root': sbRoot,
  }));
  let lastDialog = null;
  globalThis.document = {
    body: sbRoot,
    createElement: (tag) => {
      const el = createMockEl(tag);
      if (tag.toLowerCase() === 'dialog') lastDialog = el;
      return el;
    },
  };
  try {
    // Without legacy custom config: only 漂泊者（男） & 漂泊者（女）
    state.customPortraitConfig = {};
    assert.equal(getSelectablePortraitKeys().includes('漂泊者'), false);

    // With legacy customPortraitConfig['漂泊者']: exposes 漂泊者（旧版通用） & shows 沿用旧版通用立绘
    state.customPortraitConfig = { 漂泊者: true };
    state.portraitSwitchIndex = { '漂泊者（男）': 1, 景燃: 1 };
    assert.equal(getSelectablePortraitKeys().includes('漂泊者'), true);
    renderCustomPortraitList();
    assert.ok(sel.innerHTML.includes('漂泊者（旧版通用）'));

    filterCustomCharSelect({ stopPropagation() {}, target: { value: '旧版' } });
    assert.ok(sel.innerHTML.includes('漂泊者（旧版通用）'));

    renderCustomCharPanel('漂泊者（男）');
    assert.ok(panel.innerHTML.includes('custom-portrait-preview-card'));
    assert.ok(panel.innerHTML.includes('custom-portrait-thumb'));
    assert.equal(panel.innerHTML.includes('onerror='), false);
    assert.ok(panel.innerHTML.includes('沿用旧版通用立绘'));
    assert.ok(panel._thumb);
    panel._thumb.dispatchEvent({ type: 'error' });
    assert.equal(panel._thumb.hidden, true);

    // resetAllSettingsBtn clears state.portraitSwitchIndex after confirm modal
    const resetPromise = resetAllSettingsBtn({ stopPropagation() {} });
    await new Promise((r) => setTimeout(r, 15));
    assert.ok(lastDialog, 'expected confirm dialog to open');
    lastDialog.dispatchEvent({ type: 'keydown', key: 'Enter', target: createMockEl('DIV'), preventDefault() {}, stopPropagation() {} });
    await resetPromise;
    assert.deepEqual(state.portraitSwitchIndex, {});
    assert.deepEqual(state.customPortraitConfig, {});
  } finally {
    disposeEditModal();
    setShadowRoot(null);
    globalThis.document = origDoc;
    state.customPortraitConfig = prevCfg;
    state.portraitSwitchIndex = prevIdx;
  }
});

test('status-bar/index.js: prewarmActivePortrait forwards stat_data into matchPortrait', () => {
  const indexSrc = fs.readFileSync(path.join(ROOT_DIR, 'src_v2/packages/status-bar/index.js'), 'utf8');
  assert.match(indexSrc, /async function prewarmActivePortrait\(charName, seq\)[\s\S]*?const sd = getData\(\);[\s\S]*?await matchPortrait\(charName, sd\);/);
});
