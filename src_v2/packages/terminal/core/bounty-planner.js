/**
 * @file bounty-planner.js
 * @description 地区委托板区域解析、关键词抽样、角色/叙事原型槽位分配与四模式思维链装配
 */

import { FEIXUN_DB } from '../data/feixun-db.js';
import {
  BOUNTY_ARCHETYPES,
  BOUNTY_DEEPSEEK_TEMPLATE,
  BOUNTY_REGION_MAP,
} from '../data/bounty-prompts.js';
import { getCharRegions } from '../data/char-regions.js';
import { readMvuSnapshot } from './services/mvu-bridge.js';
import { clampInt, shuffleArray } from './services/text-id-kit.js';
import { getFeixunLogs } from './storage-config.js';
import { getCurrentPlotWeight, getCurrentWorldPlace, getDisplayName } from './time-quote.js';
import { getUnlockedMomentFriends } from './moments-planner.js';
import { fxThinkingMessages } from './ai-generate.js';
import { sampleDynamicBountyKeywords } from './forum-world-keywords.js';

const BUFFALO_CORE_CHARS = new Set(['露希尔', '安娜', '卡卡罗']);

export function buildBountyThinkingMessages() {
  return fxThinkingMessages({ deepseekTemplate: BOUNTY_DEEPSEEK_TEMPLATE });
}

export function sampleRegionKeywords(pool, maxCount = 12) {
  const arr = Array.isArray(pool) ? pool.filter(Boolean) : [];
  if (arr.length <= maxCount) return arr.slice();
  return shuffleArray(arr).slice(0, maxCount);
}

export function sampleBountyKeywordsWithScan(ctx, localCount = 12, crossCount = 4, wbEntries = []) {
  const excludeSet = new Set(Array.isArray(ctx?.excludeKeywords) ? ctx.excludeKeywords : []);
  let dynKeywords = [];
  let companionScanTokens = [];
  let dynamicCount = 0;

  if (ctx?.dynamicForumId && Array.isArray(wbEntries) && wbEntries.length > 0 && typeof sampleDynamicBountyKeywords === 'function') {
    const dyn = sampleDynamicBountyKeywords(wbEntries, {
      forumId: ctx.dynamicForumId,
      preferTerms: ctx.preferTerms,
      excludeTitleRx: ctx.excludeTitleRx,
      excludeKeywords: ctx.excludeKeywords,
      includeGlobalNewfed: Boolean(ctx.includeGlobalNewfed),
      count: localCount,
    });
    dynKeywords = Array.isArray(dyn?.keywords) ? dyn.keywords.filter((k) => k && !excludeSet.has(k)) : [];
    companionScanTokens = Array.isArray(dyn?.companionScanTokens)
      ? dyn.companionScanTokens.filter((k) => k && !excludeSet.has(k))
      : [];
    dynamicCount = Number(dyn?.dynamicCount) || dynKeywords.length;
  }

  const mainPicked = dynKeywords.slice(0, localCount);
  const remainLocal = Math.max(0, localCount - mainPicked.length);
  if (remainLocal > 0) {
    const fallbackPool = (ctx?.keywords || []).filter((k) => k && !mainPicked.includes(k) && !excludeSet.has(k));
    mainPicked.push(...sampleRegionKeywords(fallbackPool, remainLocal));
  }

  const crossPool = BOUNTY_REGION_MAP.other?.keywords || [];
  const remainingCross = crossPool.filter((k) => k && !mainPicked.includes(k) && !excludeSet.has(k));
  const crossPicked = sampleRegionKeywords(remainingCross, crossCount);
  const keywords = Array.from(new Set([...mainPicked, ...crossPicked]));
  return { keywords, companionScanTokens, dynamicCount };
}

export function sampleBountyReferenceKeywords(ctx, localCount = 12, crossCount = 4, wbEntries = []) {
  return sampleBountyKeywordsWithScan(ctx, localCount, crossCount, wbEntries).keywords;
}

