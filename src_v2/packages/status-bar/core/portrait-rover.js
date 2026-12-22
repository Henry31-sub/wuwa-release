/**
 * @file portrait-rover.js
 * @description 漂泊者立绘身份识别与严格按角色 性别 变量解析官方/自定义立绘的纯函数模块
 */

import {
  ROVER_KEY_MALE,
  ROVER_KEY_FEMALE,
  isRoverActorAlias,
  normalizeGenderToVariant,
  stripOuterPairedQuotes,
} from '../../../shared/contracts/actor-identity.js';

/** 漂泊者分性别自定义立绘键名 */
export const ROVER_CUSTOM_KEYS = Object.freeze({
  m: ROVER_KEY_MALE,
  f: ROVER_KEY_FEMALE,
});

const CN_ATTR = '(?:衍射|湮灭|气动|热熔|导电|冷凝)';
const EN_ATTR = '(?:spectro|havoc|aero|fusion|electro|glacio)';
const SEP = '[\\s·・•∙‧\\-/]';
const ROVER_SHORT_CN_RE = /^(?:男漂|女漂|阿漂|npc[\s·・•∙‧\-]*漂泊者)$/i;
const ROVER_CN_RE = new RegExp(
  `^(?:npc${SEP}*)?(?:(?:${CN_ATTR}${SEP}*)?(?:[男女]${SEP}*)?|(?:[男女]${SEP}*)(?:${CN_ATTR}${SEP}*))漂泊者(?:${SEP}*(?:[（(【]\\s*(?:${CN_ATTR}|[男女])(?:${SEP}*(?:${CN_ATTR}|[男女]))?\\s*[）)】]|${SEP}+(?:${CN_ATTR}|[男女])))*$`,
  'i'
);
const ROVER_EN_RE = new RegExp(
  `^(?:(?:(?:${EN_ATTR}${SEP}+)?(?:male|female|m|f)${SEP}+)|(?:(?:male|female|m|f)${SEP}+)?(?:${EN_ATTR}${SEP}+))?rover(?:\\s*(?:[（(【]\\s*(?:male|female|m|f|[男女]|${EN_ATTR})\\s*[）)】]|[·・•∙‧\\-/]\\s*(?:male|female|m|f|[男女]|${EN_ATTR})))*$`,
  'i'
);
const TRAILING_PAREN_RE = /\s*(?:（[^）]*）|\([^)]*\))\s*$/;

function matchesRoverPattern(text) {
  return ROVER_SHORT_CN_RE.test(text) || ROVER_CN_RE.test(text) || ROVER_EN_RE.test(text);
}

/**
 * 判断名称是否指代漂泊者（支持中英文、性别修饰、属性前缀/后缀与常见别名，排除复合非漂泊者短语）
 * @param {string} name
 * @returns {boolean}
 */
export function isRoverPortraitName(name) {
  if (typeof name !== 'string') return false;
  const raw = stripOuterPairedQuotes(name);
  if (!raw) return false;
  if (isRoverActorAlias(raw)) return true;
  const compact = raw.replace(/\s+/g, ' ').trim();
  if (matchesRoverPattern(compact)) return true;
  let stripped = compact;
  while (TRAILING_PAREN_RE.test(stripped)) {
    const next = stripped.replace(TRAILING_PAREN_RE, '').trim();
    if (!next || next === stripped) break;
    stripped = next;
    if (isRoverActorAlias(stripped) || matchesRoverPattern(stripped)) return true;
  }
  return false;
}

function lookupRoleInMap(roles, name) {
  if (!roles || typeof roles !== 'object' || typeof name !== 'string') return null;
  if (Object.hasOwn(roles, name) && roles[name] && typeof roles[name] === 'object') return roles[name];
  const trimmed = name.trim();
  if (!trimmed) return null;
  if (Object.hasOwn(roles, trimmed) && roles[trimmed] && typeof roles[trimmed] === 'object') return roles[trimmed];
  for (const key of Object.keys(roles)) {
    if (key.trim() === trimmed && roles[key] && typeof roles[key] === 'object') return roles[key];
  }
  return null;
}

/**
 * 仅从角色对象或 stat_data.角色[name] 中提取 性别 字段（严禁读取名称、玩家.性别 或 世界.NPC漂泊者.性别）
 * @param {string} name
 * @param {Record<string, any> | null | undefined} roleOrSd
 * @returns {string}
 */
export function extractRoleGender(name, roleOrSd) {
  if (!roleOrSd || typeof roleOrSd !== 'object') return '';
  if (roleOrSd.角色 && typeof roleOrSd.角色 === 'object') {
    const role = lookupRoleInMap(roleOrSd.角色, name) || lookupRoleInMap(roleOrSd.女性角色, name);
    return role?.性别 != null ? String(role.性别) : '';
  }
  if (roleOrSd.女性角色 && typeof roleOrSd.女性角色 === 'object') {
    const role = lookupRoleInMap(roleOrSd.女性角色, name);
    return role?.性别 != null ? String(role.性别) : '';
  }
  return roleOrSd.性别 != null ? String(roleOrSd.性别) : '';
}

/**
 * 严格按角色 性别 变量解析漂泊者立绘性别变体（'m' | 'f' | null）
 * @param {string} name
 * @param {Record<string, any> | null | undefined} roleOrSd
 * @returns {'m' | 'f' | null}
 */
export function resolveRoverGenderVariant(name, roleOrSd) {
  const variant = normalizeGenderToVariant(extractRoleGender(name, roleOrSd));
  return variant === 'm' || variant === 'f' ? variant : null;
}

/**
 * 严格按角色 性别 变量返回漂泊者官方立绘 URL；性别缺失或未知时返回 null
 * @param {string} name
 * @param {Record<string, any> | null | undefined} roleOrSd
 * @param {{ m?: string, f?: string } | null | undefined} roverGenderPortraits
 * @returns {string | null}
 */
export function resolveRoverOfficialPortraitUrl(name, roleOrSd, roverGenderPortraits) {
  if (!roverGenderPortraits || typeof roverGenderPortraits !== 'object') return null;
  const variant = resolveRoverGenderVariant(name, roleOrSd);
  if (variant === 'm') return roverGenderPortraits.m || null;
  if (variant === 'f') return roverGenderPortraits.f || null;
  return null;
}

/**
 * 返回漂泊者自定义立绘候选键列表（分性别键优先，回退旧版 '漂泊者' 键）
 * @param {string} name
 * @param {Record<string, any> | null | undefined} roleOrSd
 * @returns {string[]}
 */
export function getRoverCustomKeyCandidates(name, roleOrSd) {
  const variant = resolveRoverGenderVariant(name, roleOrSd);
  if (variant === 'm') return [ROVER_CUSTOM_KEYS.m, '漂泊者'];
  if (variant === 'f') return [ROVER_CUSTOM_KEYS.f, '漂泊者'];
  return [];
}
