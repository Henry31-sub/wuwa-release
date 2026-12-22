import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ROVER_KEY_MALE,
  ROVER_KEY_FEMALE,
  YANGYANG_XUANLING_WEIGHT,
  ROVER_ROLE_TOKENS,
  ACTOR_ALIAS_GROUPS,
  normalizeActorBaseName,
  isRoverRoleToken,
  isRoverActorAlias,
  getRoverTokenGender,
  normalizeGenderToVariant,
  resolveRoverAvatarVariant,
  resolvePlotWeightFromStat,
  computeChapterPlotWeight,
  isYangyangXuanling,
  resolveCanonicalActorName,
  resolveCanonicalActorKey,
} from '../shared/contracts/actor-identity.js';
import {
  STANDING_ILLUS_PATHS,
  AVATAR_PATHS,
  toGithubAssetUrl,
  resolveSharedAvatarUrl,
} from '../shared/contracts/character-assets.js';
import {
  PORTRAIT_MAP,
  OFFICIAL_ALT_PORTRAITS,
  findBuiltinPortraitKey,
  findAltPortrait,
} from '../packages/status-bar/data/portraits.js';
import {
  getPortraitCountSync,
  hasPortraitSync,
  getPortraitPool,
} from '../packages/status-bar/core/portrait-pool-edges.js';
import {
  JOURNEY_ART_PATHS,
  ACTOR_AVATAR_PATHS,
  YANGYANG_XUANLING_AVATAR_PATH,
  getActorAvatarPath,
} from '../packages/plot-logic/data/journey-assets.js';
import { resolveActorAvatarRelPath } from '../packages/plot-logic/ui/media-loader.js';
import { extractPresentCast } from '../packages/plot-logic/ui/progress-model.js';
import { FEIXUN_DB } from '../packages/terminal/data/feixun-db.js';
import { WUWA_STANDING_ILLUS_MAP } from '../packages/terminal/data/dialogue-avatars-data.js';
import { fxResolveAvatar } from '../packages/terminal/core/time-quote.js';
import {
  ROVER_KEY_MALE as TERMINAL_ROVER_MALE,
  ROVER_KEY_FEMALE as TERMINAL_ROVER_FEMALE,
  getRoverTokenGender as terminalGetRoverTokenGender,
  isRoverRoleToken as terminalIsRoverRoleToken,
  resolveBuiltinRoverKeyFromMvu,
  resolveMvuRoleKey,
} from '../packages/terminal/core/mvu-role-resolver.js';
import {
  isCharContactUnlocked,
  syncMvuOnSceneNpcContacts,
} from '../packages/terminal/core/contact-unlock.js';
import { resolveFeixunCharKey } from '../packages/terminal/core/mainline-parser.js';
import { matchCGCharacter } from '../packages/terminal/core/cg-store.js';

test('actor-identity: normalizeActorBaseName strips paired quotes and trailing subtitles safely', () => {
  assert.equal(normalizeActorBaseName('秧秧（玄翎）'), '秧秧');
  assert.equal(normalizeActorBaseName('秧秧(玄翎)'), '秧秧');
  assert.equal(normalizeActorBaseName('「心」'), '心');
  assert.equal(normalizeActorBaseName('“心”'), '心');
  assert.equal(normalizeActorBaseName('『心』'), '心');
  assert.equal(normalizeActorBaseName('「心」（心月狐）'), '心');
  assert.equal(normalizeActorBaseName('鉴心'), '鉴心');
  assert.equal(normalizeActorBaseName(''), '');
});

