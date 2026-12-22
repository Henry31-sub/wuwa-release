import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.html')) {
      return { format: 'module', shortCircuit: true, source: `export default ${JSON.stringify(fs.readFileSync(fileURLToPath(url), 'utf8'))};` };
    }
    return nextLoad(url, context);
  },
});

import { FEIXUN_DB } from '../packages/terminal/data/feixun-db.js';
import { FORUM_CHANNELS, FORUM_CHANNEL_MAP } from '../packages/terminal/data/forum-config.js';
import {
  sampleDynamicForumKeywords,
  updateWorldbookCharRegionCache,
  getCachedWorldbookCharRegion,
  invalidateForumKeywordCache,
} from '../packages/terminal/core/forum-world-keywords.js';
import { getForumUnlockStatus } from '../packages/terminal/core/forum-planner.js';
import { healForumStore } from '../packages/terminal/core/forum-helpers.js';
import { applyAiForumFeed } from '../packages/terminal/core/forum-mutations.js';
import { parseForumAiResponse } from '../packages/terminal/data/forum-parser.js';
import { sanitizeShieldText } from '../packages/terminal/core/prompt-shield-sanitize.js';
import { buildForumFeedHtml, buildForumDetailHtml } from '../packages/terminal/ui/forum-render.js';
import { DisposableStore } from '../shared/utils/dom.js';
import { detectAutoForumIp } from '../packages/terminal/ui/forum-persona-ui.js';
import { WUWA_EVENTS } from '../shared/contracts/events.js';
import { loadBoundWorldbookEntries, invalidateWorldbookCache } from '../packages/terminal/core/services/worldbook-ejs.js';

const { prewarmForumWorldbookCharRegions, bindForumWorldbookSync } = await import('../packages/terminal/ui/forum-tab-helpers.js');

const __dir = path.dirname(fileURLToPath(import.meta.url));
const mkEntry = (uid, name, keys, opts = {}) => ({
  uid,
  name,
  enabled: opts.enabled !== false,
  content: opts.content || `${name} 的设定内容`,
  strategy: {
    type: opts.type || 'selective',
    keys: keys || [],
    ...(opts.secondaryKeys
      ? { keys_secondary: { logic: opts.secLogic || 'and_any', keys: opts.secondaryKeys } }
      : {}),
  },
});

test('1. 动态世界书关键词提取：Emoji归区、正则清洗、毒饵/剧透(含洛施密特)/@署名过滤、分层抽样与热更失效', () => {
  invalidateForumKeywordCache();
  const entries = [
    mkEntry(1, '📍🗽普罗维亚', ['普罗维亚', '/旧伊甸(?!废墟)/i', '/^regex.*only$/i', '普罗维亚时报'], {
      secondaryKeys: ['新联邦新闻'],
    }),
    mkEntry(2, '🍔🗽布法罗山脉特色饮食', ['铁板热狗', '盐泉特调', '烟熏烤肋排', '汽车影院']),
    mkEntry(3, '👥🗽柯林奇联合广播公司', ['柯林奇联合广播公司', '媒体飞瀑', '27号台']),
    mkEntry(4, '📍🗽水牛岩超大词条', [
      '水牛岩词1', '水牛岩词2', '水牛岩词3', '水牛岩词4', '水牛岩词5',
      '水牛岩词6', '水牛岩词7', '水牛岩词8', '水牛岩词9', '水牛岩词10',
    ]),
    mkEntry(5, '📍🗽毒饵条目', ['毒饵词'], { content: '834.194 毒饵防误触' }),
    mkEntry(6, '✍️v4.0 P1：锈骨的挽歌', ['锈骨挽歌']),
    mkEntry(7, '🎬️v4.0 🗽新联邦梗概', ['新联邦梗概词']),
    mkEntry(8, '♀️🗽安娜[Pro]', ['安娜']),
    mkEntry(9, '📍🗽待开放地点[pre]', ['待开放地点词']),
    mkEntry(10, '📚🗽鸣式「洛施密特的丧钟」', ['洛施密特', '心之集域', '灵魂列车', '冒牌鸣式', '坩埚']),
    mkEntry(11, '📍🗽已禁用地点', ['禁用地点词'], { enabled: false }),
    mkEntry(12, '📍🐉今州城', ['今州城', '攀花饭馆']),
    mkEntry(13, '👤🏫扎希拉 @水鸭', ['扎希拉']),
  ];

  const sampled = sampleDynamicForumKeywords(entries, ['newfed'], '', 6);
  assert.ok(sampled.keywords.length >= 4 && sampled.keywords.length <= 6);
  assert.ok(sampled.dynamicCount >= 4);

  const joined = sampled.keywords.join(' ');
  assert.doesNotMatch(joined, /regex|毒饵词|锈骨挽歌|新联邦梗概词|安娜|待开放地点词|洛施密特|心之集域|灵魂列车|冒牌鸣式|坩埚|禁用地点词|攀花饭馆/);

  let sawMultipleEntries = false;
  let sawCompanion = false;
  let sawLookaheadUnwrapped = false;
  for (let i = 0; i < 20; i += 1) {
    const r = sampleDynamicForumKeywords(entries, ['newfed'], '', 5);
    if (r.keywords.filter((w) => !w.startsWith('水牛岩词')).length >= 2) sawMultipleEntries = true;
    if (r.companionScanTokens.includes('新联邦新闻')) sawCompanion = true;
    if (r.keywords.includes('旧伊甸')) sawLookaheadUnwrapped = true;
  }
  assert.equal(sawMultipleEntries, true);
  assert.equal(sawCompanion, true);
  assert.equal(sawLookaheadUnwrapped, true);

  // @水鸭 去署名角色地区缓存提取
  updateWorldbookCharRegionCache(entries);
  assert.equal(getCachedWorldbookCharRegion('扎希拉'), '拉海洛');
  assert.equal(getCachedWorldbookCharRegion('扎希拉 @水鸭'), '');

  // 中间条目切换 enabled 必须立即使签名失效并纳入新词
  const toggled = entries.map((e) => (e.uid === 11 ? { ...e, enabled: true } : e));
  let sawNewlyEnabled = false;
  for (let i = 0; i < 30; i += 1) {
    if (sampleDynamicForumKeywords(toggled, ['newfed'], '', 6).keywords.includes('禁用地点词')) {
      sawNewlyEnabled = true;
      break;
    }
  }
  assert.equal(sawNewlyEnabled, true, 'toggling middle entry enabled must invalidate keyword index cache');

  // 黑海岸与空世界书静态兜底
  const bsFallback = sampleDynamicForumKeywords(entries, ['blackshores'], '', 4);
  assert.ok(bsFallback.keywords.length >= 3 && bsFallback.fallbackCount >= 3);
  const emptyFallback = sampleDynamicForumKeywords([], ['newfed'], '', 4);
  assert.ok(emptyFallback.keywords.length >= 3 && emptyFallback.dynamicCount === 0);
});

