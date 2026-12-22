import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

import {
  isValidSpeakerName,
  parseDialogueLine,
  groupConsecutiveDialogues,
} from '../packages/terminal/core/dialogue-parser.js';
import {
  excludedSlot,
  unwrapInlineDecorators,
  isAllowedStoryDetails,
} from '../packages/terminal/core/dialogue-dom-nodes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function createMockDom() {
  class MockNode {
    constructor(nodeType) {
      this.nodeType = nodeType;
      this.parentNode = null;
      this.childNodes = [];
    }
    get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
    get nextElementSibling() {
      const sibs = this.parentNode?.childNodes;
      if (!Array.isArray(sibs)) return null;
      const idx = sibs.indexOf(this);
      for (let i = idx + 1; i < sibs.length; i++) {
        if (sibs[i]?.nodeType === 1) return sibs[i];
      }
      return null;
    }
    get isConnected() {
      let cur = this;
      while (cur) { if (cur === doc.documentElement || cur === doc.body || cur === doc.head) return true; cur = cur.parentNode; }
      return false;
    }
    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.childNodes.indexOf(this);
      if (idx !== -1) this.parentNode.childNodes.splice(idx, 1);
      this.parentNode = null;
    }
    replaceWith(next) {
      if (!this.parentNode) return;
      this.parentNode.insertBefore(next, this);
      this.remove();
    }
  }

  class MockText extends MockNode {
    constructor(text) { super(3); this.textContent = String(text ?? ''); }
  }

  class MockElement extends MockNode {
    constructor(tag) {
      super(1);
      this.tagName = String(tag).toUpperCase();
      this._attrs = new Map();
      this._classes = new Set();
      this._listeners = new Map();
      this._styleProps = new Map();
      this.hidden = false;
      this.dataset = {};
      this.readyState = 0;
      this.style = {
        display: '',
        objectPosition: '',
        transform: '',
        transformOrigin: '',
        setProperty: (k, v) => this._styleProps.set(k, String(v)),
        getPropertyValue: (k) => this._styleProps.get(k) || '',
      };
      this.classList = {
        add: (...cs) => cs.forEach((c) => c && this._classes.add(c)),
        remove: (...cs) => cs.forEach((c) => this._classes.delete(c)),
        contains: (c) => this._classes.has(c),
        toggle: (c, f) => (f === undefined ? (this._classes.has(c) ? this._classes.delete(c) : this._classes.add(c)) : (f ? this._classes.add(c) : this._classes.delete(c))),
      };
    }
    get className() { return Array.from(this._classes).join(' '); }
    set className(v) { this._classes = new Set(String(v || '').split(/\s+/).filter(Boolean)); }
    get id() { return this._attrs.get('id') || ''; }
    set id(v) { this._attrs.set('id', String(v)); }
    get src() { return this._attrs.get('src') || ''; }
    set src(v) { this._attrs.set('src', String(v)); }
    get firstChild() { return this.childNodes[0] || null; }
    get childElementCount() { return this.childNodes.filter((n) => n.nodeType === 1).length; }
    get textContent() { return this.childNodes.map((n) => n.textContent || '').join(''); }
    set textContent(v) {
      this.childNodes.forEach((c) => { c.parentNode = null; });
      this.childNodes = [];
      if (v !== '' && v !== null && v !== undefined) this.appendChild(new MockText(v));
    }
    setAttribute(k, v) { this._attrs.set(String(k), String(v)); }
    getAttribute(k) { return this._attrs.has(String(k)) ? this._attrs.get(String(k)) : null; }
    removeAttribute(k) { this._attrs.delete(String(k)); }
    hasAttribute(k) { return this._attrs.has(String(k)); }
    load() { this._loadCalls = (this._loadCalls || 0) + 1; }
    play() { this._playCalls = (this._playCalls || 0) + 1; return Promise.resolve(); }
    pause() { this._pauseCalls = (this._pauseCalls || 0) + 1; }
    appendChild(child) {
      if (child.parentNode) child.remove();
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    insertBefore(child, ref) {
      if (!ref) return this.appendChild(child);
      if (child.parentNode) child.remove();
      const idx = this.childNodes.indexOf(ref);
      child.parentNode = this;
      if (idx === -1) this.childNodes.push(child);
      else this.childNodes.splice(idx, 0, child);
      return child;
    }
    matches(selector) {
      return String(selector).split(',').some((part) => {
        const s = part.trim();
        if (!s) return false;
        let rest = s;
        const tagM = rest.match(/^[a-zA-Z][\w-]*/);
        if (tagM) { if (this.tagName !== tagM[0].toUpperCase()) return false; rest = rest.slice(tagM[0].length); }
        while (rest.length) {
          if (rest[0] === '#') {
            const m = rest.match(/^#([\w-]+)/); if (!m || this.id !== m[1]) return false; rest = rest.slice(m[0].length);
          } else if (rest[0] === '.') {
            const m = rest.match(/^\.([\w-]+)/); if (!m || !this._classes.has(m[1])) return false; rest = rest.slice(m[0].length);
          } else if (rest[0] === '[') {
            const m = rest.match(/^\[([^\]]+)\]/); if (!m) return false;
            const eq = m[1].indexOf('=');
            if (eq === -1) { if (this.getAttribute(m[1].trim()) === null) return false; }
            else {
              const k = m[1].slice(0, eq).trim();
              const v = m[1].slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
              if (this.getAttribute(k) !== v) return false;
            }
            rest = rest.slice(m[0].length);
          } else return false;
        }
        return true;
      });
    }
    closest(selector) {
      let cur = this;
      while (cur && cur.nodeType === 1) { if (cur.matches(selector)) return cur; cur = cur.parentNode; }
      return null;
    }
    querySelectorAll(selector) {
      const out = [];
      const walk = (node) => {
        for (const c of node.childNodes) {
          if (c.nodeType === 1) { if (c.matches(selector)) out.push(c); walk(c); }
        }
      };
      walk(this);
      return out;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }
    dispatchEvent(ev) {
      for (const fn of this._listeners.get(ev.type) || []) fn(ev);
      return true;
    }
  }

  const doc = {
    documentElement: null,
    head: null,
    body: null,
    _listeners: new Map(),
    createElement: (tag) => new MockElement(tag),
    createTextNode: (txt) => new MockText(txt),
    getElementById: (id) => doc.documentElement.querySelector(`#${id}`),
    querySelector: (sel) => doc.documentElement.querySelector(sel),
    querySelectorAll: (sel) => doc.documentElement.querySelectorAll(sel),
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); },
    dispatchEvent(ev) {
      for (const fn of this._listeners.get(ev.type) || []) fn(ev);
      return true;
    },
  };
  doc.documentElement = new MockElement('html');
  doc.head = doc.documentElement.appendChild(new MockElement('head'));
  doc.body = doc.documentElement.appendChild(new MockElement('body'));
  return { doc, MockElement, MockText };
}

function createMockLocalStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(String(k), String(v)),
    removeItem: (k) => map.delete(String(k)),
    clear: () => map.clear(),
  };
}

function installHostEnv(t, overrides = {}) {
  const { doc } = createMockDom();
  const ls = createMockLocalStorage();
  const winListeners = new Map();
  const hostWin = {
    document: doc,
    localStorage: ls,
    CustomEvent: class MockCustomEvent {
      constructor(type, init = {}) { this.type = type; this.detail = init.detail; }
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { winListeners.get(type)?.delete(fn); },
    dispatchEvent(ev) {
      for (const fn of winListeners.get(ev.type) || []) fn(ev);
      return true;
    },
    matchMedia: () => ({ matches: false }),
    SillyTavern: { getContext: () => ({ name1: '漂泊者' }) },
    URL: {
      _seq: 0,
      createObjectURL() { this._seq += 1; return `blob:mock/${this._seq}`; },
      revokeObjectURL() {},
    },
    ...overrides.hostWin,
  };
  hostWin.parent = hostWin;
  hostWin.top = hostWin;

  const keys = ['window', 'document', 'localStorage', 'CustomEvent', 'SillyTavern'];
  const saved = {};
  for (const k of keys) saved[k] = globalThis[k];

  globalThis.window = hostWin;
  globalThis.document = doc;
  globalThis.localStorage = ls;
  globalThis.CustomEvent = hostWin.CustomEvent;
  globalThis.SillyTavern = hostWin.SillyTavern;

  t.after(() => {
    for (const k of keys) {
      if (saved[k] === undefined) delete globalThis[k];
      else globalThis[k] = saved[k];
    }
  });

  return { doc, hostWin, ls };
}

async function loadBundledEngine() {
  const built = await esbuild.build({
    entryPoints: [path.resolve(__dirname, '../packages/terminal/core/dialogue-beautify.js')],
    bundle: true,
    write: false,
    format: 'esm',
    loader: { '.css': 'text', '.html': 'text' },
  });
  const modUrl = 'data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text, 'utf8').toString('base64');
  return import(modUrl);
}

test('dialogue-parser: 支持「」/“”、{{user}}/「心」/点号名、{name}/**name**、形态后缀、连续多动作与单行多拍', () => {
  assert.equal(isValidSpeakerName('{{user}}'), true);
  assert.equal(isValidSpeakerName('「心」'), true);
  assert.equal(isValidSpeakerName('Dr.Nueve'), true);
  assert.equal(isValidSpeakerName('Mr.K'), true);
  assert.equal(isValidSpeakerName('陆·赫斯'), true);
  assert.equal(isValidSpeakerName('.Dr'), false);
  assert.equal(isValidSpeakerName('Dr.'), false);
  assert.equal(isValidSpeakerName('A..B'), false);

  const p1 = parseDialogueLine('{{user}}「我们出发。」');
  assert.equal(p1.speaker, '{{user}}');
  assert.equal(p1.speech, '我们出发。');

  const p2 = parseDialogueLine('守岸人“欢迎回到黑海岸。”');
  assert.equal(p2.speaker, '守岸人');
  assert.equal(p2.speech, '欢迎回到黑海岸。');

  const p3 = parseDialogueLine('{景燃}「前方风雪渐大。」');
  assert.equal(p3.speaker, '景燃');
  assert.equal(p3.speech, '前方风雪渐大。');

  const p4 = parseDialogueLine('**长离**「不妨先饮一盏清茶。」');
  assert.equal(p4.speaker, '长离');
  assert.equal(p4.speech, '不妨先饮一盏清茶。');

  const p5 = parseDialogueLine('漂泊者【女】：「交给我吧。」');
  assert.equal(p5.speaker, '漂泊者【女】');
  assert.equal(p5.speech, '交给我吧。');

  const p6 = parseDialogueLine('今汐【轻拂袖角】【浅笑】「风停了。」【合扇】【微弯眼角】');
  assert.deepEqual(p6.preActions, ['轻拂袖角', '浅笑']);
  assert.deepEqual(p6.postActions, ['合扇', '微弯眼角']);
  assert.equal(p6.beats.length, 1);

  const p7 = parseDialogueLine('今汐【放下茶杯】「坐吧。」【微笑】「茶刚沏好。」');
  assert.equal(p7.beats.length, 2);
  assert.equal(p7.beats[0].preAction, '放下茶杯');
  assert.equal(p7.beats[0].speech, '坐吧。');
  assert.equal(p7.beats[1].preAction, '微笑');
  assert.equal(p7.beats[1].speech, '茶刚沏好。');

  assert.equal(parseDialogueLine('Dr.Nueve「分析完成。」')?.speaker, 'Dr.Nueve');
  assert.equal(parseDialogueLine('Mr.K“收到。”')?.speaker, 'Mr.K');
  assert.equal(parseDialogueLine('「心」【眨眨眼】「找到你了。」')?.speaker, '「心」');

  const pNested1 = parseDialogueLine('今汐「你见到「心」了吗？」');
  assert.equal(pNested1?.speaker, '今汐');
  assert.equal(pNested1?.speech, '你见到「心」了吗？');
  const pNested2 = parseDialogueLine('守岸人“关于“黑海岸”的档案已经归档。”');
  assert.equal(pNested2?.speaker, '守岸人');
  assert.equal(pNested2?.speech, '关于“黑海岸”的档案已经归档。');
});

test('dialogue-parser: 严格拦截旁白代词、章节号、HTML/Markdown 与未闭合流式半句', () => {
  const rejected = [
    '<div>今汐「标签内」</div>',
    '# 今汐「标题」',
    '- 今汐「列表」',
    '> 今汐「引用」',
    '第一章「潮汐」',
    '第3条「规则」',
    '他「代词」',
    '旁白「不应匹配」',
    '她轻声说道「不应匹配」',
    '今汐，微笑着「含逗号」',
    '今汐「流式未闭合',
    '今汐“弯引号未闭合',
    '今汐「混用引号”',
    '今汐「已闭合」【后置未闭合',
    '今汐「台词」后面跟着普通旁白。',
    '今汐「」',
  ];
  for (const line of rejected) {
    assert.equal(parseDialogueLine(line), null, `应拒绝: ${line}`);
  }
});

test('dialogue-parser: groupConsecutiveDialogues 合并同角色并保留 beats 结构', () => {
  const items = [
    { ...parseDialogueLine('今汐【点头】「第一句。」'), canonicalKey: '今汐', isPlayer: false },
    { ...parseDialogueLine('今汐【放下茶杯】「第二句。」【微笑】「第三句。」'), canonicalKey: '今汐', isPlayer: false },
    { ...parseDialogueLine('漂泊者「收到。」'), canonicalKey: '__PLAYER__', isPlayer: true },
  ];
  const merged = groupConsecutiveDialogues(items, true);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].utterances.length, 2);
  assert.equal(merged[0].utterances[1].beats.length, 2);
  assert.equal(merged[1].isPlayer, true);

  const split = groupConsecutiveDialogues(items, false);
  assert.equal(split.length, 3);
});

