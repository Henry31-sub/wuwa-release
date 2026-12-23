import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { ALLOWED_GLOBAL_KEYS } from '../shared/contracts/registry.js';
import { WUWA_EVENTS, dispatchHostEvent } from '../shared/contracts/events.js';
import {
  isRegExpLike, compileStrategyKey, matchStrategyKey,
  keyContainsLiteral, isXinPairEntry, matchXinRoleName, matchXinInNextEventText,
} from '../packages/worldbook-ctrl/core/key-matcher.js';
import { scanAndPairEntries, checkStoryActivation, isAutoBlueKeywordHit } from '../packages/worldbook-ctrl/core/entry-scanner.js';
import { logicScanContext } from '../packages/worldbook-ctrl/core/pro-queue-engine.js';
import { matchFemalePresence, logicScanFloorZero, logicScanInput } from '../packages/worldbook-ctrl/core/pro-scan-overrides.js';
import { getLatestMvuVars } from '../packages/worldbook-ctrl/core/host-env.js';
import { SWITCHER_STATE, runtimeState, resetRuntimeTransientState, registerUiHooks } from '../packages/worldbook-ctrl/core/state.js';
import { unpublishWuwaWbCtrl } from '../packages/worldbook-ctrl/core/jump-summary-bridge.js';
import { bootWorldbookCtrl } from '../packages/worldbook-ctrl/index.js';

const MOCK_GLOBAL_KEYS = [
  'document', 'CustomEvent', 'Mvu', 'SillyTavern', 'TavernHelper', 'tavern_events', 'eventOn',
  'waitGlobalInitialized', 'getLastMessageId', 'getVariables', 'updateVariablesWith',
  'getCharWorldbookNames', 'getWorldbook', 'updateWorldbookWith', 'getChatMessages',
  'addEventListener', 'removeEventListener', 'dispatchEvent', 'SWITCHER_CONFIG', ALLOWED_GLOBAL_KEYS.WUWA_WB_CTRL,
];
let savedGlobals = {};
let savedAutoMode = true;
let savedSimpTrad = 'simp';

function createMockBus() {
  const map = new Map();
  return {
    addEventListener(type, fn) { if (!map.has(type)) map.set(type, new Set()); map.get(type).add(fn); },
    removeEventListener(type, fn) { map.get(type)?.delete(fn); },
    dispatchEvent(ev) { for (const fn of [...(map.get(ev?.type) || [])]) fn(ev); return true; },
    listenerCount(type) { return map.get(type)?.size || 0; },
  };
}

function makeCharEntries({ xinKeys = ["'心'"] } = {}) {
  const crossLilyRe = vm.runInNewContext('/莉莉(?!兰德|贝)/g');
  const pair = (uid, label, keys, proOn = false) => [
    { uid, name: `${label} [Pro]`, enabled: proOn, strategy: { type: 'selective', keys } },
    { uid: uid + 1, name: `${label} [Lite]`, enabled: !proOn, strategy: { type: 'selective', keys } },
  ];
  return [
    ...pair(10, '♀️莉莉', [crossLilyRe]),
    ...pair(20, '♀️安娜', ['安娜', /\bAnna\b/i, /卡文迪什(?!公馆)/]),
    ...pair(30, '♀️🦊「心」', xinKeys),
    ...pair(40, '♀️☯️鉴心', ['鉴心']),
    ...pair(50, '♀️溯心', ['溯心']),
    ...pair(60, '♀️🪶秧秧', ['秧秧']),
    ...pair(70, '♀️🔥长离', ['长离']),
  ];
}

const cloneEntries = (list) => list.map((e) => ({
  ...e, strategy: { ...(e.strategy || { type: 'selective', keys: [] }), keys: [...(e.strategy?.keys || [])] },
}));

