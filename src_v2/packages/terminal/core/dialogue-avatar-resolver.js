/**
 * @file dialogue-avatar-resolver.js
 * @description 正文美化发言人头像解析器（五拓扑漂泊者/主角映射、动态视频优先链、自定义与收藏覆写、可管理角色目录）
 */

import {
  resolveCanonicalActorName,
  resolveCanonicalActorKey,
  isYangyangXuanling,
  stripOuterPairedQuotes,
  resolvePlotWeightFromStat,
} from '../../../shared/contracts/actor-identity.js';
import { buildGithubAssetUrls } from '../../../shared/utils/github-assets.js';
import { FEIXUN_DB, FX_YY_NEW_AVATAR } from '../data/feixun-db.js';
import {
  PLAYER_DIALOGUE_KEY,
  ROVER_KEY_MALE,
  ROVER_KEY_FEMALE,
  ROVER_OFFICIAL_ASSETS,
  buildR2CgUrl,
  WUWA_DYNAMIC_ROLE_LIST,
  WUWA_DYNAMIC_ROLE_ALIASES,
  WUWA_CHAR_FORMS,
  WUWA_CHAR_ACCENT_RGB,
  WUWA_R2_ALT2_MAP,
  WUWA_STANDING_ILLUS_MAP,
  WUWA_EXTRA_AVATAR_MAP,
  DEFAULT_ACTOR_ACCENT_RGB,
  DEFAULT_PLAYER_ACCENT_RGB,
  buildWuwaDynamicVideoUrls,
} from '../data/dialogue-avatars-data.js';
import {
  ROVER_SPEAKER_ALIASES,
  extractRoverTruth,
  getExplicitRoverVariant,
  resolveSpeakerContext,
  getRoverContextSignature,
} from './dialogue-rover-context.js';
import { buildCharacterAvatarPresets, buildManageableDialogueActors } from './dialogue-avatar-presets.js';
import { buildOrderedStaticUrls } from './dialogue-media-decision.js';

export { PLAYER_DIALOGUE_KEY, ROVER_KEY_MALE, ROVER_KEY_FEMALE, buildWuwaDynamicVideoUrls, getRoverContextSignature };

/** 上游日常.jpg 全部 404，保留空返回以彻底消除死链 */
export function buildWuwaDynamicPosterUrls() { return []; }

const DYNAMIC_ROLE_SET = new Set(WUWA_DYNAMIC_ROLE_LIST);
const DYNAMIC_ROLE_MAP = Object.freeze(Object.fromEntries(WUWA_DYNAMIC_ROLE_LIST.map((r) => [r, r])));
const TRAILING_BRACKET_RE = /\s*【[^】]*】\s*$/;
const FORM_SUFFIX_EXTRACT_RE = /(?:（([^（）]+)）|\(([^()]+)\)|【([^【】]+)】)\s*$/;

const DYNAMIC_TO_CANONICAL_BASE = Object.freeze({
  景然: '景燃',
  '漂泊者【女】': ROVER_KEY_FEMALE,
  '漂泊者【男】': ROVER_KEY_MALE,
});

const readOwn = (map, key) => (map && key && Object.hasOwn(map, key) ? map[key] : null);
const pickMapKey = (canonicalKey, rawName, map) =>
  resolveCanonicalActorKey(canonicalKey, map) || resolveCanonicalActorKey(rawName, map) || '';

function dedupeUrls(list) {
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const u = String(item || '').trim();
    if (u && !seen.has(u)) { seen.add(u); out.push(u); }
  }
  return out;
}

export const buildR2Alt1Url = (cgChar, form = '默认') => buildR2CgUrl(cgChar, form, 1);
export const buildR2Alt2Url = (cgChar, form = '默认') => buildR2CgUrl(cgChar, form, 2);