test('actor-identity: Rover token & alias helpers recognize full/half-width and prefix variants', () => {
  assert.equal(ROVER_KEY_MALE, '漂泊者（男）');
  assert.equal(ROVER_KEY_FEMALE, '漂泊者（女）');
  assert.equal(ROVER_ROLE_TOKENS.has('女漂泊者'), true);

  for (const name of ['漂泊者', '男漂泊者', '女漂泊者', '漂泊者（男）', '漂泊者（女）', '漂泊者(男)', '漂泊者(女)', '「女漂泊者」']) {
    assert.equal(isRoverRoleToken(name), true, `expected token: ${name}`);
    assert.equal(isRoverActorAlias(name), true, `expected alias: ${name}`);
  }

  assert.equal(isRoverRoleToken('玩家'), false);
  assert.equal(isRoverActorAlias('玩家'), true);
  assert.equal(isRoverActorAlias('NPC漂泊者'), true);
  assert.equal(isRoverActorAlias('秧秧'), false);

  assert.equal(getRoverTokenGender('女漂泊者'), '女');
  assert.equal(getRoverTokenGender('漂泊者(女)'), '女');
  assert.equal(getRoverTokenGender('漂泊者（女）'), '女');
  assert.equal(getRoverTokenGender('男漂泊者'), '男');
  assert.equal(getRoverTokenGender('漂泊者(男)'), '男');
  assert.equal(getRoverTokenGender('漂泊者'), '');
  assert.equal(normalizeGenderToVariant('女性'), 'f');
  assert.equal(normalizeGenderToVariant('male'), 'm');
  assert.equal(normalizeGenderToVariant('未知'), 'neutral');
});

test('actor-identity: resolveRoverAvatarVariant enforces 4-level priority (fixes dual-Rover gender bug)', () => {
  // 1. 名称显式性别优先于角色自身/NPC/玩家变体
  assert.equal(
    resolveRoverAvatarVariant('女漂泊者', { actorGender: '男', npcRoverGender: '男', fallbackVariant: 'm' }),
    'f'
  );
  assert.equal(
    resolveRoverAvatarVariant('漂泊者(男)', { actorGender: '女', npcRoverGender: '女', fallbackVariant: 'f' }),
    'm'
  );

  // 2. 双漂泊者共存：玩家为男漂泊者(fallbackVariant='m')，在场角色「漂泊者」性别为女 -> 必须解析为 'f'
  assert.equal(
    resolveRoverAvatarVariant('漂泊者', { actorGender: '女', npcRoverGender: '男', fallbackVariant: 'm' }),
    'f'
  );

  // 3. 在场角色无性别字段时，回退至 NPC漂泊者.性别
  assert.equal(
    resolveRoverAvatarVariant('漂泊者', { actorGender: '', npcRoverGender: '女', fallbackVariant: 'm' }),
    'f'
  );

  // 4. 历史/未来章节预览无实时现场性别时，回退至 fallbackVariant
  assert.equal(
    resolveRoverAvatarVariant('漂泊者', { fallbackVariant: 'm' }),
    'm'
  );
  assert.equal(
    resolveRoverAvatarVariant('漂泊者', { fallbackVariant: 'neutral' }),
    'neutral'
  );
});

test('actor-identity: Yangyang Xuanling threshold and chapter weight calculation', () => {
  assert.equal(YANGYANG_XUANLING_WEIGHT, 3502);
  assert.equal(resolvePlotWeightFromStat({ 剧情: { 剧情权重: 3503 } }), 3503);
  assert.equal(resolvePlotWeightFromStat({}), 0);

  assert.equal(computeChapterPlotWeight('3.5', 2, false), 3502);
  assert.equal(computeChapterPlotWeight('3.5', 2, true), 3503);
  assert.equal(computeChapterPlotWeight('3.5', 3, false), 3503);

  assert.equal(isYangyangXuanling('秧秧', 3502), false);
  assert.equal(isYangyangXuanling('秧秧', 3503), true);
  assert.equal(isYangyangXuanling('秧秧（玄翎）', 1001), true);
  assert.equal(isYangyangXuanling('秧秧(玄翎)', 0), true);
  assert.equal(isYangyangXuanling('炽霞', 4000), false);
});