test('dialogue-dom-nodes: excludedSlot 与 <details> 正文白名单 + <q> 引号解包', () => {
  const { doc } = createMockDom();
  const root = doc.body.appendChild(doc.createElement('div'));

  const dStory = root.appendChild(doc.createElement('details'));
  const sStory = dStory.appendChild(doc.createElement('summary'));
  sStory.textContent = '正文剧情';
  const pStory = dStory.appendChild(doc.createElement('p'));
  assert.equal(isAllowedStoryDetails(dStory), true);
  assert.equal(excludedSlot(pStory, root), false);
  assert.equal(excludedSlot(sStory, root), true);

  const dThink = root.appendChild(doc.createElement('details'));
  const sThink = dThink.appendChild(doc.createElement('summary'));
  sThink.textContent = '思考过程';
  const pThink = dThink.appendChild(doc.createElement('p'));
  assert.equal(isAllowedStoryDetails(dThink), false);
  assert.equal(excludedSlot(pThink, root), true);

  const statusBar = root.appendChild(doc.createElement('div'));
  statusBar.className = 'wuwa-status-bar';
  const pStatus = statusBar.appendChild(doc.createElement('p'));
  assert.equal(excludedSlot(pStatus, root), true);

  // <q> 引号解包 + 内联 <em> 保留
  const pQ = doc.createElement('p');
  pQ.appendChild(doc.createTextNode('朽叶千咲'));
  const qEl = pQ.appendChild(doc.createElement('q'));
  qEl.appendChild(doc.createTextNode('风停了，'));
  const emEl = qEl.appendChild(doc.createElement('em'));
  emEl.textContent = '请坐';
  qEl.appendChild(doc.createTextNode('吧。'));
  const pieces = unwrapInlineDecorators(pQ.childNodes);
  assert.equal(pieces.map((p) => p.text).join(''), '朽叶千咲「风停了，请坐吧。」');
  assert.deepEqual(pieces.find((p) => p.text === '请坐')?.tagStack, ['EM']);
});

test('dialogue-beautify: 3 套参考卡 DOM 结构（theater/folio/bubble）、零「更换」胶囊与头像点击回调', async (t) => {
  const engine = await loadBundledEngine();
  const { doc } = installHostEnv(t);
  const profile = {
    rawSpeaker: '今汐', displayName: '今汐', canonicalKey: '今汐', actorKey: '今汐',
    isPlayer: false, formLabel: '', accentRgb: '120, 201, 190', accentHex: '#78c9be',
    monogram: '今', mediaKind: 'image', videoRole: '', videoUrls: [], staticUrls: ['https://example.com/jx.webp'],
    focalX: 50, focalY: 28, zoom: 1,
  };
  const group = {
    speaker: '今汐', rawSpeaker: '今汐', canonicalKey: '今汐', isPlayer: false,
    utterances: [{ preAction: '轻拂袖角', speech: '风停了。', postAction: '微弯眼角' }],
  };

  // 1. theater (1:1 DAL): crest 在 curtain 外部上方 + 「…」引号 + 零更换胶囊 + data-force-square
  const theaterCard = engine.renderDialogueCardElement(doc, group, {
    stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'alt2', forceSquare: false, fontScale: 100, themeMode: 'dark',
  }, { profile });
  assert.equal(theaterCard.getAttribute('data-style'), 'theater');
  assert.equal(theaterCard.getAttribute('data-avatar-mode'), 'square');
  assert.equal(theaterCard.getAttribute('data-force-square'), '0');
  assert.equal(theaterCard.querySelector('.wuwa-dlg-avatar-hint'), null, '严禁出现遮脸的更换胶囊');
  const col = theaterCard.querySelector('.wuwa-dlg-col');
  const crest = col.querySelector('.wuwa-dlg-crest');
  const curtain = col.querySelector('.wuwa-dlg-curtain');
  assert.ok(crest && curtain);
  assert.equal(curtain.querySelector('.wuwa-dlg-crest'), null, 'crest 必须在 curtain 外部上方');
  assert.equal(crest.querySelector('.wuwa-dlg-name').textContent, '今汐');
  assert.equal(crest.querySelector('.wuwa-dlg-crest-act').textContent, '轻拂袖角');
  assert.equal(curtain.querySelector('.wuwa-dlg-speech').textContent, '「风停了。」');
  assert.equal(curtain.querySelector('.wuwa-dlg-act.is-post').textContent, '微弯眼角');

  // 2. folio (1:1 创世回廊6.2): 首字染色 name-lead/name-rest + 「…」引号
  const folioCard = engine.renderDialogueCardElement(doc, group, {
    stylePreset: 'folio', dynamicEnabled: false, defaultStaticSource: 'alt2', forceSquare: false, fontScale: 100, themeMode: 'light',
  }, { profile });
  assert.equal(folioCard.getAttribute('data-style'), 'folio');
  assert.equal(folioCard.getAttribute('data-avatar-mode'), 'rounded-square');
  assert.equal(folioCard.getAttribute('data-force-square'), '0');
  assert.ok(folioCard.querySelector('.wuwa-dlg-folio-inner'));
  assert.equal(folioCard.querySelector('.wuwa-dlg-name-lead').textContent, '今');
  assert.equal(folioCard.querySelector('.wuwa-dlg-name-rest').textContent, '汐');
  assert.equal(folioCard.querySelector('.wuwa-dlg-speech').textContent, '「风停了。」');

  // 3. bubble (1:1 鸣潮轻前端): 胶囊前置动作 + 气泡台词
  const bubbleCard = engine.renderDialogueCardElement(doc, group, {
    stylePreset: 'bubble', dynamicEnabled: false, defaultStaticSource: 'alt2', forceSquare: false, fontScale: 100, themeMode: 'dark',
  }, { profile });
  assert.equal(bubbleCard.getAttribute('data-style'), 'bubble');
  assert.equal(bubbleCard.getAttribute('data-avatar-mode'), 'circle');
  assert.equal(bubbleCard.getAttribute('data-force-square'), '0');
  assert.equal(bubbleCard.querySelector('.wuwa-dlg-crest-pill').textContent, '轻拂袖角');
  assert.equal(bubbleCard.querySelector('.wuwa-dlg-speech').textContent, '风停了。');

  // 点击回调：预览可点击，仅 readonly 屏蔽
  let clicked = null;
  engine.initDialogueBeautifyRuntime({
    onOpenActorEditor: (actorKey, displayName, anchorEl) => { clicked = { actorKey, displayName, anchorEl }; },
  });
  const preview = doc.body.appendChild(doc.createElement('div'));
  preview.setAttribute('data-wuwa-dlg-preview', '1');
  preview.appendChild(theaterCard);
  const btn = theaterCard.querySelector('.wuwa-dlg-avatar-btn');
  doc.dispatchEvent({ type: 'click', target: btn, preventDefault() {}, stopPropagation() {} });
  assert.equal(clicked?.actorKey, '今汐');
  assert.equal(clicked?.displayName, '今汐');
  assert.equal(clicked?.anchorEl, btn);

  clicked = null;
  preview.setAttribute('data-wuwa-dlg-preview-readonly', '1');
  doc.dispatchEvent({ type: 'click', target: btn, preventDefault() {}, stopPropagation() {} });
  assert.equal(clicked, null);

  engine.teardownDialogueBeautifyRuntime();
});

test('dialogue-beautify: 直连 <video><source> 流式播（无 poster/无 reduced-motion 禁用）、末源降级与 blob 重试', async (t) => {
  const engine = await loadBundledEngine();
  // 模拟系统开启 prefers-reduced-motion: reduce -> 动态视频仍必须照常播放
  const { doc } = installHostEnv(t, { hostWin: { matchMedia: () => ({ matches: true }) } });
  engine.initDialogueBeautifyRuntime({});

  const videoProfile = {
    rawSpeaker: '今汐', displayName: '今汐', canonicalKey: '今汐', actorKey: '今汐',
    isPlayer: false, accentRgb: '120, 201, 190', monogram: '今',
    mediaKind: 'video', videoRole: '今汐',
    videoUrls: ['https://m1.example/a.mp4', 'https://m2.example/a.mp4'],
    staticUrls: ['https://r2.example/jx.webp'],
    focalX: 50, focalY: 30, zoom: 1.2,
    customEntry: { mode: 'dynamic', focalY: 30, zoom: 1.2 },
  };
  const card = engine.renderDialogueCardElement(doc, {
    speaker: '今汐', rawSpeaker: '今汐', canonicalKey: '今汐', isPlayer: false,
    utterances: [{ speech: '测试动态视频。' }],
  }, { stylePreset: 'theater', dynamicEnabled: true, fontScale: 100 }, { profile: videoProfile, skipVideoWarm: true });
  doc.body.appendChild(card);

  const vid = card.querySelector('video.wuwa-dlg-avatar-video');
  assert.ok(vid, '即使系统开启 reduced-motion 也必须渲染 <video>');
  assert.equal(vid.hasAttribute('poster'), false, '绝不设置静态立绘 poster');
  assert.equal(vid.getAttribute('preload'), 'auto');
  assert.equal(vid.style.objectPosition, '50% 30%');
  const sources = vid.querySelectorAll('source');
  assert.equal(sources.length, 2);
  assert.equal(sources[0].getAttribute('src'), 'https://m1.example/a.mp4');
  assert.equal(sources[1].getAttribute('src'), 'https://m2.example/a.mp4');

  // 第 1 个 <source> 失败时有 nextElementSibling -> 不得降级
  doc.dispatchEvent({ type: 'error', target: sources[0] });
  assert.ok(card.querySelector('video.wuwa-dlg-avatar-video'), '非最后一个 source 报错不得降级');

  // 最后一个 <source> 也失败 -> 降级为静态 <img>
  doc.dispatchEvent({ type: 'error', target: sources[1] });
  assert.equal(card.querySelector('video.wuwa-dlg-avatar-video'), null);
  const fallbackImg = card.querySelector('img.wuwa-dlg-avatar-img');
  assert.ok(fallbackImg);
  assert.equal(fallbackImg.getAttribute('src'), 'https://r2.example/jx.webp');

  // 静态图也失败 -> 移除 <img>，保留首字衬底
  doc.dispatchEvent({ type: 'error', target: fallbackImg });
  assert.equal(card.querySelector('img.wuwa-dlg-avatar-img'), null);
  assert.ok(card.querySelector('.wuwa-dlg-monogram'));

  // blob: 视频失败 -> 先切直连 <source> 重试一次再降级
  const card2 = engine.renderDialogueCardElement(doc, {
    speaker: '今汐', rawSpeaker: '今汐', canonicalKey: '今汐', isPlayer: false,
    utterances: [{ speech: 'blob 重试测试。' }],
  }, { stylePreset: 'theater', dynamicEnabled: true }, { profile: videoProfile, skipVideoWarm: true });
  doc.body.appendChild(card2);
  const vid2 = card2.querySelector('video.wuwa-dlg-avatar-video');
  vid2.querySelectorAll('source').forEach((s) => s.remove());
  vid2.setAttribute('data-video-source', 'blob');
  vid2.src = 'blob:bad/1';
  doc.dispatchEvent({ type: 'error', target: vid2 });
  assert.ok(card2.querySelector('video.wuwa-dlg-avatar-video'), 'blob 视频首次失败应切回直连 <source> 重试');
  assert.equal(vid2.getAttribute('data-video-source'), 'stream');
  assert.equal(vid2.querySelectorAll('source').length, 2);

  engine.teardownDialogueBeautifyRuntime();
});

