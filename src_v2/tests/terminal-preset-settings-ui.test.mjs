import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DisposableStore } from '../shared/utils/dom.js';
import {
  DEFAULT_MEOWSSIAH_ENABLED,
  PRESET_SCHEMA_VER,
  isMeowssiahToolModeEnabled,
  setMeowssiahToolModeEnabled,
} from '../packages/terminal/core/prompt-shield-config.js';
import {
  bindApiPresetSettings,
  DISABLE_BUILTIN_PRESET_CONFIRM,
  EXTERNAL_TURING_CONFLICT_NOTE,
  RESET_RECOMMENDED_PRESET_CONFIRM,
  TOOL_CALL_MODE_HINTS,
  TURING_CHANNEL_HINTS,
  TURING_JB_SUBTITLES,
  detectExternalTuringRunning,
  formatPresetStatusSummary,
  formatToolCallModeHint,
  isDeviatingFromRecommended,
  readPresetSettingsSnapshot,
} from '../packages/terminal/ui/api-preset-settings-ui.js';
import {
  applyConnectionPresetToConfig,
  bindApiAndSummaryModalsEvents,
  buildConnectionPresetProfile,
} from '../packages/terminal/ui/api-summary-modals-ui.js';
import { pickApiAndPresetFields } from '../packages/terminal/ui/settings-modals-ui.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...cls) => cls.forEach((c) => c && set.add(c)),
    remove: (...cls) => cls.forEach((c) => set.delete(c)),
    contains: (c) => set.has(c),
    toggle: (c, force) => {
      if (force === undefined) { if (set.has(c)) { set.delete(c); return false; } set.add(c); return true; }
      if (force) set.add(c); else set.delete(c);
      return Boolean(force);
    },
    toArray: () => [...set],
  };
}

function makeEl(tag, { id = '', className = '', attrs = {}, parent = null, ownerDocument = null, checked = false, value = '', disabled = false } = {}) {
  const listeners = new Map();
  const attrMap = new Map(Object.entries(attrs));
  const children = [];
  let _innerHTML = '';
  const el = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    id,
    classList: makeClassList(className.split(/\s+/).filter(Boolean)),
    get className() { return this.classList.toArray().join(' '); },
    set className(v) {
      for (const old of this.classList.toArray()) this.classList.remove(old);
      for (const c of String(v || '').split(/\s+/).filter(Boolean)) this.classList.add(c);
    },
    dataset: {},
    style: {
      display: '',
      getPropertyValue: () => '',
      setProperty: () => {},
    },
    hidden: Boolean(attrs.hidden !== undefined),
    disabled: Boolean(disabled || attrs.disabled !== undefined),
    checked,
    value,
    textContent: '',
    get innerHTML() { return _innerHTML; },
    set innerHTML(val) {
      _innerHTML = String(val ?? '');
      // Parse minimal dynamic dialog controls when dialog.js renders modal HTML
      if (_innerHTML.includes('fx-dialog-')) {
        children.length = 0;
        const inputMatch = _innerHTML.match(/<input[^>]*class="fx-dialog-input"[^>]*value="([^"]*)"/i);
        if (inputMatch) {
          el.appendChild(makeEl('input', { className: 'fx-dialog-input', value: inputMatch[1], ownerDocument: el.ownerDocument }));
        }
        const errMatch = _innerHTML.match(/data-role="error"/i);
        if (errMatch) {
          el.appendChild(makeEl('div', { attrs: { 'data-role': 'error' }, ownerDocument: el.ownerDocument }));
        }
        for (const m of _innerHTML.matchAll(/<button[^>]*data-action="([^"]+)"[^>]*>([^<]*)<\/button>/gi)) {
          const btn = makeEl('button', { attrs: { 'data-action': m[1] }, ownerDocument: el.ownerDocument });
          btn.textContent = m[2];
          el.appendChild(btn);
        }
      }
    },
    parentNode: parent,
    ownerDocument,
    children,
    getAttribute(k) { return k === 'id' ? this.id : attrMap.has(k) ? attrMap.get(k) : null; },
    setAttribute(k, v) { if (k === 'id') this.id = String(v); else attrMap.set(k, String(v)); },
    removeAttribute(k) { attrMap.delete(k); },
    hasAttribute(k) { return k === 'id' ? Boolean(this.id) : attrMap.has(k); },
    appendChild(child) { child.parentNode = this; child.ownerDocument = this.ownerDocument; children.push(child); return child; },
    remove() {
      if (this.parentNode && Array.isArray(this.parentNode.children)) {
        const idx = this.parentNode.children.indexOf(this);
        if (idx >= 0) this.parentNode.children.splice(idx, 1);
      }
      this.parentNode = null;
    },
    contains(node) { for (let cur = node; cur; cur = cur.parentNode) if (cur === this) return true; return false; },
    matches(sel) {
      return sel.split(',').map((s) => s.trim()).some((part) => {
        if (part.startsWith('#')) {
          const [idP, ...cls] = part.slice(1).split('.');
          return this.id === idP && cls.every((c) => this.classList.contains(c));
        }
        if (part.startsWith('.')) return part.slice(1).split('.').every((c) => this.classList.contains(c));
        const tagAttr = part.match(/^([a-z]+)?\[([^=\]]+)(?:="([^"]*)")?\](?:\.([a-zA-Z0-9_-]+))?$/i);
        if (tagAttr) {
          if (tagAttr[1] && this.tagName !== tagAttr[1].toUpperCase()) return false;
          const attrOk = tagAttr[3] !== undefined ? this.getAttribute(tagAttr[2]) === tagAttr[3] : this.hasAttribute(tagAttr[2]);
          return attrOk && (!tagAttr[4] || this.classList.contains(tagAttr[4]));
        }
        return this.tagName === part.toUpperCase();
      });
    },
    closest(sel) { for (let cur = this; cur; cur = cur.parentNode) if (typeof cur.matches === 'function' && cur.matches(sel)) return cur; return null; },
    querySelectorAll(sel) {
      const out = [];
      const walk = (node) => {
        for (const ch of node.children || []) {
          if (ch.matches(sel)) out.push(ch);
          walk(ch);
        }
      };
      walk(this);
      return out;
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    addEventListener(type, fn, capture = false) {
      const k = `${type}:${Boolean(capture)}`;
      if (!listeners.has(k)) listeners.set(k, new Set());
      listeners.get(k).add(fn);
    },
    removeEventListener(type, fn, capture = false) { listeners.get(`${type}:${Boolean(capture)}`)?.delete(fn); },
    fire(type, extra = {}) {
      const ev = { type, target: extra.target || this, stopPropagation() {}, preventDefault() {}, ...extra };
      for (const fn of [...(listeners.get(`${type}:false`) || [])]) fn(ev);
      return ev;
    },
    focus() {},
    select() {},
  };
  return el;
}

