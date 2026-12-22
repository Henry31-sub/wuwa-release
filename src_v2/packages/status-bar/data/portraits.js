/** @file portraits.js — 状态栏内置角色立绘映射、多立绘配置、好感度态度映射与共鸣属性常量 */
import { resolveCanonicalActorKey } from '../../../shared/contracts/actor-identity.js';
import { STANDING_ILLUS_PATHS, STANDING_ILLUS_ALT_PATHS, ROVER_STANDING_PATHS, toGithubAssetUrl, mapValuesToGithubAssetUrls } from '../../../shared/contracts/character-assets.js';
import { isRoverPortraitName } from '../core/portrait-rover.js';

export const PORTRAIT_MAP = Object.freeze({
  漂泊者: toGithubAssetUrl(ROVER_STANDING_PATHS.legacy),
  ...mapValuesToGithubAssetUrls(STANDING_ILLUS_PATHS),
});

/** 漂泊者双性别官方立绘 URL（严格按角色 性别 变量选用） */
export const ROVER_GENDER_PORTRAITS = Object.freeze({
  m: toGithubAssetUrl(ROVER_STANDING_PATHS.m),
  f: toGithubAssetUrl(ROVER_STANDING_PATHS.f),
});

/** 拥有官方多立绘的角色：{角色名: 备选URL} */
export const OFFICIAL_ALT_PORTRAITS = Object.freeze(
  mapValuesToGithubAssetUrls(STANDING_ILLUS_ALT_PATHS)
);

/** 个人档案编辑弹窗：六大共鸣属性 */
export const PF_ATTR_OPTIONS = ['热熔', '气动', '导电', '冷凝', '衍射', '湮灭'];

/** 状态栏统一主题类名列表（唯一真源） */
export const THEME_LIST = [
  'theme-blue',
  'theme-purple',
  'theme-amber',
  'theme-pink',
  'theme-slate',
  'theme-green',
  'theme-yellow',
];

/**
 * 判定角色是否归属「牵绊」分组（唯一真源）
 * @param {Record<string, any> | null | undefined} c
 * @returns {boolean}
 */
export function isBondChar(c) {
  if (!c || typeof c !== 'object') return false;
  if (c.归属 === '牵绊') return true;
  if (c.归属 === '同伴') return false;
  return Boolean(c.私密资料 || c.性爱状态);
}

/**
 * 规范化查找内置立绘键名（基于共享 actor-identity 契约，避免无边界子串误判）
 * @param {string} name
 * @returns {string}
 */
export function findBuiltinPortraitKey(name) {
  if (isRoverPortraitName(name)) return '漂泊者';
  return resolveCanonicalActorKey(name, PORTRAIT_MAP);
}

/**
 * 规范化查找 OFFICIAL_ALT_PORTRAITS
 * @param {string} name
 * @returns {string | null}
 */
export function findAltPortrait(name) {
  const key = resolveCanonicalActorKey(name, OFFICIAL_ALT_PORTRAITS);
  return key ? OFFICIAL_ALT_PORTRAITS[key] : null;
}

/**
 * 好感度 → 态度简写标签映射（与逻辑核心中 getAttitudeByFavorability 严格对齐）
 * @param {number | string} favorability
 * @param {boolean} [isBond]
 * @returns {{ text: string, cls: string }}
 */
export function getAttitudeTag(favorability, isBond = true) {
  const fav = Number(favorability) || 0;
  if (fav < 10) return { text: '排斥', cls: 'att-hostile' };
  if (fav < 20) return { text: '生疏', cls: 'att-distant' };
  if (fav < 30) return { text: '中立', cls: 'att-neutral' };
  if (fav < 40) return { text: '眼熟', cls: 'att-acquainted' };
  if (fav < 50) return { text: '熟络', cls: 'att-familiar' };
  if (fav < 60) return { text: '好感', cls: 'att-fond' };
  if (fav < 70) return { text: '在意', cls: 'att-mindful' };
  if (!isBond) {
    if (fav < 80) return { text: '知交', cls: 'att-crush' };
    if (fav < 90) return { text: '挚友', cls: 'att-close' };
    if (fav < 100) return { text: '生死之交', cls: 'att-attached' };
    return { text: '至交', cls: 'att-devoted' };
  }
  if (fav < 80) return { text: '心动', cls: 'att-crush' };
  if (fav < 90) return { text: '倾心', cls: 'att-close' };
  if (fav < 100) return { text: '爱慕', cls: 'att-attached' };
  return { text: '挚爱', cls: 'att-devoted' };
}
