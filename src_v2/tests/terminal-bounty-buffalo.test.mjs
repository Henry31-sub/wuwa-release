import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TERMINAL_DIR = path.resolve(__dirname, '../packages/terminal');

const mockEnv = {
  worldPlace: '新联邦-布法罗山脉-水牛岩',
};

globalThis.SillyTavern = { getContext: () => ({ name1: '漂泊者' }) };
globalThis.getVariables = () => ({
  stat_data: {
    世界: { 当前地点: mockEnv.worldPlace, 当前时间: '新历624年 5月1日 周四 10:00' },
    玩家: { 贝币: 50000, 是否是漂泊者: true },
    角色: {},
    剧情: { 剧情权重: 500, 是否为后日谈: true },
  },
});
globalThis.Mvu = {
  events: { VARIABLE_UPDATE_ENDED: 'mvu_var_update_ended' },
  getMvuData: () => globalThis.getVariables(),
};

const { BOUNTY_REGION_OPTIONS, BOUNTY_REGION_MAP } = await import('../packages/terminal/data/bounty-prompts.js');
const {
  detectRegionOptFromPlace,
  resolveBountyRegionContext,
  sampleBountyKeywordsWithScan,
  sampleBountyReferenceKeywords,
} = await import('../packages/terminal/core/bounty-planner.js');
const {
  appendBountyScanTokens,
  buildBountyUserPrompt,
  normalizeGeneratedBounties,
} = await import('../packages/terminal/core/bounty-helpers.js');

test('bounty-buffalo: 地区配置、天幕模板与 bounty-tab-ui 行数护栏完整生效', () => {
  const ids = BOUNTY_REGION_OPTIONS.map((o) => o.id);
  const bsIdx = ids.indexOf('blackshores');
  const bfIdx = ids.indexOf('buffalo');
  const otherIdx = ids.indexOf('other');
  assert.ok(bfIdx > bsIdx && bfIdx < otherIdx, 'buffalo 应位于 blackshores 与 other 之间');

  const bf = BOUNTY_REGION_MAP.buffalo;
  assert.equal(bf.label, '新联邦 · 布法罗山脉');
  assert.equal(bf.atmoKey, 'newfed');
  assert.equal(bf.regionName, '新联邦');
  assert.equal(bf.exactPrefix, '新联邦-布法罗山脉');
  assert.equal(bf.dynamicForumId, 'newfed');
  assert.equal(bf.includeGlobalNewfed, true);
  assert.match(bf.scopeHint, /布法罗山脉/);
  assert.match(bf.scopeHint, /普罗维亚/);
  assert.ok(bf.keywords.length >= 20 && bf.keywords.length <= 28);
  assert.ok(!BOUNTY_REGION_MAP.other.keywords.includes('新联邦'), 'other.keywords 不应残留新联邦');

  const html = fs.readFileSync(path.join(TERMINAL_DIR, 'ui/templates/bounty-view.html'), 'utf8');
  assert.match(html, /class="fx-frm-atmo-layer fx-frm-atmo-newfed"\s+data-bty-atmo="newfed"/);

  const tabUiSrc = fs.readFileSync(path.join(TERMINAL_DIR, 'ui/bounty-tab-ui.js'), 'utf8');
  const lineCount = tabUiSrc.split(/\r?\n/).length;
  assert.ok(lineCount <= 400, `bounty-tab-ui.js 超出 400 行护栏（当前 ${lineCount} 行）`);
  assert.match(tabUiSrc, /'blackshores',\s*'newfed'/);
});