function buildApiPresetDom() {
  const doc = makeEl('document', { id: 'doc' });
  const panel = makeEl('div', { id: 'fx-main-panel', ownerDocument: doc });
  const view = makeEl('div', { id: 'fx-view-api', className: 'fx-view fx-set-scope fx-set-view', ownerDocument: doc });
  panel.appendChild(view);
  doc.appendChild(panel);
  doc.body = panel;
  doc.createElement = (tag) => makeEl(tag, { ownerDocument: doc });

  const presetSel = makeEl('select', { id: 'fx-api-preset', value: '', ownerDocument: doc });
  const presetSaveAs = makeEl('button', { id: 'fx-api-preset-saveas', ownerDocument: doc });
  const presetDel = makeEl('button', { id: 'fx-api-preset-del', disabled: true, ownerDocument: doc });
  const apiEnable = makeEl('input', { id: 'fx-api-enable', attrs: { type: 'checkbox' }, checked: false, ownerDocument: doc });
  const apiFields = makeEl('div', { id: 'fx-api-fields', className: 'fx-fold-shell', ownerDocument: doc });
  const apiUrl = makeEl('input', { id: 'fx-api-url', attrs: { type: 'text' }, value: '', ownerDocument: doc });
  const apiKey = makeEl('input', { id: 'fx-api-key', attrs: { type: 'password' }, value: '', ownerDocument: doc });
  const apiModel = makeEl('input', { id: 'fx-api-model', attrs: { type: 'text' }, value: '', ownerDocument: doc });
  const apiModelSel = makeEl('select', { id: 'fx-api-modelselect', value: '', ownerDocument: doc });
  const apiTemp = makeEl('input', { id: 'fx-api-temp', attrs: { type: 'range' }, value: '1', ownerDocument: doc });
  const apiTempVal = makeEl('input', { id: 'fx-api-temp-val', attrs: { type: 'number' }, value: '1', ownerDocument: doc });
  const apiStream = makeEl('input', { id: 'fx-api-stream', attrs: { type: 'checkbox' }, checked: false, ownerDocument: doc });
  const apiBtn = makeEl('button', { id: 'fx-api-btn', ownerDocument: doc });
  for (const n of [presetSel, presetSaveAs, presetDel, apiEnable, apiFields, apiUrl, apiKey, apiModel, apiModelSel, apiTemp, apiTempVal, apiStream, apiBtn]) {
    view.appendChild(n);
  }

  const resetRecBtn = makeEl('button', { id: 'fx-preset-reset-rec', attrs: { hidden: '' }, ownerDocument: doc });
  const builtinChk = makeEl('input', { id: 'fx-use-builtin-preset', attrs: { type: 'checkbox' }, checked: true, ownerDocument: doc });
  const offHint = makeEl('div', { id: 'fx-builtin-preset-off-hint', className: 'fx-set-cap', attrs: { hidden: '' }, ownerDocument: doc });
  const optionsRoot = makeEl('div', { id: 'fx-builtin-preset-options', className: 'fx-set-sub-group', ownerDocument: doc });
  view.appendChild(resetRecBtn);
  view.appendChild(builtinChk);
  view.appendChild(offHint);
  view.appendChild(optionsRoot);

  const thinkAuto = makeEl('input', { id: 'fx-api-think-auto', attrs: { type: 'checkbox' }, checked: true, ownerDocument: doc });
  const thinkInfo = makeEl('div', { id: 'fx-api-think-auto-info', className: 'fx-set-cap', ownerDocument: doc });
  const thinkManual = makeEl('div', { id: 'fx-api-think-manual', className: 'fx-fold-shell', ownerDocument: doc });

  const engineSeg = makeEl('div', { id: 'fx-preset-engine-seg', className: 'fx-seg fx-jb-tool-mode-seg', attrs: { role: 'radiogroup' }, ownerDocument: doc });
  const engineHidden = makeEl('input', { id: 'fx-preset-engine', attrs: { type: 'hidden' }, value: 'izumi', ownerDocument: doc });
  const btnEngIzumi = makeEl('button', { className: 'on', attrs: { 'data-val': 'izumi', 'aria-pressed': 'true' }, ownerDocument: doc });
  const btnEngTuring = makeEl('button', { attrs: { 'data-val': 'turing', 'aria-pressed': 'false' }, ownerDocument: doc });
  engineSeg.appendChild(engineHidden);
  engineSeg.appendChild(btnEngIzumi);
  engineSeg.appendChild(btnEngTuring);

  const izumiPane = makeEl('div', { id: 'fx-preset-izumi-pane', className: 'fx-preset-engine-pane', ownerDocument: doc });
  const toolWrap = makeEl('div', { id: 'fx-jb-tool-output-wrap', className: 'fx-set-srow fx-jb-tool-mode-row', ownerDocument: doc });
  const seg = makeEl('div', { id: 'fx-jb-tool-mode-seg', className: 'fx-seg fx-jb-tool-mode-seg', attrs: { role: 'radiogroup' }, ownerDocument: doc });
  const hiddenMode = makeEl('input', { id: 'fx-jb-tool-mode', attrs: { type: 'hidden' }, value: 'langchao', ownerDocument: doc });
  const btnOff = makeEl('button', { attrs: { 'data-val': 'off', 'aria-pressed': 'false' }, ownerDocument: doc });
  const btnLangchao = makeEl('button', { className: 'on', attrs: { 'data-val': 'langchao', 'aria-pressed': 'true' }, ownerDocument: doc });
  const btnMeow = makeEl('button', { attrs: { 'data-val': 'meowssiah', 'aria-pressed': 'false', hidden: '' }, ownerDocument: doc });
  const hint = makeEl('small', { id: 'fx-jb-tool-mode-hint', className: 'fx-jb-tool-mode-hint', ownerDocument: doc });
  seg.appendChild(hiddenMode);
  seg.appendChild(btnOff);
  seg.appendChild(btnLangchao);
  seg.appendChild(btnMeow);
  toolWrap.appendChild(seg);
  toolWrap.appendChild(hint);

  const thinkSelectWrap = makeEl('div', { id: 'fx-api-think-select-wrap', className: 'fx-think-select-wrap', ownerDocument: doc });
  const thinkSelect = makeEl('select', { id: 'fx-api-think-select', value: 'gemini', ownerDocument: doc });
  const thinkOverrideHint = makeEl('small', { id: 'fx-api-think-override-hint', className: 'fx-jb-tool-mode-hint', attrs: { hidden: '' }, ownerDocument: doc });
  thinkSelectWrap.appendChild(thinkSelect);
  izumiPane.appendChild(toolWrap);
  izumiPane.appendChild(thinkSelectWrap);
  izumiPane.appendChild(thinkOverrideHint);

  const turingPane = makeEl('div', { id: 'fx-preset-turing-pane', className: 'fx-preset-engine-pane', attrs: { hidden: '' }, ownerDocument: doc });
  const turingWrapChk = makeEl('input', { id: 'fx-turing-tool-wrap', attrs: { type: 'checkbox' }, checked: true, ownerDocument: doc });
  const turingThinkNote = makeEl('small', { id: 'fx-turing-think-note', className: 'fx-jb-tool-mode-hint', ownerDocument: doc });
  turingPane.appendChild(turingWrapChk);
  turingPane.appendChild(turingThinkNote);

  thinkManual.appendChild(engineSeg);
  thinkManual.appendChild(izumiPane);
  thinkManual.appendChild(turingPane);

  const turingExtra = makeEl('div', { id: 'fx-turing-extra-options', className: 'fx-turing-extra-options', attrs: { hidden: '' }, ownerDocument: doc });
  const turingChSeg = makeEl('div', { id: 'fx-turing-channel-seg', className: 'fx-seg fx-jb-tool-mode-seg', attrs: { role: 'radiogroup' }, ownerDocument: doc });
  const btnChAuto = makeEl('button', { className: 'fx-jb-tool-mode-btn on is-active', attrs: { 'data-turing-channel': 'auto', 'aria-pressed': 'true' }, ownerDocument: doc });
  const btnChNormal = makeEl('button', { className: 'fx-jb-tool-mode-btn', attrs: { 'data-turing-channel': 'normal', 'aria-pressed': 'false' }, ownerDocument: doc });
  const btnChVertex = makeEl('button', { className: 'fx-jb-tool-mode-btn', attrs: { 'data-turing-channel': 'vertex', 'aria-pressed': 'false' }, ownerDocument: doc });
  turingChSeg.appendChild(btnChAuto);
  turingChSeg.appendChild(btnChNormal);
  turingChSeg.appendChild(btnChVertex);
  const turingChHint = makeEl('div', { id: 'fx-turing-channel-hint', className: 'fx-jb-tool-mode-hint', ownerDocument: doc });
  const turingJbChk = makeEl('input', { id: 'fx-api-turing-jb-enhance', attrs: { type: 'checkbox' }, checked: false, ownerDocument: doc });
  const turingJbSub = makeEl('span', { id: 'fx-turing-jb-subtitle', className: 'fx-set-sub', ownerDocument: doc });
  const turingJbEmpty = makeEl('div', { id: 'fx-turing-jb-empty-hint', className: 'fx-jb-empty-hint', attrs: { hidden: '' }, ownerDocument: doc });
  turingExtra.appendChild(turingChSeg);
  turingExtra.appendChild(turingChHint);
  turingExtra.appendChild(turingJbChk);
  turingExtra.appendChild(turingJbSub);
  turingExtra.appendChild(turingJbEmpty);

  const jbChk = makeEl('input', { id: 'fx-cfg-jbenhance', attrs: { type: 'checkbox' }, checked: true, ownerDocument: doc });
  const jbOpts = makeEl('div', { id: 'fx-jb-options', className: 'fx-set-sub-group', ownerDocument: doc });
  const randomChk = makeEl('input', { id: 'fx-cfg-jb-random-perturb', attrs: { type: 'checkbox' }, checked: true, ownerDocument: doc });
  const kwChk = makeEl('input', { id: 'fx-cfg-jb-keyword-replace', attrs: { type: 'checkbox' }, checked: true, ownerDocument: doc });
  const wordlist = makeEl('details', { id: 'fx-jb-wordlist', ownerDocument: doc });
  const jbEmptyHint = makeEl('div', { id: 'fx-jb-empty-hint', className: 'fx-jb-empty-hint', attrs: { hidden: '' }, ownerDocument: doc });
  jbOpts.appendChild(randomChk);
  jbOpts.appendChild(kwChk);
  jbOpts.appendChild(wordlist);
  jbOpts.appendChild(jbEmptyHint);

  optionsRoot.appendChild(thinkAuto);
  optionsRoot.appendChild(thinkInfo);
  optionsRoot.appendChild(thinkManual);
  optionsRoot.appendChild(turingExtra);
  optionsRoot.appendChild(jbChk);
  optionsRoot.appendChild(jbOpts);

  doc.getElementById = (id) => (panel.id === id ? panel : panel.querySelector(`#${id}`));
  doc.querySelector = (sel) => panel.querySelector(sel);
  doc.querySelectorAll = (sel) => panel.querySelectorAll(sel);
  return {
    doc, panel, view, presetSel, presetSaveAs, presetDel,
    apiEnable, apiFields, apiUrl, apiKey, apiModel, apiModelSel, apiTemp, apiTempVal, apiStream, apiBtn,
    resetRecBtn, builtinChk, offHint, optionsRoot,
    thinkAuto, thinkInfo, thinkManual,
    engineSeg, engineHidden, btnEngIzumi, btnEngTuring,
    izumiPane, toolWrap, seg, hiddenMode, btnOff, btnLangchao, btnMeow, hint,
    thinkSelectWrap, thinkSelect, thinkOverrideHint,
    turingPane, turingWrapChk, turingThinkNote,
    turingExtra, turingChSeg, btnChAuto, btnChNormal, btnChVertex, turingChHint, turingJbChk, turingJbSub, turingJbEmpty,
    jbChk, jbOpts, randomChk, kwChk, wordlist, jbEmptyHint,
  };
}