test('plot-logic avatar resolver: handles 女漂泊者, dual-Rover NPC female, Yangyang Xuanling, and 「心」', () => {
  // 女漂泊者 / 漂泊者(女) 不再回退为空字符串
  assert.equal(getActorAvatarPath('女漂泊者', 'm'), JOURNEY_ART_PATHS['rover-f']);
  assert.equal(resolveActorAvatarRelPath('女漂泊者', 'm'), JOURNEY_ART_PATHS['rover-f']);
  assert.equal(resolveActorAvatarRelPath('漂泊者(女)', 'm'), JOURNEY_ART_PATHS['rover-f']);
  assert.equal(resolveActorAvatarRelPath('男漂泊者', 'f'), JOURNEY_ART_PATHS['rover-m']);

  // 双漂泊者：玩家为男漂(m)，在场「漂泊者」角色性别为女 -> 显示女漂头像
  assert.equal(
    resolveActorAvatarRelPath('漂泊者', 'm', { actorGender: '女', npcRoverGender: '女' }),
    JOURNEY_ART_PATHS['rover-f']
  );

  // 秧秧：<= 3502 普通头像，> 3502 或显式玄翎 -> 玄翎头像
  assert.equal(resolveActorAvatarRelPath('秧秧', 'm', { plotWeight: 3502 }), 'Avatars/yangyang.webp');
  assert.equal(resolveActorAvatarRelPath('秧秧', 'm', { plotWeight: 3503 }), YANGYANG_XUANLING_AVATAR_PATH);
  assert.equal(resolveActorAvatarRelPath('秧秧（玄翎）', 'm', { plotWeight: 1001 }), YANGYANG_XUANLING_AVATAR_PATH);

  // 包裹引号与单字名安全：各种引号包裹的心都映射到 xinyuehu，鉴心不受影响
  assert.equal(resolveActorAvatarRelPath('「心」', 'm'), 'Avatars/xinyuehu.webp');
  assert.equal(resolveActorAvatarRelPath('“心”', 'm'), 'Avatars/xinyuehu.webp');
  assert.equal(resolveActorAvatarRelPath('「心」（心月狐）', 'm'), 'Avatars/xinyuehu.webp');
  assert.equal(resolveActorAvatarRelPath('鉴心', 'm'), 'Avatars/jianxin.webp');
  assert.equal(resolveActorAvatarRelPath('露希尔', 'm'), 'Avatars/luxier.webp');
});

test('plot-logic progress-model: extractPresentCast preserves character gender for live Rover disambiguation', () => {
  const cast = extractPresentCast({
    角色: {
      漂泊者: { 是否在场: true, 性别: '女', 关系状态: { 关系定位: '同行者' } },
      秧秧: { 是否在场: true, 性别: '女' },
      炽霞: { 是否在场: false, 性别: '女' },
    },
  });
  assert.equal(cast.length, 2);
  const rover = cast.find((p) => p.name === '漂泊者');
  assert.equal(rover?.gender, '女');
});

test('terminal mvu-role-resolver: re-exports shared Rover identity contract cleanly', () => {
  assert.equal(TERMINAL_ROVER_MALE, ROVER_KEY_MALE);
  assert.equal(TERMINAL_ROVER_FEMALE, ROVER_KEY_FEMALE);
  assert.equal(terminalGetRoverTokenGender('女漂泊者'), '女');
  assert.equal(terminalIsRoverRoleToken('女漂泊者'), true);
  assert.equal(
    resolveBuiltinRoverKeyFromMvu('女漂泊者', { 性别: '女' }, {
      玩家: { 是否是漂泊者: true },
      世界: { NPC漂泊者: { 是否存在: true, 性别: '女' } },
    }),
    ROVER_KEY_FEMALE
  );
});

test('status-bar portraits: uses shared actor-identity and prevents 天演溯心 / 莉莉贝 / 露西娅 substring false positives', async () => {
  // 防止无边界 includes 子串误匹配
  assert.equal(resolveCanonicalActorKey('天演溯心', PORTRAIT_MAP), '');
  assert.equal(findBuiltinPortraitKey('天演溯心'), '');
  assert.equal(hasPortraitSync('天演溯心'), false);
  assert.equal(getPortraitCountSync('天演溯心'), 0);
  assert.deepEqual(await getPortraitPool('天演溯心'), []);

  assert.equal(findBuiltinPortraitKey('莉莉贝'), '');
  assert.equal(findBuiltinPortraitKey('露西娅'), '');
  assert.equal(findBuiltinPortraitKey('大椿树'), '');

  // 正常精确名、引号包裹、括号副标题、漂泊者别名与秧秧玄翎均正常命中
  assert.equal(findBuiltinPortraitKey('心'), '心');
  assert.equal(findBuiltinPortraitKey('「心」'), '心');
  assert.equal(findBuiltinPortraitKey('“心”'), '心');
  assert.equal(findBuiltinPortraitKey('「心」（心月狐）'), '心');
  assert.equal(findBuiltinPortraitKey('鉴心'), '鉴心');

  for (const roverName of ['漂泊者', '女漂泊者', '男漂泊者', '漂泊者（女）', '漂泊者(男)']) {
    assert.equal(findBuiltinPortraitKey(roverName), '漂泊者', `expected 漂泊者 for ${roverName}`);
    assert.equal(hasPortraitSync(roverName, { 性别: '男' }), true);
    assert.equal(hasPortraitSync(roverName, { 性别: '女' }), true);
    assert.equal(hasPortraitSync(roverName), false);
    assert.equal(hasPortraitSync(roverName, { 性别: '未知' }), false);
  }

  for (const yyName of ['秧秧', '秧秧（玄翎）', '秧秧(玄翎)', '玄翎']) {
    assert.equal(findBuiltinPortraitKey(yyName), '秧秧', `expected 秧秧 for ${yyName}`);
    assert.equal(findAltPortrait(yyName), OFFICIAL_ALT_PORTRAITS['秧秧']);
    const pool = await getPortraitPool(yyName);
    assert.equal(pool.length, 2);
    assert.equal(pool[0].remote, PORTRAIT_MAP['秧秧']);
    assert.equal(pool[1].remote, OFFICIAL_ALT_PORTRAITS['秧秧']);
  }
});