function setupWorldbookMock(initialEntries, {
  depth = 4, globalVars = {}, chatVars = {}, msgVarsByFloor = {}, chatMessages = null, textareaValue = '',
} = {}) {
  let entries = cloneEntries(initialEntries);
  const gVars = { ...globalVars };
  const cVars = { ...chatVars };
  let textarea = textareaValue;
  let globalWriteCount = 0;
  let wbWriteCount = 0;
  const bus = createMockBus();
  const docBus = createMockBus();

  globalThis.CustomEvent = class MockCustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } };
  globalThis.addEventListener = bus.addEventListener;
  globalThis.removeEventListener = bus.removeEventListener;
  globalThis.dispatchEvent = bus.dispatchEvent;
  globalThis.document = {
    hidden: false, getElementById: () => null,
    querySelector: (sel) => (sel === '#send_textarea' ? { value: textarea } : null),
    addEventListener: docBus.addEventListener, removeEventListener: docBus.removeEventListener,
  };
  globalThis.getLastMessageId = () => depth;
  globalThis.getChatMessages = () => chatMessages || [{ message_id: depth, data: msgVarsByFloor[-1] || {} }];
  globalThis.getCharWorldbookNames = () => ({ primary: 'WuWa WB', additional: [] });
  globalThis.getWorldbook = async () => cloneEntries(entries);
  globalThis.updateWorldbookWith = async (_book, updater) => { wbWriteCount += 1; entries = updater(cloneEntries(entries)); return entries; };
  globalThis.getVariables = async (opts) => {
    if (opts?.type === 'chat') return { ...cVars };
    if (opts?.type === 'message') return msgVarsByFloor[opts.message_id ?? -1] ? structuredClone(msgVarsByFloor[opts.message_id ?? -1]) : {};
    return { ...gVars };
  };
  globalThis.updateVariablesWith = async (updater, opts) => {
    const target = opts?.type === 'chat' ? cVars : gVars;
    if (opts?.type !== 'chat') globalWriteCount += 1;
    const next = updater({ ...target });
    for (const k of Object.keys(target)) delete target[k];
    Object.assign(target, next || {});
    return target;
  };

  const findPair = (key) => [
    entries.find((e) => e.name.includes(key) && e.name.includes('[Pro]')),
    entries.find((e) => e.name.includes(key) && e.name.includes('[Lite]')),
  ];
  return {
    bus, getGlobalVars: () => ({ ...gVars }), getGlobalWriteCount: () => globalWriteCount,
    getWbWriteCount: () => wbWriteCount, setTextarea: (v) => { textarea = v; },
    isPro: (key) => { const [p, l] = findPair(key); return Boolean(p?.enabled && !l?.enabled); },
    isLite: (key) => { const [p, l] = findPair(key); return Boolean(!p?.enabled && l?.enabled); },
  };
}