test('dialogue-beautify: 深层容器穿透 + 流式原位差分零闪烁（保留同一 <video> 节点）+ MVU 签名防无效重建 + 完整还原', async (t) => {
  const engine = await loadBundledEngine();
  let moCallback = null;
  class MockMutationObserver {
    constructor(cb) { this._cb = cb; }
    observe(target) { if (target?.id === 'chat') moCallback = this._cb; }
    takeRecords() { return []; }
    disconnect() {}
  }

  const { doc, hostWin } = installHostEnv(t, { hostWin: { MutationObserver: MockMutationObserver } });
  const chat = doc.body.appendChild(doc.createElement('div'));
  chat.id = 'chat';
  const floor = chat.appendChild(doc.createElement('div'));
  floor.className = 'mes';
  floor.setAttribute('mesid', '1');
  const mesText = floor.appendChild(doc.createElement('div'));
  mesText.className = 'mes_text';

  // 深层包装容器 + <q> + <em> + 安全 XSS 测试
  const wrap = mesText.appendChild(doc.createElement('div'));
  wrap.className = 'preset-story-wrap';
  const p1 = wrap.appendChild(doc.createElement('p'));
  p1.appendChild(doc.createTextNode('今汐'));
  const q1 = p1.appendChild(doc.createElement('q'));
  q1.appendChild(doc.createTextNode('风停了，'));
  const em1 = q1.appendChild(doc.createElement('em'));
  em1.textContent = '先坐吧';
  q1.appendChild(doc.createTextNode('。<img src=x>'));

  // 允许的 <details><summary>正文</summary>
  const dStory = mesText.appendChild(doc.createElement('details'));
  const sStory = dStory.appendChild(doc.createElement('summary'));
  sStory.textContent = '正文';
  const pStory = dStory.appendChild(doc.createElement('p'));
  pStory.textContent = '长离「茶刚沏好。」';

  // 禁止的 <details><summary>思考</summary>
  const dThink = mesText.appendChild(doc.createElement('details'));
  const sThink = dThink.appendChild(doc.createElement('summary'));
  sThink.textContent = '思考';
  const pThink = dThink.appendChild(doc.createElement('p'));
  pThink.textContent = '今汐「思考内容不得美化。」';

  globalThis.localStorage.setItem('wuwa_miniapps_config_v1', JSON.stringify({
    dialogueBeautify: { enabled: true, stylePreset: 'theater', dynamicEnabled: true, mergeConsecutive: true, fontScale: 100, themeMode: 'dark' },
  }));

  let mvuGender = '女';
  let mvuHp = 100;
  engine.initDialogueBeautifyRuntime({
    getUserName: () => '漂泊者',
    getMvuSnapshot: () => ({ 玩家: { 姓名: '漂泊者', 性别: mvuGender, 是否是漂泊者: true, HP: mvuHp } }),
  });

  // 验证深层穿透 + <em> 保留 + XSS 拦截 + 思考折叠跳过
  const initCards = mesText.querySelectorAll('.wuwa-dlg-card');
  assert.equal(initCards.length, 2);
  assert.equal(dThink.querySelectorAll('.wuwa-dlg-card').length, 0);
  const card0 = initCards[0];
  const speech0 = card0.querySelector('.wuwa-dlg-speech');
  assert.equal(speech0.querySelector('em')?.textContent, '先坐吧');
  assert.equal(speech0.querySelector('img'), null, 'XSS <img src=x> 不得生成真实 img');
  const origVideo = card0.querySelector('video.wuwa-dlg-avatar-video');
  assert.ok(origVideo, '今汐应直接渲染流式 <video>');

  // 模拟流式新增同一角色第二段 -> 合并进 card0 且绝不销毁重建 <video>！
  const p2 = wrap.appendChild(doc.createElement('p'));
  p2.textContent = '今汐「窗外雨停了。」';
  moCallback([{ type: 'childList', target: wrap, addedNodes: [p2] }]);
  await new Promise((r) => setTimeout(r, 220));

  const cardsAfterStream = mesText.querySelectorAll('.wuwa-dlg-card');
  assert.equal(cardsAfterStream.length, 2);
  assert.equal(cardsAfterStream[0], card0, '原位差分必须复用同一张卡片 DOM');
  assert.equal(cardsAfterStream[0].querySelector('video.wuwa-dlg-avatar-video'), origVideo, '流式更新绝不得销毁重建 <video>');
  assert.equal(cardsAfterStream[0].querySelectorAll('.wuwa-dlg-utt').length, 2);

  // 模拟无关 MVU 字段变化（HP 变动但漂泊者上下文未变）-> 不得触发重绘！
  mvuHp = 88;
  hostWin.dispatchEvent(new hostWin.CustomEvent('wuwa:mvu-updated'));
  assert.equal(mesText.querySelectorAll('.wuwa-dlg-card')[0].querySelector('video.wuwa-dlg-avatar-video'), origVideo);

  // 关闭还原 -> 原始 DOM 完整恢复
  engine.restoreAllDialogueFloors();
  assert.equal(mesText.querySelectorAll('.wuwa-dlg-card').length, 0);
  assert.equal(p1.hidden, false);
  assert.equal(p2.hidden, false);
  assert.equal(pStory.hidden, false);

  engine.teardownDialogueBeautifyRuntime();
});

test('dialogue-beautify: 非 Array NodeList 原位流式差分 + fxUserAvatar 透传 + bust 立绘 + has-lead-quote + error stopPropagation + Mvu VARIABLE_UPDATE_ENDED', async (t) => {
  const engine = await loadBundledEngine();
  let moCallback = null;
  class MockMutationObserver {
    constructor(cb) { this._cb = cb; }
    observe(target) { if (target?.id === 'chat') moCallback = this._cb; }
    takeRecords() { return []; }
    disconnect() {}
  }
  const mvuListeners = new Map();
  const { doc, hostWin } = installHostEnv(t, {
    hostWin: {
      MutationObserver: MockMutationObserver,
      Mvu: { events: { VARIABLE_UPDATE_ENDED: 'mvu:variable_update_ended' } },
      eventOn: (ev, fn) => {
        if (!mvuListeners.has(ev)) mvuListeners.set(ev, new Set());
        mvuListeners.get(ev).add(fn);
        return { stop: () => mvuListeners.get(ev)?.delete(fn) };
      },
    },
  });

  // 1. 透明立绘在 theater + forceSquare=false 启用 bust 扣图 + 50% 12% 构图；forceSquare=true 关闭扣图并切 square；非透明静图不被 standingUrls 劫持
  const standingProfile = {
    rawSpeaker: '漂泊者', displayName: '漂泊者', canonicalKey: '__PLAYER__', actorKey: '__PLAYER__',
    isPlayer: true, accentRgb: '126, 182, 236', monogram: '漂', mediaKind: 'image', activeMode: 'default',
    staticUrls: ['https://cdn.example/OpeningLogos/RoverMale.webp'],
    standingUrls: ['https://cdn.example/OpeningLogos/RoverMale.webp'],
    focalX: 50, focalY: 24, zoom: 1,
  };
  const bustCard = engine.renderDialogueCardElement(doc, {
    speaker: '漂泊者', rawSpeaker: '漂泊者', canonicalKey: '__PLAYER__', isPlayer: true,
    utterances: [{ speech: '出发吧。' }],
  }, { stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'standing', forceSquare: false }, { profile: standingProfile });
  const bustImg = bustCard.querySelector('img.wuwa-dlg-avatar-img');
  assert.equal(bustImg?.getAttribute('src'), 'https://cdn.example/OpeningLogos/RoverMale.webp');
  assert.equal(bustImg?.style.objectPosition, '50% 12%');
  assert.equal(bustCard.getAttribute('data-bust-cutout'), '1');
  assert.equal(bustCard.getAttribute('data-transparent-cutout'), '1');
  assert.equal(bustCard.getAttribute('data-cutout-box'), '0');
  assert.equal(bustCard.getAttribute('data-force-square'), '0');
  assert.equal(bustCard.querySelector('.wuwa-dlg-speech')?.classList.contains('has-lead-quote'), true);

  const forcedSqStandCard = engine.renderDialogueCardElement(doc, {
    speaker: '漂泊者', rawSpeaker: '漂泊者', canonicalKey: '__PLAYER__', isPlayer: true,
    utterances: [{ speech: '出发吧。' }],
  }, { stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'standing', forceSquare: true }, { profile: standingProfile });
  assert.equal(forcedSqStandCard.getAttribute('data-bust-cutout'), '0');
  assert.equal(forcedSqStandCard.getAttribute('data-cutout-box'), '0');
  assert.equal(forcedSqStandCard.getAttribute('data-transparent-cutout'), '1');
  assert.equal(forcedSqStandCard.getAttribute('data-avatar-mode'), 'square');
  assert.equal(forcedSqStandCard.getAttribute('data-avatar-ratio'), 'square');
  assert.equal(forcedSqStandCard.getAttribute('data-force-square'), '1');

  const nonBustProfile = {
    ...standingProfile,
    staticUrls: ['https://example.com/closeup.webp'],
  };
  const sqCard = engine.renderDialogueCardElement(doc, {
    speaker: '漂泊者', rawSpeaker: '漂泊者', canonicalKey: '__PLAYER__', isPlayer: true,
    utterances: [{ speech: '出发吧。' }],
  }, { stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'avatar', forceSquare: false }, { profile: nonBustProfile });
  assert.equal(sqCard.querySelector('img.wuwa-dlg-avatar-img')?.getAttribute('src'), 'https://example.com/closeup.webp');
  assert.equal(sqCard.getAttribute('data-bust-cutout'), '0');
  assert.equal(sqCard.getAttribute('data-transparent-cutout'), '0');

  // 2. 真实浏览器非 Array NodeList 模拟 + fxUserAvatar 透传 + Mvu VARIABLE_UPDATE_ENDED
  const chat = doc.body.appendChild(doc.createElement('div'));
  chat.id = 'chat';
  const floor = chat.appendChild(doc.createElement('div'));
  floor.className = 'mes';
  floor.setAttribute('mesid', '2');
  const mesText = floor.appendChild(doc.createElement('div'));
  mesText.className = 'mes_text';

  // 将 mesText.childNodes 包装成非 Array 的类 NodeList 对象（Array.isArray === false）
  const rawList = mesText.childNodes;
  const makeNodeList = (arr) => ({
    get length() { return arr.length; },
    [Symbol.iterator]: () => arr[Symbol.iterator](),
    item: (i) => arr[i] ?? null,
    push: (...x) => arr.push(...x),
    splice: (...x) => arr.splice(...x),
    indexOf: (x) => arr.indexOf(x),
    filter: (fn) => arr.filter(fn),
    map: (fn) => arr.map(fn),
    forEach: (fn) => arr.forEach(fn),
  });
  Object.defineProperty(mesText, 'childNodes', {
    get: () => makeNodeList(rawList),
    configurable: true,
  });
  assert.equal(Array.isArray(mesText.childNodes), false, '必须是非 Array 的 NodeList 模拟');

  const p1 = doc.createElement('p');
  p1.textContent = '今汐「你见到「心」了吗？」';
  mesText.appendChild(p1);
  const pPlayer = doc.createElement('p');
  pPlayer.textContent = '林澈「我刚到今州。」';
  mesText.appendChild(pPlayer);

  // 2a. 先验证默认模式彻底解耦 fxUserAvatar：OC 玩家无 persona 时保持徽章，绝不被 fxUserAvatar 劫持
  const ocDefaultCard = engine.renderDialogueCardElement(doc, {
    speaker: '林澈', rawSpeaker: '林澈', canonicalKey: '__PLAYER__', isPlayer: true,
    utterances: [{ speech: '我刚到今州。' }],
  }, { stylePreset: 'theater', dynamicEnabled: true }, {
    userName: '林澈',
    fxUserAvatar: 'https://example.com/my-fx-avatar.webp',
    chatProfile: { name: '林澈', isRover: false },
    mvuSnapshot: { 玩家: { 姓名: '林澈', 性别: '男', 是否是漂泊者: false } },
  });
  assert.equal(ocDefaultCard.querySelector('img.wuwa-dlg-avatar-img'), null, '默认模式不得用 fxUserAvatar 劫持 OC 玩家头像');
  assert.ok(ocDefaultCard.querySelector('.wuwa-dlg-monogram'));

  // 2b. 显式选择 mode='feixun-user' 时才使用 fxUserAvatar，并验证非 Array NodeList 原位差分、error stopPropagation 与 VARIABLE_UPDATE_ENDED 刷新
  globalThis.localStorage.setItem('wuwa_miniapps_config_v1', JSON.stringify({
    dialogueBeautify: {
      enabled: true, stylePreset: 'theater', dynamicEnabled: true, mergeConsecutive: true, fontScale: 100, themeMode: 'dark',
      customAvatars: { __PLAYER__: { mode: 'feixun-user' } },
    },
  }));

  let fxAvatar = 'https://example.com/my-fx-avatar.webp';
  let mvuGender = '男';
  engine.initDialogueBeautifyRuntime({
    getUserName: () => '林澈',
    getFxUserAvatar: () => fxAvatar,
    getChatProfile: () => ({ name: '林澈', isRover: false }),
    getMvuSnapshot: () => ({ 玩家: { 姓名: '林澈', 性别: mvuGender, 是否是漂泊者: false } }),
  });

  const cardsExplicitFx = mesText.querySelectorAll('.wuwa-dlg-card');
  assert.equal(cardsExplicitFx.length, 2);
  const jxCard = cardsExplicitFx[0];
  const jxVideo = jxCard.querySelector('video.wuwa-dlg-avatar-video');
  assert.ok(jxVideo);
  assert.equal(jxCard.querySelector('.wuwa-dlg-speech')?.textContent, '「你见到「心」了吗？」');
  assert.equal(cardsExplicitFx[1].querySelector('img.wuwa-dlg-avatar-img')?.getAttribute('src'), 'https://example.com/my-fx-avatar.webp');

  // 流式新增今汐第二句（在非 Array NodeList 下仍必须原位复用 jxCard & jxVideo！）
  const p1b = doc.createElement('p');
  p1b.textContent = '今汐「请随我来。」';
  mesText.insertBefore(p1b, pPlayer);
  moCallback([{ type: 'childList', target: mesText, addedNodes: [p1b] }]);
  await new Promise((r) => setTimeout(r, 220));
  assert.equal(mesText.querySelectorAll('.wuwa-dlg-card')[0], jxCard, '非 Array NodeList 下必须原位复用卡片');
  assert.equal(mesText.querySelectorAll('.wuwa-dlg-card')[0].querySelector('video.wuwa-dlg-avatar-video'), jxVideo, '非 Array NodeList 下绝不销毁重建 <video>');
  assert.equal(jxCard.querySelectorAll('.wuwa-dlg-utt').length, 2);

  let stopped = false;
  const playerImg = cardsExplicitFx[1].querySelector('img.wuwa-dlg-avatar-img');
  doc.dispatchEvent({ type: 'error', target: playerImg, stopPropagation: () => { stopped = true; } });
  assert.equal(stopped, true, '卡片内媒体报错处理后必须 stopPropagation');

  // P0-2 回归：保持 mvuGender 完全不变，仅改 fxAvatar + VARIABLE_UPDATE_ENDED -> 显式 feixun-user 必须立即刷新为 v2
  fxAvatar = 'https://example.com/my-fx-avatar-v2.webp';
  for (const fn of mvuListeners.get('mvu:variable_update_ended') || []) fn();
  for (const fn of mvuListeners.get('mvu:variable_update_ended') || []) fn();
  await Promise.resolve();
  assert.equal(mesText.querySelectorAll('.wuwa-dlg-card')[1].querySelector('img.wuwa-dlg-avatar-img')?.getAttribute('src'), 'https://example.com/my-fx-avatar-v2.webp');

  engine.teardownDialogueBeautifyRuntime();

  // P0-2 (a) 默认模式对照：同样保持 mvuGender 不变、仅改 fxAvatar + VARIABLE_UPDATE_ENDED -> 零重绘（卡片节点不被替换）
  const engineDefault = await loadBundledEngine();
  globalThis.localStorage.setItem('wuwa_miniapps_config_v1', JSON.stringify({
    dialogueBeautify: { enabled: true, stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'avatar', forceSquare: false, mergeConsecutive: true, fontScale: 100, themeMode: 'dark' },
  }));
  let fxDefaultAvatar = 'https://example.com/fx-def-1.webp';
  engineDefault.initDialogueBeautifyRuntime({
    getUserName: () => '林澈',
    getFxUserAvatar: () => fxDefaultAvatar,
    getChatProfile: () => ({ name: '林澈', isRover: false }),
    getMvuSnapshot: () => ({ 玩家: { 姓名: '林澈', 性别: '男', 是否是漂泊者: false } }),
  });
  const playerCardBefore = mesText.querySelectorAll('.wuwa-dlg-card')[1];
  assert.ok(playerCardBefore?.querySelector('.wuwa-dlg-monogram'));
  fxDefaultAvatar = 'https://example.com/fx-def-2.webp';
  for (const fn of mvuListeners.get('mvu:variable_update_ended') || []) fn();
  await Promise.resolve();
  assert.equal(mesText.querySelectorAll('.wuwa-dlg-card')[1], playerCardBefore, '默认模式仅变 fxAvatar 时不得触发重绘');
  engineDefault.teardownDialogueBeautifyRuntime();
});

