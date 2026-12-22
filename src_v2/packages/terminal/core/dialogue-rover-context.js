/**
 * @file dialogue-rover-context.js
 * @description 漂泊者 / 玩家 / NPC漂泊者 五拓扑无歧义身份分流与上下文签名计算
 */

import {
  ROVER_KEY_MALE,
  ROVER_KEY_FEMALE,
  ROVER_ROLE_TOKENS,
  getRoverTokenGender,
  isYangyangXuanling,
  normalizeGenderToVariant,
  resolvePlotWeightFromStat,
  stripOuterPairedQuotes,
} from '../../../shared/contracts/actor-identity.js';
import { PLAYER_DIALOGUE_KEY } from '../data/dialogue-avatars-data.js';

export const DEFAULT_ST_PERSONA_AVATAR_RE = /(?:^|\/)(?:user-default|default-user|ai4)\.(?:png|webp|jpe?g)$/i;

export const ROVER_SPEAKER_ALIASES = new Set([
  ...ROVER_ROLE_TOKENS,
  '漂泊者【男】',
  '漂泊者【女】',
  '阿漂',
]);

const MVU_ROVER_ROLE_KEYS = ['漂泊者', '男漂泊者', '女漂泊者', ROVER_KEY_MALE, ROVER_KEY_FEMALE, 'NPC漂泊者'];

export function sanitizePersonaAvatarUrl(raw) {
  const s = String(raw || '').trim();
  if (!s || DEFAULT_ST_PERSONA_AVATAR_RE.test(s)) return '';
  return s;
}

export function getExplicitRoverVariant(rawToken) {
  const token = stripOuterPairedQuotes(rawToken);
  if (token === '漂泊者【男】') return 'm';
  if (token === '漂泊者【女】') return 'f';
  const g = getRoverTokenGender(token);
  return g ? normalizeGenderToVariant(g) : 'neutral';
}

function parseOptionalBool(val) {
  if (val === true) return true;
  if (val === false) return false;
  const s = String(val ?? '').trim().toLowerCase();
  if (s === 'true') return true;
  if (s === 'false') return false;
  return null;
}

function hasMvuRoverRole(rolesObj) {
  if (!rolesObj || typeof rolesObj !== 'object') return false;
  return MVU_ROVER_ROLE_KEYS.some((k) => Object.hasOwn(rolesObj, k) && rolesObj[k] && typeof rolesObj[k] === 'object');
}

function resolveNpcRoverVariant(token, rolesObj, npcRoverExists, npcRoverGender) {
  const explicit = getExplicitRoverVariant(token);
  if (explicit !== 'neutral') return explicit;
  const roleGender =
    normalizeGenderToVariant(rolesObj?.[token]?.['性别']) !== 'neutral'
      ? normalizeGenderToVariant(rolesObj?.[token]?.['性别'])
      : normalizeGenderToVariant(rolesObj?.['漂泊者']?.['性别']) !== 'neutral'
        ? normalizeGenderToVariant(rolesObj?.['漂泊者']?.['性别'])
        : normalizeGenderToVariant(rolesObj?.['NPC漂泊者']?.['性别']);
  if (roleGender !== 'neutral') return roleGender;
  if (npcRoverExists && npcRoverGender !== 'neutral') return npcRoverGender;
  return 'neutral';
}

/**
 * 提取当前存档的漂泊者/玩家档案真相（绝不串读未存在 NPC漂泊者 的默认性别）
 * @param {Record<string, any>} [options]
 */