export function detectRegionOptFromPlace(worldPlace) {
  const s = String(worldPlace || '');
  const lower = s.toLowerCase();
  if (/今州|乘霄|虹镇|华胥|边庭|归墟|虎口|怨鸟泽|无光之森/.test(s)) return 'jinzhou';
  if (/玄方|梦州/.test(s)) return 'xuanfang';
  if (/瑝珑|明庭|越州|重州/.test(s)) return 'huanglong';
  if (/拉古那|黎乔利|莉莉兰德|阿维纽林|悲叹|莫塔里|翡萨烈|银行街/.test(s)) return 'ragunna';
  if (/七丘|桑古伊斯|卡庇托|呓语镇|四方殿/.test(s)) return 'septimont';
  if (/黎那汐塔/.test(s)) return 'rinascita';
  if (/拉海洛|星炬|罗伊|浮光林|坠剑湖|黯原|深空|天槎/.test(s)) return 'lahai';
  if (/黑海岸|泰缇斯/.test(s) || lower.includes('blackshore')) return 'blackshores';
  if (/布法罗|水牛岩|水牛酒吧|极饿餐厅|长滩汽车影院|西岸墓穴|旧伊甸|沉落海|浮士德|卡文迪什|穹泉水道|无法地带|翎鹰聚落|普罗米厄峰|荒弃平原|铁鲸落|康耐特|捕梦者聚落|哀悼墓园|大盐瑚泉|沙中海渊|原爆点|南汀格|穹泉山底|潮汐之心/.test(s)) return 'buffalo';
  if (/心之集域|夜之城|索诺拉|灵魂列车|新联邦|普罗维亚|阿尔戈港|穹顶城|苇原|守门人/.test(s)) return 'other';
  return '';
}

function buildRegionContext(opt, exactLocation) {
  return {
    optionId: opt ? opt.id : 'roaming',
    regionId: opt ? opt.atmoKey : 'all',
    regionName: opt ? opt.regionName : '索拉里斯',
    exactLocation,
    keywords: opt ? opt.keywords : [],
    charMatchTags: opt ? opt.charMatchTags : [],
    scopeHint: opt?.scopeHint || '',
    dynamicForumId: opt?.dynamicForumId || '',
    preferTerms: opt?.preferTerms || [],
    excludeTitleRx: opt?.excludeTitleRx || null,
    excludeKeywords: opt?.excludeKeywords || [],
    includeGlobalNewfed: Boolean(opt?.includeGlobalNewfed),
  };
}

export function resolveBountyRegionContext(selectedOpt = 'current') {
  const worldPlace = String(getCurrentWorldPlace() || '').trim() || '瑝珑-今州城';
  const explicitOpt = selectedOpt && selectedOpt !== 'current' ? BOUNTY_REGION_MAP[selectedOpt] : null;
  if (explicitOpt) return buildRegionContext(explicitOpt, explicitOpt.exactPrefix);
  const hitId = detectRegionOptFromPlace(worldPlace);
  const opt = hitId ? BOUNTY_REGION_MAP[hitId] : null;
  return buildRegionContext(opt, worldPlace);
}

function charMatchesRegion(charKey, ctx, pw) {
  const matchTags = ctx?.charMatchTags || [];
  if (!charKey || matchTags.length === 0) return true;
  const tags = getCharRegions(charKey, pw);
  if (tags.length === 0 || tags.includes('全地区')) return false;
  return tags.some((t) => matchTags.includes(t));
}

function weightedPickWithoutReplacement(pool, count, weightFn) {
  const left = pool.slice();
  const picked = [];
  while (picked.length < count && left.length > 0) {
    let total = 0;
    const weights = left.map((k) => {
      const w = Math.max(1, Number(weightFn(k)) || 1);
      total += w;
      return w;
    });
    let r = Math.random() * total;
    let idx = left.length - 1;
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r <= 0) { idx = i; break; }
    }
    picked.push(left.splice(idx, 1)[0]);
  }
  return picked;
}