export function hexToRgbTuple(hex) {
  const clean = String(hex || '').trim().replace(/^#/, '');
  const full = /^[0-9a-fA-F]{3}$/.test(clean)
    ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
    : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return '';
  return `${parseInt(full.slice(0, 2), 16)}, ${parseInt(full.slice(2, 4), 16)}, ${parseInt(full.slice(4, 6), 16)}`;
}

export function rgbTupleToHex(rgb) {
  const parts = String(rgb || '').trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '';
  const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${hex2(parts[0])}${hex2(parts[1])}${hex2(parts[2])}`;
}

function normalizeRgbTuple(val) {
  const raw = String(val || '').trim();
  if (!raw) return '';
  if (raw.startsWith('#')) return hexToRgbTuple(raw);
  const parts = raw.split(/[\s,]+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '';
  return parts.map((n) => Math.max(0, Math.min(255, Math.round(n)))).join(', ');
}

function normalizeNonRoverCanonical(rawName) {
  const direct = readOwn(DYNAMIC_TO_CANONICAL_BASE, rawName);
  if (direct) return direct;
  if (Object.hasOwn(FEIXUN_DB.characters, rawName)) return rawName;
  const stripped = rawName.replace(TRAILING_BRACKET_RE, '').trim() || rawName;
  const strippedDirect = readOwn(DYNAMIC_TO_CANONICAL_BASE, stripped);
  if (strippedDirect) return strippedDirect;
  if (Object.hasOwn(FEIXUN_DB.characters, stripped)) return stripped;
  return resolveCanonicalActorName(stripped) || stripped;
}

function extractMonogram(name) {
  const match = stripOuterPairedQuotes(String(name || '').trim()).match(/[\u4e00-\u9fffA-Za-z0-9]/);
  return match ? match[0].toUpperCase() : '?';
}

function resolveActiveCustomAsset(customEntry) {
  if (!customEntry || typeof customEntry !== 'object') return { customUrl: '', customIdbKey: '' };
  const favs = Array.isArray(customEntry.favorites) ? customEntry.favorites : [];
  const activeFav = customEntry.activeFavoriteId ? favs.find((f) => f && f.id === customEntry.activeFavoriteId) || null : null;
  return {
    customUrl: String(activeFav?.url || customEntry.customUrl || customEntry.url || '').trim(),
    customIdbKey: String(activeFav?.idbKey || customEntry.idbKey || '').trim(),
  };
}

function resolvePlayerRoverVariant(ctx, customEntry) {
  if (customEntry?.formId === 'male' || customEntry?.dynamicRole === '漂泊者【男】') return 'm';
  if (customEntry?.formId === 'female' || customEntry?.dynamicRole === '漂泊者【女】') return 'f';
  return ctx.roverVariant;
}

function buildRoverAssetPools(variant, staticSource = 'alt1') {
  const assets = ROVER_OFFICIAL_ASSETS[variant] || null;
  if (!assets) return { videoRole: '', videoUrls: [], alt1Url: '', alt2Url: '', standingUrls: [], avatarUrls: [], staticUrls: [] };
  const standingUrls = dedupeUrls(assets.standingPaths.flatMap((p) => buildGithubAssetUrls(p)));
  const avatarUrls = dedupeUrls(assets.avatarPaths.flatMap((p) => buildGithubAssetUrls(p)));
  const alt1Url = assets.r2CgChar ? buildR2Alt1Url(assets.r2CgChar, '默认') : '';
  const alt2Url = assets.r2CgChar ? buildR2Alt2Url(assets.r2CgChar, '默认') : '';
  return {
    videoRole: assets.dynamicRole,
    videoUrls: buildWuwaDynamicVideoUrls(assets.dynamicRole),
    alt1Url, alt2Url, standingUrls, avatarUrls,
    staticUrls: buildOrderedStaticUrls({ alt1Url, alt2Url, standingUrls, avatarUrls }, staticSource),
  };
}

function resolveFormSelection(rawName, canonicalKey, plotWeight) {
  const forms = readOwn(WUWA_CHAR_FORMS, canonicalKey) || [];
  if (!forms.length) return { forms, matchedForm: null };
  const unwrapped = stripOuterPairedQuotes(rawName);
  if (canonicalKey === '秧秧' && (unwrapped === '秧秧【玄翎】' || unwrapped === '玄翎' || isYangyangXuanling(unwrapped, plotWeight))) {
    return { forms, matchedForm: forms[1] || null };
  }
  const directDyn = DYNAMIC_ROLE_SET.has(unwrapped) ? unwrapped : readOwn(WUWA_DYNAMIC_ROLE_ALIASES, unwrapped) || '';
  if (directDyn) {
    const byDyn = forms.find((f) => f.dynamicRole === directDyn) || null;
    if (byDyn) return { forms, matchedForm: byDyn };
  }
  const suffixMatch = unwrapped.match(FORM_SUFFIX_EXTRACT_RE);
  const suffix = (suffixMatch?.[1] || suffixMatch?.[2] || suffixMatch?.[3] || '').trim();
  const matchedForm =
    forms.find((f) => f.id !== 'default' && (f.label === unwrapped || (suffix && (f.label === suffix || f.dynamicRole === suffix)))) || null;
  return { forms, matchedForm };
}

function resolveNonRoverPools(rawName, canonicalKey, activeForm, customEntry, staticSource = 'alt1') {
  let videoRole = activeForm?.dynamicRole && DYNAMIC_ROLE_SET.has(activeForm.dynamicRole) ? activeForm.dynamicRole : '';
  if (!videoRole) {
    const dynKey = pickMapKey(canonicalKey, rawName, DYNAMIC_ROLE_MAP);
    const aliasKey = !dynKey ? pickMapKey(canonicalKey, rawName, WUWA_DYNAMIC_ROLE_ALIASES) : '';
    videoRole = dynKey || (aliasKey ? WUWA_DYNAMIC_ROLE_ALIASES[aliasKey] : '');
  }
  if (customEntry?.dynamicRole && DYNAMIC_ROLE_SET.has(customEntry.dynamicRole)) videoRole = customEntry.dynamicRole;

  const r2Key = pickMapKey(canonicalKey, rawName, WUWA_R2_ALT2_MAP);
  const r2Entry = r2Key ? WUWA_R2_ALT2_MAP[r2Key] : null;
  let r2Form = activeForm?.r2Form || r2Entry?.defaultForm || '默认';
  if (r2Entry && customEntry?.r2Form && r2Entry.forms.includes(customEntry.r2Form)) r2Form = customEntry.r2Form;
  const alt1Url = r2Entry ? buildR2Alt1Url(r2Entry.cgChar, r2Form) : '';
  const alt2Url = r2Entry ? buildR2Alt2Url(r2Entry.cgChar, r2Form) : '';

  const standingPaths = [];
  if (activeForm?.standingPath) standingPaths.push(activeForm.standingPath);
  const sKey = pickMapKey(canonicalKey, rawName, WUWA_STANDING_ILLUS_MAP);
  if (sKey) standingPaths.push(WUWA_STANDING_ILLUS_MAP[sKey]);

  const avatarSrcs = [];
  if (canonicalKey === '秧秧' && activeForm?.id === 'xuanling') avatarSrcs.push(FX_YY_NEW_AVATAR);
  const fxKey = pickMapKey(canonicalKey, rawName, FEIXUN_DB.characters);
  const exKey = pickMapKey(canonicalKey, rawName, WUWA_EXTRA_AVATAR_MAP);
  const fxAv = fxKey ? String(FEIXUN_DB.characters[fxKey]?.avatar || '').trim() : '';
  if (fxAv && !(exKey && /^blob:/i.test(fxAv))) avatarSrcs.push(fxAv);
  if (exKey) avatarSrcs.push(WUWA_EXTRA_AVATAR_MAP[exKey]);

  const standingUrls = dedupeUrls(standingPaths.flatMap((p) => buildGithubAssetUrls(p)));
  const avatarUrls = dedupeUrls(avatarSrcs.flatMap((s) => buildGithubAssetUrls(s)));
  const videoUrls = videoRole && DYNAMIC_ROLE_SET.has(videoRole) ? buildWuwaDynamicVideoUrls(videoRole) : [];
  return {
    videoRole, videoUrls, alt1Url, alt2Url, standingUrls, avatarUrls,
    staticUrls: buildOrderedStaticUrls({ alt1Url, alt2Url, standingUrls, avatarUrls }, staticSource),
  };
}

function selectMediaTier({ ownerKind, roverVariant, mode, customUrl, customIdbKey, truth, dynamicEnabled, pools }) {
  const hasVideo = pools.videoUrls.length > 0;
  if ((mode === 'custom-upload' || mode === 'custom-url') && (customUrl || customIdbKey)) {
    return { mediaKind: 'image', sourceTag: '已自定义', isUserProvidedAvatar: true, staticUrls: dedupeUrls([customUrl, ...pools.staticUrls]) };
  }
  if (mode === 'monogram') return { mediaKind: 'monogram', sourceTag: '已自定义', isUserProvidedAvatar: false, staticUrls: [] };
  if (mode === 'feixun-user' && truth.fxUserAvatar) {
    return { mediaKind: 'image', sourceTag: '已自定义', isUserProvidedAvatar: true, staticUrls: dedupeUrls([truth.fxUserAvatar, ...pools.staticUrls]) };
  }
  if (mode === 'persona' && truth.personaAvatarUrl) {
    return { mediaKind: 'image', sourceTag: '已自定义', isUserProvidedAvatar: true, staticUrls: dedupeUrls([truth.personaAvatarUrl, ...pools.staticUrls]) };
  }
  if (mode === 'dynamic' && hasVideo) return { mediaKind: 'video', sourceTag: '动态', isUserProvidedAvatar: false, staticUrls: pools.staticUrls };
  if (mode === 'alt1' && (customUrl || pools.alt1Url)) {
    return { mediaKind: 'image', sourceTag: '已自定义', isUserProvidedAvatar: false, staticUrls: dedupeUrls([customUrl, pools.alt1Url, pools.alt2Url, ...pools.standingUrls, ...pools.avatarUrls]) };
  }
  if (mode === 'alt2' && (customUrl || pools.alt2Url)) {
    return { mediaKind: 'image', sourceTag: '已自定义', isUserProvidedAvatar: false, staticUrls: dedupeUrls([customUrl, pools.alt2Url, pools.alt1Url, ...pools.standingUrls, ...pools.avatarUrls]) };
  }
  if (mode === 'standing' && (customUrl || pools.standingUrls.length > 0)) {
    return { mediaKind: 'image', sourceTag: '已自定义', isUserProvidedAvatar: false, staticUrls: dedupeUrls([customUrl, ...pools.standingUrls, pools.alt1Url, pools.alt2Url, ...pools.avatarUrls]) };
  }
  if (mode === 'avatar' && (customUrl || pools.avatarUrls.length > 0)) {
    return { mediaKind: 'image', sourceTag: '已自定义', isUserProvidedAvatar: false, staticUrls: dedupeUrls([customUrl, ...pools.avatarUrls, pools.alt1Url, pools.alt2Url, ...pools.standingUrls]) };
  }

  if (ownerKind === 'player') {
    if (truth.allowCanonRoverVisualForPlayer && (roverVariant === 'f' || roverVariant === 'm')) {
      if (dynamicEnabled && hasVideo) {
        return { mediaKind: 'video', sourceTag: '动态', isUserProvidedAvatar: false, staticUrls: pools.staticUrls };
      }
      return pools.staticUrls.length > 0
        ? { mediaKind: 'image', sourceTag: '', isUserProvidedAvatar: false, staticUrls: pools.staticUrls }
        : { mediaKind: 'monogram', sourceTag: '', isUserProvidedAvatar: false, staticUrls: [] };
    }
    if (truth.personaAvatarUrl) {
      return { mediaKind: 'image', sourceTag: '', isUserProvidedAvatar: true, staticUrls: [truth.personaAvatarUrl] };
    }
    return { mediaKind: 'monogram', sourceTag: '', isUserProvidedAvatar: false, staticUrls: [] };
  }

  if (ownerKind === 'npc-rover') {
    if ((roverVariant === 'f' || roverVariant === 'm') && dynamicEnabled && hasVideo) {
      return { mediaKind: 'video', sourceTag: '动态', isUserProvidedAvatar: false, staticUrls: pools.staticUrls };
    }
    return pools.staticUrls.length > 0
      ? { mediaKind: 'image', sourceTag: '', isUserProvidedAvatar: false, staticUrls: pools.staticUrls }
      : { mediaKind: 'monogram', sourceTag: '', isUserProvidedAvatar: false, staticUrls: [] };
  }

  if (dynamicEnabled && hasVideo) return { mediaKind: 'video', sourceTag: '动态', isUserProvidedAvatar: false, staticUrls: pools.staticUrls };
  return pools.staticUrls.length > 0
    ? { mediaKind: 'image', sourceTag: '', isUserProvidedAvatar: false, staticUrls: pools.staticUrls }
    : { mediaKind: 'monogram', sourceTag: '', isUserProvidedAvatar: false, staticUrls: [] };
}

function clampNum(val, min, max, fallback) {
  const n = val !== undefined && val !== null && val !== '' ? Number(val) : NaN;
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

export function resolveDialogueSpeakerProfile(rawSpeaker, options = {}) {
  const rawName = String(rawSpeaker || '').trim();
  const dynamicEnabled = options?.dynamicEnabled !== false;
  const effectiveStaticSource = dynamicEnabled ? 'alt1' : String(options?.defaultStaticSource || 'alt1').trim() || 'alt1';
  const directW = Number(options?.plotWeight);
  const plotWeight = Number.isFinite(directW) && directW > 0 ? directW : resolvePlotWeightFromStat(options?.mvuSnapshot);
  const customAvatars = options?.customAvatars && typeof options.customAvatars === 'object' ? options.customAvatars : {};
  const ctx = resolveSpeakerContext(rawName, options);
  const { truth } = ctx;

  const canonicalKey = ctx.ownerKind === 'role' ? normalizeNonRoverCanonical(rawName) : ctx.canonicalKey;
  const actorKey = ctx.isPlayer ? PLAYER_DIALOGUE_KEY : canonicalKey || rawName;
  const isPlayerPlaceholder = rawName === PLAYER_DIALOGUE_KEY || rawName === '玩家' || rawName === '{{user}}' || /^user$/i.test(rawName);
  const displayName = isPlayerPlaceholder
    ? truth.cleanUserName || truth.profileName || truth.mvuPlayerName || '漂泊者'
    : rawName || canonicalKey;

  const customEntry = ctx.isPlayer
    ? readOwn(customAvatars, PLAYER_DIALOGUE_KEY) || readOwn(customAvatars, '漂泊者') || null
    : ctx.ownerKind === 'npc-rover'
      ? readOwn(customAvatars, canonicalKey) || readOwn(customAvatars, rawName) || null
      : readOwn(customAvatars, rawName) || readOwn(customAvatars, canonicalKey) || readOwn(customAvatars, resolveCanonicalActorKey(rawName, customAvatars)) || null;

  const { customUrl, customIdbKey } = resolveActiveCustomAsset(customEntry);
  const mode = String(customEntry?.mode || 'default').trim() || 'default';

  let forms = [];
  let activeForm = null;
  let effectiveVariant = ctx.roverVariant;
  let pools;
  if (ctx.ownerKind === 'player') {
    effectiveVariant = resolvePlayerRoverVariant(ctx, customEntry);
    const shouldBuildRover = ctx.allowCanonRoverVisual || customEntry?.formId === 'male' || customEntry?.formId === 'female';
    pools = shouldBuildRover
      ? buildRoverAssetPools(effectiveVariant, effectiveStaticSource)
      : { videoRole: '', videoUrls: [], alt1Url: '', alt2Url: '', standingUrls: [], avatarUrls: [], staticUrls: [] };
  } else if (ctx.ownerKind === 'npc-rover') {
    pools = buildRoverAssetPools(effectiveVariant, effectiveStaticSource);
  } else {
    const formSel = resolveFormSelection(rawName, canonicalKey, plotWeight);
    forms = formSel.forms;
    activeForm = (customEntry?.formId && forms.find((f) => f.id === customEntry.formId)) || formSel.matchedForm;
    pools = resolveNonRoverPools(rawName, canonicalKey, activeForm, customEntry, effectiveStaticSource);
  }

  const tier = selectMediaTier({
    ownerKind: ctx.ownerKind, roverVariant: effectiveVariant, mode, customUrl, customIdbKey, truth, dynamicEnabled, pools,
  });

  const accentLookupKey = ctx.ownerKind !== 'role'
    ? effectiveVariant === 'f' ? ROVER_KEY_FEMALE : effectiveVariant === 'm' ? ROVER_KEY_MALE : '漂泊者'
    : canonicalKey;
  const accentRgb =
    normalizeRgbTuple(customEntry?.accentRgb || customEntry?.accentHex) ||
    (pools.videoRole && WUWA_CHAR_ACCENT_RGB[pools.videoRole]) ||
    WUWA_CHAR_ACCENT_RGB[pickMapKey(accentLookupKey, rawName, WUWA_CHAR_ACCENT_RGB)] ||
    (ctx.isPlayer ? DEFAULT_PLAYER_ACCENT_RGB : DEFAULT_ACTOR_ACCENT_RGB);

  const focalX = Math.round(clampNum(customEntry?.focalX, 0, 100, 50));
  const defaultFocalY = tier.mediaKind === 'video' ? 12 : 15;
  const focalY = Math.round(clampNum(customEntry?.focalY, 0, 100, defaultFocalY));
  const zoom = Math.round(clampNum(customEntry?.zoom, 1, 4, 1) * 100) / 100;
  const formLabel = activeForm && activeForm.id !== 'default' ? activeForm.label : '';
  const hasDynamicAsset = pools.videoUrls.length > 0;

  return {
    rawSpeaker: rawName, rawName, displayName, canonicalKey, actorKey,
    isPlayer: ctx.isPlayer, ownerKind: ctx.ownerKind, playerMode: ctx.playerMode, roverVariant: effectiveVariant,
    formLabel, accentRgb, accentHex: rgbTupleToHex(accentRgb), monogram: extractMonogram(displayName),
    mediaKind: tier.mediaKind, preferredType: tier.mediaKind, sourceTag: tier.sourceTag, sourceBadge: tier.sourceTag,
    isUserProvidedAvatar: Boolean(tier.isUserProvidedAvatar),
    hasDynamicAsset, videoRole: pools.videoRole, dynamicRole: pools.videoRole,
    videoUrls: pools.videoUrls, dynamicVideoUrls: pools.videoUrls, dynamicPosterUrls: [],
    alt1Url: pools.alt1Url, alt2Url: pools.alt2Url, standingUrls: [...pools.standingUrls], avatarUrls: [...pools.avatarUrls],
    staticUrls: tier.staticUrls, staticFallbackUrls: tier.staticUrls,
    customIdbKey, customUrl, focalX, focalY, zoom, activeMode: mode, forms, customEntry,
  };
}

/** 将外部输入名称归一为可编辑规范键（避免产生重复/幽灵槽位） */
export function resolveEditableActorKey(rawInput, options = {}) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  if (trimmed === PLAYER_DIALOGUE_KEY || trimmed === '我' || trimmed === '主角' || trimmed === '玩家' || trimmed === '{{user}}' || /^user$/i.test(trimmed)) return PLAYER_DIALOGUE_KEY;
  const unwrapped = stripOuterPairedQuotes(trimmed);
  const truth = extractRoverTruth(options);
  const isPlayerSelfName = Boolean(
    (truth.cleanUserName && trimmed === truth.cleanUserName) ||
    (truth.profileName && trimmed === truth.profileName) ||
    (truth.mvuPlayerName && trimmed === truth.mvuPlayerName)
  );
  if (isPlayerSelfName && (!ROVER_SPEAKER_ALIASES.has(unwrapped) || (!truth.npcRoverExists && truth.playerIsRover))) {
    return PLAYER_DIALOGUE_KEY;
  }
  if (unwrapped === '漂泊者' || unwrapped === '阿漂') {
    if (!truth.npcRoverExists && truth.playerIsRover) return PLAYER_DIALOGUE_KEY;
    const speakerCtx = resolveSpeakerContext(trimmed, options);
    if (speakerCtx.ownerKind === 'npc-rover' && (speakerCtx.canonicalKey === ROVER_KEY_MALE || speakerCtx.canonicalKey === ROVER_KEY_FEMALE)) {
      return speakerCtx.canonicalKey;
    }
    return PLAYER_DIALOGUE_KEY;
  }
  if (ROVER_SPEAKER_ALIASES.has(unwrapped) || unwrapped === 'NPC漂泊者') {
    const explicitG = getExplicitRoverVariant(unwrapped);
    if (explicitG === 'm') return ROVER_KEY_MALE;
    if (explicitG === 'f') return ROVER_KEY_FEMALE;
    const speakerCtx = resolveSpeakerContext(trimmed, options);
    if (speakerCtx.ownerKind === 'npc-rover' && (speakerCtx.canonicalKey === ROVER_KEY_MALE || speakerCtx.canonicalKey === ROVER_KEY_FEMALE)) {
      return speakerCtx.canonicalKey;
    }
    return trimmed;
  }
  return normalizeNonRoverCanonical(trimmed) || trimmed;
}

export function listCharacterAvatarPresets(charKey, options = {}) {
  return buildCharacterAvatarPresets(charKey, options, resolveDialogueSpeakerProfile);
}

export function listManageableDialogueActors(options = {}) {
  return buildManageableDialogueActors(options, {
    resolveProfileFn: resolveDialogueSpeakerProfile,
    normalizeNonRoverCanonical,
    dynamicToCanonicalBase: DYNAMIC_TO_CANONICAL_BASE,
  });
}