test('dialogue-beautify R2: P1-1 forceActorSlot 透传 + P1-2 bust 保留 fxUserAvatar/personaAvatarUrl + P1-3 attachDialogueMvuListener 延迟挂载', async (t) => {
  const engine = await loadBundledEngine();
  const mvuListeners = new Map();
  let subscribeCount = 0;
  const { doc } = installHostEnv(t, {
    hostWin: {
      eventOn: (ev, fn) => {
        subscribeCount += 1;
        if (!mvuListeners.has(ev)) mvuListeners.set(ev, new Set());
        mvuListeners.get(ev).add(fn);
        return { stop: () => mvuListeners.get(ev)?.delete(fn) };
      },
    },
  });

  // P1-1: T1 单男漂泊者存档中，forceActorSlot: true 必须渲染「漂泊者（男）」而非吸附到 __PLAYER__
  const maleSaveMvu = { 玩家: { 姓名: 'Nueve', 性别: '男', 是否是漂泊者: true }, 世界: { NPC漂泊者: { 是否存在: false } } };
  const p11Cfg = {
    stylePreset: 'theater', dynamicEnabled: false,
    customAvatars: {
      __PLAYER__: { mode: 'monogram' },
      '漂泊者（男）': { mode: 'standing' },
    },
  };
  const npcSlotCard = engine.renderDialogueCardElement(doc, {
    speaker: '漂泊者（男）', rawSpeaker: '漂泊者（男）', canonicalKey: '漂泊者（男）', isPlayer: false,
    utterances: [{ speech: '测试独立槽位。' }],
  }, p11Cfg, { mvuSnapshot: maleSaveMvu, userName: 'Nueve', forceActorSlot: true });
  assert.equal(npcSlotCard.classList.contains('is-player'), false, 'forceActorSlot: true 不得被归类为玩家卡');
  assert.equal(npcSlotCard.getAttribute('data-wuwa-dlg-actor'), '漂泊者（男）');
  assert.ok(npcSlotCard.querySelector('img.wuwa-dlg-avatar-img')?.getAttribute('src')?.includes('RoverMale'), '应渲染漂泊者（男）立绘而非玩家文字徽章');

  // P1-2: 原著男漂动态优先且不受 fxUserAvatar 劫持；显式 feixun-user / OC persona 保留且 data-bust-cutout="0"；官漂静态立绘为 data-bust-cutout="1"
  const bustCfg = { stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'standing', forceSquare: false };
  const playerGroup = { speaker: 'Nueve', rawSpeaker: 'Nueve', canonicalKey: '__PLAYER__', isPlayer: true, utterances: [{ speech: '出发。' }] };

  const canonDynamicCard = engine.renderDialogueCardElement(doc, playerGroup, { stylePreset: 'theater', dynamicEnabled: true, forceSquare: false }, {
    mvuSnapshot: maleSaveMvu,
    userName: 'Nueve',
    fxUserAvatar: 'https://testingcf.jsdelivr.net/gh/daisenpodiesimple-dot/wuwa-release@main/Avatars/rovermale.webp',
    skipVideoWarm: true,
  });
  assert.ok(canonDynamicCard.querySelector('video.wuwa-dlg-avatar-video'), '原著男漂开启动态时必须播放动态 MP4 而非被 fxUserAvatar 劫持');
  assert.equal(canonDynamicCard.getAttribute('data-bust-cutout'), '0', '动态 MP4 严禁启用下摆渐隐');
  assert.equal(canonDynamicCard.getAttribute('data-avatar-mode'), 'portrait');
  assert.equal(canonDynamicCard.getAttribute('data-avatar-ratio'), 'portrait');

  const fxBustCard = engine.renderDialogueCardElement(doc, playerGroup, {
    ...bustCfg,
    customAvatars: { __PLAYER__: { mode: 'feixun-user' } },
  }, {
    mvuSnapshot: maleSaveMvu,
    userName: 'Nueve',
    fxUserAvatar: 'https://testingcf.jsdelivr.net/gh/daisenpodiesimple-dot/wuwa-release@main/Avatars/rovermale.webp',
  });
  assert.ok(fxBustCard.querySelector('img.wuwa-dlg-avatar-img')?.getAttribute('src')?.includes('Avatars/rovermale.webp'), '显式 feixun-user 在 bust 下必须保留终端头像而不被立绘劫持');
  assert.equal(fxBustCard.getAttribute('data-bust-cutout'), '0');

  const ocSaveMvu = { 玩家: { 姓名: 'Nueve', 性别: '男', 是否是漂泊者: false }, 世界: { NPC漂泊者: { 是否存在: false } } };
  const personaBustCard = engine.renderDialogueCardElement(doc, playerGroup, bustCfg, {
    mvuSnapshot: ocSaveMvu, userName: 'Nueve', personaAvatarUrl: '/User Avatars/nueve.png',
  });
  assert.equal(personaBustCard.querySelector('img.wuwa-dlg-avatar-img')?.getAttribute('src'), '/User Avatars/nueve.png', 'OC 玩家 bust 模式必须保留酒馆人设头像');
  assert.equal(personaBustCard.getAttribute('data-bust-cutout'), '0');

  const canonBustCard = engine.renderDialogueCardElement(doc, playerGroup, bustCfg, {
    mvuSnapshot: maleSaveMvu, userName: 'Nueve',
  });
  const canonBustImg = canonBustCard.querySelector('img.wuwa-dlg-avatar-img');
  assert.ok(canonBustImg?.getAttribute('src')?.includes('OpeningLogos/RoverMale.webp'), '无外部头像的官漂玩家在 bust 模式仍应使用半身立绘');
  assert.equal(canonBustImg?.style.objectPosition, '50% 12%');
  assert.equal(canonBustCard.getAttribute('data-bust-cutout'), '1');
  assert.equal(canonBustCard.getAttribute('data-avatar-mode'), 'bust');

  // P1-3: 飞讯早于 Mvu 初始化时，attachDialogueMvuListener(lateMvu) 幂等延迟挂载并触发首次签名刷新与后续事件刷新
  const chat = doc.body.appendChild(doc.createElement('div'));
  chat.id = 'chat';
  const floor = chat.appendChild(doc.createElement('div'));
  floor.className = 'mes';
  floor.setAttribute('mesid', '10');
  const mesText = floor.appendChild(doc.createElement('div'));
  mesText.className = 'mes_text';
  const pRover = mesText.appendChild(doc.createElement('p'));
  pRover.textContent = 'Nueve「先出发吧。」';

  globalThis.localStorage.setItem('wuwa_miniapps_config_v1', JSON.stringify({
    dialogueBeautify: { enabled: true, stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'avatar', forceSquare: false, mergeConsecutive: true, fontScale: 100, themeMode: 'dark' },
  }));

  let lateSnapshot = null;
  engine.initDialogueBeautifyRuntime({
    getUserName: () => 'Nueve',
    getMvuSnapshot: () => lateSnapshot,
  });
  assert.equal(mvuListeners.has('mvu:late_update'), false, '启动时 Mvu 未就绪不应绑定');

  const subsBefore = subscribeCount;
  const lateMvu = { events: { VARIABLE_UPDATE_ENDED: 'mvu:late_update' } };
  lateSnapshot = { 玩家: { 姓名: 'Nueve', 性别: '女', 是否是漂泊者: true } };
  assert.equal(engine.attachDialogueMvuListener(lateMvu), true);
  assert.equal(engine.attachDialogueMvuListener(lateMvu), true, '重复调用必须幂等');
  assert.equal(subscribeCount, subsBefore + 1, 'VARIABLE_UPDATE_ENDED 只能绑定一次');
  await Promise.resolve();
  assert.ok(mesText.querySelector('img.wuwa-dlg-avatar-img')?.getAttribute('src')?.includes('roverfemale'), '延迟挂载后应按新 MVU 签名刷新为女漂头像');

  lateSnapshot = { 玩家: { 姓名: 'Nueve', 性别: '男', 是否是漂泊者: true } };
  for (const fn of mvuListeners.get('mvu:late_update') || []) fn();
  await Promise.resolve();
  assert.ok(mesText.querySelector('img.wuwa-dlg-avatar-img')?.getAttribute('src')?.includes('rovermale'), '后续 VARIABLE_UPDATE_ENDED 应刷新为男漂头像');

  engine.teardownDialogueBeautifyRuntime();
  assert.equal(mvuListeners.get('mvu:late_update')?.size || 0, 0, 'teardown 必须清理延迟绑定的 MVU 监听');
});

test('dialogue-beautify: themeMode=auto 跟随酒馆正文亮度（无视 #fx-main-panel 反色）+ folio --wuwa-c-dark-rgb + ensureDialogueBeautifyFonts 先设 referrerPolicy 再设 href', async (t) => {
  const engine = await loadBundledEngine();
  let chatFgColor = 'rgb(230, 236, 245)';
  const { doc } = installHostEnv(t, {
    hostWin: {
      getComputedStyle: (el) => {
        if (el?.classList?.contains?.('mes_text')) return { color: chatFgColor, backgroundColor: 'rgba(0,0,0,0)' };
        return { color: '', backgroundColor: '', getPropertyValue: () => '' };
      },
    },
  });

  // 构造酒馆 #chat .mes_text 与反色 #fx-main-panel
  const panel = doc.body.appendChild(doc.createElement('div'));
  panel.id = 'fx-main-panel';
  panel.setAttribute('data-theme', 'light');
  const chat = doc.body.appendChild(doc.createElement('div'));
  chat.id = 'chat';
  const floor = chat.appendChild(doc.createElement('div'));
  floor.className = 'mes';
  floor.setAttribute('mesid', '20');
  const mesText = floor.appendChild(doc.createElement('div'));
  mesText.className = 'mes_text';
  const p = mesText.appendChild(doc.createElement('p'));
  p.textContent = '今汐「风停了。」';
  const origQuerySelector = doc.querySelector.bind(doc);
  doc.querySelector = (sel) => {
    if (sel === '#chat .mes_text') return mesText;
    if (sel === '#chat .mes') return floor;
    return origQuerySelector(sel);
  };

  // 监控 <link> 属性赋值顺序：验证 referrerPolicy='no-referrer' 严格先于 href
  const linkWriteLogs = [];
  const origCreate = doc.createElement.bind(doc);
  doc.createElement = (tag) => {
    const el = origCreate(tag);
    if (String(tag).toLowerCase() === 'link') {
      const log = [];
      linkWriteLogs.push(log);
      let refPol = '';
      let hrefVal = '';
      Object.defineProperty(el, 'referrerPolicy', {
        get: () => refPol,
        set: (v) => { refPol = String(v); log.push(`referrerPolicy:${refPol}`); },
      });
      Object.defineProperty(el, 'href', {
        get: () => hrefVal,
        set: (v) => { hrefVal = String(v); log.push(`href:${hrefVal}`); },
      });
    }
    return el;
  };

  globalThis.localStorage.setItem('wuwa_miniapps_config_v1', JSON.stringify({
    dialogueBeautify: { enabled: true, stylePreset: 'folio', dynamicEnabled: false, fontScale: 100, themeMode: 'auto' },
  }));

  engine.initDialogueBeautifyRuntime({});
  const cardDark = mesText.querySelector('.wuwa-dlg-card');
  assert.ok(cardDark);
  assert.equal(cardDark.getAttribute('data-style'), 'folio');
  assert.equal(cardDark.getAttribute('data-wuwa-dlg-theme'), 'dark', '酒馆浅字应判为 dark，无视 #fx-main-panel[data-theme="light"]');
  assert.ok(cardDark.style.getPropertyValue('--wuwa-c-dark-rgb'), 'folio 卡片必须写入首字提亮 --wuwa-c-dark-rgb');

  // 校验外链字体挂载时先设 referrerPolicy='no-referrer' 再设 href
  assert.ok(linkWriteLogs.length >= 2, '应挂载楷体与宋体两条外链字体');
  for (const log of linkWriteLogs) {
    const refIdx = log.indexOf('referrerPolicy:no-referrer');
    const hrefIdx = log.findIndex((x) => x.startsWith('href:https://'));
    assert.ok(refIdx >= 0 && hrefIdx > refIdx, `必须先设 referrerPolicy=no-referrer 再设 href，实际序列: ${log.join(' -> ')}`);
  }

  // P0-3: 全局 dynamicEnabled=false 时，单角色显式 customAvatars[今汐].mode='dynamic' 在 theater 态仍渲染 <video> 且 data-bust-cutout="0" / data-avatar-mode="square"
  const forcedDynCard = engine.renderDialogueCardElement(doc, {
    speaker: '今汐', rawSpeaker: '今汐', canonicalKey: '今汐', isPlayer: false,
    utterances: [{ speech: '单角色强制动态。' }],
  }, {
    stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'standing', forceSquare: false,
    customAvatars: { 今汐: { mode: 'dynamic' } },
  }, { skipVideoWarm: true });
  assert.ok(forcedDynCard.querySelector('video.wuwa-dlg-avatar-video'), '单角色显式 dynamic 必须无视全局 dynamicEnabled=false 渲染 <video>');
  assert.equal(forcedDynCard.getAttribute('data-bust-cutout'), '0');
  assert.equal(forcedDynCard.getAttribute('data-avatar-mode'), 'portrait');
  assert.equal(forcedDynCard.getAttribute('data-avatar-ratio'), 'portrait');

  // 切酒馆为深字（浅色主题），同时 #fx-main-panel 设为 dark -> 正文卡片仍应跟随酒馆切为 light
  panel.setAttribute('data-theme', 'dark');
  chatFgColor = 'rgb(31, 41, 55)';
  engine.refreshDialogueBeautify(true);
  assert.equal(mesText.querySelector('.wuwa-dlg-card')?.getAttribute('data-wuwa-dlg-theme'), 'light', '酒馆深字应判为 light，无视 #fx-main-panel[data-theme="dark"]');

  engine.teardownDialogueBeautifyRuntime();
});

