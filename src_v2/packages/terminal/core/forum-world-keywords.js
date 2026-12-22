/**
 * @file forum-world-keywords.js
 * @description 从绑定世界书动态提取各地区论坛/委托关键词、次要扫描词与动态角色地区缓存
 */

import { FORUM_CHANNELS, FORUM_FALLBACK_KEYWORDS } from '../data/forum-config.js';
import { registerRuntimeResettable } from './services/store-kit.js';

const FORUM_IDS = FORUM_CHANNELS.map((c) => c.id);
const EXCLUDE_TITLE_EMOJI_RX = /[♀♂👤👹✍🎬🏷🔧]/u;
const CHAR_TITLE_EMOJI_RX = /[♀♂👤]/u;
const SYSTEM_TITLE_PREFIX_RX = /^(?:0_|\d+_📌|\[)/;
const SIMPLE_NEG_LOOKAHEAD_RX = /^\/([^()|?*+[\]\\/^$]{2,12})\(\?![^)]+\)\/[a-z]*$/;
const REGEX_LITERAL_RX = /^\/.*\/[a-z]*$/i;
const PURE_NUM_OR_PUNCT_RX = /^[0-9\s\p{P}\p{S}_-]+$/u;
const ASCII_WORD_RX = /^[A-Za-z0-9._-]+$/;
const CJK_CHAR_RX = /[\u4e00-\u9fff]/;

const REGION_EMOJI_TO_FORUM = [
  ['huanglong', /[🐉🦊]/u],
  ['rinascita', /[🏛⚔]/u],
  ['lahai', /[🏫❄]/u],
  ['blackshores', /🌊/u],
  ['newfed', /🗽/u],
];
const REGION_ANCHOR_TO_FORUM = [
  ['huanglong', /瑝珑|今州|乘霄山|玄方地界|玄方城|明庭|梦州|越州|重州|华胥研究院|夜归军/],
  ['rinascita', /黎那汐塔|拉古那|七丘|黎乔利|莉莉兰德|阿维纽林|桑古伊斯|莫塔里|翡萨烈|隐海修会/],
  ['lahai', /拉海洛|星炬学院|罗伊冰原|浮光林|坠剑湖|冰原运输港|深空联合|天槎/],
  ['blackshores', /黑海岸|泰缇斯/],
  ['newfed', /新联邦|普罗维亚|布法罗山脉|水牛岩|旧伊甸|无法地带|阿尔戈港|大盐瑚泉|荒弃平原|沉落海|穹顶城|柯林奇|灰岭能源|哈默韦|共鸣限擎|淘金客|幽灵猎犬/],
];
const CHAR_EMOJI_TO_REGION = [
  ['新联邦', /🗽/u], ['黑海岸', /🌊/u], ['拉海洛', /[🏫❄]/u],
  ['七丘', /⚔/u], ['拉古那', /🏛/u], ['玄方地界', /🦊/u], ['今州', /🐉/u],
];
const IP_FILTER_EXPANSION_MAP = {
  布法罗山脉: ['布法罗', '水牛岩', '旧伊甸', '沉落海', '无法地带', '荒弃平原', '大盐瑚泉'],
  阿尔戈港: ['普罗维亚', '新联邦'],
};
const STOP_WORDS = new Set([
  '海边', '出海', '游泳', '沙滩', '潜水', '美食', '食物', '新闻', '报道', '历史', '设定', '简介',
  '公共', '失踪', '内景', '莫比乌斯循环',
]);
const CROSS_REGION_CONFLICT_WORDS = new Set(['诺维尔再生医药', '莉莉']);
const SPOILER_WORDS = [
  '心之集域', '灵魂列车', '隧铠', '马克零', '鸣式残响体', '衰退权能',
  '嗜血症', '水下废楼', '拟态核心', '污秽之底', '哀莫西什', '冒牌鸣式', '坩埚', '洛施密特',
];
const CROSS_REGION_NEWFED_GLOBAL_WORDS = new Set(['蜃影', '暴雨季', '远海遗声']);

let cachedEntriesSig = '';
let cachedIndex = null;
let cachedCharRegionMap = Object.create(null);
let unregKeywordReset = null;