test('bounty-buffalo: detectRegionOptFromPlace 精确区分布法罗各地标与普罗维亚/阿尔戈港/穹顶城', () => {
  const buffaloPlaces = [
    '新联邦-布法罗山脉',
    '新联邦-水牛岩',
    '水牛酒吧',
    '极饿餐厅',
    '旧伊甸',
    '沉落海',
    '浮士德拍卖行',
    '卡文迪什公馆',
    '无法地带',
    '翎鹰聚落',
    '普罗米厄峰',
    '荒弃平原',
    '铁鲸落',
    '康耐特大桥',
    '大盐瑚泉',
    '沙中海渊',
    '穹泉山底',
    '潮汐之心',
  ];
  for (const place of buffaloPlaces) {
    assert.equal(detectRegionOptFromPlace(place), 'buffalo', `${place} 应识别为 buffalo`);
  }

  const nonBuffaloNewfedPlaces = [
    '普罗维亚',
    '新联邦-普罗维亚',
    '阿尔戈港',
    '新联邦 · 阿尔戈港',
    '穹顶城',
    '新联邦',
  ];
  for (const place of nonBuffaloNewfedPlaces) {
    assert.equal(detectRegionOptFromPlace(place), 'other', `${place} 不应串进 buffalo，应落入 other`);
  }

  mockEnv.worldPlace = '布法罗山脉 · 大盐瑚泉';
  const curCtx = resolveBountyRegionContext('current');
  assert.equal(curCtx.optionId, 'buffalo');
  assert.equal(curCtx.regionId, 'newfed');
  assert.equal(curCtx.dynamicForumId, 'newfed');
  assert.match(curCtx.scopeHint, /布法罗山脉/);
});

test('bounty-buffalo: 动态世界书抽样严格排除主城/国史/岁主/鸣式/剧透词，并自动收录新增布法罗条目', () => {
  const ctx = resolveBountyRegionContext('buffalo');
  const mockWbEntries = [
    // 应被排除的主城/国史/寡头/岁主/鸣式/剧透条目
    { name: '🗺️🗽新联邦', enabled: true, strategy: { type: 'selective', keys: ['新联邦', '普罗维亚', '阿尔戈港', '穹顶城', '联邦政府'] } },
    { name: '📅🗽新联邦历史', enabled: true, strategy: { type: 'selective', keys: ['联邦建国史', '旧联邦战争'] } },
    { name: '👥🗽新联邦三大寡头', enabled: true, strategy: { type: 'selective', keys: ['洛施密特', '普罗米厄'] } },
    { name: '📚🗽岁主设定', enabled: true, strategy: { type: 'selective', keys: ['联邦岁主'] } },
    { name: '📚🗽鸣式档案', enabled: true, strategy: { type: 'selective', keys: ['联邦鸣式'] } },
    { name: '🍔🗽布法罗山脉特色饮食', enabled: true, strategy: { type: 'selective', keys: ['普罗维亚啫喱派', '水牛岩烤肉'] } },
    { name: '📍🗽无法地带禁区', enabled: true, strategy: { type: 'selective', keys: ['普罗米厄', '普罗米厄峰', '心之集域'] } },
    // 未来新增虚拟布法罗条目（零改代码自动入选）
    {
      name: '📍🗽布法罗红岩矿坑',
      enabled: true,
      strategy: {
        type: 'selective',
        keys: ['布法罗红岩矿坑'],
        keys_secondary: { logic: 'and_any', keys: ['红岩矿脉勘探证'] },
      },
    },
  ];

  // 多次采样确认禁止词零泄露且虚拟新条目可稳定入选
  let sawVirtualEntry = false;
  let sawCompanionToken = false;
  const forbidden = new Set([
    '新联邦', '普罗维亚', '普罗维亚啫喱派', '阿尔戈港', '穹顶城',
    '联邦政府', '联邦建国史', '洛施密特', '普罗米厄', '联邦岁主', '联邦鸣式',
  ]);

  for (let i = 0; i < 6; i++) {
    const res = sampleBountyKeywordsWithScan(ctx, 12, 0, mockWbEntries);
    for (const kw of res.keywords) {
      assert.ok(!forbidden.has(kw), `抽样结果不应包含禁止词: ${kw}`);
    }
    if (res.keywords.includes('布法罗红岩矿坑')) sawVirtualEntry = true;
    if (res.companionScanTokens.includes('红岩矿脉勘探证')) sawCompanionToken = true;
  }

  assert.ok(sawVirtualEntry, '新增虚拟世界书条目 📍🗽布法罗红岩矿坑 应零改代码自动入选');
  assert.ok(sawCompanionToken, '次要门控伴随词应透传至 companionScanTokens');

  // 旧签名 sampleBountyReferenceKeywords 保持数组返回兼容
  const legacyArr = sampleBountyReferenceKeywords(ctx, 8, 2, mockWbEntries);
  assert.ok(Array.isArray(legacyArr) && legacyArr.length > 0);
});