test('miniapps-wiring: Visual P0-1 themeObserver 监听 html data-preview-theme 变化并经 120ms 防抖刷新正文主题', async (t) => {
  const moCbs = [];
  const moObserved = [];
  class MockMO {
    constructor(cb) { this._cb = cb; moCbs.push(cb); }
    observe(target, opts) { moObserved.push({ target, opts }); }
    disconnect() {}
  }
  const { doc } = installHostEnv(t, { hostWin: { MutationObserver: MockMO } });
  doc.documentElement.setAttribute('data-preview-theme', 'dark');

  const chat = doc.body.appendChild(doc.createElement('div'));
  chat.id = 'chat';
  const floor = chat.appendChild(doc.createElement('div'));
  floor.className = 'mes';
  floor.setAttribute('mesid', '30');
  const mesText = floor.appendChild(doc.createElement('div'));
  mesText.className = 'mes_text';
  const p = mesText.appendChild(doc.createElement('p'));
  p.textContent = '今汐「静待天明。」';

  globalThis.localStorage.setItem('wuwa_miniapps_config_v1', JSON.stringify({
    dialogueBeautify: { enabled: true, stylePreset: 'folio', dynamicEnabled: false, fontScale: 100, themeMode: 'auto' },
  }));

  const built = await esbuild.build({
    stdin: {
      contents: `
        export { DisposableStore } from './shared/utils/dom.js';
        export { initMiniappsWiring, teardownMiniappsWiring } from './packages/terminal/core/miniapps-wiring.js';
      `,
      resolveDir: path.resolve(__dirname, '..'),
      loader: 'js',
    },
    bundle: true,
    write: false,
    format: 'esm',
    loader: { '.css': 'text', '.html': 'text' },
  });
  const mod = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text, 'utf8').toString('base64'));
  const store = new mod.DisposableStore();
  t.after(() => {
    try { mod.teardownMiniappsWiring(); } catch { /* ignore */ }
    try { store.dispose(); } catch { /* ignore */ }
  });

  mod.initMiniappsWiring({ disposables: store });
  assert.equal(mesText.querySelector('.wuwa-dlg-card')?.getAttribute('data-wuwa-dlg-theme'), 'dark');
  const rootObs = moObserved.find((x) => x.target === doc.documentElement);
  assert.ok(rootObs, 'themeObserver 必须监听 documentElement');
  assert.equal(rootObs.opts?.attributeFilter, undefined, 'themeObserver 不应使用过窄 attributeFilter 漏掉 data-preview-theme');

  doc.documentElement.setAttribute('data-preview-theme', 'light');
  for (const cb of moCbs) cb([{ type: 'attributes', attributeName: 'data-preview-theme', target: doc.documentElement }]);
  await new Promise((r) => setTimeout(r, 180));
  assert.equal(mesText.querySelector('.wuwa-dlg-card')?.getAttribute('data-wuwa-dlg-theme'), 'light', '切换 data-preview-theme 后防抖必刷新为 light');
});

test('dialogue-beautify: 裸「心」/「心」/「心」（心月狐）端到端解析与卡片渲染', async (t) => {
  assert.equal(isValidSpeakerName('「心」（心月狐）'), true);
  assert.equal(isValidSpeakerName('「心」(心月狐)'), true);
  assert.equal(isValidSpeakerName('「心」（心，月）'), false);
  assert.equal(parseDialogueLine('「心」（心，月）「你好。」'), null);

  const engine = await loadBundledEngine();
  const { doc } = installHostEnv(t);
  const samples = [
    ['心「你好。」', '心'],
    ['「心」「你好。」', '「心」'],
    ['「心」（心月狐）「你好。」', '「心」（心月狐）'],
    ['「心」(心月狐)「你好。」', '「心」(心月狐)'],
  ];

  for (const [line, expectedSpeaker] of samples) {
    const parsed = parseDialogueLine(line);
    assert.ok(parsed, `应成功解析: ${line}`);
    assert.equal(parsed.rawSpeaker, expectedSpeaker);
    assert.equal(parsed.speech, '你好。');

    const group = {
      speaker: parsed.speaker,
      rawSpeaker: parsed.rawSpeaker,
      canonicalKey: '「心」',
      isPlayer: false,
      utterances: [{ speech: parsed.speech }],
    };

    const dynCard = engine.renderDialogueCardElement(
      doc,
      group,
      { stylePreset: 'theater', dynamicEnabled: true, forceSquare: false, fontScale: 100 },
      { skipVideoWarm: true },
    );
    assert.equal(dynCard.getAttribute('data-wuwa-dlg-actor'), '「心」');
    const vid = dynCard.querySelector('video.wuwa-dlg-avatar-video');
    assert.ok(vid, `${line} 动态模式应渲染 <video>`);
    const vidSrc = vid.querySelector('source')?.getAttribute('src') || '';
    assert.ok(vidSrc.includes('daisenpodiesimple-dot/wuwa-release'), `${line} 应走自托管仓库`);
    assert.ok(vidSrc.includes('DynamicAvatars/xin.mp4'), `${line} 应指向 DynamicAvatars/xin.mp4`);

    const bustCard = engine.renderDialogueCardElement(
      doc,
      group,
      { stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'standing', forceSquare: false, fontScale: 100 },
      {},
    );
    assert.equal(bustCard.getAttribute('data-wuwa-dlg-actor'), '「心」');
    assert.equal(bustCard.getAttribute('data-bust-cutout'), '1');
    assert.ok(bustCard.querySelector('img.wuwa-dlg-avatar-img')?.getAttribute('src')?.includes('StandingIllus/xin.webp'));
  }
});

test('dialogue-beautify streaming: 全量覆写零延迟同步复用活体卡片与 <video> + 连续合并 + 已加载头像免淡入', async (t) => {
  const engine = await loadBundledEngine();
  let moCb = null;
  let takeRecordsCalls = 0;
  class MockMO {
    constructor(cb) { moCb = cb; }
    observe() {}
    disconnect() {}
    takeRecords() { takeRecordsCalls += 1; return []; }
  }
  const observedVideos = new Set();
  const unobservedVideos = [];
  class MockIO {
    observe(el) { observedVideos.add(el); }
    unobserve(el) { observedVideos.delete(el); unobservedVideos.push(el); }
    disconnect() { observedVideos.clear(); }
  }
  const { doc } = installHostEnv(t, { hostWin: { MutationObserver: MockMO, IntersectionObserver: MockIO } });
  const chat = doc.body.appendChild(doc.createElement('div'));
  chat.id = 'chat';
  const floor = chat.appendChild(doc.createElement('div'));
  floor.className = 'mes';
  floor.setAttribute('mesid', '40');
  const mesText = floor.appendChild(doc.createElement('div'));
  mesText.className = 'mes_text';
  const p1 = mesText.appendChild(doc.createElement('p'));
  p1.textContent = '今汐「风起今州。」';

  globalThis.localStorage.setItem('wuwa_miniapps_config_v1', JSON.stringify({
    dialogueBeautify: { enabled: true, stylePreset: 'theater', dynamicEnabled: true, mergeConsecutive: true, fontScale: 100, themeMode: 'dark' },
  }));

  engine.initDialogueBeautifyRuntime({});
  const card0 = mesText.querySelector('.wuwa-dlg-card');
  const vid0 = card0?.querySelector('video.wuwa-dlg-avatar-video');
  assert.ok(card0 && vid0, '初始应渲染今汐动态卡片与 <video>');
  vid0.readyState = 4;
  vid0.paused = true;

  // 模拟 ST 流式全量覆写 mesText.innerHTML（清空所有子节点并重新填入 <p>，含连续第 2 句）
  const simulateInnerHtmlOverwrite = (lines) => {
    for (const c of Array.from(mesText.childNodes)) c.remove();
    const added = lines.map((line) => {
      const p = doc.createElement('p');
      p.textContent = line;
      mesText.appendChild(p);
      return p;
    });
    moCb([{ type: 'childList', target: mesText, addedNodes: added, removedNodes: [] }]);
  };

  // 不等待 160ms！同步执行完 MO 回调后应立即可见同一张活体卡片与 <video>
  const takeBefore = takeRecordsCalls;
  simulateInnerHtmlOverwrite(['今汐「风起今州。」', '今汐「静待天明。」']);
  assert.ok(takeRecordsCalls > takeBefore, 'processFloors 结束后必须调用 takeRecords 防止重入');
  const cardsAfter1 = mesText.querySelectorAll('.wuwa-dlg-card');
  assert.equal(cardsAfter1.length, 1, '同角色连续对白应合并为 1 张卡');
  assert.equal(cardsAfter1[0], card0, '全量覆写后必须复用完全相同的活体 .wuwa-dlg-card DOM 引用');
  assert.equal(cardsAfter1[0].querySelector('video.wuwa-dlg-avatar-video'), vid0, '全量覆写后必须复用完全相同的 <video> 引用');
  assert.equal(cardsAfter1[0].querySelectorAll('.wuwa-dlg-utt').length, 2, '合并后的卡片应有 2 条台词');
  assert.ok((vid0._playCalls || 0) >= 1, '重挂时若视频处于 paused 且 readyState>=2 应恢复播放');

  // 再次覆写新增第 2 角色静态头像卡（切换 dynamicEnabled=false 测 loadedImageUrls）
  engine.teardownDialogueBeautifyRuntime();
  globalThis.localStorage.setItem('wuwa_miniapps_config_v1', JSON.stringify({
    dialogueBeautify: { enabled: true, stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'avatar', forceSquare: false, mergeConsecutive: true, fontScale: 100, themeMode: 'dark' },
  }));
  for (const c of Array.from(mesText.childNodes)) c.remove();
  const pStatic = mesText.appendChild(doc.createElement('p'));
  pStatic.textContent = '长离「落子无悔。」';
  engine.initDialogueBeautifyRuntime({});
  const img1 = mesText.querySelector('img.wuwa-dlg-avatar-img');
  assert.ok(img1);
  assert.equal(img1.getAttribute('loading'), 'lazy', '首次加载前静态头像默认 lazy');
  img1.naturalWidth = 128;
  img1.currentSrc = img1.getAttribute('src');
  doc.dispatchEvent({ type: 'load', target: img1 });
  assert.equal(img1.classList.contains('is-loaded'), true);

  // 同角色新建第二张独立卡片（中间夹旁白）应直接 eager + is-loaded，零淡入闪烁
  simulateInnerHtmlOverwrite(['长离「落子无悔。」', '一阵微风吹过棋盘。', '长离「这一步，你如何应对？」']);
  const staticCards = mesText.querySelectorAll('.wuwa-dlg-card');
  assert.equal(staticCards.length, 2);
  const img2 = staticCards[1].querySelector('img.wuwa-dlg-avatar-img');
  assert.ok(img2);
  assert.equal(img2.getAttribute('loading'), 'eager', '已加载过的头像 URL 新建卡片应跳过 loading=lazy');
  assert.equal(img2.classList.contains('is-loaded'), true, '已加载过的头像 URL 新建卡片应立即带 is-loaded');

  engine.teardownDialogueBeautifyRuntime();
});