/**
 * 抽样当地委托候选角色池（不锁死单条槽位，交由 AI 自主挑选角色与搭配叙事原型）
 */
export function sampleBountyCandidatePool(ctx, { refCharCount = 4, allowFutureSpoiler = true } = {}) {
  const limit = clampInt(refCharCount, 0, 10, 4);
  const pw = getCurrentPlotWeight();
  const unlockedList = getUnlockedMomentFriends({ genderFilter: 'all' });
  const unlockedSet = new Set(unlockedList);
  const allPlayableKeys = Array.from(
    new Set([...Object.keys(FEIXUN_DB.characters || {}), ...unlockedList])
  ).filter((k) => k && !k.startsWith('group_') && k !== '漂泊者（男）' && k !== '漂泊者（女）');

  const futureCount = allowFutureSpoiler
    ? allPlayableKeys.filter(
        (k) => !unlockedSet.has(k) && charMatchesRegion(k, ctx, pw) && (FEIXUN_DB.characters[k]?.plotWeight || 0) > pw
      ).length
    : 0;

  if (limit === 0) {
    return {
      contacts: [],
      unknowns: [],
      candidateKeys: [],
      allPlayableKeys,
      unlockedSet,
      plotWeight: pw,
      allowFutureSpoiler: Boolean(allowFutureSpoiler && futureCount > 0),
    };
  }

  const mvuRoles = readMvuSnapshot(-1).statData?.['角色'] || {};
  const allLogs = getFeixunLogs();
  const weightOf = (k) => {
    const onScene = mvuRoles[k]?.['是否在场'] === true ? 1.5 : 1.0;
    const hasChat = Array.isArray(allLogs[k]) && allLogs[k].length > 0 ? 1.25 : 1.0;
    const buffaloBoost = ctx?.optionId === 'buffalo' && BUFFALO_CORE_CHARS.has(k) ? 1.8 : 1.0;
    const fav = Number(mvuRoles[k]?.['对主角关系']?.['好感度']) || 0;
    return Math.max(8, (20 + Math.max(0, fav) * 0.35) * onScene * hasChat * buffaloBoost);
  };

  const localUnlocked = allPlayableKeys.filter((k) => unlockedSet.has(k) && charMatchesRegion(k, ctx, pw));
  const localUnknown = allPlayableKeys.filter(
    (k) => !unlockedSet.has(k) && charMatchesRegion(k, ctx, pw) && (FEIXUN_DB.characters[k]?.plotWeight || 0) <= pw
  );

  const contactQuota = Math.min(localUnlocked.length, Math.max(1, Math.round(limit * 0.7)));
  const pickedContacts = weightedPickWithoutReplacement(localUnlocked, contactQuota, weightOf);
  const remainAfterContacts = Math.max(0, limit - pickedContacts.length);
  const pickedUnknowns = weightedPickWithoutReplacement(localUnknown, remainAfterContacts, weightOf);
  const remainTotal = Math.max(0, limit - pickedContacts.length - pickedUnknowns.length);
  if (remainTotal > 0) {
    const restUnlocked = localUnlocked.filter((k) => !pickedContacts.includes(k));
    pickedContacts.push(...weightedPickWithoutReplacement(restUnlocked, remainTotal, weightOf));
  }

  return {
    contacts: pickedContacts,
    unknowns: pickedUnknowns,
    candidateKeys: [...pickedContacts, ...pickedUnknowns],
    allPlayableKeys,
    unlockedSet,
    plotWeight: pw,
    allowFutureSpoiler: Boolean(allowFutureSpoiler && futureCount > 0),
  };
}

/**
 * 组装给 AI 自主搭配的「可选当地角色参考池 + 故事路数」提示块
 */