test('actor-identity: ACTOR_ALIAS_GROUPS & resolveCanonicalActorName resolve official full names and variants conservatively', () => {
  assert.ok(Array.isArray(ACTOR_ALIAS_GROUPS['「心」']));
  assert.equal(resolveCanonicalActorName('心'), '「心」');
  assert.equal(resolveCanonicalActorName('心月狐'), '「心」');
  assert.equal(resolveCanonicalActorName('「心」'), '「心」');
  assert.equal(resolveCanonicalActorName('「心」（心月狐）'), '「心」');
  assert.equal(resolveCanonicalActorName('朽叶千咲'), '千咲');
  assert.equal(resolveCanonicalActorName('朽叶千咲（学生）'), '千咲');
  assert.equal(resolveCanonicalActorName('马小芳'), '炽霞');
  assert.equal(resolveCanonicalActorName('珂莱塔·莫塔里'), '珂莱塔');
  assert.equal(resolveCanonicalActorName('珂莱塔・莫塔里'), '珂莱塔');
  assert.equal(resolveCanonicalActorName('坎特蕾拉·翡萨烈'), '坎特蕾拉');
  assert.equal(resolveCanonicalActorName('芙露德莉斯'), '卡提希娅');
  assert.equal(resolveCanonicalActorName('安吉尔'), '嘉贝莉娜');
  assert.equal(resolveCanonicalActorName('露西娜·栉名田'), '露西');
  assert.equal(resolveCanonicalActorName('露西娜·櫛名田'), '露西');
  assert.equal(resolveCanonicalActorName('蕾贝卡'), '丽贝卡');
  assert.equal(resolveCanonicalActorName('蕾貝卡'), '丽贝卡');
  assert.equal(resolveCanonicalActorName('莉莉·格蕾丝'), '莉莉');
  assert.equal(resolveCanonicalActorName('陆赫斯'), '陆·赫斯');
  assert.equal(resolveCanonicalActorName('陆・赫斯'), '陆·赫斯');
  assert.equal(resolveCanonicalActorName('天演溯心'), '溯心');
  assert.equal(resolveCanonicalActorName('阿布拉克萨斯'), '阿布');
  assert.equal(resolveCanonicalActorName('罗丝玛丽'), '罗斯玛丽');
  assert.equal(resolveCanonicalActorName('玄翎'), '秧秧');
  assert.equal(resolveCanonicalActorName('秧秧（玄翎）'), '秧秧');

  // 保守边界：不将单姓或外号误归一
  assert.equal(resolveCanonicalActorName('朽叶'), '朽叶');
  assert.equal(resolveCanonicalActorName('小土豆'), '小土豆');

  // 状态栏与漂泊行迹均复用同一别名表
  assert.equal(findBuiltinPortraitKey('朽叶千咲'), '千咲');
  assert.equal(findBuiltinPortraitKey('心月狐'), '心');
  assert.equal(findBuiltinPortraitKey('珂莱塔·莫塔里'), '珂莱塔');
  assert.equal(findBuiltinPortraitKey('马小芳'), '炽霞');
  assert.equal(findBuiltinPortraitKey('芙露德莉斯'), '卡提希娅');
  assert.equal(findBuiltinPortraitKey('安吉尔'), '嘉贝莉娜');
  assert.equal(findBuiltinPortraitKey('露西娜·櫛名田'), '露西');
  assert.equal(findBuiltinPortraitKey('莉莉·格蕾丝'), '莉莉');
  assert.equal(findBuiltinPortraitKey('天演溯心'), '');

  assert.equal(resolveActorAvatarRelPath('朽叶千咲', 'm'), 'Avatars/qianxiao.webp');
  assert.equal(resolveActorAvatarRelPath('心月狐', 'm'), 'Avatars/xinyuehu.webp');
  assert.equal(resolveActorAvatarRelPath('陆赫斯', 'm'), 'Avatars/luhesi.webp');
  assert.equal(resolveActorAvatarRelPath('阿布拉克萨斯', 'm'), 'Avatars/abu.webp');
  assert.equal(resolveActorAvatarRelPath('芙露德莉斯', 'm'), 'Avatars/katixiya.webp');
});