async function runContextScan(env, msgVars, extraGlobals = {}) {
  const data = await scanAndPairEntries();
  assert.equal(data.success, true);
  await logicScanContext(data, null, { msgVars, globals: { ...env.getGlobalVars(), ...extraGlobals } });
  return data;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const teardownWb = () => globalThis[ALLOWED_GLOBAL_KEYS.WUWA_V2_RUNTIME]?.['worldbook-ctrl']?.teardown?.();

const resetState = () => { resetRuntimeTransientState(); runtimeState.manualBlueUids = []; runtimeState.autoBlueUids = []; };

beforeEach(async () => {
  await teardownWb();
  savedGlobals = Object.fromEntries(MOCK_GLOBAL_KEYS.map((k) => [k, Object.hasOwn(globalThis, k) ? globalThis[k] : undefined]));
  savedAutoMode = SWITCHER_STATE.autoMode;
  savedSimpTrad = SWITCHER_STATE.simpTradMode;
  resetState();
  SWITCHER_STATE.autoMode = true;
  SWITCHER_STATE.simpTradMode = 'simp';
  registerUiHooks({ refreshFloatingWindowContent: async () => {}, refreshUIIfOpen: () => {}, loadDataAndRender: async () => {}, createFloatingWindow: () => {} });
});

afterEach(async () => {
  await teardownWb();
  unpublishWuwaWbCtrl();
  resetState();
  SWITCHER_STATE.autoMode = savedAutoMode;
  SWITCHER_STATE.simpTradMode = savedSimpTrad;
  for (const k of MOCK_GLOBAL_KEYS) {
    if (savedGlobals[k] === undefined) delete globalThis[k];
    else globalThis[k] = savedGlobals[k];
  }
});

// ==================== Suite 1: key-matcher.js & entry-scanner.js ====================
test('Suite 1: key-matcher 纯函数（跨 realm RegExp / 字符串正则 / keyContainsLiteral / 「心」边界矩阵）', () => {
  assert.ok(matchStrategyKey('Hello ANNA', 'anna') && !matchStrategyKey('秧秧在场', '长离'));
  const lilyRe = /莉莉(?!兰德|贝)/;
  const annaRe = /\bAnna\b/i;
  assert.ok(matchStrategyKey('莉莉', lilyRe) && !matchStrategyKey('莉莉兰德', lilyRe) && !matchStrategyKey('莉莉贝', lilyRe));
  assert.ok(matchStrategyKey('Anna', annaRe) && matchStrategyKey('anna', annaRe) && !matchStrategyKey('Hannah', annaRe));

  const crossRe = vm.runInNewContext('/莉莉(?!兰德|贝)/g');
  assert.ok(!(crossRe instanceof RegExp) && isRegExpLike(crossRe));
  const compiled = compileStrategyKey(crossRe);
  assert.ok(compiled instanceof RegExp && !compiled.flags.includes('g'));
  for (let i = 0; i < 4; i++) assert.ok(matchStrategyKey('前方遇见莉莉', crossRe) && !matchStrategyKey('前往莉莉兰德', crossRe));

  assert.ok(matchStrategyKey('莉莉', '/莉莉(?!兰德|贝)/') && !matchStrategyKey('莉莉兰德', '/莉莉(?!兰德|贝)/'));
  assert.ok(compileStrategyKey(' /莉莉(?!兰德|贝)/ ') instanceof RegExp);
  assert.ok(matchStrategyKey('莉莉', ' /莉莉(?!兰德|贝)/ ') && !matchStrategyKey('莉莉兰德', ' /莉莉(?!兰德|贝)/ '));
  assert.equal(compileStrategyKey({ [Symbol.toStringTag]: 'RegExp' }), null);
  assert.doesNotThrow(() => matchStrategyKey('测试/[unclosed/', '/[unclosed/'));
  assert.equal(matchStrategyKey('测试/[unclosed/', '/[unclosed/'), true);

  const crossRoverRe = vm.runInNewContext('/漂泊者|男漂/');
  assert.ok(keyContainsLiteral(/漂泊者|男漂/, '漂泊者') && keyContainsLiteral(crossRoverRe, '漂泊者'));
  assert.equal(keyContainsLiteral(lilyRe, ['漂泊者', '男漂']), false);

  const regEntry = { enabled: true, strategy: { type: 'selective', keys: [crossRe, annaRe] } };
  assert.ok(isAutoBlueKeywordHit(regEntry, '剧情中出现莉莉') && !isAutoBlueKeywordHit(regEntry, '剧情中出现莉莉兰德与Hannah'));
  assert.equal(checkStoryActivation(regEntry, '对话者: anna'), true);

  assert.ok(isXinPairEntry({ coreKey: '心', displayName: '♀️🦊「心」' }) && isXinPairEntry({ coreKey: 'x', displayName: '♀️「心」' }));
  for (const n of ['鉴心', '溯心', '琳奈']) assert.equal(isXinPairEntry({ coreKey: n, displayName: `♀️${n}` }), false);
  for (const ok of ['心', '「心」', '“心”', " '心' "]) assert.equal(matchXinRoleName(ok), true);
  assert.ok(!matchXinRoleName('心（心月狐）') && matchXinRoleName('心（心月狐）', { allowParenSuffix: true }));
  for (const bad of ['鉴心', '溯心', '安心', '核心']) assert.equal(matchXinRoleName(bad), false);
  for (const ok of ['心', '登场：心、长离', "'心'出现", '与「心」同游朝月会', '“心”出现', '同行：心。', '登场：心（心月狐）']) assert.equal(matchXinInNextEventText(ok), true);
  for (const bad of ['前往核心区域', '与鉴心切磋', '追踪溯心', '不用担心', '同心协力', '小心。', '放心！', '鉴心。', '核心。']) assert.equal(matchXinInNextEventText(bad), false);
});

// ==================== Suite 2: logicScanContext 端到端 ====================
test('Suite 2A: logicScanContext 在场切 Pro（秧秧 / 莉莉 / 安娜别名 / 「心」与鉴心溯心零误伤 + proKeys:[]）', async () => {
  const cases = [
    [{ 秧秧: { 是否在场: true } }, ['秧秧'], ['莉莉'], '等待AI观测下一个事件...'],
    [{ 莉莉: { 是否在场: true } }, ['莉莉'], ['秧秧'], ''],
    [{ 莉莉兰德: { 是否在场: true } }, [], ['莉莉'], ''],
    [{ 卡文迪什: { 是否在场: true } }, ['安娜'], ['莉莉'], ''],
    [{ Anna: { 是否在场: true } }, ['安娜'], ['莉莉'], ''],
    [{ 卡文迪什公馆: { 是否在场: true } }, [], ['安娜'], ''],
    [{ 心: { 是否在场: true } }, ['「心」'], ['鉴心', '溯心'], ''],
    [{ 鉴心: { 是否在场: true } }, ['鉴心'], ['「心」'], ''],
    [{ 溯心: { 是否在场: true } }, ['溯心'], ['「心」'], ''],
  ];
  for (const [roles, expectPro, expectLite, nextEv] of cases) {
    const env = setupWorldbookMock(makeCharEntries());
    await runContextScan(env, { stat_data: { 角色: roles, 剧情: { 主线进度: { 下一节点: nextEv } } } });
    for (const k of expectPro) assert.equal(env.isPro(k), true);
    for (const k of expectLite) assert.equal(env.isLite(k), true);
  }
  const xinPairEmpty = { coreKey: '心', displayName: '♀️🦊「心」', proStrategy: { type: 'selective', keys: [] } };
  for (const role of ['心', '「心」', '“心”']) assert.equal(matchFemalePresence(xinPairEmpty, { [role]: { 是否在场: true } }).isPresent, true);
  assert.equal(matchFemalePresence(xinPairEmpty, { 鉴心: { 是否在场: true }, 溯心: { 是否在场: true } }).isPresent, false);
});

test('Suite 2B: logicScanContext 下一节点预热（含 proKeys:[]）、Pro 上限保护与 stat_data/非字符串守卫', async () => {
  const cases = [
    ['接下来与长离会面', ['长离'], ['「心」']],
    ['前往见莉莉', ['莉莉'], ['安娜']],
    ['前往莉莉兰德', [], ['莉莉']],
    ['与安娜会面', ['安娜'], ['莉莉']],
    ['不要担心，前往核心区与鉴心会合', ['鉴心'], ['「心」']],
    ['同行：心、长离', ['「心」', '长离'], ['鉴心']],
  ];
  for (const [nextEvent, expectPro, expectLite] of cases) {
    const env = setupWorldbookMock(makeCharEntries());
    await runContextScan(env, { stat_data: { 角色: {}, 剧情: { 主线进度: { 下一节点: nextEvent } } } });
    for (const k of expectPro) assert.equal(env.isPro(k), true);
    for (const k of expectLite) assert.equal(env.isLite(k), true);
  }

  for (const [ev, expectPro] of [
    ['与「心」同游朝月会', true], ['“心”出现', true], ['同行：心。', true], ['登场：心（心月狐）', true],
    ['小心。', false], ['放心！', false], ['鉴心。', false], ['核心。', false], ['溯心', false],
  ]) {
    const env = setupWorldbookMock(makeCharEntries({ xinKeys: [] }));
    await runContextScan(env, { stat_data: { 角色: {}, 剧情: { 主线进度: { 下一节点: ev } } } });
    assert.equal(expectPro ? env.isPro('「心」') : env.isLite('「心」'), true);
  }

  const envCap = setupWorldbookMock(makeCharEntries(), { globalVars: { wuwa_max_pro_count: 3 } });
  await runContextScan(envCap, {
    stat_data: { 角色: { 秧秧: { 是否在场: true }, 莉莉: { 是否在场: true }, 安娜: { 是否在场: true } }, 剧情: { 主线进度: { 下一节点: '接下来与长离会面' } } },
  });
  assert.ok(envCap.isPro('秧秧') && envCap.isPro('莉莉') && envCap.isPro('安娜') && envCap.isLite('长离'));

  const envCorrupt = setupWorldbookMock(makeCharEntries());
  await assert.doesNotReject(() => runContextScan(envCorrupt, { stat_data: { 角色: { 秧秧: { 是否在场: true } }, 剧情: { 主线进度: { 下一节点: { bad: true } } } } }));
  assert.equal(envCorrupt.isPro('秧秧'), true);

  const entriesWithPro = makeCharEntries().map((e) => (e.uid === 70 ? { ...e, enabled: true } : e.uid === 71 ? { ...e, enabled: false } : e));
  for (const badMsgVars of [{}, { stat_data: [] }]) {
    const envMissing = setupWorldbookMock(entriesWithPro, {
      globalVars: { wuwa_manual_pro_chars: ['秧秧'], wuwa_temp_lite_chars: ['莉莉'], wuwa_next_event_seen: ['长离'] },
    });
    await runContextScan(envMissing, badMsgVars);
    assert.ok(envMissing.getWbWriteCount() === 0 && envMissing.getGlobalWriteCount() === 0);
    assert.deepEqual(envMissing.getGlobalVars().wuwa_manual_pro_chars, ['秧秧']);
    assert.deepEqual(envMissing.getGlobalVars().wuwa_temp_lite_chars, ['莉莉']);
    assert.equal(envMissing.getGlobalVars().wuwa_next_event_evicted_at, undefined);
  }
});

// ==================== Suite 3: logicScanFloorZero ====================
test('Suite 3: logicScanFloorZero 支持楼层 0 RegExp/「心」与 roundCtx.msgVars 兜底', async () => {
  const floorRoles = { 莉莉: { 是否在场: true }, 心: { 是否在场: true } };
  const env1 = setupWorldbookMock(makeCharEntries(), { depth: 0, chatMessages: [{ message_id: 0, data: { stat_data: { 角色: floorRoles } } }] });
  assert.equal(await logicScanFloorZero(await scanAndPairEntries(), null, { globals: {} }), true);
  assert.ok(env1.isPro('莉莉') && env1.isPro('「心」') && env1.isLite('鉴心'));

  const env2 = setupWorldbookMock(makeCharEntries(), { depth: 0, chatMessages: [{ message_id: 0, data: {} }] });
  assert.equal(await logicScanFloorZero(await scanAndPairEntries(), null, { globals: {}, msgVars: { stat_data: { 角色: floorRoles } } }), true);
  assert.ok(env2.isPro('莉莉') && env2.isPro('「心」'));
});

// ==================== Suite 4: logicScanInput ====================
test('Suite 4: logicScanInput 支持 RegExp/「心」无换行与 proKeys:[]、异常不卡死与清空解除覆盖', async () => {
  const env = setupWorldbookMock(makeCharEntries(), { textareaValue: '[系统指令：生成开场剧情]\n5. 互动角色：莉莉、心、Anna\n6. 场景：今州' });
  assert.equal(await logicScanInput(await scanAndPairEntries(), null, { globals: {} }), true);
  assert.ok(env.isPro('莉莉') && env.isPro('「心」') && env.isPro('安娜') && env.isLite('鉴心'));

  env.setTextarea('[系统指令：生成开场剧情]\n5. 互动角色：心（心月狐）、鉴心\n');
  assert.equal(await logicScanInput(await scanAndPairEntries(), null, { globals: {} }), true);
  assert.ok(env.isPro('「心」') && env.isPro('鉴心') && env.isLite('莉莉'));

  const envEmptyXin = setupWorldbookMock(makeCharEntries({ xinKeys: [] }), { textareaValue: '[系统指令：生成开场剧情]\n5. 互动角色：心' });
  for (const okLine of ['心', '「心」', '“心”', '心（心月狐）']) {
    envEmptyXin.setTextarea(`[系统指令：生成开场剧情]\n5. 互动角色：${okLine}`);
    assert.equal(await logicScanInput(await scanAndPairEntries(), null, { globals: {} }), true);
    assert.ok(envEmptyXin.isPro('「心」') && envEmptyXin.isLite('鉴心'));
  }
  envEmptyXin.setTextarea('[系统指令：生成开场剧情]\n5. 互动角色：鉴心、溯心');
  assert.equal(await logicScanInput(await scanAndPairEntries(), null, { globals: {} }), true);
  assert.ok(envEmptyXin.isPro('鉴心') && envEmptyXin.isPro('溯心') && envEmptyXin.isLite('「心」'));

  for (const emptyDirective of ['暂无', '']) {
    envEmptyXin.setTextarea(`[系统指令：生成开场剧情]\n5. 互动角色：${emptyDirective}\n`);
    assert.equal(await logicScanInput(await scanAndPairEntries(), null, { globals: {} }), true);
    assert.equal(runtimeState.inputOverrideActive, true);
    envEmptyXin.setTextarea('');
    assert.equal(await logicScanInput(await scanAndPairEntries(), null, { globals: {} }), false);
    assert.ok(!runtimeState.inputOverrideActive && runtimeState.lastInputMemory === '');
  }

  setupWorldbookMock(makeCharEntries(), { textareaValue: '[系统指令：生成开场剧情]\n5. 互动角色：莉莉' });
  const badRoundWb = { enables: { set() { throw new Error('apply fail'); } } };
  assert.equal(await logicScanInput(await scanAndPairEntries(), badRoundWb, { globals: {} }), false);
  assert.equal(runtimeState.inputOverrideActive, false);
});

// ==================== Suite 5: MVU 读取与实时事件订阅 ====================
test('Suite 5A: getLatestMvuVars 异步读取、数组拒绝与单楼层跳过 -2 守卫', async () => {
  setupWorldbookMock(makeCharEntries(), {
    depth: 4,
    msgVarsByFloor: { [-1]: { stat_data: { 角色: { 秧秧: { 是否在场: true } } } }, [-2]: { stat_data: { 角色: { 长离: { 是否在场: true } } } } },
  });
  globalThis.Mvu = { getMvuData: async ({ message_id }) => (message_id === -1 ? { stat_data: { 角色: { 莉莉: { 是否在场: true } } } } : {}) };
  assert.equal((await getLatestMvuVars(-1)).stat_data.角色.莉莉.是否在场, true);

  globalThis.Mvu = { getMvuData: async () => ({ stat_data: [] }) };
  assert.equal((await getLatestMvuVars(-1)).stat_data.角色.秧秧.是否在场, true);

  delete globalThis.Mvu;
  const askedFloors = [];
  globalThis.getVariables = async (opts) => {
    if (opts?.type !== 'message') return {};
    askedFloors.push(opts.message_id);
    return opts.message_id === -2 ? { stat_data: { 角色: { 长离: { 是否在场: true } } } } : { stat_data: [] };
  };
  assert.equal((await getLatestMvuVars(-1)).stat_data.角色.长离.是否在场, true);
  assert.deepEqual(askedFloors, [-1, -2]);

  askedFloors.length = 0;
  globalThis.getLastMessageId = () => 0;
  await getLatestMvuVars(-1);
  assert.deepEqual(askedFloors, [-1]);

  askedFloors.length = 0;
  delete globalThis.getLastMessageId;
  globalThis.SillyTavern = { getContext: () => ({ chat: [{}] }) };
  await getLatestMvuVars(-1);
  assert.deepEqual(askedFloors, [-1]);
});

test('Suite 5B: bootWorldbookCtrl 事件订阅、延迟绑定/迟到防泄漏、eventSource 回退与重复挂载幂等', async () => {
  let currentMvuRole = '秧秧';
  const envBoot = setupWorldbookMock(makeCharEntries());
  const eventOnMap = new Map();
  globalThis.tavern_events = { MESSAGE_RECEIVED: 'MESSAGE_RECEIVED' };
  globalThis.eventOn = (name, fn) => {
    if (!eventOnMap.has(name)) eventOnMap.set(name, new Set());
    eventOnMap.get(name).add(fn);
    return { stop: () => eventOnMap.get(name)?.delete(fn) };
  };
  let resolveWaitMvu;
  globalThis.waitGlobalInitialized = () => new Promise((r) => { resolveWaitMvu = r; });

  await bootWorldbookCtrl();
  await bootWorldbookCtrl();
  assert.equal(envBoot.bus.listenerCount(WUWA_EVENTS.MVU_UPDATED), 1);
  await sleep(320);

  globalThis.getVariables = async (opts) => (opts?.type === 'message' ? { stat_data: { 角色: { [currentMvuRole]: { 是否在场: true } } } } : {});
  dispatchHostEvent(WUWA_EVENTS.MVU_UPDATED, {}, { allTargets: true });
  await sleep(320);
  assert.equal(envBoot.isPro('秧秧'), true);

  currentMvuRole = '莉莉';
  globalThis.Mvu = { events: { VARIABLE_UPDATE_ENDED: 'mvu:var-ended' }, getMvuData: () => ({ stat_data: { 角色: { [currentMvuRole]: { 是否在场: true } } } }) };
  resolveWaitMvu();
  await sleep(320);
  assert.ok(eventOnMap.get('mvu:var-ended')?.size === 1 && envBoot.isPro('莉莉'));

  const writesBeforeTeardown = envBoot.getWbWriteCount();
  currentMvuRole = '长离';
  dispatchHostEvent(WUWA_EVENTS.MVU_UPDATED, {}, { allTargets: true });
  await teardownWb();
  await sleep(320);
  assert.ok(envBoot.getWbWriteCount() === writesBeforeTeardown && envBoot.isLite('长离'));
  assert.ok((eventOnMap.get('mvu:var-ended')?.size || 0) === 0 && envBoot.bus.listenerCount(WUWA_EVENTS.MVU_UPDATED) === 0);

  delete globalThis.Mvu;
  let lateResolve;
  globalThis.waitGlobalInitialized = () => new Promise((r) => { lateResolve = r; });
  await bootWorldbookCtrl();
  await teardownWb();
  globalThis.Mvu = { events: { VARIABLE_UPDATE_ENDED: 'mvu:late' } };
  lateResolve();
  await sleep(20);
  assert.equal(eventOnMap.get('mvu:late')?.size || 0, 0);

  const srcBus = createMockBus();
  globalThis.SillyTavern = { getContext: () => ({ eventSource: { on: srcBus.addEventListener, removeListener: srcBus.removeEventListener } }) };
  globalThis.Mvu = { events: { VARIABLE_UPDATE_ENDED: 'mvu:fallback' } };
  globalThis.eventOn = (name) => { if (name === 'mvu:fallback') throw new Error('eventOn unavailable'); return { stop() {} }; };
  await bootWorldbookCtrl();
  assert.equal(srcBus.listenerCount('mvu:fallback'), 1);
  await teardownWb();
  assert.equal(srcBus.listenerCount('mvu:fallback'), 0);
});