export function buildBountyPoolPromptLines(poolInfo, count) {
  const contactNames = (poolInfo.contacts || []).map((k) => getDisplayName(k));
  const unknownNames = (poolInfo.unknowns || []).map((k) => getDisplayName(k));
  const poolLines = [
    `- 飞讯已结识好友（可直接署真名发单）：${contactNames.length ? contactNames.join('、') : '暂无'}`,
    `- 当地已登场未结识角色（可署真名发单）：${unknownNames.length ? unknownNames.join('、') : '暂无'}`,
    '- 本地普通人 / 地方组织（如商行、餐馆、巡尉、研究员、修会执事、淘金客、酒保、佣兵、异境守门人等具体鲜活小人物）：可随时选用',
    poolInfo.allowFutureSpoiler
      ? '- 未登场角色匿名槽位（防剧透）：若剧情合适，可自选 0~1 条采用匿名/化名/商行代发（严禁泄露真名）'
      : '',
  ].filter(Boolean);
  const archetypeLines = BOUNTY_ARCHETYPES.map((a) => `- 【${a.label}】：${a.desc}`);
  return [
    '【可选当地角色参考池（由你自主挑选，不强制全用）】',
    ...poolLines,
    '',
    '【可选故事路数（自由搭配）】',
    ...archetypeLines,
    '',
    count <= 2
      ? `发单分配要求：请从参考池与本地普通人中自行组合搭配本批 ${count} 条委托（可灵活选用本地普通人、地方组织或与近期剧情贴合的合适角色），自行决定每条委托的故事路数。若某条由参考池中的角色发单，在 JSON 的 issuerKey 填入其精确姓名，普通人或防剧透匿名单 issuerKey 留空串 ""。`
      : `发单分配要求：请从参考池与本地普通人中自行组合搭配本批 ${count} 条委托（保留至少 1~2 条本地普通人或地方组织单子，挑选性格与近期剧情贴合的角色发出其余委托，熟人不过半），自行决定每条委托的故事路数。若某条由参考池中的角色发单，在 JSON 的 issuerKey 填入其精确姓名，普通人或防剧透匿名单 issuerKey 留空串 ""。`,
  ].join('\n');
}

function matchPlayableCharKey(text, keys) {
  const t = String(text || '').trim();
  if (!t) return '';
  for (const k of keys) {
    if (k === t || getDisplayName(k) === t) return k;
  }
  return '';
}

/** 根据 AI 实际返回的 issuerKey / issuerName 反查委托人类型与头像映射（防剧透拦截未登场角色） */
export function resolveBountyIssuerMeta(bountyItem, poolInfo) {
  const rawKey = String(bountyItem?.issuerKey || '').trim();
  const rawName = String(bountyItem?.issuerName || '').trim();
  const unlockedSet = poolInfo?.unlockedSet || new Set();
  const allKeys = poolInfo?.allPlayableKeys || [];
  const candidateKeys = poolInfo?.candidateKeys || [];
  const pw = Number(poolInfo?.plotWeight) || 0;

  let matchedKey = matchPlayableCharKey(rawKey, candidateKeys) || matchPlayableCharKey(rawKey, allKeys);
  if (!matchedKey && rawName) {
    matchedKey = matchPlayableCharKey(rawName, candidateKeys) || matchPlayableCharKey(rawName, Array.from(unlockedSet));
  }
  if (!matchedKey) {
    return { issuerType: 'npc', issuerCharKey: '', spoilerGuard: false };
  }
  const isUnlocked = unlockedSet.has(matchedKey);
  const isIntroduced = (FEIXUN_DB.characters[matchedKey]?.plotWeight || 0) <= pw;
  if (!isUnlocked && !isIntroduced) {
    return { issuerType: 'future_char', issuerCharKey: '', spoilerGuard: true };
  }
  return {
    issuerType: isUnlocked ? 'contact' : 'unknown_char',
    issuerCharKey: matchedKey,
    spoilerGuard: false,
  };
}