function ensureKeywordResetRegistered() {
  if (!unregKeywordReset) {
    unregKeywordReset = registerRuntimeResettable('terminal:forum-world-keywords', () => invalidateForumKeywordCache(), { scope: 'both' });
  }
}

const normalizeTitle = (entry) => String(entry?.name || entry?.comment || '').replace(/\uFE0F/g, '').trim();
const isBaitEntry = (entry) => String(entry?.content || '').includes('834.194');
const containsSpoiler = (text) => Boolean(text && SPOILER_WORDS.some((sw) => text.includes(sw)));
const isEntryEnabled = (entry) =>
  typeof entry?.enabled === 'boolean' ? entry.enabled : typeof entry?.disable === 'boolean' ? !entry.disable : true;
const getStrategyType = (entry) =>
  entry?.strategy?.type ? String(entry.strategy.type) : entry?.constant === true ? 'constant' : 'selective';
const getRawKeys = (entry) => {
  const src = entry?.strategy?.keys ?? entry?.keys ?? entry?.key;
  return Array.isArray(src) ? src : [];
};

function getSecondaryKeyInfo(entry) {
  const secObj = entry?.strategy?.keys_secondary;
  if (secObj && Array.isArray(secObj.keys) && secObj.keys.length > 0) {
    const logic = String(secObj.logic || 'and_any');
    return { hasGate: logic === 'and_any' || logic === 'and_all', requireAll: logic === 'and_all', keys: secObj.keys };
  }
  if (Array.isArray(entry?.keysecondary) && entry.keysecondary.length > 0) {
    const sl = entry?.selectiveLogic;
    return { hasGate: sl === undefined || sl === 0 || sl === 3, requireAll: sl === 3, keys: entry.keysecondary };
  }
  return { hasGate: false, requireAll: false, keys: [] };
}

function sanitizeKeyword(rawKey) {
  let str = rawKey instanceof RegExp ? `/${rawKey.source}/${rawKey.flags}` : typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!str) return '';
  if (REGEX_LITERAL_RX.test(str)) {
    const m = str.match(SIMPLE_NEG_LOOKAHEAD_RX);
    if (!m) return '';
    str = m[1].trim();
  }
  if (str.length < 2 || str.length > 18 || PURE_NUM_OR_PUNCT_RX.test(str)) return '';
  if (CJK_CHAR_RX.test(str) && /\s/.test(str)) return '';
  if (ASCII_WORD_RX.test(str) && str.replace(/[^A-Za-z]/g, '').length < 3) return '';
  if (STOP_WORDS.has(str) || CROSS_REGION_CONFLICT_WORDS.has(str) || containsSpoiler(str)) return '';
  return str;
}

function matchRuleTable(table, text) {
  for (const [id, rx] of table) {
    if (rx.test(text)) return id;
  }
  return '';
}

function extractCoreCharName(title) {
  const s = title
    .replace(/\[(?:Pro|Lite|pre|旧|精简|扩展|设定)\]/gi, '')
    .replace(/^[\p{Extended_Pictographic}\p{Emoji_Presentation}\u200D\s]+/gu, '')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\u200D]+/gu, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/\s*@[^\s（(]+/g, '')
    .replace(/_+$/g, '')
    .trim();
  if (!s || s.length > 16 || SYSTEM_TITLE_PREFIX_RX.test(s) || /[\/\\:：]/.test(s)) return '';
  return s;
}

/** 扫描世界书角色条目，提取 `核心角色名 -> 标准地区标签` 映射表 */
export function extractWorldbookCharRegions(entries) {
  const map = Object.create(null);
  if (!Array.isArray(entries)) return map;
  for (const entry of entries) {
    if (!entry || isBaitEntry(entry)) continue;
    const title = normalizeTitle(entry);
    if (!title || !CHAR_TITLE_EMOJI_RX.test(title) || /\[pre\]/i.test(title) || SYSTEM_TITLE_PREFIX_RX.test(title)) continue;
    const region = matchRuleTable(CHAR_EMOJI_TO_REGION, title);
    const coreName = region ? extractCoreCharName(title) : '';
    if (coreName && !map[coreName]) map[coreName] = region;
  }
  return map;
}