export function extractRoverTruth(options = {}) {
  const stat = options?.mvuSnapshot && typeof options.mvuSnapshot === 'object' ? options.mvuSnapshot : null;
  const chatProfile = options?.chatProfile && typeof options.chatProfile === 'object' ? options.chatProfile : null;
  const playerObj = stat?.['玩家'] && typeof stat['玩家'] === 'object' ? stat['玩家'] : {};
  const npcObj = stat?.['世界']?.['NPC漂泊者'] && typeof stat['世界']['NPC漂泊者'] === 'object' ? stat['世界']['NPC漂泊者'] : {};
  const rolesObj = stat?.['角色'] && typeof stat['角色'] === 'object' ? stat['角色'] : {};
  const chatMode = String(chatProfile?.['模式'] || '').trim();

  let playerIsRover;
  if (chatMode === '共鸣者' || chatMode === '完全自定义') {
    playerIsRover = false;
  } else if (chatMode === '原著漂泊者' || chatMode === '自定义漂泊者') {
    playerIsRover = true;
  } else {
    const parsedFlag = parseOptionalBool(playerObj['是否是漂泊者']);
    playerIsRover = parsedFlag === null ? true : parsedFlag;
  }

  const playerMode = chatMode || (playerIsRover ? '原著漂泊者' : '完全自定义');
  const allowCanonRoverVisualForPlayer = playerIsRover && playerMode === '原著漂泊者';
  const playerGender = normalizeGenderToVariant(playerObj['性别'] || chatProfile?.['基础信息']?.['性别']);

  // 严格仅当 NPC漂泊者.是否存在 === true 时才读取 NPC漂泊者.性别
  const npcRoverExists = parseOptionalBool(npcObj['是否存在']) === true;
  const npcRoverGender = npcRoverExists ? normalizeGenderToVariant(npcObj['性别']) : 'neutral';

  const rawUserName = String(options?.userName || '').trim();
  const cleanUserName = rawUserName && rawUserName !== '{{user}}' ? rawUserName : '';
  const profileName = String(chatProfile?.['基础信息']?.['姓名'] || '').trim();
  const mvuPlayerName = String(playerObj['姓名'] || playerObj['名字'] || '').trim();
  const fxUserAvatar = String(options?.fxUserAvatar || '').trim();
  const personaAvatarUrl = sanitizePersonaAvatarUrl(options?.personaAvatarUrl);

  return {
    stat,
    rolesObj,
    playerIsRover,
    playerMode,
    allowCanonRoverVisualForPlayer,
    playerGender,
    npcRoverExists,
    npcRoverGender,
    cleanUserName,
    profileName,
    mvuPlayerName,
    fxUserAvatar,
    personaAvatarUrl,
  };
}

function makePlayerCtx(truth, variantOverride) {
  const effectiveVariant = truth.allowCanonRoverVisualForPlayer
    ? variantOverride !== undefined
      ? variantOverride
      : truth.playerGender
    : 'neutral';
  return {
    ownerKind: 'player',
    isPlayer: true,
    treatAsRover: truth.allowCanonRoverVisualForPlayer,
    roverVariant: effectiveVariant,
    canonicalKey: PLAYER_DIALOGUE_KEY,
    playerMode: truth.playerMode,
    allowCanonRoverVisual: truth.allowCanonRoverVisualForPlayer,
    truth,
  };
}

function makeNpcRoverCtx(truth, variant) {
  const canonicalKey = variant === 'f' ? ROVER_KEY_FEMALE : variant === 'm' ? ROVER_KEY_MALE : '漂泊者';
  return {
    ownerKind: 'npc-rover',
    isPlayer: false,
    treatAsRover: true,
    roverVariant: variant,
    canonicalKey,
    playerMode: truth.playerMode,
    allowCanonRoverVisual: true,
    truth,
  };
}

/**
 * 5 拓扑无歧义发言人身份分流（单人原著/单人自设/双漂泊者共存/OC+NPC漂泊者/纯OC）
 * @param {string} rawName
 * @param {Record<string, any>} [options]
 */