test('2. 新联邦频道「柯林奇奇闻」5 人解锁门槛、动态 🗽 角色计入与 WORLDBOOK_SYNCED 持久失效', async () => {
  invalidateForumKeywordCache();
  assert.equal(FORUM_CHANNELS.length, 5);
  assert.equal(FORUM_CHANNEL_MAP.newfed?.name, '柯林奇奇闻');
  assert.equal(FORUM_CHANNEL_MAP.newfed?.minFriends, 5);
  assert.equal(FORUM_CHANNEL_MAP.newfed?.orbClass, 'is-newfed');

  const prevTh = globalThis.TavernHelper;
  const prevWin = globalThis.window;
  const prevMvu = globalThis.Mvu;

  let loadCalls = 0;
  const mockListeners = new Map();
  const mockWin = {
    addEventListener(type, fn) {
      if (!mockListeners.has(type)) mockListeners.set(type, new Set());
      mockListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { mockListeners.get(type)?.delete(fn); },
    dispatchEvent(ev) {
      for (const fn of [...(mockListeners.get(ev.type) || [])]) fn(ev);
      return true;
    },
  };

  const makeMockEnv = (roleNames, place = '新联邦 · 布法罗山脉 · 水牛酒吧') => {
    const roles = {};
    for (const name of roleNames) roles[name] = { 联系方式: true, 好感度: 50, 归属: '相遇' };
    const mvu = { stat_data: { 角色: roles, 世界: { 当前章节: 'v4.0 Part 1', 地点: place, 当前地点: place } } };
    globalThis.Mvu = { getMvuData: () => mvu };
    globalThis.TavernHelper = {
      getVariables: () => ({ stat_data: mvu.stat_data, fx_custom_chars: { 布法罗新佣兵: { name: '布法罗新佣兵' } } }),
      getChatMessages: () => [{ message_id: 1 }],
      getCharLorebooks: () => ({ primary: 'MockBook', additional: [] }),
      getLorebookEntries: async () => {
        loadCalls += 1;
        return [mkEntry(50, '👤🗽布法罗新佣兵', ['布法罗新佣兵'])];
      },
    };
    mockWin.Mvu = globalThis.Mvu;
    mockWin.TavernHelper = globalThis.TavernHelper;
    globalThis.window = mockWin;
  };

  try {
    // 1.0 今州仅有维里奈/莫特斐/卡卡罗（3 人）：3/5 未解锁
    makeMockEnv(['维里奈', '莫特斐', '卡卡罗']);
    const st3 = getForumUnlockStatus();
    assert.equal(st3.newfed.minRequired, 5);
    assert.equal(st3.newfed.count, 3);
    assert.equal(st3.newfed.unlocked, false);
    assert.equal(st3.huanglong.minRequired, 3);

    // 4 人未解锁；加入世界书动态 🗽 角色后达 5/5 解锁
    updateWorldbookCharRegionCache([mkEntry(50, '👤🗽布法罗新佣兵', ['布法罗新佣兵'])]);
    assert.equal(getCachedWorldbookCharRegion('布法罗新佣兵'), '新联邦');

    makeMockEnv(['维里奈', '莫特斐', '卡卡罗', '安娜']);
    assert.equal(getForumUnlockStatus().newfed.unlocked, false);

    FEIXUN_DB.characters['布法罗新佣兵'] = { name: '布法罗新佣兵', gender: '男', isCustom: true };
    makeMockEnv(['维里奈', '莫特斐', '卡卡罗', '安娜', '布法罗新佣兵']);
    const st5 = getForumUnlockStatus();
    assert.equal(st5.newfed.count, 5);
    assert.equal(st5.newfed.unlocked, true);

    // 新联邦多地名自动 IP 识别顺序回归（含具体子地标先于大区命中）
    assert.equal(detectAutoForumIp().ip, '水牛岩');
    makeMockEnv(['安娜'], '新联邦 · 布法罗山脉 · 铁鲸落废墟');
    assert.equal(detectAutoForumIp().ip, '荒弃平原');
    makeMockEnv(['安娜'], '新联邦 · 普罗维亚 · 柯林奇大厦');
    assert.equal(detectAutoForumIp().ip, '普罗维亚');

    // WORLDBOOK_SYNCED 多次触发必须持久失效而非一次性解绑
    invalidateWorldbookCache();
    loadCalls = 0;
    await loadBoundWorldbookEntries();
    assert.equal(loadCalls, 1);
    mockWin.dispatchEvent({ type: WUWA_EVENTS.WORLDBOOK_SYNCED });
    await loadBoundWorldbookEntries();
    assert.equal(loadCalls, 2);
    mockWin.dispatchEvent({ type: WUWA_EVENTS.WORLDBOOK_SYNCED });
    await loadBoundWorldbookEntries();
    assert.equal(loadCalls, 3, 'WORLDBOOK_SYNCED listener must remain active across multiple syncs');

    // 真实调用 prewarmForumWorldbookCharRegions({ bookNames, entries }) 与 bindForumWorldbookSync
    invalidateForumKeywordCache();
    assert.equal(getCachedWorldbookCharRegion('布法罗新佣兵'), '');
    let prewarmHits = 0;
    await prewarmForumWorldbookCharRegions(() => { prewarmHits += 1; });
    assert.equal(getCachedWorldbookCharRegion('布法罗新佣兵'), '新联邦');
    assert.equal(prewarmHits, 1);

    const syncStore = new DisposableStore();
    bindForumWorldbookSync(syncStore, () => { prewarmHits += 1; });
    mockWin.dispatchEvent({ type: WUWA_EVENTS.WORLDBOOK_SYNCED });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(getCachedWorldbookCharRegion('布法罗新佣兵'), '新联邦');
    assert.ok(prewarmHits >= 2, 'WORLDBOOK_SYNCED should trigger prewarm and onChanged callback');
    syncStore.dispose();
  } finally {
    delete FEIXUN_DB.characters['布法罗新佣兵'];
    invalidateWorldbookCache();
    invalidateForumKeywordCache();
    globalThis.TavernHelper = prevTh;
    globalThis.window = prevWin;
    globalThis.Mvu = prevMvu;
  }
});

test('3. 官号三层防线、inline SVG 渲染（无乱入问号）、锁态动态提示与防混淆白名单', async () => {
  const aiJson = JSON.stringify({
    posts: [
      {
        forum: 'newfed',
        accountType: 'official',
        officialBadge: '官方媒体',
        author: '柯林奇联合广播',
        roleKey: '安娜',
        ip: '普罗维亚',
        title: '【柯林奇快讯】水牛岩频段波动系调试误会，共筑永明新秩序',
        text: '相关部门已完成复核，以想象筑梦，为真实赋形。',
        likes: 88,
        replies: [{ author: '水牛岩淘金客', ip: '水牛岩', text: '又开始粉饰太平了。', likes: 21, subs: [] }],
      },
      {
        forum: 'huanglong',
        accountType: 'official',
        officialBadge: '伪官号',
        author: '今州小报',
        roleKey: '',
        ip: '今州',
        title: '非新联邦频道官号应被降级为普通帖',
        text: '测试非 newfed 官号剥离。',
        likes: 12,
        replies: [],
      },
    ],
  });

  const parsed = parseForumAiResponse(
    aiJson,
    { mode: 'feed', targetForumIds: ['newfed', 'huanglong'], persona: { nickname: '测试玩家' } },
    { validRefChars: ['安娜'] },
  );
  assert.equal(parsed.posts.length, 2);
  const [pNewfed, pHl] = parsed.posts;
  assert.equal(pNewfed.accountType, 'official');
  assert.equal(pNewfed.officialBadge, '官方媒体');
  assert.equal(pNewfed.roleKey, '');
  assert.equal(pHl.accountType, '');
  assert.equal(pHl.officialBadge, '');

  // healForumStore 与 applyAiForumFeed 对非 newfed 官号同样清零
  const { store: healed } = healForumStore({
    posts: [
      { id: 'h1', forum: 'rinascita', accountType: 'official', officialBadge: '假官号', author: '路人', title: 't', text: 'x', ip: '拉古那', time: 't', replies: [] },
      { id: 'h2', forum: 'newfed', accountType: 'official', officialBadge: '', author: '柯林奇联合广播', authorRoleKey: '安娜', title: 't2', text: 'x2', ip: '普罗维亚', time: 't', replies: [] },
    ],
  });
  assert.equal(healed.posts[0].accountType, '');
  assert.equal(healed.posts[0].officialBadge, '');
  assert.equal(healed.posts[1].accountType, 'official');
  assert.equal(healed.posts[1].officialBadge, '官方媒体');
  assert.equal(healed.posts[1].authorRoleKey, '');

  const chatVars = { fx_forum: { posts: [], hotWords: {}, unreadByForum: {} } };
  const prevTh = globalThis.TavernHelper;
  globalThis.TavernHelper = {
    getVariables: () => chatVars,
    insertOrAssignVariables: async (v) => Object.assign(chatVars, v),
  };
  try {
    await applyAiForumFeed({ targetForumIds: ['lahai'], worldCtx: { time: '新历159年 6月15日 周一 21:00', floorId: 1 } }, {
      posts: [{
        forum: 'lahai',
        accountType: 'official',
        officialBadge: '伪官号',
        author: '星炬快报',
        ip: '星炬学院',
        title: '入库层防线测试',
        text: '正文内容',
        likes: 5,
        replies: [],
      }],
    });
    const stored = chatVars.fx_forum.posts.find((x) => x.title === '入库层防线测试');
    assert.ok(stored);
    assert.equal(stored.accountType, '');
    assert.equal(stored.officialBadge, '');

    const renderPost = {
      id: 'p_off_1',
      forum: 'newfed',
      accountType: 'official',
      officialBadge: '官方媒体',
      author: '柯林奇联合广播',
      authorRoleKey: '安娜',
      ip: '普罗维亚',
      title: pNewfed.title,
      text: pNewfed.text,
      time: '新历159年 6月15日 周一 21:12',
      likes: 88,
      replies: [],
    };
    const feedHtml = buildForumFeedHtml([renderPost], 'newfed', {
      unlockedCount: 1,
      store: { revealedMasks: {}, guessCooldowns: {} },
      unlockedContactSet: new Set(['安娜']),
    });
    assert.match(feedHtml, /class="fx-frm-card is-official"/);
    assert.match(feedHtml, /class="fx-frm-anon-av is-official"[^>]*><svg /);
    assert.doesNotMatch(feedHtml, /fa-tower-broadcast/);
    assert.match(feedHtml, /<span class="fx-frm-official-tag">官方媒体<\/span>/);
    assert.doesNotMatch(feedHtml, /fx-frm-guess-q/);

    const detailHtml = buildForumDetailHtml(renderPost, false, '');
    assert.match(detailHtml, /class="fx-frm-detail-op is-official"/);
    assert.match(detailHtml, /class="fx-frm-anon-av is-official"[^>]*><svg /);
    assert.match(detailHtml, /<span class="fx-frm-official-tag">官方媒体<\/span>/);
    assert.doesNotMatch(detailHtml, /fx-frm-guess-q/);
  } finally {
    globalThis.TavernHelper = prevTh;
  }

  // forum-detail-ui.js 锁态提示不再硬编码「至少 3 位」
  const detailUiSrc = fs.readFileSync(path.resolve(__dir, '../packages/terminal/ui/forum-detail-ui.js'), 'utf8');
  assert.doesNotMatch(detailUiSrc, /至少\s*3\s*位/);
  assert.match(detailUiSrc, /getForumUnlockStatus/);

  // 防混淆护盾白名单保护
  const protoText = 'JSON字段: forum="newfed", accountType="official", officialBadge="官方媒体"';
  const shielded = sanitizeShieldText(protoText, { keyword_replace: true, random_perturb: false });
  assert.ok(shielded.includes('newfed'));
  assert.ok(shielded.includes('accountType'));
  assert.ok(shielded.includes('official'));
  assert.ok(shielded.includes('officialBadge'));
});