test('bounty-buffalo: REGION_ID_PREFIX_MAP、scopeHint 与 companionScanTokens 透传正确', () => {
  const ctx = resolveBountyRegionContext('buffalo');

  // 1. 单号前缀 NF-xxx
  const normalized = normalizeGeneratedBounties(
    [{
      title: '红岩矿坑异常频率排查',
      issuerName: '老杰克',
      issuerKey: '',
      location: '水牛岩',
      summary: '矿坑深处传来怪声。',
      delivery: '回水牛酒吧交接',
      reward: 120000,
      outline: {
        truth: '废弃矿机残响',
        stages: [
          { step: 1, name: '初探', goal: '前往矿口' },
          { step: 2, name: '查证', goal: '检测频率' },
          { step: 3, name: '揭底', goal: '发现残响' },
          { step: 4, name: '抉择', goal: '决定去留' },
        ],
      },
    }],
    { count: 1, ctx, poolInfo: { unlockedSet: new Set(), allPlayableKeys: [], candidateKeys: [], plotWeight: 500 }, createdAt: '新历624年' }
  );
  assert.equal(normalized.length, 1);
  assert.match(normalized[0].id, /^NF-\d+$/, `新联邦委托单号应以 NF- 开头，实际为 ${normalized[0].id}`);

  // 2. Prompt 注入硬性地域边界 scopeHint
  const prompt = buildBountyUserPrompt({
    ctx,
    count: 3,
    sampledKeywords: ['水牛岩', '幽灵猎犬'],
    poolInfo: { contacts: [], unknowns: [], allowFutureSpoiler: false },
    gameTime: '新历624年 5月1日',
  });
  assert.match(prompt, /地域边界（硬性约束）：.*布法罗山脉.*普罗维亚/);
  assert.match(prompt, /淘金客、酒保、佣兵/);

  // 3. appendBountyScanTokens 透传并去重 companionScanTokens，按段拆分 exactLocation 彻底杜绝 新联邦 子串泄漏
  const injects = appendBountyScanTokens([], ctx, ['水牛岩', '灰岭能源'], ['露希尔'], ['红岩矿脉勘探证', '水牛岩']);
  assert.equal(injects.length, 1);
  assert.equal(injects[0].should_scan, true);
  assert.equal(injects[0].content.includes('新联邦'), false, '[bounty_lore_scan] 不应包含 新联邦 子串');
  const tokens = injects[0].content.replace(/^\[bounty_lore_scan\]\s*/, '').split(/\s+/);
  assert.ok(tokens.includes('布法罗山脉'), '拆段后应保留 布法罗山脉');
  assert.ok(tokens.includes('红岩矿脉勘探证'), 'companionScanTokens 应透传至 [bounty_lore_scan]');
  assert.ok(tokens.includes('露希尔'));
  assert.equal(tokens.filter((t) => t === '水牛岩').length, 1, '扫描词应去重');

  // 4. current 模式下 exactLocation 为 '新联邦-布法罗山脉-水牛岩' 时拆段保留 布法罗山脉 与 水牛岩 且不含 新联邦
  mockEnv.worldPlace = '新联邦-布法罗山脉-水牛岩';
  const curBfCtx = resolveBountyRegionContext('current');
  const curInjects = appendBountyScanTokens([], curBfCtx, ['灰岭能源'], [], []);
  assert.equal(curInjects.length, 1);
  assert.equal(curInjects[0].content.includes('新联邦'), false, 'current 模式下 [bounty_lore_scan] 同样不应含 新联邦');
  const curTokens = curInjects[0].content.replace(/^\[bounty_lore_scan\]\s*/, '').split(/\s+/);
  assert.ok(curTokens.includes('布法罗山脉'));
  assert.ok(curTokens.includes('水牛岩'));
});