export function resolveSpeakerContext(rawName, options = {}) {
  const truth = extractRoverTruth(options);
  const name = String(rawName || '').trim();
  const unwrapped = stripOuterPairedQuotes(name);

  if (name === PLAYER_DIALOGUE_KEY) {
    return makePlayerCtx(truth, truth.playerGender);
  }

  // 显式目录/编辑器查询特定 NPC 漂泊者槽位（隔离 __PLAYER__ 与 漂泊者（男/女））
  if (options?.forceActorSlot) {
    const explicitSlot = getExplicitRoverVariant(unwrapped);
    if (explicitSlot === 'm' || explicitSlot === 'f') {
      return makeNpcRoverCtx(truth, explicitSlot);
    }
  }

  if (unwrapped === 'NPC漂泊者') {
    const v = resolveNpcRoverVariant(unwrapped, truth.rolesObj, truth.npcRoverExists, truth.npcRoverGender);
    return makeNpcRoverCtx(truth, v);
  }

  const isRoverAlias = ROVER_SPEAKER_ALIASES.has(unwrapped);
  const isExplicitPlayerPronoun = name === '玩家' || name === '{{user}}' || /^user$/i.test(name);
  const isRealPlayerName =
    !isRoverAlias &&
    Boolean(
      (truth.cleanUserName && name === truth.cleanUserName) ||
      (truth.profileName && name === truth.profileName) ||
      (truth.mvuPlayerName && name === truth.mvuPlayerName)
    );

  if (isExplicitPlayerPronoun || isRealPlayerName) {
    return makePlayerCtx(truth, truth.playerGender);
  }

  if (isRoverAlias) {
    const explicitG = getExplicitRoverVariant(unwrapped);

    // T4 / T5: 玩家不是漂泊者
    if (!truth.playerIsRover) {
      if (!truth.npcRoverExists && !hasMvuRoverRole(truth.rolesObj) && truth.cleanUserName && unwrapped === truth.cleanUserName) {
        return makePlayerCtx(truth, 'neutral');
      }
      const v = explicitG !== 'neutral'
        ? explicitG
        : resolveNpcRoverVariant(unwrapped, truth.rolesObj, truth.npcRoverExists, truth.npcRoverGender);
      return makeNpcRoverCtx(truth, v);
    }

    // T3: 双漂泊者共存（玩家也是漂泊者，且世界存在另一名 NPC 漂泊者）
    if (truth.npcRoverExists) {
      if (explicitG !== 'neutral') {
        if (explicitG === truth.npcRoverGender && explicitG !== truth.playerGender) {
          return makeNpcRoverCtx(truth, explicitG);
        }
        if (explicitG === truth.playerGender && explicitG !== truth.npcRoverGender) {
          return makePlayerCtx(truth, explicitG);
        }
        const genderRoleKey = explicitG === 'f' ? ROVER_KEY_FEMALE : ROVER_KEY_MALE;
        const altRoleKey = explicitG === 'f' ? '女漂泊者' : '男漂泊者';
        if (
          Object.hasOwn(truth.rolesObj, unwrapped) ||
          Object.hasOwn(truth.rolesObj, genderRoleKey) ||
          Object.hasOwn(truth.rolesObj, altRoleKey)
        ) {
          return makeNpcRoverCtx(truth, explicitG);
        }
        if (explicitG === truth.npcRoverGender && truth.playerGender === 'neutral') {
          return makeNpcRoverCtx(truth, explicitG);
        }
        return makePlayerCtx(truth, explicitG);
      }
      if (unwrapped === '阿漂' && !Object.hasOwn(truth.rolesObj, '阿漂')) {
        return makePlayerCtx(truth, truth.playerGender);
      }
      const playerOwnName = truth.cleanUserName || truth.profileName || truth.mvuPlayerName;
      if (playerOwnName && playerOwnName !== '漂泊者') {
        const v = resolveNpcRoverVariant(unwrapped, truth.rolesObj, truth.npcRoverExists, truth.npcRoverGender);
        return makeNpcRoverCtx(truth, v);
      }
      return makePlayerCtx(truth, truth.playerGender);
    }

    // T1 / T2: 单人漂泊者（无 NPC 漂泊者）
    if (explicitG !== 'neutral' && truth.playerGender !== 'neutral' && explicitG !== truth.playerGender) {
      return makeNpcRoverCtx(truth, explicitG);
    }
    return makePlayerCtx(truth, explicitG !== 'neutral' ? explicitG : truth.playerGender);
  }

  return {
    ownerKind: 'role',
    isPlayer: false,
    treatAsRover: false,
    roverVariant: 'neutral',
    canonicalKey: '',
    playerMode: truth.playerMode,
    allowCanonRoverVisual: false,
    truth,
  };
}

function shortAssetSig(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  if (s.length <= 48) return s;
  return `${s.length}:${s.slice(0, 24)}:${s.slice(-16)}`;
}

/**
 * 计算漂泊者与形态相关状态签名（供正文美化 MVU_UPDATED 增量判定，无关变量变更时不重绘）
 * @param {Record<string, any>} [options]
 * @returns {string}
 */
export function getRoverContextSignature(options = {}) {
  const truth = extractRoverTruth(options);
  const directW = Number(options?.plotWeight);
  const plotWeight = Number.isFinite(directW) && directW > 0 ? directW : resolvePlotWeightFromStat(truth.stat);
  const yyXuanling = isYangyangXuanling('秧秧', plotWeight) ? '1' : '0';
  const roleRoverGender = normalizeGenderToVariant(truth.rolesObj?.['漂泊者']?.['性别'] || truth.rolesObj?.['NPC漂泊者']?.['性别']);
  const useFxAvatar = options?.customAvatars?.[PLAYER_DIALOGUE_KEY]?.mode === 'feixun-user';
  return [
    truth.playerIsRover ? '1' : '0',
    truth.playerMode,
    truth.playerGender,
    truth.npcRoverExists ? '1' : '0',
    truth.npcRoverGender,
    roleRoverGender,
    truth.cleanUserName,
    truth.profileName,
    truth.mvuPlayerName,
    useFxAvatar ? shortAssetSig(truth.fxUserAvatar) : '',
    shortAssetSig(truth.personaAvatarUrl),
    yyXuanling,
  ].join('|');
}