test('dialogue-beautify streaming: reconcileMixedBlock <br> 增量闭合保留首卡与 <video> 节点', async (t) => {
  const engine = await loadBundledEngine();
  let moCb = null;
  class MockMO {
    constructor(cb) { moCb = cb; }
    observe() {}
    disconnect() {}
    takeRecords() { return []; }
  }
  const { doc } = installHostEnv(t, { hostWin: { MutationObserver: MockMO } });
  const chat = doc.body.appendChild(doc.createElement('div'));
  chat.id = 'chat';
  const floor = chat.appendChild(doc.createElement('div'));
  floor.className = 'mes';
  floor.setAttribute('mesid', '41');
  const mesText = floor.appendChild(doc.createElement('div'));
  mesText.className = 'mes_text';

  const buildMixedP = (lines) => {
    for (const c of Array.from(mesText.childNodes)) c.remove();
    const p = doc.createElement('p');
    lines.forEach((line, i) => {
      if (i > 0) p.appendChild(doc.createElement('br'));
      p.appendChild(doc.createTextNode(line));
    });
    mesText.appendChild(p);
    return p;
  };

  buildMixedP(['雨声渐歇。', '今汐「第一句已经闭合。」', '长离「正在流式吐字']);
  globalThis.localStorage.setItem('wuwa_miniapps_config_v1', JSON.stringify({
    dialogueBeautify: { enabled: true, stylePreset: 'theater', dynamicEnabled: true, mergeConsecutive: true, fontScale: 100, themeMode: 'dark' },
  }));

  engine.initDialogueBeautifyRuntime({});
  const block1 = mesText.querySelector('.wuwa-dlg-block');
  assert.ok(block1);
  const firstCard = block1.querySelector('.wuwa-dlg-card');
  const firstVid = firstCard?.querySelector('video.wuwa-dlg-avatar-video');
  assert.ok(firstCard && firstVid, '混排块首张今汐卡片与 <video> 应存在');
  assert.equal(block1.querySelectorAll('.wuwa-dlg-card').length, 1, '未闭合的长离半句不应误建卡');

  // 第 2 句闭合，触发 sameShape === false 重建 .wuwa-dlg-block
  const p2 = buildMixedP(['雨声渐歇。', '今汐「第一句已经闭合。」', '长离「现在闭合了。」']);
  moCb([{ type: 'childList', target: mesText, addedNodes: [p2], removedNodes: [] }]);

  const cardsAfter = mesText.querySelectorAll('.wuwa-dlg-card');
  assert.equal(cardsAfter.length, 2, '第 2 句闭合后应有 2 张卡片');
  assert.equal(cardsAfter[0], firstCard, 'reconcileMixedBlock 形状变化时必须原样迁移首张活体卡片');
  assert.equal(cardsAfter[0].querySelector('video.wuwa-dlg-avatar-video'), firstVid, '首张卡片内的 <video> 节点必须保持同一引用');

  engine.teardownDialogueBeautifyRuntime();
});

test('dialogue-beautify streaming: .TH-streaming -> .mes_text 交接无缝迁移活体卡片与 <video>', async (t) => {
  const engine = await loadBundledEngine();
  let moCb = null;
  class MockMO {
    constructor(cb) { moCb = cb; }
    observe() {}
    disconnect() {}
    takeRecords() { return []; }
  }
  const { doc } = installHostEnv(t, { hostWin: { MutationObserver: MockMO } });
  const chat = doc.body.appendChild(doc.createElement('div'));
  chat.id = 'chat';
  const floor = chat.appendChild(doc.createElement('div'));
  floor.className = 'mes';
  floor.setAttribute('mesid', '42');
  const mesBlock = floor.appendChild(doc.createElement('div'));
  mesBlock.className = 'mes_block';
  const mesText = mesBlock.appendChild(doc.createElement('div'));
  mesText.className = 'mes_text';
  mesText.style.display = 'none';

  const thStreaming = mesBlock.appendChild(doc.createElement('div'));
  thStreaming.className = 'TH-streaming';
  const pTh = thStreaming.appendChild(doc.createElement('p'));
  pTh.textContent = '今汐「流式容器输出中。」';

  globalThis.localStorage.setItem('wuwa_miniapps_config_v1', JSON.stringify({
    dialogueBeautify: { enabled: true, stylePreset: 'theater', dynamicEnabled: true, mergeConsecutive: true, fontScale: 100, themeMode: 'dark' },
  }));

  engine.initDialogueBeautifyRuntime({});
  const thCard = thStreaming.querySelector('.wuwa-dlg-card');
  const thVid = thCard?.querySelector('video.wuwa-dlg-avatar-video');
  assert.ok(thCard && thVid, '可见 .TH-streaming 应直接渲染活体卡片与 <video>');
  assert.equal(mesText.querySelectorAll('.wuwa-dlg-card').length, 0, '.TH-streaming 可见时不应重复操作 .mes_text');

  // 流式结束：移除 .TH-streaming，显示 .mes_text 并写入终态内容
  thStreaming.remove();
  mesText.style.display = '';
  const pFinal = mesText.appendChild(doc.createElement('p'));
  pFinal.textContent = '今汐「流式容器输出中。」';
  moCb([{ type: 'childList', target: mesBlock, addedNodes: [], removedNodes: [thStreaming] }]);

  const finalCard = mesText.querySelector('.wuwa-dlg-card');
  assert.equal(finalCard, thCard, '.TH-streaming 移除后 .mes_text 必须无缝承接同一张活体卡片');
  assert.equal(finalCard.querySelector('video.wuwa-dlg-avatar-video'), thVid, '交接后 <video> 节点必须保持同一引用');

  engine.teardownDialogueBeautifyRuntime();
});

test('dialogue-beautify streaming: 流式期间零 getComputedStyle 调用 + 废弃缓存卡 <video> 正确 unobserve 与 pause', async (t) => {
  const engine = await loadBundledEngine();
  let moCb = null;
  class MockMO {
    constructor(cb) { moCb = cb; }
    observe() {}
    disconnect() {}
    takeRecords() { return []; }
  }
  const unobserved = [];
  class MockIO {
    observe() {}
    unobserve(el) { unobserved.push(el); }
    disconnect() {}
  }
  let gcsCalls = 0;
  const { doc } = installHostEnv(t, {
    hostWin: {
      MutationObserver: MockMO,
      IntersectionObserver: MockIO,
      getComputedStyle: () => {
        gcsCalls += 1;
        return { color: 'rgb(230, 236, 245)', backgroundColor: 'rgba(0,0,0,0)', getPropertyValue: () => '' };
      },
    },
  });
  const chat = doc.body.appendChild(doc.createElement('div'));
  chat.id = 'chat';
  const floor = chat.appendChild(doc.createElement('div'));
  floor.className = 'mes';
  floor.setAttribute('mesid', '43');
  const mesText = floor.appendChild(doc.createElement('div'));
  mesText.className = 'mes_text';
  const p1 = mesText.appendChild(doc.createElement('p'));
  p1.textContent = '今汐「第一段对话。」';

  globalThis.localStorage.setItem('wuwa_miniapps_config_v1', JSON.stringify({
    dialogueBeautify: { enabled: true, stylePreset: 'theater', dynamicEnabled: true, mergeConsecutive: true, fontScale: 100, themeMode: 'auto' },
  }));

  engine.initDialogueBeautifyRuntime({});
  const oldVid = mesText.querySelector('video.wuwa-dlg-avatar-video');
  assert.ok(oldVid, '初始今汐卡片应有 <video>');

  // 重置计数，验证后续流式分片期间 0 次 getComputedStyle
  gcsCalls = 0;
  for (let i = 0; i < 5; i++) {
    for (const c of Array.from(mesText.childNodes)) c.remove();
    const p = mesText.appendChild(doc.createElement('p'));
    p.textContent = `今汐「第一段对话。」`;
    const pExtra = mesText.appendChild(doc.createElement('p'));
    pExtra.textContent = `旁白进度 ${i}`;
    moCb([{ type: 'childList', target: mesText, addedNodes: [p, pExtra], removedNodes: [] }]);
  }
  // 排除区变动（如状态栏/变量更新流光）不应触发 getComputedStyle 或重扫
  const loadingDetails = floor.appendChild(doc.createElement('details'));
  loadingDetails.className = 'loading-details';
  moCb([{ type: 'childList', target: loadingDetails, addedNodes: [doc.createElement('span')], removedNodes: [] }]);
  assert.equal(gcsCalls, 0, '流式期间 cachedAutoTheme 必须命中缓存，getComputedStyle 调用次数严格为 0');

  // 将楼层内容替换为另一个角色（废弃旧的今汐缓存卡），验证旧 <video> 被 unobserve + pause
  for (const c of Array.from(mesText.childNodes)) c.remove();
  const pReplaced = mesText.appendChild(doc.createElement('p'));
  pReplaced.textContent = '长离「换我落子了。」';
  moCb([{ type: 'childList', target: mesText, addedNodes: [pReplaced], removedNodes: [] }]);
  assert.ok(unobserved.includes(oldVid), '废弃缓存卡的 <video> 必须被 activeVideoIo.unobserve()');
  assert.ok((oldVid._pauseCalls || 0) >= 1, '废弃缓存卡的 <video> 必须被调用 pause()');

  engine.teardownDialogueBeautifyRuntime();
});