test('terminal MVU resolver & auto-import: aligns aliases bidirectionally, protects manual custom contacts, and avoids duplicate NPCs', async () => {
  const roles = {
    朽叶千咲: { 是否在场: true, 联系方式: true, 性别: '女' },
    心月狐: { 是否在场: true, 联系方式: true, 性别: '女' },
    '秧秧（玄翎）': { 是否在场: true, 联系方式: true, 性别: '女' },
    卡提希娅: { 是否在场: true, 联系方式: false, 性别: '女' },
    芙露德莉斯: { 是否在场: true, 联系方式: true, 性别: '女' },
  };

  // 1. 飞讯 -> MVU 双向归一化映射
  assert.equal(resolveMvuRoleKey(roles, '千咲'), '朽叶千咲');
  assert.equal(resolveMvuRoleKey(roles, '「心」'), '心月狐');
  assert.equal(resolveMvuRoleKey(roles, '秧秧'), '秧秧（玄翎）');
  assert.equal(
    isCharContactUnlocked('千咲', { data: FEIXUN_DB.characters['千咲'], mvuRoles: roles, isRoverPlayer: false }),
    true
  );
  assert.equal(
    isCharContactUnlocked('「心」', { data: FEIXUN_DB.characters['「心」'], mvuRoles: roles, isRoverPlayer: false }),
    true
  );

  // 2. 共存冲突（卡提希娅=false、芙露德莉斯=true）：精确键优先，不被别名覆盖
  assert.equal(resolveMvuRoleKey(roles, '卡提希娅'), '卡提希娅');
  assert.equal(
    isCharContactUnlocked('卡提希娅', { data: FEIXUN_DB.characters['卡提希娅'], mvuRoles: roles, isRoverPlayer: false }),
    false
  );

  // 3. 正文协议发言人别名路由
  assert.equal(resolveFeixunCharKey('朽叶千咲'), '千咲');
  assert.equal(resolveFeixunCharKey('心月狐'), '「心」');
  assert.equal(resolveFeixunCharKey('心'), '「心」');
  assert.equal(resolveFeixunCharKey('「心」（心月狐）'), '「心」');

  // 3b. CG 图鉴 matchCGCharacter 委托统一身份库并拦截子串误匹配
  assert.equal(matchCGCharacter('心'), '心');
  assert.equal(matchCGCharacter('「心」'), '心');
  assert.equal(matchCGCharacter('心月狐'), '心');
  assert.equal(matchCGCharacter('马小芳'), '炽霞');
  assert.equal(matchCGCharacter('芙露德莉斯'), '卡提希娅');
  assert.equal(matchCGCharacter('安吉尔'), '嘉贝莉娜');
  assert.equal(matchCGCharacter('玄翎'), '秧秧');
  assert.equal(matchCGCharacter('莉莉贝'), null);
  assert.equal(matchCGCharacter('大椿树'), null);
  assert.equal(matchCGCharacter('玩家'), null);
  assert.equal(matchCGCharacter('男漂泊者'), null);
  assert.equal(matchCGCharacter('漂泊者（男）'), null);
  assert.equal(matchCGCharacter('漂泊者(男)'), null);
  assert.equal(matchCGCharacter('漂泊者'), '女漂泊者');

  // 4. 手动独立自定义角色保护：若用户在飞讯手动创建「芙露德莉斯」，不与「卡提希娅」互相抢占
  const onlyFuluRoles = { 芙露德莉斯: { 是否在场: true, 联系方式: true, 性别: '女' } };
  assert.equal(resolveMvuRoleKey(onlyFuluRoles, '卡提希娅'), '芙露德莉斯');
  FEIXUN_DB.characters['芙露德莉斯'] = { name: '芙露德莉斯', gender: '女', avatar: '', plotWeight: 1 };
  try {
    assert.equal(resolveMvuRoleKey(onlyFuluRoles, '卡提希娅'), null);
    assert.equal(resolveMvuRoleKey(onlyFuluRoles, '芙露德莉斯'), '芙露德莉斯');
    assert.equal(resolveFeixunCharKey('芙露德莉斯'), '芙露德莉斯');
  } finally {
    delete FEIXUN_DB.characters['芙露德莉斯'];
  }

  // 5. MVU -> 飞讯自动入库：命中内置别名时不重复生成灰头像 NPC，且精确键 联系方式=false 时不误弹提醒
  const chatVars = { fx_notified_contacts: [], fx_custom_chars: {} };
  const statData = { 玩家: { 是否是漂泊者: false }, 世界: { 所在地点: '拉海洛' }, 角色: roles };
  const origGetVars = globalThis.getVariables;
  const origInsertVars = globalThis.insertOrAssignVariables;
  const origGetLastId = globalThis.getLastMessageId;
  globalThis.getVariables = (opt) => {
    if (opt?.type === 'chat') return chatVars;
    if (opt?.type === 'global') return {};
    return { stat_data: statData };
  };
  globalThis.insertOrAssignVariables = async (patch, opt) => {
    if (opt?.type === 'chat') Object.assign(chatVars, patch);
  };
  globalThis.getLastMessageId = () => 1;
  try {
    const newlyNotified = await syncMvuOnSceneNpcContacts(statData, { silent: false });
    assert.deepEqual(Object.keys(chatVars.fx_custom_chars), []);
    assert.equal(Object.hasOwn(FEIXUN_DB.characters, '朽叶千咲'), false);
    assert.equal(Object.hasOwn(FEIXUN_DB.characters, '心月狐'), false);
    assert.equal(Object.hasOwn(FEIXUN_DB.characters, '秧秧（玄翎）'), false);
    assert.equal(Object.hasOwn(FEIXUN_DB.characters, '芙露德莉斯'), false);
    assert.equal(newlyNotified.includes('千咲'), true);
    assert.equal(newlyNotified.includes('「心」'), true);
    assert.equal(newlyNotified.includes('秧秧'), true);
    assert.equal(newlyNotified.includes('卡提希娅'), false);
    assert.equal(chatVars.fx_notified_contacts.includes('千咲'), true);
    assert.equal(chatVars.fx_notified_contacts.includes('「心」'), true);
    assert.equal(chatVars.fx_notified_contacts.includes('秧秧'), true);
    assert.equal(chatVars.fx_notified_contacts.includes('卡提希娅'), false);
  } finally {
    globalThis.getVariables = origGetVars;
    globalThis.insertOrAssignVariables = origInsertVars;
    globalThis.getLastMessageId = origGetLastId;
  }
});