/** 从世界书条目构建各论坛动态关键词索引与角色地区表 */
export function buildDynamicForumKeywordIndex(entries) {
  const byForum = Object.fromEntries(FORUM_IDS.map((fid) => [fid, []]));
  const globalNewfedSet = new Set();
  const charRegionMap = extractWorldbookCharRegions(entries);
  if (!Array.isArray(entries) || entries.length === 0) {
    return { byForum, globalNewfedWords: [], charRegionMap };
  }

  for (const entry of entries) {
    if (!entry || !isEntryEnabled(entry) || getStrategyType(entry) === 'constant' || isBaitEntry(entry)) continue;
    const title = normalizeTitle(entry);
    if (!title || SYSTEM_TITLE_PREFIX_RX.test(title) || /\[pre\]/i.test(title)) continue;
    if (EXCLUDE_TITLE_EMOJI_RX.test(title) || containsSpoiler(title)) continue;

    const cleanKeys = Array.from(new Set(getRawKeys(entry).map(sanitizeKeyword).filter(Boolean)));
    if (cleanKeys.length === 0) continue;

    if (/🌍/u.test(title)) {
      for (const kw of cleanKeys) {
        if (CROSS_REGION_NEWFED_GLOBAL_WORDS.has(kw)) globalNewfedSet.add(kw);
      }
      continue;
    }

    const fid = matchRuleTable(REGION_EMOJI_TO_FORUM, title) || matchRuleTable(REGION_ANCHOR_TO_FORUM, `${title} ${cleanKeys.join(' ')}`);
    if (!fid || !byForum[fid]) continue;

    const secInfo = getSecondaryKeyInfo(entry);
    const cleanSec = secInfo.hasGate ? Array.from(new Set(secInfo.keys.map(sanitizeKeyword).filter(Boolean))) : [];
    if (secInfo.hasGate && cleanSec.length === 0) continue;
    byForum[fid].push({ title, keys: cleanKeys, hasSecondaryGate: secInfo.hasGate, requireAll: secInfo.requireAll, secondaryKeys: cleanSec });
  }

  return { byForum, globalNewfedWords: Array.from(globalNewfedSet), charRegionMap };
}

function computeEntriesSig(entries) {
  const parts = [String(entries.length)];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const keys = getRawKeys(e);
    const firstK = keys.length > 0 ? String(keys[0]) : '';
    const lastK = keys.length > 1 ? String(keys[keys.length - 1]) : '';
    parts.push(`${isEntryEnabled(e) ? 1 : 0}:${getStrategyType(e)[0] || 's'}:${normalizeTitle(e)}:${keys.length}:${firstK}:${lastK}`);
  }
  return parts.join('|');
}

function getOrBuildIndex(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return buildDynamicForumKeywordIndex([]);
  const sig = computeEntriesSig(entries);
  if (cachedIndex && cachedEntriesSig === sig) return cachedIndex;
  ensureKeywordResetRegistered();
  cachedIndex = buildDynamicForumKeywordIndex(entries);
  cachedEntriesSig = sig;
  cachedCharRegionMap = cachedIndex.charRegionMap;
  return cachedIndex;
}