test('dialogue-beautify R5 hardening: P1-1..P1-5 + P2-1/P2-3/P2-4 边界与泄漏防护', async (t) => {
  const engine = await loadBundledEngine();
  let moCb = null;
  let queuedMoRecords = [];
  class MockMO {
    constructor(cb) { moCb = cb; }
    observe() {}
    disconnect() {}
    takeRecords() { const out = queuedMoRecords; queuedMoRecords = []; return out; }
  }
  const unobserved = [];
  class MockIO {
    observe() {}
    unobserve(el) { unobserved.push(el); }
    disconnect() {}
  }
  const tavernHandlers = new Map();
  const { doc } = installHostEnv(t, {
    hostWin: {
      MutationObserver: MockMO,
      IntersectionObserver: MockIO,
      SillyTavern: {
        getContext: () => ({
          event_types: { MESSAGE_UPDATED: 'message_updated', CHARACTER_MESSAGE_RENDERED: 'character_message_rendered' },
          eventSource: {
            on: (ev, fn) => { if (!tavernHandlers.has(ev)) tavernHandlers.set(ev, new Set()); tavernHandlers.get(ev).add(fn); },
            off: (ev, fn) => tavernHandlers.get(ev)?.delete(fn),
          },
        }),
      },
    },
  });

  const chat = doc.body.appendChild(doc.createElement('div'));
  chat.id = 'chat';
  const makeFloor = (mesId, text) => {
    const f = chat.appendChild(doc.createElement('div'));
    f.className = 'mes';
    f.setAttribute('mesid', String(mesId));
    const blk = f.appendChild(doc.createElement('div'));
    blk.className = 'mes_block';
    const mt = blk.appendChild(doc.createElement('div'));
    mt.className = 'mes_text';
    if (text) { const p = mt.appendChild(doc.createElement('p')); p.textContent = text; }
    return { floor: f, mesBlock: blk, mesText: mt };
  };

  const fA = makeFloor(50, '今汐「第一楼。」');
  const fB = makeFloor(51, '普通旁白。');
  globalThis.localStorage.setItem('wuwa_miniapps_config_v1', JSON.stringify({
    dialogueBeautify: { enabled: true, stylePreset: 'theater', dynamicEnabled: true, mergeConsecutive: true, fontScale: 100, themeMode: 'dark' },
  }));

  engine.initDialogueBeautifyRuntime({});
  const vidA = fA.mesText.querySelector('video.wuwa-dlg-avatar-video');
  assert.ok(vidA);

  // P2-1: 已在 DOM 中的卡片若被 IO 暂停，原地重跑不得误唤醒 play()
  vidA.readyState = 4;
  vidA.paused = true;
  const playBefore = vidA._playCalls || 0;
  const pExtraA = fA.mesText.appendChild(doc.createElement('p'));
  pExtraA.textContent = '追加一段旁白。';
  moCb([{ type: 'childList', target: fA.mesText, addedNodes: [pExtraA], removedNodes: [] }]);
  assert.equal(vidA._playCalls || 0, playBefore, 'P2-1: 已在 DOM 中的暂停视频不得在非重挂时被误调用 play()');

  // P1-1: Tavern 事件触发楼层 A 时，若 MO 队列中已有楼层 B 的待处理记录，pre-drain 必须保留楼层 B
  for (const c of Array.from(fB.mesText.childNodes)) c.remove();
  const pBNew = fB.mesText.appendChild(doc.createElement('p'));
  pBNew.textContent = '长离「抢跑测试。」';
  queuedMoRecords = [{ type: 'childList', target: fB.mesText, addedNodes: [pBNew], removedNodes: [] }];
  for (const fn of tavernHandlers.get('message_updated') || []) fn({ messageId: 50 });
  await Promise.resolve();
  assert.ok(fB.mesText.querySelector('.wuwa-dlg-card'), 'P1-1: pre-drain 必须一并处理 MO 队列中楼层 B 的变更');

  // P1-4: CSS 类隐藏的 .TH-streaming (.displayNone) 或空 .TH-streaming 与可见 .mes_text 共存时，不得抢走渲染
  const fC = makeFloor(52, '今汐「正文可见。」');
  const thHidden = fC.mesBlock.appendChild(doc.createElement('div'));
  thHidden.className = 'TH-streaming displayNone';
  const pThHidden = thHidden.appendChild(doc.createElement('p'));
  pThHidden.textContent = '今汐「隐藏容器。」';
  moCb([{ type: 'childList', target: fC.mesBlock, addedNodes: [thHidden], removedNodes: [] }]);
  assert.equal(thHidden.querySelectorAll('.wuwa-dlg-card').length, 0, 'P1-4: displayNone 的 .TH-streaming 不得渲染');
  assert.equal(fC.mesText.querySelectorAll('.wuwa-dlg-card').length, 1, 'P1-4: 应正常渲染可见的 .mes_text');

  // P1-2: .TH-streaming 中止切回无引号 .mes_text 时，必须释放 handoffCards 中的 <video>
  const fD = makeFloor(53, '');
  fD.mesText.style.display = 'none';
  const thActive = fD.mesBlock.appendChild(doc.createElement('div'));
  thActive.className = 'TH-streaming';
  const pThD = thActive.appendChild(doc.createElement('p'));
  pThD.textContent = '今汐「半途取消。」';
  moCb([{ type: 'childList', target: fD.mesBlock, addedNodes: [thActive], removedNodes: [] }]);
  const vidD = thActive.querySelector('video.wuwa-dlg-avatar-video');
  assert.ok(vidD);
  thActive.remove();
  fD.mesText.style.display = '';
  const pPlainD = fD.mesText.appendChild(doc.createElement('p'));
  pPlainD.textContent = '没有对话的纯旁白。';
  moCb([{ type: 'childList', target: fD.mesBlock, addedNodes: [pPlainD], removedNodes: [thActive] }]);
  assert.ok(unobserved.includes(vidD), 'P1-2: .TH-streaming 中止回退无引号文本时必须 unobserve handoffCards 视频');
  assert.ok((vidD._pauseCalls || 0) >= 1, 'P1-2: 必须 pause handoffCards 视频');

  // P1-3: 脱离 DOM 的 .mes 楼层触发时应释放缓存 <video>
  const vidC = fC.mesText.querySelector('video.wuwa-dlg-avatar-video');
  assert.ok(vidC);
  fC.floor.remove();
  moCb([{ type: 'childList', target: fC.mesText, addedNodes: [], removedNodes: [] }]);
  assert.ok(unobserved.includes(vidC), 'P1-3: 已脱离 DOM 的楼层必须释放缓存视频观察');

  // R6: oldMes.replaceWith(newMes) 整层替换时，newMes 必须优先复用活体卡片与 <video>，且 oldMes 清理不得 pause/unobserve 活体视频
  const fOld = makeFloor(55, '今汐「整层替换前。」');
  moCb([{ type: 'childList', target: fOld.mesText, addedNodes: [], removedNodes: [] }]);
  const card55 = fOld.mesText.querySelector('.wuwa-dlg-card');
  const vid55 = card55?.querySelector('video.wuwa-dlg-avatar-video');
  assert.ok(card55 && vid55);
  const pause55Before = vid55._pauseCalls || 0;
  const fNew = doc.createElement('div');
  fNew.className = 'mes';
  fNew.setAttribute('mesid', '55');
  const blkNew = fNew.appendChild(doc.createElement('div'));
  blkNew.className = 'mes_block';
  const mtNew = blkNew.appendChild(doc.createElement('div'));
  mtNew.className = 'mes_text';
  const pNew55 = mtNew.appendChild(doc.createElement('p'));
  pNew55.textContent = '今汐「整层替换前。」';
  fOld.floor.replaceWith(fNew);
  moCb([
    { type: 'childList', target: chat, addedNodes: [], removedNodes: [fOld.floor] },
    { type: 'childList', target: chat, addedNodes: [fNew], removedNodes: [] },
  ]);
  assert.equal(mtNew.querySelector('.wuwa-dlg-card'), card55, 'R6: replaceWith 后 newMes 必须复用同一张活体卡片');
  assert.equal(mtNew.querySelector('video.wuwa-dlg-avatar-video'), vid55, 'R6: replaceWith 后 newMes 必须复用同一 <video>');
  assert.equal(unobserved.includes(vid55), false, 'R6: oldMes 清理不得 unobserve 已迁入 newMes 的活体 <video>');
  assert.equal(vid55._pauseCalls || 0, pause55Before, 'R6: oldMes 清理不得 pause 已迁入 newMes 的活体 <video>');

  // P2-4: 删掉楼层内所有引号后（仅剩原隐藏 <p>），不得因快速短路漏掉还原隐藏节点
  const fE = makeFloor(54, '今汐「待删对白。」');
  moCb([{ type: 'childList', target: fE.mesText, addedNodes: [], removedNodes: [] }]);
  const hiddenP = fE.mesText.querySelector('[data-wuwa-dlg-hidden="1"]');
  assert.ok(hiddenP);
  for (const g of fE.mesText.querySelectorAll('[data-wuwa-dlg-generated="1"]')) g.remove();
  hiddenP.textContent = '现在改成纯旁白';
  moCb([{ type: 'characterData', target: hiddenP, addedNodes: [], removedNodes: [] }]);
  assert.equal(hiddenP.hasAttribute('data-wuwa-dlg-hidden'), false, 'P2-4: 删光引号后原隐藏 <p> 必须被还原可见');

  // P1-5 & P2-3: 相对 URL 头像加载命中缓存，且报错降级后从缓存表剔除
  engine.teardownDialogueBeautifyRuntime();
  globalThis.localStorage.setItem('wuwa_miniapps_config_v1', JSON.stringify({
    dialogueBeautify: {
      enabled: true, stylePreset: 'theater', dynamicEnabled: false, mergeConsecutive: true, fontScale: 100, themeMode: 'dark',
      customAvatars: { 长离: { mode: 'custom-url', url: '/User Avatars/chang li.png', customUrl: '/User Avatars/chang li.png' } },
    },
  }));
  for (const c of Array.from(fB.mesText.childNodes)) c.remove();
  const pRel = fB.mesText.appendChild(doc.createElement('p'));
  pRel.textContent = '长离「相对路径测试。」';
  engine.initDialogueBeautifyRuntime({});
  const relImg = fB.mesText.querySelector('img.wuwa-dlg-avatar-img');
  assert.ok(relImg);
  assert.equal(relImg.getAttribute('src'), '/User Avatars/chang li.png');
  relImg.naturalWidth = 64;
  relImg.currentSrc = 'http://127.0.0.1:8000/User%20Avatars/chang%20li.png';
  doc.dispatchEvent({ type: 'load', target: relImg });

  const cardCached = engine.renderDialogueCardElement(doc, {
    speaker: '长离', rawSpeaker: '长离', canonicalKey: '长离', isPlayer: false, utterances: [{ speech: '命中相对路径。' }],
  }, {
    stylePreset: 'theater', dynamicEnabled: false,
    customAvatars: { 长离: { mode: 'custom-url', url: '/User Avatars/chang li.png', customUrl: '/User Avatars/chang li.png' } },
  });
  const imgCached = cardCached.querySelector('img.wuwa-dlg-avatar-img');
  assert.equal(imgCached?.getAttribute('loading'), 'eager', 'P1-5: 相对路径 getAttribute(src) 必须命中已加载缓存');
  assert.equal(imgCached?.classList.contains('is-loaded'), true);

  // P2-3: 触发 error 降级后，损坏 URL 必须从已加载缓存中移除
  doc.dispatchEvent({ type: 'error', target: relImg });
  const cardAfterErr = engine.renderDialogueCardElement(doc, {
    speaker: '长离', rawSpeaker: '长离', canonicalKey: '长离', isPlayer: false, utterances: [{ speech: '报错后不再免淡入。' }],
  }, {
    stylePreset: 'theater', dynamicEnabled: false,
    customAvatars: { 长离: { mode: 'custom-url', url: '/User Avatars/chang li.png', customUrl: '/User Avatars/chang li.png' } },
  });
  assert.equal(cardAfterErr.querySelector('img.wuwa-dlg-avatar-img')?.getAttribute('loading'), 'lazy', 'P2-3: 报错降级后必须剔除已加载 URL 缓存');

  engine.teardownDialogueBeautifyRuntime();
});