test('1. 模板双卡片、树形双分支、Izumi/图灵分段器、11处方案改名、行限与零内联事件、pickApiAndPresetFields', () => {
  const checkFile = (rel, maxLines) => {
    const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const lines = text.split(/\r?\n/).length;
    assert.ok(lines <= maxLines, `${rel} is ${lines}L, must be <= ${maxLines}L`);
    assert.doesNotMatch(text, /\bon(click|change|input|keydown|mousedown|pointerdown)=/i, `${rel} must have zero inline events`);
    return text;
  };

  const viewsHtml = checkFile('packages/terminal/ui/templates/settings-views.html', 400);
  checkFile('packages/terminal/ui/api-preset-settings-ui.js', 400);
  const apiSummaryJs = checkFile('packages/terminal/ui/api-summary-modals-ui.js', 310);
  const settingsModalsJs = checkFile('packages/terminal/ui/settings-modals-ui.js', 400);
  const modalsCss = checkFile('packages/terminal/ui/styles/modals-settings.css', 400);
  const generalCss = fs.readFileSync(path.join(ROOT, 'packages/terminal/ui/styles/settings-general.css'), 'utf8');
  const oracleHtml = fs.readFileSync(path.join(ROOT, 'packages/terminal/ui/templates/oracle.html'), 'utf8');
  const oracleTabJs = fs.readFileSync(path.join(ROOT, 'packages/terminal/ui/oracle-tab-ui.js'), 'utf8');
  const openingHtml = fs.readFileSync(path.join(ROOT, 'packages/regex-opening/ui/template.html'), 'utf8');

  const apiStart = viewsHtml.indexOf('<div class="fx-view fx-set-scope fx-set-view" id="fx-view-api"');
  const aboutStart = viewsHtml.indexOf('<div class="fx-view fx-set-scope fx-set-view" id="fx-view-about"');
  const creditsStart = viewsHtml.indexOf('<div class="fx-view fx-set-scope fx-set-view" id="fx-view-credits"');
  assert.ok(apiStart > 0 && aboutStart > apiStart && creditsStart > aboutStart);
  const apiSlice = viewsHtml.slice(apiStart, aboutStart);
  const aboutSlice = viewsHtml.slice(aboutStart, creditsStart);
  const creditsSlice = viewsHtml.slice(creditsStart);

  // 双卡片分区：接口连接（连接方案 + 空选禁删）+ 生成预设（按需恢复推荐 + 平级树形双分支）
  assert.equal((apiSlice.match(/<div class="fx-set-sec">/g) || []).length, 2);
  assert.match(apiSlice, /<div class="fx-set-group-hdr"><span>接口连接<\/span><\/div>/);
  assert.match(apiSlice, /<span class="s-lbl">连接方案<\/span>/);
  assert.match(apiSlice, /id="fx-api-preset-del"[^>]*disabled/);
  assert.match(apiSlice, /<option value="">— 未选方案 —<\/option>/);
  assert.match(apiSlice, /<div class="fx-set-group-hdr"><span>生成预设<\/span><button[^>]*id="fx-preset-reset-rec"[^>]*hidden>恢复推荐<\/button><\/div>/);
  assert.match(apiSlice, /<b>使用内置预设<\/b><small>默认使用内置预设生成终端内容；关闭后改用当前酒馆主预设<\/small>/);
  assert.match(apiSlice, /<input type="checkbox" id="fx-use-builtin-preset" checked>/);
  assert.match(apiSlice, /<div class="fx-set-cap" id="fx-builtin-preset-off-hint" hidden>当前已改用酒馆主预设，内置预设与防路由混淆暂不生效<\/div>/);
  assert.match(apiSlice, /<b>自动适配当前模型<\/b><small>根据当前模型自动切换内置预设与适配策略<\/small>/);
  assert.match(apiSlice, /id="fx-preset-engine-seg"[^>]*role="radiogroup"/);
  assert.match(apiSlice, /<input type="hidden" id="fx-preset-engine" value="izumi">/);
  assert.match(apiSlice, /data-val="izumi"[^>]*aria-pressed="true">Izumi<\/button>/);
  assert.match(apiSlice, /data-val="turing"[^>]*aria-pressed="false">图灵<\/button>/);
  assert.match(apiSlice, /id="fx-preset-izumi-pane"/);
  assert.match(apiSlice, /id="fx-preset-turing-pane"[^>]*hidden/);
  assert.match(apiSlice, /<input type="checkbox" id="fx-turing-tool-wrap" checked>/);
  assert.match(apiSlice, /id="fx-turing-think-note">图灵预设已内置思考流程，无需单独选择思维链<\/small>/);
  assert.match(apiSlice, /<input type="hidden" id="fx-jb-tool-mode" value="langchao">/);
  assert.match(apiSlice, /data-val="off"[^>]*>关闭<\/button>/);
  assert.match(apiSlice, /data-val="langchao"[^>]*>浪潮<\/button>/);
  assert.match(apiSlice, /data-val="meowssiah"[^>]*hidden>小猫之神<\/button>/);
  assert.match(apiSlice, /<option value="gflash">通用非预填充（Gemini 3\.x 等）<\/option>/);
  assert.match(apiSlice, /id="fx-turing-extra-options"[^>]*hidden/);
  assert.match(apiSlice, /id="fx-turing-channel-seg"[^>]*role="radiogroup"/);
  assert.match(apiSlice, /data-turing-channel="auto"[^>]*aria-pressed="true">自动<\/button>/);
  assert.match(apiSlice, /data-turing-channel="normal"[^>]*aria-pressed="false">普通渠道<\/button>/);
  assert.match(apiSlice, /data-turing-channel="vertex"[^>]*aria-pressed="false">V 渠道<\/button>/);
  assert.match(apiSlice, /id="fx-turing-channel-hint"/);
  assert.match(apiSlice, /id="fx-api-turing-jb-enhance"/);
  assert.match(apiSlice, /id="fx-turing-jb-subtitle"/);
  assert.match(apiSlice, /id="fx-turing-jb-empty-hint"[^>]*hidden/);
  assert.match(apiSlice, /<b>防路由混淆<\/b><small>发送前做轻量混淆处理，减少严格渠道的拦截与空回；直连渠道可按需关闭<\/small>/);
  assert.match(apiSlice, /id="fx-jb-empty-hint" hidden>未开启任何处理项，当前不会修改发送内容<\/div>/);
  assert.doesNotMatch(apiSlice, /id="fx-cfg-jb-tool-call"/);
  assert.doesNotMatch(modalsCss, /\.fx-jb-tool-mode-row\.is-disabled/);
  assert.match(modalsCss, /#fx-api-think-auto-info\b/);
  assert.match(generalCss, /\.fx-set-sub-group\s*>\s*\.fx-set-sub-branch\s*\{\s*display:\s*flow-root;/);

  // api-summary-modals-ui.js 全量 11 处「预设→方案」文案核验（无残留旧称“预设名称/覆盖已有预设/删除预设/已保存预设/已切换到预设”）
  for (const phrase of ['— 未选方案 —', '已切换到方案：', '另存为方案', '请输入方案名称：', '输入方案名称', '方案名称不能为空', '覆盖已有方案？', '已保存方案：', '删除方案', '确认删除方案', '已删除方案：', '删除方案失败：']) {
    assert.ok(apiSummaryJs.includes(phrase), `api-summary-modals-ui.js must contain ${phrase}`);
  }
  assert.doesNotMatch(apiSummaryJs, /未选预设|另存为预设|预设名称|覆盖已有预设|删除预设|已保存预设|已切换到预设/);

  // 关于角色卡 + 致谢与参考二级页
  assert.match(aboutSlice, /制作 @夜の東側/);
  assert.match(aboutSlice, /href="https:\/\/discord\.com\/channels\/1380075940285124724\/1580948210233376880"/);
  assert.match(aboutSlice, /id="fx-about-credits"[^>]*>.*致谢与参考/);
  const youxingIdx = creditsSlice.indexOf('@游星');
  const pigeonIdx = creditsSlice.indexOf('@Pigeon(家妻顾清寒)');
  const huijiuIdx = creditsSlice.indexOf('@灰鸠');
  const hunziIdx = creditsSlice.indexOf('@我是混子');
  const izumiIdx = creditsSlice.indexOf('@泉此方');
  const langchaoIdx = creditsSlice.indexOf('@⁺✞ʚ界徐盛重度依赖ɞ✟₊');
  const turingIdx = creditsSlice.indexOf('@学徒黛岚');
  const princeIdx = creditsSlice.indexOf('@Prince');
  assert.ok(youxingIdx > 0 && youxingIdx < pigeonIdx && pigeonIdx < huijiuIdx && huijiuIdx < hunziIdx && hunziIdx < izumiIdx && izumiIdx < langchaoIdx && langchaoIdx < turingIdx && turingIdx < princeIdx);
  assert.match(creditsSlice, /href="https:\/\/discord\.com\/channels\/1134557553011998840\/1475468066640105514"/);
  assert.match(creditsSlice, /href="https:\/\/discord\.com\/channels\/1380075940285124724\/1505050982214533201"/);
  assert.doesNotMatch(creditsSlice, /工具调用|<a[^>]*>[^<]*@/);
  assert.doesNotMatch(oracleHtml, /关于此功能/);
  assert.match(oracleTabJs, /感谢 @Prince 授权「故事神谕」插件/);
  assert.match(openingHtml, /href="https:\/\/discord\.com\/channels\/1380075940285124724\/1580948210233376880"[^>]*>作品发布 · 类脑 Discord ↗<\/a>/);

  // resetFeixunFn 经 pickApiAndPresetFields 完整保留所有 API 与生成预设新字段
  assert.match(settingsModalsJs, /resetFeixunFn\s*=\s*async[\s\S]*?pickApiAndPresetFields\(cur,\s*def\)/);
  const kept = pickApiAndPresetFields({
    use_builtin_preset: false,
    auto_adapt_model: false,
    builtin_preset_engine: 'turing',
    turing_tool_wrap: false,
    turing_channel: 'vertex',
    turing_jb_enhance: true,
    preset_schema_ver: PRESET_SCHEMA_VER,
    jb_enhance: false,
    jb_enhance_options: { tool_call: false, tool_call_mode: 'langchao', random_perturb: false, keyword_replace: true },
    fx_custom_api: { enabled: true, apiurl: 'https://x.test/v1', model: 'gemini-4-pro' },
    fx_custom_api_presets: { 主用: { enabled: true, apiurl: 'https://x.test/v1' } },
  });
  assert.deepEqual(kept, {
    use_builtin_preset: false,
    auto_adapt_model: false,
    builtin_preset_engine: 'turing',
    turing_tool_wrap: false,
    turing_channel: 'vertex',
    turing_jb_enhance: true,
    preset_schema_ver: PRESET_SCHEMA_VER,
    jb_enhance: false,
    jb_enhance_options: { tool_call: false, tool_call_mode: 'langchao', random_perturb: false, keyword_replace: true },
    fx_custom_api: { enabled: true, apiurl: 'https://x.test/v1', model: 'gemini-4-pro' },
    fx_custom_api_presets: { 主用: { enabled: true, apiurl: 'https://x.test/v1' } },
  });
});

test('2. 关闭内置预设弹出确认：取消不落盘、确认才收起并完整保留双引擎/防路由/思维链记忆', async () => {
  const dom = buildApiPresetDom();
  const store = new DisposableStore();
  let config = {
    use_builtin_preset: true,
    auto_adapt_model: false,
    builtin_preset_engine: 'turing',
    turing_tool_wrap: false,
    preset_schema_ver: PRESET_SCHEMA_VER,
    jb_enhance: true,
    jb_enhance_options: { tool_call: true, tool_call_mode: 'langchao', random_perturb: false, keyword_replace: true },
    fx_custom_api: { thinking_mode_auto: false, thinking_mode: 'deepseek' },
  };
  const savedLogs = [];
  let pendingConfirmResolve = null;
  const confirmCalls = [];

  const ctrl = bindApiPresetSettings({
    doc: dom.doc,
    hostWin: {},
    store,
    getConfig: () => config,
    saveConfig: async (next) => { config = next; savedLogs.push(next); },
    confirm: (opts) => {
      confirmCalls.push(opts);
      return new Promise((resolve) => { pendingConfirmResolve = resolve; });
    },
    detectModelSource: () => ({ via: '自定义API', model: 'gemini-2.5-pro' }),
    detectThinkingMode: () => 'gemini',
  });
  ctrl.sync();

  assert.equal(dom.builtinChk.checked, true);
  assert.equal(dom.optionsRoot.style.display, '');
  assert.equal(dom.offHint.hidden, true);
  assert.equal(dom.engineHidden.value, 'turing');
  assert.equal(dom.turingWrapChk.checked, false);

  // Step A: 开 → 关，点击取消
  dom.builtinChk.checked = false;
  dom.builtinChk.fire('change');
  assert.equal(dom.builtinChk.checked, true, 'must restore checked=true while confirm is open');
  assert.equal(confirmCalls.length, 1);
  assert.deepEqual(confirmCalls[0], DISABLE_BUILTIN_PRESET_CONFIRM);
  assert.equal(savedLogs.length, 0);

  pendingConfirmResolve(false);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(dom.builtinChk.checked, true);
  assert.equal(config.use_builtin_preset, true);
  assert.equal(savedLogs.length, 0);

  // Step B: 开 → 关，点击确认：收起子树、显示提示，原记忆原封不动
  dom.builtinChk.checked = false;
  dom.builtinChk.fire('change');
  pendingConfirmResolve(true);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(dom.builtinChk.checked, false);
  assert.equal(config.use_builtin_preset, false);
  assert.equal(savedLogs.length, 1);
  assert.equal(dom.optionsRoot.style.display, 'none');
  assert.equal(dom.offHint.hidden, false);
  assert.equal(config.builtin_preset_engine, 'turing');
  assert.equal(config.turing_tool_wrap, false);
  assert.deepEqual(config.jb_enhance_options, { tool_call: true, tool_call_mode: 'langchao', random_perturb: false, keyword_replace: true });
  assert.deepEqual(config.fx_custom_api, { thinking_mode_auto: false, thinking_mode: 'deepseek' });

  // Step C: 关 → 开：不弹确认框，直接恢复
  dom.builtinChk.checked = true;
  dom.builtinChk.fire('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(confirmCalls.length, 2);
  assert.equal(config.use_builtin_preset, true);
  assert.equal(dom.optionsRoot.style.display, '');
  assert.equal(dom.offHint.hidden, true);
  assert.equal(dom.engineHidden.value, 'turing');
  assert.equal(dom.turingWrapChk.checked, false);

  store.dispose();
});

test('3. 常驻状态摘要、关混淆不降级图灵、双引擎双向记忆、aria-pressed、混淆全关柔色提示与按需恢复推荐', async () => {
  const dom = buildApiPresetDom();
  const store = new DisposableStore();
  const hostWin = { __TuringAntiTruncationDeliveryInstance__: { interceptor: { enabled: true } } };
  let activeModel = '[VT] gemini-4-neon-low';
  let activeVia = '酒馆当前API';
  let config = {
    use_builtin_preset: true,
    auto_adapt_model: true,
    builtin_preset_engine: 'izumi',
    turing_tool_wrap: true,
    preset_schema_ver: PRESET_SCHEMA_VER,
    jb_enhance: true,
    jb_enhance_options: { tool_call: true, tool_call_mode: 'langchao', random_perturb: true, keyword_replace: true },
    fx_custom_api: { enabled: true, apiurl: 'https://keep.test/v1', key_enc: 'enc', model: 'keep-m', thinking_mode_auto: true, thinking_mode: 'gemini' },
    fx_custom_api_presets: { 保留方案: { enabled: true, apiurl: 'https://keep.test/v1' } },
  };
  const confirmCalls = [];

  const ctrl = bindApiPresetSettings({
    doc: dom.doc,
    hostWin,
    store,
    getConfig: () => config,
    saveConfig: async (next) => { config = next; },
    confirm: async (opts) => { confirmCalls.push(opts); return true; },
    detectModelSource: () => ({ via: activeVia, model: activeModel }),
  });
  ctrl.sync();

  // 默认完全符合推荐态：「恢复推荐」隐藏
  assert.equal(dom.resetRecBtn.hidden, true);
  assert.equal(detectExternalTuringRunning(hostWin), true);
  assert.equal(isMeowssiahToolModeEnabled(), false);
  assert.equal(dom.btnMeow.hidden, true);
  assert.equal(dom.thinkManual.classList.contains('is-open'), false);
  // 常驻状态摘要：自动 Gemini 4 VT 走图灵 · V 渠道 · 黑暗 · 防截断 + 映射“酒馆连接” + 第 2 行外部图灵冲突提醒；#fx-turing-extra-options 显示
  assert.equal(dom.turingExtra.hidden, false);
  assert.equal(dom.turingChHint.textContent, TURING_CHANNEL_HINTS.auto);
  assert.equal(dom.turingJbSub.textContent, TURING_JB_SUBTITLES.vertex);
  assert.equal(dom.turingJbEmpty.hidden, true);
  assert.equal(
    dom.thinkInfo.textContent,
    `当前生效：图灵 · V 渠道 · 黑暗 · 防截断（自动 · 酒馆连接 [VT] gemini-4-neon-low）\n${EXTERNAL_TURING_CONFLICT_NOTE}`
  );
  assert.equal(dom.thinkInfo.classList.contains('has-conflict'), true);

  // 切换模型到 deepseek-reasoner（自定义 API）与未填模型（通用非预填充）：Izumi 下隐藏 #fx-turing-extra-options 且无图灵冲突第 2 行
  activeVia = '自定义API';
  activeModel = 'deepseek-reasoner';
  ctrl.updateThinkUI();
  assert.equal(dom.turingExtra.hidden, true);
  assert.equal(dom.thinkInfo.textContent, '当前生效：Izumi · 浪潮 · DeepSeek（自动 · 自定义 API deepseek-reasoner）');
  assert.equal(dom.thinkInfo.classList.contains('has-conflict'), false);

  activeModel = '';
  ctrl.updateThinkUI();
  assert.equal(dom.turingExtra.hidden, true);
  assert.equal(dom.thinkInfo.textContent, '当前生效：Izumi · 浪潮 · 通用非预填充（自动 · 自定义 API 未填模型）');

  // 切回普通图灵模型 gemini-4-neon：自动适配显示 #fx-turing-extra-options，摘要所见即所发（普通渠开加强破限显「加强破限」，V渠空槽绝不虚标且弹空槽提示）
  activeVia = '自定义API';
  activeModel = 'gemini-4-neon';
  ctrl.updateThinkUI();
  assert.equal(dom.turingExtra.hidden, false);
  assert.equal(dom.turingJbSub.textContent, TURING_JB_SUBTITLES.normal);
  assert.equal(
    dom.thinkInfo.textContent,
    `当前生效：图灵 · 普通 · 光明 · 防截断（自动 · 自定义 API gemini-4-neon）\n${EXTERNAL_TURING_CONFLICT_NOTE}`
  );

  // 开启「加强破限」：普通渠有已填 normalProhibition -> 摘要显示「· 加强破限」，无空槽提示；触发「恢复推荐」
  dom.turingJbChk.checked = true;
  dom.turingJbChk.fire('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(config.turing_jb_enhance, true);
  assert.equal(dom.turingJbEmpty.hidden, true);
  assert.equal(dom.resetRecBtn.hidden, false);
  assert.equal(
    dom.thinkInfo.textContent,
    `当前生效：图灵 · 普通 · 光明 · 防截断 · 加强破限（自动 · 自定义 API gemini-4-neon）\n${EXTERNAL_TURING_CONFLICT_NOTE}`
  );

  // 手动切到 V 渠道（vertexExtra 为空占位符）：摘要绝不虚标「加强破限」，后缀变为「自动适配 · 渠道手动 · ...」，且显示空槽提示
  dom.turingChSeg.fire('click', { target: dom.btnChVertex });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(config.turing_channel, 'vertex');
  assert.equal(dom.btnChVertex.classList.contains('is-active'), true);
  assert.equal(dom.btnChVertex.getAttribute('aria-pressed'), 'true');
  assert.equal(dom.turingChHint.textContent, TURING_CHANNEL_HINTS.vertex);
  assert.equal(dom.turingJbSub.textContent, TURING_JB_SUBTITLES.vertex);
  assert.equal(dom.turingJbEmpty.hidden, false, 'empty vertexExtra slot must show empty-slot hint');
  assert.equal(
    dom.thinkInfo.textContent,
    `当前生效：图灵 · V 渠道 · 黑暗 · 防截断（自动适配 · 渠道手动 · 自定义 API gemini-4-neon）\n${EXTERNAL_TURING_CONFLICT_NOTE}`
  );

  // isDeviatingFromRecommended 在 Izumi 下绝不因历史图灵子选项误显「恢复推荐」
  activeModel = 'deepseek-reasoner';
  ctrl.updateThinkUI();
  assert.equal(dom.turingExtra.hidden, true);
  assert.equal(dom.resetRecBtn.hidden, true, 'Izumi must NOT falsely show reset button for hidden Turing options');

  // 复位两项图灵选项，继续后续既有验证
  activeModel = 'gemini-4-neon';
  ctrl.updateThinkUI();
  assert.equal(dom.resetRecBtn.hidden, false);
  dom.turingChSeg.fire('click', { target: dom.btnChAuto });
  dom.turingJbChk.checked = false;
  dom.turingJbChk.fire('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(dom.resetRecBtn.hidden, true);

  // 翻转旧连坐断言：关掉「防路由混淆」绝不降级图灵，Gemini 4 依然保持 图灵 · V 渠道 · 黑暗 · 防截断！
  activeVia = '酒馆当前API';
  activeModel = '[VT] gemini-4-neon-low';
  dom.jbChk.checked = false;
  dom.jbChk.fire('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(
    dom.thinkInfo.textContent,
    `当前生效：图灵 · V 渠道 · 黑暗 · 防截断（自动 · 酒馆连接 [VT] gemini-4-neon-low）\n${EXTERNAL_TURING_CONFLICT_NOTE}`
  );
  assert.equal(dom.resetRecBtn.hidden, false, 'turning off jb_enhance deviates from recommended');
  dom.jbChk.checked = true;
  dom.jbChk.fire('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(dom.resetRecBtn.hidden, true);

  // 混淆两子项全关：显示柔色提示，不强关总开关
  dom.randomChk.checked = false;
  dom.randomChk.fire('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(dom.jbEmptyHint.hidden, true);
  dom.kwChk.checked = false;
  dom.kwChk.fire('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(dom.jbChk.checked, true);
  assert.equal(dom.jbEmptyHint.hidden, false);
  dom.randomChk.checked = true;
  dom.kwChk.checked = true;
  dom.randomChk.fire('change');
  dom.kwChk.fire('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(dom.jbEmptyHint.hidden, true);

  // 关闭自动适配：展开手动区，常驻摘要切换为“手动指定”，双向记忆 Izumi 与 图灵参数
  dom.thinkAuto.checked = false;
  dom.thinkAuto.fire('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(config.auto_adapt_model, false);
  assert.equal(dom.thinkManual.classList.contains('is-open'), true);
  assert.equal(dom.izumiPane.hidden, false);
  assert.equal(dom.turingPane.hidden, true);
  assert.equal(dom.btnEngIzumi.getAttribute('aria-pressed'), 'true');
  assert.equal(dom.btnEngTuring.getAttribute('aria-pressed'), 'false');
  assert.equal(dom.btnLangchao.getAttribute('aria-pressed'), 'true');
  assert.equal(dom.hint.textContent, TOOL_CALL_MODE_HINTS.langchao);

  // 在 Izumi 下将上下文封装改为「关闭」并选 DeepSeek
  dom.seg.fire('click', { target: dom.btnOff });
  await new Promise((r) => setTimeout(r, 0));
  dom.thinkSelect.value = 'deepseek';
  dom.thinkSelect.fire('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(dom.btnOff.getAttribute('aria-pressed'), 'true');
  assert.equal(dom.btnLangchao.getAttribute('aria-pressed'), 'false');
  assert.equal(dom.thinkInfo.textContent, '当前生效：Izumi · 纯文本 · DeepSeek（手动指定）');

  // 切到「图灵」：显示防截断开关、隐藏 Izumi 面板，外部图灵冲突落在状态行第 2 行
  dom.engineSeg.fire('click', { target: dom.btnEngTuring });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(config.builtin_preset_engine, 'turing');
  assert.equal(dom.btnEngTuring.getAttribute('aria-pressed'), 'true');
  assert.equal(dom.btnEngIzumi.getAttribute('aria-pressed'), 'false');
  assert.equal(dom.izumiPane.hidden, true);
  assert.equal(dom.turingPane.hidden, false);
  assert.equal(dom.thinkInfo.textContent, `当前生效：图灵 · V 渠道 · 黑暗 · 防截断（手动指定）\n${EXTERNAL_TURING_CONFLICT_NOTE}`);

  // 关掉图灵防截断封装 → 摘要变“图灵 · V 渠道 · 黑暗 · 纯文本”
  dom.turingWrapChk.checked = false;
  dom.turingWrapChk.fire('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(config.turing_tool_wrap, false);
  assert.equal(dom.thinkInfo.textContent, `当前生效：图灵 · V 渠道 · 黑暗 · 纯文本（手动指定）\n${EXTERNAL_TURING_CONFLICT_NOTE}`);

  // 外部图灵关闭后不再显示冲突第 2 行
  hostWin.__TuringAntiTruncationDeliveryInstance__.interceptor.enabled = false;
  ctrl.updateThinkUI();
  assert.equal(dom.thinkInfo.textContent, '当前生效：图灵 · V 渠道 · 黑暗 · 纯文本（手动指定）');

  // 切回 Izumi：原 Izumi 记忆（关闭封装 + DeepSeek）完好保留；再切回图灵，防截断=false 同样完好保留！
  dom.engineSeg.fire('click', { target: dom.btnEngIzumi });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(dom.hiddenMode.value, 'off');
  assert.equal(dom.thinkSelect.value, 'deepseek');
  dom.engineSeg.fire('click', { target: dom.btnEngTuring });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(dom.turingWrapChk.checked, false);

  // 切回自动适配：即使隐藏的手动记忆偏离默认（builtin_preset_engine='turing', turing_tool_wrap=false），生效态全为推荐值故「恢复推荐」隐藏
  dom.thinkAuto.checked = true;
  dom.thinkAuto.fire('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(dom.resetRecBtn.hidden, true);
  assert.equal(isDeviatingFromRecommended(readPresetSettingsSnapshot(config)), false);

  // 再次偏离并点击「恢复推荐」：弹出确认，恢复默认策略（含 turing_channel='auto' / turing_jb_enhance=false）但绝不动 API 地址/密钥/模型与连接方案
  dom.thinkAuto.checked = false;
  dom.thinkAuto.fire('change');
  dom.turingChSeg.fire('click', { target: dom.btnChNormal });
  dom.turingJbChk.checked = true;
  dom.turingJbChk.fire('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(dom.resetRecBtn.hidden, false);
  dom.resetRecBtn.fire('click');
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(confirmCalls.at(-1), RESET_RECOMMENDED_PRESET_CONFIRM);
  assert.equal(config.use_builtin_preset, true);
  assert.equal(config.auto_adapt_model, true);
  assert.equal(config.builtin_preset_engine, 'izumi');
  assert.equal(config.turing_tool_wrap, true);
  assert.equal(config.turing_channel, 'auto');
  assert.equal(config.turing_jb_enhance, false);
  assert.equal(dom.turingJbChk.checked, false);
  assert.equal(dom.btnChAuto.classList.contains('is-active'), true);
  assert.equal(config.jb_enhance, true);
  assert.deepEqual(config.jb_enhance_options, { tool_call: true, tool_call_mode: 'langchao', random_perturb: true, keyword_replace: true });
  assert.equal(config.fx_custom_api.apiurl, 'https://keep.test/v1');
  assert.equal(config.fx_custom_api.model, 'keep-m');
  assert.deepEqual(config.fx_custom_api_presets, { 保留方案: { enabled: true, apiurl: 'https://keep.test/v1' } });
  assert.equal(dom.resetRecBtn.hidden, true);

  // 小猫之神开关验证
  setMeowssiahToolModeEnabled(true);
  try {
    ctrl.sync();
    assert.equal(dom.btnMeow.hidden, false);
    assert.equal(formatToolCallModeHint('meowssiah'), TOOL_CALL_MODE_HINTS.meowssiah);
    const meowSum = formatPresetStatusSummary({
      cfg: { use_builtin_preset: true, auto_adapt_model: false, builtin_preset_engine: 'izumi', jb_enhance_options: { tool_call: true, tool_call_mode: 'meowssiah' } },
    });
    assert.equal(meowSum.line1, '当前生效：Izumi · 小猫之神（手动指定）');
  } finally {
    setMeowssiahToolModeEnabled(DEFAULT_MEOWSSIAH_ENABLED);
    ctrl.sync();
  }
  assert.equal(dom.btnMeow.hidden, true);
  store.dispose();
});

test('4. api-summary-modals-ui.js 连接方案端到端：preset_profile存取、老方案兼容不污染、同名覆盖确认、空选禁删与关内置预设直落无二次弹窗', async () => {
  // (a) 纯函数：buildConnectionPresetProfile & applyConnectionPresetToConfig
  const profile = buildConnectionPresetProfile({
    use_builtin_preset: false,
    auto_adapt_model: false,
    builtin_preset_engine: 'turing',
    turing_tool_wrap: false,
    turing_channel: 'vertex',
    turing_jb_enhance: true,
    thinking_mode: 'deepseek',
    jb_enhance: false,
    jb_tool_call_mode: 'off',
    jb_random_perturb: false,
    jb_keyword_replace: true,
  });
  assert.deepEqual(profile, {
    use_builtin_preset: false,
    auto_adapt_model: false,
    builtin_preset_engine: 'turing',
    turing_tool_wrap: false,
    turing_channel: 'vertex',
    turing_jb_enhance: true,
    thinking_mode: 'deepseek',
    jb_enhance: false,
    jb_enhance_options: { tool_call: false, tool_call_mode: 'langchao', random_perturb: false, keyword_replace: true },
  });

  // 显式解构防污染 fx_custom_api + 应用完整 preset_profile
  const baseCfg = {
    use_builtin_preset: true,
    auto_adapt_model: true,
    builtin_preset_engine: 'izumi',
    turing_tool_wrap: true,
    turing_channel: 'auto',
    turing_jb_enhance: false,
    jb_enhance: true,
    jb_enhance_options: { tool_call: true, tool_call_mode: 'langchao', random_perturb: true, keyword_replace: true },
    fx_custom_api: { enabled: false, apiurl: '', model: '', thinking_mode: 'gemini', thinking_mode_auto: true },
  };
  const applied = applyConnectionPresetToConfig(baseCfg, {
    enabled: true, apiurl: 'https://turing.test/v1', model: 'gemini-4-pro', source: 'openai',
    auto_adapt_model: false, preset_profile: profile,
  });
  assert.equal('preset_profile' in applied.fx_custom_api, false, 'must not leak preset_profile into fx_custom_api');
  assert.equal('auto_adapt_model' in applied.fx_custom_api, false, 'must not leak auto_adapt_model into fx_custom_api');
  assert.equal(applied.use_builtin_preset, false);
  assert.equal(applied.auto_adapt_model, false);
  assert.equal(applied.builtin_preset_engine, 'turing');
  assert.equal(applied.turing_tool_wrap, false);
  assert.equal(applied.turing_channel, 'vertex');
  assert.equal(applied.turing_jb_enhance, true);
  assert.equal(applied.jb_enhance, false);
  assert.equal(applied.fx_custom_api.thinking_mode, 'deepseek');
  assert.equal(applied.fx_custom_api.thinking_mode_auto, false);

  // 老方案缺 preset_profile：兼容保留当前生成预设、图灵渠道/加强破限与防路由混淆现状，仅更新 API 字段
  const legacyApplied = applyConnectionPresetToConfig(applied, {
    enabled: true, apiurl: 'https://old.test/v1', model: 'gpt-4o', source: 'openai',
  });
  assert.equal(legacyApplied.fx_custom_api.apiurl, 'https://old.test/v1');
  assert.equal(legacyApplied.use_builtin_preset, false);
  assert.equal(legacyApplied.builtin_preset_engine, 'turing');
  assert.equal(legacyApplied.turing_tool_wrap, false);
  assert.equal(legacyApplied.turing_channel, 'vertex');
  assert.equal(legacyApplied.turing_jb_enhance, true);
  assert.equal(legacyApplied.jb_enhance, false);
  assert.equal(legacyApplied.fx_custom_api.thinking_mode, 'deepseek');

  // (b) DOM 端到端：保存方案含 preset_profile → 同名覆盖弹窗确认 → 空选禁删 → 切换含 use_builtin_preset:false 直落无二次确认弹窗
  const dom = buildApiPresetDom();
  const env = {
    global: {
      fx_global_config: {
        use_builtin_preset: true,
        auto_adapt_model: false,
        builtin_preset_engine: 'turing',
        turing_tool_wrap: false,
        turing_channel: 'vertex',
        turing_jb_enhance: true,
        preset_schema_ver: PRESET_SCHEMA_VER,
        jb_enhance: false,
        jb_enhance_options: { tool_call: true, tool_call_mode: 'langchao', random_perturb: false, keyword_replace: true },
        fx_custom_api: { enabled: true, apiurl: 'https://a.test/v1', key_enc: '', model: 'gemini-4-pro', temperature: 0.8, should_stream: true, thinking_mode: 'glm', thinking_mode_auto: false },
        fx_custom_api_presets: {
          关闭内置方案: {
            enabled: true, apiurl: 'https://off.test/v1', key_enc: '', model: 'claude-4', source: 'openai', temperature: 1, should_stream: false,
            preset_profile: {
              use_builtin_preset: false, auto_adapt_model: false, builtin_preset_engine: 'izumi', turing_tool_wrap: true,
              turing_channel: 'normal', turing_jb_enhance: false,
              thinking_mode: 'gemini', jb_enhance: true, jb_enhance_options: { tool_call: true, tool_call_mode: 'langchao', random_perturb: true, keyword_replace: true },
            },
          },
        },
      },
    },
  };
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevGetVars = globalThis.getVariables;
  const prevSetVars = globalThis.insertOrAssignVariables;
  const prevUpdVars = globalThis.updateVariablesWith;
  const prevToastr = globalThis.toastr;

  const mockJq = (sel) => {
    const el = typeof sel === 'string' ? dom.doc.querySelector(sel) : sel;
    return {
      toggleClass: (cls, force) => { el?.classList?.toggle(cls, force); return mockJq(el); },
      empty() { if (el) el.innerHTML = ''; return this; },
      append(h) { if (el) el.innerHTML += h; return this; },
      val(v) { if (v === undefined) return el?.value ?? ''; if (el) el.value = String(v); return this; },
      text(t) { if (el) el.textContent = String(t); return this; },
      css(k, v) { if (el && k === 'display') el.style.display = v; return this; },
      addClass() { return this; }, removeClass() { return this; }, show() { return this; }, hide() { return this; },
      each() { return this; }, attr() { return ''; },
      is: (p) => (p === ':checked' ? Boolean(el?.checked) : false),
    };
  };
  globalThis.document = dom.doc;
  globalThis.window = { document: dom.doc, jQuery: mockJq, $: mockJq };
  globalThis.getVariables = () => env.global;
  globalThis.insertOrAssignVariables = async (v) => { Object.assign(env.global, structuredClone(v)); };
  globalThis.updateVariablesWith = async (fn) => fn(env.global);
  globalThis.toastr = { info() {}, success() {}, warning() {}, error() {} };

  const uiStore = new DisposableStore();
  try {
    bindApiAndSummaryModalsEvents(uiStore);
    dom.apiBtn.fire('click');

    // 未选方案时删除按钮禁用
    assert.equal(dom.presetSel.value, '');
    assert.equal(dom.presetDel.disabled, true);

    const topModal = () => dom.panel.querySelectorAll('.fx-modal').at(-1) || null;
    const modalCount = () => dom.panel.querySelectorAll('.fx-modal').length;

    // 1. 另存为新方案「主力图灵」：验证保存完整 preset_profile
    dom.presetSaveAs.fire('click');
    await new Promise((r) => setTimeout(r, 0));
    let dialogEl = topModal();
    assert.ok(dialogEl && dialogEl.innerHTML.includes('另存为方案'));
    dialogEl.querySelector('.fx-dialog-input').value = '主力图灵';
    dialogEl.fire('click', { target: dialogEl.querySelector('[data-action="confirm"]') });
    await new Promise((r) => setTimeout(r, 15));

    const savedPreset = env.global.fx_global_config.fx_custom_api_presets['主力图灵'];
    assert.ok(savedPreset);
    assert.equal(savedPreset.apiurl, 'https://a.test/v1');
    assert.equal(savedPreset.preset_profile.builtin_preset_engine, 'turing');
    assert.equal(savedPreset.preset_profile.turing_tool_wrap, false);
    assert.equal(savedPreset.preset_profile.turing_channel, 'vertex');
    assert.equal(savedPreset.preset_profile.turing_jb_enhance, true);
    assert.equal(savedPreset.preset_profile.jb_enhance, false);
    assert.equal(dom.presetSel.value, '主力图灵');
    assert.equal(dom.presetDel.disabled, false);

    // 2. 同名另存「主力图灵」：必须弹出覆盖确认弹窗，取消不覆写，确认才覆写
    dom.apiUrl.value = 'https://b.test/v1';
    dom.apiUrl.fire('input');
    await new Promise((r) => setTimeout(r, 5));
    dom.presetSaveAs.fire('click');
    await new Promise((r) => setTimeout(r, 0));
    dialogEl = topModal();
    dialogEl.querySelector('.fx-dialog-input').value = '主力图灵';
    dialogEl.fire('click', { target: dialogEl.querySelector('[data-action="confirm"]') });
    await new Promise((r) => setTimeout(r, 10));

    const overwriteModal = topModal();
    assert.ok(overwriteModal && overwriteModal.innerHTML.includes('覆盖已有方案？'), 'duplicate name must prompt overwrite confirm');
    overwriteModal.fire('click', { target: overwriteModal.querySelector('[data-action="cancel"]') });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(env.global.fx_global_config.fx_custom_api_presets['主力图灵'].apiurl, 'https://a.test/v1');

    // 再次同名另存并点击确认覆盖：应更新 apiurl
    dom.presetSaveAs.fire('click');
    await new Promise((r) => setTimeout(r, 0));
    dialogEl = topModal();
    dialogEl.querySelector('.fx-dialog-input').value = '主力图灵';
    dialogEl.fire('click', { target: dialogEl.querySelector('[data-action="confirm"]') });
    await new Promise((r) => setTimeout(r, 10));
    const overwriteConfirm = topModal();
    assert.ok(overwriteConfirm && overwriteConfirm.innerHTML.includes('覆盖已有方案？'));
    overwriteConfirm.fire('click', { target: overwriteConfirm.querySelector('[data-action="confirm"]') });
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(env.global.fx_global_config.fx_custom_api_presets['主力图灵'].apiurl, 'https://b.test/v1');

    // 3. 切换到含 use_builtin_preset: false 的方案：直落生效且不弹任何二次确认弹窗
    const modalsBeforeSwitch = modalCount();
    dom.presetSel.value = '关闭内置方案';
    dom.presetSel.fire('change');
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(modalCount(), modalsBeforeSwitch, 'switching to preset with use_builtin_preset:false must NOT open second confirm dialog');
    assert.equal(env.global.fx_global_config.use_builtin_preset, false);
    assert.equal(env.global.fx_global_config.turing_channel, 'normal');
    assert.equal(env.global.fx_global_config.turing_jb_enhance, false);
    assert.equal(dom.builtinChk.checked, false);
    assert.equal(dom.presetDel.disabled, false);
  } finally {
    uiStore.dispose();
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.getVariables = prevGetVars;
    globalThis.insertOrAssignVariables = prevSetVars;
    globalThis.updateVariablesWith = prevUpdVars;
    globalThis.toastr = prevToastr;
  }
});