function shuffleArray(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function appendCompanionTokens(item, pickedSet, companionSet) {
  if (!item.hasSecondaryGate || item.secondaryKeys.length === 0) return;
  if (item.requireAll) {
    for (const sk of item.secondaryKeys) {
      if (!pickedSet.has(sk)) companionSet.add(sk);
    }
    return;
  }
  const secCand = item.secondaryKeys.find((sk) => !pickedSet.has(sk) && !companionSet.has(sk));
  if (secCand) companionSet.add(secCand);
}

function pickFromEntryList(entryList, quota, pickedSet, companionSet, outKeywords, maxPerEntry = 1) {
  if (!entryList.length || quota <= 0) return 0;
  const ordered = [
    ...shuffleArray(entryList.filter((e) => !e.hasSecondaryGate)),
    ...shuffleArray(entryList.filter((e) => e.hasSecondaryGate)),
  ];
  let added = 0;
  for (const item of ordered) {
    if (added >= quota) break;
    const availKeys = shuffleArray(item.keys.filter((k) => !pickedSet.has(k)));
    if (availKeys.length === 0) continue;
    const takeCount = Math.min(maxPerEntry, quota - added, availKeys.length);
    for (let i = 0; i < takeCount; i++) {
      pickedSet.add(availKeys[i]);
      outKeywords.push(availKeys[i]);
      added += 1;
    }
    appendCompanionTokens(item, pickedSet, companionSet);
  }
  return added;
}

function expandIpFilterTerms(filterText) {
  const extra = IP_FILTER_EXPANSION_MAP[filterText];
  return extra ? Array.from(new Set([filterText, ...extra])) : [filterText];
}

function entryMatchesTerms(entry, terms) {
  return terms.some((t) => t && (entry.title.includes(t) || entry.keys.some((k) => k.includes(t))));
}

function collectFallbackPool(targetForumIds, ipFilter) {
  const pool = [];
  for (const fid of targetForumIds) {
    const regPool = FORUM_FALLBACK_KEYWORDS[fid];
    if (!regPool) continue;
    const sub = ipFilter && Array.isArray(regPool[ipFilter]) ? regPool[ipFilter] : regPool.all;
    if (Array.isArray(sub)) pool.push(...sub);
  }
  return Array.from(new Set(pool));
}

/** 按条目维度均衡抽取目标论坛动态关键词，不足时以静态兜底池补齐 */
export function sampleDynamicForumKeywords(entries, targetForumIds, ipFilter = '', count = 5) {
  const fids = Array.isArray(targetForumIds) ? targetForumIds.filter((f) => FORUM_IDS.includes(f)) : [];
  const need = Math.max(0, Math.round(Number(count) || 0));
  if (fids.length === 0 || need === 0) {
    return { keywords: [], companionScanTokens: [], dynamicCount: 0, fallbackCount: 0 };
  }

  const index = getOrBuildIndex(entries);
  const keywords = [];
  const pickedSet = new Set();
  const companionSet = new Set();
  const filterText = String(ipFilter || '').trim();
  const filterTerms = filterText ? expandIpFilterTerms(filterText) : [];
  const orderedFids = fids.length > 1 ? shuffleArray(fids) : fids;
  const perForumBase = Math.max(1, Math.floor(need / orderedFids.length));

  for (const fid of orderedFids) {
    if (keywords.length >= need) break;
    const allItems = index.byForum[fid] || [];
    const quota = Math.min(need - keywords.length, perForumBase);
    let took = 0;
    if (filterTerms.length > 0) {
      const matched = allItems.filter((e) => entryMatchesTerms(e, filterTerms));
      const maxPer = matched.length === 1 && matched[0].keys.length > 1 ? 2 : 1;
      took += pickFromEntryList(matched, quota, pickedSet, companionSet, keywords, maxPer);
    }
    if (took < quota) pickFromEntryList(allItems, quota - took, pickedSet, companionSet, keywords);
  }
  if (keywords.length < need) {
    pickFromEntryList(orderedFids.flatMap((fid) => index.byForum[fid] || []), need - keywords.length, pickedSet, companionSet, keywords);
  }
  if (fids.includes('newfed') && index.globalNewfedWords.length > 0 && Math.random() < 0.25) {
    const globalCand = shuffleArray(index.globalNewfedWords).find((w) => !pickedSet.has(w));
    if (globalCand) {
      if (keywords.length >= need && keywords.length > 1) pickedSet.delete(keywords.pop());
      if (keywords.length < need) {
        pickedSet.add(globalCand);
        keywords.push(globalCand);
      }
    }
  }

  const dynamicCount = keywords.length;
  let fallbackCount = 0;
  if (keywords.length < need) {
    for (const kw of shuffleArray(collectFallbackPool(fids, filterText))) {
      if (keywords.length >= need) break;
      if (pickedSet.has(kw)) continue;
      pickedSet.add(kw);
      keywords.push(kw);
      fallbackCount += 1;
    }
  }
  return { keywords, companionScanTokens: Array.from(companionSet).filter((t) => !pickedSet.has(t)), dynamicCount, fallbackCount };
}

/**
 * 面向地区委托的动态世界书关键词抽样（支持按标题正则/词黑名单精准收敛子区，如布法罗山脉）
 * @param {any[]} entries
 * @param {{ forumId: string, preferTerms?: string[], excludeTitleRx?: RegExp | null, excludeKeywords?: string[], includeGlobalNewfed?: boolean, count?: number }} [opts]
 * @returns {{ keywords: string[], companionScanTokens: string[], dynamicCount: number }}
 */
export function sampleDynamicBountyKeywords(entries, opts = {}) {
  const { forumId = '', preferTerms = [], excludeTitleRx = null, excludeKeywords = [], includeGlobalNewfed = false, count = 4 } = opts || {};
  const need = Math.max(0, Math.round(Number(count) || 0));
  if (!forumId || !FORUM_IDS.includes(forumId) || need === 0) {
    return { keywords: [], companionScanTokens: [], dynamicCount: 0 };
  }

  const index = getOrBuildIndex(entries);
  const excludeSet = new Set(Array.isArray(excludeKeywords) ? excludeKeywords.filter(Boolean) : []);
  const cleanPrefer = Array.isArray(preferTerms) ? preferTerms.filter((t) => typeof t === 'string' && t.trim()) : [];
  const candidates = [];
  for (const item of index.byForum[forumId] || []) {
    if (excludeTitleRx instanceof RegExp && excludeTitleRx.test(item.title)) continue;
    const keys = excludeSet.size > 0 ? item.keys.filter((k) => !excludeSet.has(k)) : item.keys;
    if (keys.length === 0) continue;
    const secKeys = excludeSet.size > 0 ? item.secondaryKeys.filter((k) => !excludeSet.has(k)) : item.secondaryKeys;
    if (item.hasSecondaryGate && secKeys.length === 0) continue;
    candidates.push({ ...item, keys, secondaryKeys: secKeys });
  }

  const keywords = [];
  const pickedSet = new Set();
  const companionSet = new Set();
  if (cleanPrefer.length > 0) {
    const preferred = candidates.filter((e) => entryMatchesTerms(e, cleanPrefer));
    pickFromEntryList(preferred, Math.max(1, Math.ceil(need / 2)), pickedSet, companionSet, keywords);
  }
  if (keywords.length < need) {
    pickFromEntryList(candidates, need - keywords.length, pickedSet, companionSet, keywords);
  }
  if (includeGlobalNewfed && index.globalNewfedWords.length > 0) {
    const globalCand = shuffleArray(index.globalNewfedWords).find((w) => !excludeSet.has(w) && !pickedSet.has(w));
    if (globalCand && (keywords.length < need || (keywords.length > 1 && Math.random() < 0.3))) {
      if (keywords.length >= need) pickedSet.delete(keywords.pop());
      pickedSet.add(globalCand);
      keywords.push(globalCand);
    }
  }
  return { keywords, companionScanTokens: Array.from(companionSet).filter((t) => !pickedSet.has(t)), dynamicCount: keywords.length };
}

/** 主动刷新角色地区动态缓存 */
export function updateWorldbookCharRegionCache(entries) {
  ensureKeywordResetRegistered();
  cachedCharRegionMap = extractWorldbookCharRegions(entries);
  return cachedCharRegionMap;
}

/** 读取世界书动态角色地区缓存（静态表查无结果时兜底） */
export function getCachedWorldbookCharRegion(charName) {
  const key = String(charName || '').trim();
  return key ? cachedCharRegionMap[key] || '' : '';
}

/** 清空论坛动态关键词索引与角色地区缓存 */
export function invalidateForumKeywordCache() {
  cachedEntriesSig = '';
  cachedIndex = null;
  cachedCharRegionMap = Object.create(null);
  if (unregKeywordReset) {
    const unreg = unregKeywordReset;
    unregKeywordReset = null;
    unreg();
  }
}