test('dialogue-beautify portrait-ratio & forceSquare: data-media-kind / data-avatar-ratio / data-force-square 输出与降级同步', async (t) => {
  const engine = await loadBundledEngine();
  const { doc } = installHostEnv(t);
  engine.initDialogueBeautifyRuntime({});

  const group = {
    speaker: '今汐', rawSpeaker: '今汐', canonicalKey: '今汐', isPlayer: false,
    utterances: [{ speech: '竖版比例与强制 1:1 校验。' }],
  };

  // 1. forceSquare=false: 动态视频在 theater / folio / bubble 三预设均输出 data-media-kind="video" + data-avatar-ratio="portrait" + data-force-square="0"
  for (const stylePreset of ['theater', 'folio', 'bubble']) {
    const card = engine.renderDialogueCardElement(doc, group, {
      stylePreset, dynamicEnabled: true, forceSquare: false, fontScale: 100,
    }, { skipVideoWarm: true });
    assert.equal(card.getAttribute('data-media-kind'), 'video', `${stylePreset} dynamic data-media-kind`);
    assert.equal(card.getAttribute('data-avatar-ratio'), 'portrait', `${stylePreset} dynamic data-avatar-ratio`);
    assert.equal(card.getAttribute('data-force-square'), '0', `${stylePreset} dynamic data-force-square`);
  }

  // 1b. forceSquare=true: 3 风格 × (dynamic / alt1 / alt2 / standing / avatar) 均输出 data-force-square="1" + data-avatar-ratio="square" + data-bust-cutout="0"
  for (const [stylePreset, expectedMode] of [['theater', 'square'], ['folio', 'rounded-square'], ['bubble', 'circle']]) {
    for (const cfgPatch of [
      { dynamicEnabled: true },
      { dynamicEnabled: false, defaultStaticSource: 'alt1' },
      { dynamicEnabled: false, defaultStaticSource: 'alt2' },
      { dynamicEnabled: false, defaultStaticSource: 'standing' },
      { dynamicEnabled: false, defaultStaticSource: 'avatar' },
    ]) {
      const sqCard = engine.renderDialogueCardElement(doc, group, {
        stylePreset, ...cfgPatch, forceSquare: true, fontScale: 100,
      }, { skipVideoWarm: true });
      assert.equal(sqCard.getAttribute('data-force-square'), '1');
      assert.equal(sqCard.getAttribute('data-avatar-ratio'), 'square');
      assert.equal(sqCard.getAttribute('data-bust-cutout'), '0');
      assert.equal(sqCard.getAttribute('data-avatar-mode'), expectedMode);
      if (stylePreset === 'theater') {
        const expectTransparent = cfgPatch.defaultStaticSource === 'standing' || cfgPatch.defaultStaticSource === 'avatar';
        assert.equal(sqCard.getAttribute('data-transparent-cutout'), expectTransparent ? '1' : '0');
        assert.equal(sqCard.getAttribute('data-cutout-box'), '0');
      }
    }
  }

  // 1c. theater data-transparent-cutout 矩阵：透明立绘/透明共鸣者头像/透明 NPC(IRIS) -> "1"；不透明头像(阿布/蒂娜)/alt1/alt2/video/monogram -> "0"
  const theaterAlt1 = engine.renderDialogueCardElement(doc, group, {
    stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'alt1', forceSquare: false, fontScale: 100,
  }, {});
  assert.ok(theaterAlt1.querySelector('img.wuwa-dlg-avatar-img')?.getAttribute('src')?.endsWith('/SFW/%E9%80%9A%E7%94%A8/1.webp'));
  assert.equal(theaterAlt1.getAttribute('data-transparent-cutout'), '0');
  assert.equal(theaterAlt1.getAttribute('data-avatar-ratio'), 'portrait');

  const theaterAlt2 = engine.renderDialogueCardElement(doc, group, {
    stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'alt2', forceSquare: false, fontScale: 100,
  }, {});
  assert.ok(theaterAlt2.querySelector('img.wuwa-dlg-avatar-img')?.getAttribute('src')?.endsWith('/SFW/%E9%80%9A%E7%94%A8/2.webp'));
  assert.equal(theaterAlt2.getAttribute('data-transparent-cutout'), '0');
  assert.equal(theaterAlt2.getAttribute('data-avatar-ratio'), 'portrait');

  const theaterStand = engine.renderDialogueCardElement(doc, group, {
    stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'standing', forceSquare: false, fontScale: 100,
  }, {});
  assert.equal(theaterStand.getAttribute('data-transparent-cutout'), '1');
  assert.equal(theaterStand.getAttribute('data-cutout-box'), '0');
  assert.equal(theaterStand.getAttribute('data-bust-cutout'), '1');

  const theaterAvJinxi = engine.renderDialogueCardElement(doc, group, {
    stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'avatar', forceSquare: false, fontScale: 100,
  }, {});
  assert.equal(theaterAvJinxi.getAttribute('data-transparent-cutout'), '1');
  assert.equal(theaterAvJinxi.getAttribute('data-cutout-box'), '0');

  const irisCard = engine.renderDialogueCardElement(doc, {
    speaker: 'IRIS', rawSpeaker: 'IRIS', canonicalKey: 'IRIS', isPlayer: false, utterances: [{ speech: '信号正常。' }],
  }, { stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'avatar', forceSquare: false, fontScale: 100 }, {});
  assert.equal(irisCard.getAttribute('data-transparent-cutout'), '1');
  assert.equal(irisCard.getAttribute('data-cutout-box'), '0');

  for (const [spk, key] of [['阿布', '阿布'], ['蒂娜', '蒂娜'], ['巡尉', '巡尉']]) {
    const c = engine.renderDialogueCardElement(doc, {
      speaker: spk, rawSpeaker: spk, canonicalKey: key, isPlayer: false, utterances: [{ speech: '测试。' }],
    }, { stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'avatar', forceSquare: false, fontScale: 100 }, {});
    assert.equal(c.getAttribute('data-transparent-cutout'), '0', `${spk} must not be marked transparent cutout`);
  }

  // 2. forceSquare=false 降级链同步：video -> alt1(1.webp) -> alt2(2.webp) -> 1:1 Avatars/*(切 square) -> monogram(切 square + monogram)
  const fallbackProfile = {
    rawSpeaker: '今汐', displayName: '今汐', canonicalKey: '今汐', actorKey: '今汐',
    isPlayer: false, accentRgb: '120, 201, 190', monogram: '今',
    mediaKind: 'video', videoRole: '今汐',
    videoUrls: ['https://m1.example/jinxi.mp4'],
    staticUrls: [
      'https://wuwaimages.dpdns.org/%E4%BB%8A%E6%B1%90/%E9%BB%98%E8%AE%A4/SFW/%E9%80%9A%E7%94%A8/1.webp',
      'https://wuwaimages.dpdns.org/%E4%BB%8A%E6%B1%90/%E9%BB%98%E8%AE%A4/SFW/%E9%80%9A%E7%94%A8/2.webp',
      'https://cdn.example/Avatars/jinxi.webp',
    ],
    focalX: 50, focalY: 12, zoom: 1,
  };
  const chainCard = engine.renderDialogueCardElement(doc, group, {
    stylePreset: 'bubble', dynamicEnabled: true, forceSquare: false, fontScale: 100,
  }, { profile: fallbackProfile, skipVideoWarm: true });
  doc.body.appendChild(chainCard);
  assert.equal(chainCard.getAttribute('data-media-kind'), 'video');
  assert.equal(chainCard.getAttribute('data-avatar-ratio'), 'portrait');

  // video source 失败 -> 切 R2 插图1 (1.webp)：media-kind=image，avatar-ratio 保持 portrait
  const src0 = chainCard.querySelector('source');
  assert.ok(src0);
  doc.dispatchEvent({ type: 'error', target: src0 });
  assert.equal(chainCard.getAttribute('data-media-kind'), 'image');
  assert.equal(chainCard.getAttribute('data-avatar-ratio'), 'portrait');
  const img1 = chainCard.querySelector('img.wuwa-dlg-avatar-img');
  assert.ok(img1?.getAttribute('src')?.endsWith('/1.webp'));

  // 插图1 失败 -> 切插图2 (2.webp)：avatar-ratio 仍保持 portrait
  doc.dispatchEvent({ type: 'error', target: img1 });
  assert.equal(chainCard.getAttribute('data-media-kind'), 'image');
  assert.equal(chainCard.getAttribute('data-avatar-ratio'), 'portrait');
  assert.ok(img1?.getAttribute('src')?.endsWith('/2.webp'));

  // 插图2 失败 -> 切 1:1 Avatars/*：media-kind=image，avatar-ratio 切为 square
  doc.dispatchEvent({ type: 'error', target: img1 });
  assert.equal(chainCard.getAttribute('data-media-kind'), 'image');
  assert.equal(chainCard.getAttribute('data-avatar-ratio'), 'square');

  // 1:1 Avatars/* 也失败 -> 切文字徽章：media-kind=monogram，avatar-ratio=square
  doc.dispatchEvent({ type: 'error', target: img1 });
  assert.equal(chainCard.getAttribute('data-media-kind'), 'monogram');
  assert.equal(chainCard.getAttribute('data-avatar-ratio'), 'square');

  // 3. theater + forceSquare=false 下 video 降级到 StandingIllus/* -> 恢复 bust cutout 且 data-transparent-cutout="1"
  const bustFallbackProfile = {
    ...fallbackProfile,
    staticUrls: ['https://cdn.example/StandingIllus/jinxi.webp'],
  };
  const bustChainCard = engine.renderDialogueCardElement(doc, group, {
    stylePreset: 'theater', dynamicEnabled: true, forceSquare: false, fontScale: 100,
  }, { profile: bustFallbackProfile, skipVideoWarm: true });
  doc.body.appendChild(bustChainCard);
  assert.equal(bustChainCard.getAttribute('data-avatar-ratio'), 'portrait');
  assert.equal(bustChainCard.getAttribute('data-transparent-cutout'), '0');
  const bustSrc0 = bustChainCard.querySelector('source');
  assert.ok(bustSrc0);
  doc.dispatchEvent({ type: 'error', target: bustSrc0 });
  assert.equal(bustChainCard.getAttribute('data-media-kind'), 'image');
  assert.equal(bustChainCard.getAttribute('data-bust-cutout'), '1');
  assert.equal(bustChainCard.getAttribute('data-avatar-mode'), 'bust');
  assert.equal(bustChainCard.getAttribute('data-avatar-ratio'), 'portrait');
  assert.equal(bustChainCard.getAttribute('data-cutout-box'), '0');
  assert.equal(bustChainCard.getAttribute('data-transparent-cutout'), '1');

  // 4. forceSquare=true 降级保护（syncCardBustMode）：video -> alt1 绝不回弹 portrait；theater video -> StandingIllus 绝不回弹 bust 且 data-transparent-cutout="1" / data-cutout-box="0"
  const sqAlt2Chain = engine.renderDialogueCardElement(doc, group, {
    stylePreset: 'folio', dynamicEnabled: true, forceSquare: true, fontScale: 100,
  }, { profile: fallbackProfile, skipVideoWarm: true });
  doc.body.appendChild(sqAlt2Chain);
  assert.equal(sqAlt2Chain.getAttribute('data-force-square'), '1');
  assert.equal(sqAlt2Chain.getAttribute('data-avatar-ratio'), 'square');
  doc.dispatchEvent({ type: 'error', target: sqAlt2Chain.querySelector('source') });
  assert.equal(sqAlt2Chain.getAttribute('data-media-kind'), 'image');
  assert.equal(sqAlt2Chain.getAttribute('data-avatar-ratio'), 'square', 'forceSquare=true 降级到 R2 插图后不得回弹 portrait');
  assert.equal(sqAlt2Chain.getAttribute('data-avatar-mode'), 'rounded-square');

  const sqBustChain = engine.renderDialogueCardElement(doc, group, {
    stylePreset: 'theater', dynamicEnabled: true, forceSquare: true, fontScale: 100,
  }, { profile: bustFallbackProfile, skipVideoWarm: true });
  doc.body.appendChild(sqBustChain);
  doc.dispatchEvent({ type: 'error', target: sqBustChain.querySelector('source') });
  assert.equal(sqBustChain.getAttribute('data-media-kind'), 'image');
  assert.equal(sqBustChain.getAttribute('data-bust-cutout'), '0', 'forceSquare=true 降级到透明立绘后不得回弹 bust cutout');
  assert.equal(sqBustChain.getAttribute('data-cutout-box'), '0', 'theater 透明立绘不再使用 data-cutout-box="1"');
  assert.equal(sqBustChain.getAttribute('data-transparent-cutout'), '1', 'theater 透明立绘应标记 data-transparent-cutout="1"');
  assert.equal(sqBustChain.getAttribute('data-avatar-mode'), 'square');
  assert.equal(sqBustChain.getAttribute('data-avatar-ratio'), 'square');

  // 5. 运行时降级同步：theater 下 StandingIllus -> Avatars/jinxi.webp 保留 data-transparent-cutout="1" 且清除 scale()；再降级 -> Avatars/abu.webp / monogram 翻为 "0"
  const cutoutDowngradeProfile = {
    rawSpeaker: '今汐', displayName: '今汐', canonicalKey: '今汐', actorKey: '今汐',
    isPlayer: false, accentRgb: '120, 201, 190', monogram: '今',
    mediaKind: 'image', activeMode: 'default',
    staticUrls: [
      'https://cdn.example/StandingIllus/jinxi.webp',
      'https://cdn.example/Avatars/jinxi.webp',
      'https://cdn.example/Avatars/abu.webp',
    ],
    standingUrls: ['https://cdn.example/StandingIllus/jinxi.webp'],
    avatarUrls: ['https://cdn.example/Avatars/jinxi.webp', 'https://cdn.example/Avatars/abu.webp'],
    focalX: 50, focalY: 15, zoom: 1,
  };
  const cutoutCard = engine.renderDialogueCardElement(doc, group, {
    stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'standing', forceSquare: true, fontScale: 100,
  }, { profile: cutoutDowngradeProfile });
  doc.body.appendChild(cutoutCard);
  const cutoutImg = cutoutCard.querySelector('img.wuwa-dlg-avatar-img');
  assert.ok(cutoutImg);
  assert.equal(cutoutCard.getAttribute('data-cutout-box'), '0');
  assert.equal(cutoutCard.getAttribute('data-transparent-cutout'), '1');
  assert.match(cutoutImg.style.transform, /^scale\(/);

  // StandingIllus -> Avatars/jinxi.webp (透明头像)：保留 data-transparent-cutout="1" 并清除 scale() 与 transformOrigin
  doc.dispatchEvent({ type: 'error', target: cutoutImg });
  assert.equal(cutoutCard.getAttribute('data-cutout-box'), '0');
  assert.equal(cutoutCard.getAttribute('data-transparent-cutout'), '1');
  assert.equal(cutoutImg.getAttribute('src'), 'https://cdn.example/Avatars/jinxi.webp');
  assert.equal(cutoutImg.style.transform, '', '降级为 1:1 头像后必须清除 standing 的 scale()');
  assert.equal(cutoutImg.style.transformOrigin, '', '降级为 1:1 头像后必须清除 standing 的 transformOrigin');

  // Avatars/jinxi.webp -> Avatars/abu.webp (不透明头像)：翻为 data-transparent-cutout="0"
  doc.dispatchEvent({ type: 'error', target: cutoutImg });
  assert.equal(cutoutImg.getAttribute('src'), 'https://cdn.example/Avatars/abu.webp');
  assert.equal(cutoutCard.getAttribute('data-transparent-cutout'), '0', '降级为不透明头像必须翻为 data-transparent-cutout="0"');

  // Avatars/abu.webp -> monogram：保持 data-transparent-cutout="0"
  doc.dispatchEvent({ type: 'error', target: cutoutImg });
  assert.equal(cutoutCard.getAttribute('data-media-kind'), 'monogram');
  assert.equal(cutoutCard.getAttribute('data-transparent-cutout'), '0');

  // 5b. folio 保持 cutout-in-box (data-cutout-box="1", scale(1.220), 50% 22%) 并在降级后清理
  const folioCutoutCard = engine.renderDialogueCardElement(doc, group, {
    stylePreset: 'folio', dynamicEnabled: false, defaultStaticSource: 'standing', forceSquare: true, fontScale: 100,
  }, { profile: cutoutDowngradeProfile });
  doc.body.appendChild(folioCutoutCard);
  const folioCutoutImg = folioCutoutCard.querySelector('img.wuwa-dlg-avatar-img');
  assert.equal(folioCutoutCard.getAttribute('data-cutout-box'), '1');
  assert.equal(folioCutoutImg?.style.transform, 'scale(1.220)');
  assert.equal(folioCutoutImg?.style.transformOrigin, '50% 22%');
  doc.dispatchEvent({ type: 'error', target: folioCutoutImg });
  assert.equal(folioCutoutCard.getAttribute('data-cutout-box'), '0');
  assert.equal(folioCutoutImg?.style.transform, '');
  assert.equal(folioCutoutImg?.style.transformOrigin, '');

  engine.teardownDialogueBeautifyRuntime();
});

test('dialogue-beautify: 4.0 七位新角色与别名（含单字名「砂」）端到端解析并渲染自托管动态头像 <video>', async (t) => {
  const engine = await loadBundledEngine();
  const { doc } = installHostEnv(t);
  const cases = [
    ['塞谬塞：「这件旧骸还在等你。」', '塞谬塞', 'saimiusai'],
    ['塞缪塞「欢迎来到大博物馆。」', '塞谬塞', 'saimiusai'],
    ['安娜：「今晚的酒算我请客。」', '安娜', 'anna'],
    ['格尔黛：「警戒线已布防完毕。」', '格尔黛', 'geerdai'],
    ['爱普利：「真相只有一个！」', '爱普利', 'aipuli'],
    ['砂：「暴雨将至。」', '砂', 'sha'],
    ['潮砂【低声】「别靠近暗巷。」', '砂', 'sha'],
    ['艾娅：「I\'YA I\'YA！」', '艾娅', 'aiya'],
    ['露希尔：「水牛岩永远有你的一杯冰酒！」', '露希尔', 'luxier'],
  ];

  for (const [line, expectedActor, slug] of cases) {
    const parsed = parseDialogueLine(line);
    assert.ok(parsed, `应成功解析 4.0 角色对白: ${line}`);
    const card = engine.renderDialogueCardElement(
      doc,
      { speaker: parsed.speaker, rawSpeaker: parsed.rawSpeaker, isPlayer: false, utterances: [{ preAction: parsed.preAction, speech: parsed.speech }] },
      { stylePreset: 'theater', dynamicEnabled: true, forceSquare: false, fontScale: 100 },
      { skipVideoWarm: true },
    );
    assert.equal(card.getAttribute('data-wuwa-dlg-actor'), expectedActor);
    assert.equal(card.getAttribute('data-media-kind'), 'video');
    const vid = card.querySelector('video.wuwa-dlg-avatar-video');
    assert.ok(vid, `${line} 应渲染动态头像 <video>`);
    const sources = Array.from(vid.querySelectorAll('source')).map((s) => s.getAttribute('src') || '');
    assert.equal(sources.length, 6);
    assert.ok(sources.every((u) => u.endsWith(`/DynamicAvatars/${slug}.mp4`)), `${line} 所有源均应指向 DynamicAvatars/${slug}.mp4`);
  }
});