test('character-assets single-source parity: 安娜/露希尔 in status-bar & shared, 3-package parity, and 15 NPC avatar fallback', () => {
  // 1. 安娜 & 露希尔 simultaneously present in shared STANDING_ILLUS_PATHS, status-bar PORTRAIT_MAP, and terminal WUWA_STANDING_ILLUS_MAP
  assert.equal(STANDING_ILLUS_PATHS['安娜'], 'StandingIllus/anna.webp');
  assert.equal(STANDING_ILLUS_PATHS['露希尔'], 'StandingIllus/luxier.webp');
  assert.equal(PORTRAIT_MAP['安娜'], toGithubAssetUrl('StandingIllus/anna.webp'));
  assert.equal(PORTRAIT_MAP['露希尔'], toGithubAssetUrl('StandingIllus/luxier.webp'));
  assert.equal(WUWA_STANDING_ILLUS_MAP['安娜'], 'StandingIllus/anna.webp');
  assert.equal(WUWA_STANDING_ILLUS_MAP['露希尔'], 'StandingIllus/luxier.webp');
  assert.equal(findBuiltinPortraitKey('安娜'), '安娜');
  assert.equal(findBuiltinPortraitKey('露希尔'), '露希尔');

  // 2. Single-source parity across status-bar, terminal, and plot-logic
  for (const [name, relPath] of Object.entries(STANDING_ILLUS_PATHS)) {
    assert.equal(PORTRAIT_MAP[name], toGithubAssetUrl(relPath), `status-bar PORTRAIT_MAP mismatch for ${name}`);
    assert.equal(WUWA_STANDING_ILLUS_MAP[name], relPath, `terminal WUWA_STANDING_ILLUS_MAP mismatch for ${name}`);
  }
  assert.equal(ACTOR_AVATAR_PATHS, AVATAR_PATHS);
  for (const [name, meta] of Object.entries(FEIXUN_DB.characters)) {
    if (name === ROVER_KEY_MALE || name === ROVER_KEY_FEMALE) continue;
    assert.ok(Object.hasOwn(AVATAR_PATHS, name), `AVATAR_PATHS missing feixun character ${name}`);
    assert.equal(meta.avatar, toGithubAssetUrl(AVATAR_PATHS[name]), `feixun-db avatar mismatch for ${name}`);
  }

  // 3. resolveSharedAvatarUrl & fxResolveAvatar cover the 15 NPCs (安娜 / 露希尔 / 阿布 / 伤痕, etc.)
  assert.equal(resolveSharedAvatarUrl('安娜'), toGithubAssetUrl('Avatars/anna.webp'));
  assert.equal(resolveSharedAvatarUrl('露希尔'), toGithubAssetUrl('Avatars/luxier.webp'));
  assert.equal(resolveSharedAvatarUrl('阿布'), toGithubAssetUrl('Avatars/abu.webp'));
  assert.equal(resolveSharedAvatarUrl('阿布拉克萨斯'), toGithubAssetUrl('Avatars/abu.webp'));
  assert.equal(resolveSharedAvatarUrl('伤痕'), toGithubAssetUrl('Avatars/shanghen.webp'));
  assert.equal(resolveSharedAvatarUrl('完全不存在的角色'), null);

  assert.equal(fxResolveAvatar('安娜'), toGithubAssetUrl('Avatars/anna.webp'));
  assert.equal(fxResolveAvatar('阿布'), toGithubAssetUrl('Avatars/abu.webp'));
  assert.equal(fxResolveAvatar('伤痕'), toGithubAssetUrl('Avatars/shanghen.webp'));
});

test('actor-identity: Traditional Chinese aliases for all female Resonators resolve across standing illus & portraits', () => {
  const femaleTcCases = [
    ['熾霞', '炽霞'], ['馬小芳', '炽霞'],
    ['散華', '散华'],
    ['鑒心', '鉴心'], ['鑑心', '鉴心'],
    ['長離', '长离'],
    ['燈燈', '灯灯'],
    ['珂萊塔', '珂莱塔'], ['珂萊塔·莫塔里', '珂莱塔'],
    ['贊妮', '赞妮'], ['讚妮', '赞妮'],
    ['坎特蕾拉·翡薩烈', '坎特蕾拉'],
    ['卡提希婭', '卡提希娅'],
    ['尤諾', '尤诺'],
    ['嘉貝莉娜', '嘉贝莉娜'], ['安吉爾', '嘉贝莉娜'],
    ['朽葉千咲', '千咲'],
    ['莫寧', '莫宁'],
    ['愛彌斯', '爱弥斯'],
    ['緋雪', '绯雪'],
    ['達妮婭', '达妮娅'],
    ['露西娜·櫛名田', '露西'],
    ['蕾貝卡', '丽贝卡'], ['麗貝卡', '丽贝卡'],
    ['維里奈', '维里奈'],
    ['奧古斯塔', '奥古斯塔'],
    ['卜靈', '卜灵'],
    ['鎖暝', '锁暝'],
    ['莉莉·格蕾絲', '莉莉'],
    ['露希爾', '露希尔'],
  ];

  for (const [alias, expected] of femaleTcCases) {
    assert.equal(resolveCanonicalActorKey(alias, STANDING_ILLUS_PATHS), expected, `STANDING_ILLUS_PATHS failed for ${alias}`);
    assert.equal(findBuiltinPortraitKey(alias), expected, `findBuiltinPortraitKey failed for ${alias}`);
    assert.equal(hasPortraitSync(alias), true, `hasPortraitSync failed for ${alias}`);
  }
});
