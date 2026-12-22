/**
 * @file dialogue-avatar-presets.js
 * @description 角色与「我（主角）」可视化头像预设列表及可管理角色目录构造器（纯中文清爽标签，无内部黑话）
 */

import { ACTOR_ALIAS_GROUPS, resolveCanonicalActorKey, stripOuterPairedQuotes } from '../../../shared/contracts/actor-identity.js';
import { buildGithubAssetUrls } from '../../../shared/utils/github-assets.js';
import { FEIXUN_DB } from '../data/feixun-db.js';
import { CHAR_REGION_MAP, REGION_PARENT_MAP, ALL_REGIONS_TAG } from '../data/char-regions-extra.js';
import {
  PLAYER_DIALOGUE_KEY,
  ROVER_KEY_MALE,
  ROVER_KEY_FEMALE,
  ROVER_OFFICIAL_ASSETS,
  buildR2CgUrl,
  WUWA_DYNAMIC_ROLE_LIST,
  WUWA_DYNAMIC_ROLE_ALIASES,
  WUWA_R2_ALT2_MAP,
  WUWA_STANDING_ILLUS_MAP,
  WUWA_EXTRA_AVATAR_MAP,
  buildWuwaDynamicVideoUrls,
} from '../data/dialogue-avatars-data.js';
import { ROVER_SPEAKER_ALIASES, extractRoverTruth, resolveSpeakerContext } from './dialogue-rover-context.js';
import { resolveEffectiveAvatarMedia } from './dialogue-media-decision.js';

function formatAltFormLabel(r2Form, num = 1) {
  const n = num === 2 ? 2 : 1;
  if (!r2Form || r2Form === '默认') return `插图 ${n}`;
  const cleaned = r2Form.replace(/服饰$/, '').replace(/形态$/, '');
  return `插图${n} · ${cleaned}`;
}

function buildRoverGenderPresets(variant, { includeGenderSuffix = false, forceSquare = false } = {}) {
  const assets = ROVER_OFFICIAL_ASSETS[variant];
  if (!assets) return [];
  const shortTag = variant === 'm' ? '男漂' : '女漂';
  const formId = variant === 'm' ? 'male' : 'female';
  const standingUrls = assets.standingPaths.flatMap((p) => buildGithubAssetUrls(p));
  const avatarUrls = assets.avatarPaths.flatMap((p) => buildGithubAssetUrls(p));
  const videoUrls = buildWuwaDynamicVideoUrls(assets.dynamicRole);
  const sfx = includeGenderSuffix ? { formId } : {};
  const out = [];

  out.push({
    id: includeGenderSuffix ? `dynamic-${formId}` : 'dynamic', mode: 'dynamic', ...sfx,
    dynamicRole: assets.dynamicRole, label: includeGenderSuffix ? `${shortTag}动态` : '动态头像',
    mediaKind: 'video', avatarRatio: 'portrait', videoUrls, imageUrls: avatarUrls, focalY: forceSquare ? 4 : 12,
  });
  out.push({
    id: includeGenderSuffix ? `avatar-${formId}` : 'avatar', mode: 'avatar', ...sfx,
    label: includeGenderSuffix ? `${shortTag}头像` : '飞讯头像', mediaKind: 'image', avatarRatio: 'square', imageUrls: avatarUrls, focalY: 15,
  });
  if (assets.r2CgChar) {
    for (const num of [1, 2]) {
      const mode = num === 1 ? 'alt1' : 'alt2';
      out.push({
        id: includeGenderSuffix ? `${mode}-female` : mode, mode, ...sfx, r2Form: '默认',
        label: includeGenderSuffix ? `女漂插图${num}` : `插图 ${num}`,
        mediaKind: 'image', avatarRatio: 'portrait', imageUrls: [buildR2CgUrl(assets.r2CgChar, '默认', num)], focalY: 0,
      });
    }
  }
  out.push({
    id: includeGenderSuffix ? `standing-${formId}` : 'standing', mode: 'standing', ...sfx,
    label: includeGenderSuffix ? `${shortTag}立绘` : '官方立绘', mediaKind: 'image', avatarRatio: 'portrait', imageUrls: standingUrls, focalY: 12,
  });
  return out;
}

/**
 * 为头像弹窗生成可视化可选预设缩略图列表（按角色与当前存档上下文精准筛选）
 */
export function buildCharacterAvatarPresets(charKey, options, resolveProfileFn) {
  const key = String(charKey || '').trim();
  if (!key) return [];
  const cleanOpts = { ...options, customAvatars: {}, forceActorSlot: key !== PLAYER_DIALOGUE_KEY };
  const autoProfile = resolveProfileFn(key, cleanOpts);
  const forceSquare = Boolean(options?.forceSquare);
  const dynFocalY = forceSquare ? 4 : 12;
  const autoMedia = resolveEffectiveAvatarMedia(autoProfile, {
    stylePreset: options?.stylePreset || 'theater',
    dynamicEnabled: options?.dynamicEnabled !== false,
    defaultStaticSource: options?.defaultStaticSource || 'alt1',
    forceSquare,
  });
  const presets = [{
    id: 'auto', mode: 'default', label: autoMedia.autoLabel, mediaKind: autoMedia.mediaKind, avatarRatio: autoMedia.avatarRatio,
    ...(autoMedia.mediaKind === 'video' ? { videoRole: autoMedia.videoRole, videoUrls: autoMedia.videoUrls } : {}),
    imageUrls: autoMedia.staticUrls, focalY: autoMedia.focalY,
  }];

  if (key === PLAYER_DIALOGUE_KEY) {
    const truth = extractRoverTruth(options);
    if (truth.fxUserAvatar) {
      presets.push({ id: 'feixun-user', mode: 'feixun-user', label: '终端头像', mediaKind: 'image', avatarRatio: 'square', imageUrls: [truth.fxUserAvatar], focalY: 15 });
    }
    if (truth.personaAvatarUrl) {
      presets.push({ id: 'persona', mode: 'persona', label: '酒馆人设', mediaKind: 'image', avatarRatio: 'square', imageUrls: [truth.personaAvatarUrl], focalY: 15 });
    }
    if (truth.allowCanonRoverVisualForPlayer) {
      const order = truth.playerGender === 'f' ? ['f', 'm'] : ['m', 'f'];
      for (const v of order) presets.push(...buildRoverGenderPresets(v, { includeGenderSuffix: true, forceSquare }));
    }
    presets.push({ id: 'monogram', mode: 'monogram', label: '文字徽章', mediaKind: 'monogram', avatarRatio: 'square', focalY: 50 });
    return presets;
  }

  if (key === ROVER_KEY_MALE || key === ROVER_KEY_FEMALE) {
    presets.push(...buildRoverGenderPresets(key === ROVER_KEY_MALE ? 'm' : 'f', { forceSquare }));
    presets.push({ id: 'monogram', mode: 'monogram', label: '文字徽章', mediaKind: 'monogram', avatarRatio: 'square', focalY: 50 });
    return presets;
  }

  const forms = Array.isArray(autoProfile.forms) ? autoProfile.forms : [];
  if (forms.length > 0) {
    for (const form of forms) {
      if (!form.dynamicRole) continue;
      presets.push({
        id: `dynamic-${form.id}`, mode: 'dynamic', formId: form.id, dynamicRole: form.dynamicRole,
        label: form.id === 'default' ? '动态头像' : `动态 · ${form.label}`,
        mediaKind: 'video', avatarRatio: 'portrait', videoUrls: buildWuwaDynamicVideoUrls(form.dynamicRole), imageUrls: autoProfile.staticUrls, focalY: dynFocalY,
      });
    }
  } else if (autoProfile.hasDynamicAsset) {
    presets.push({
      id: 'dynamic', mode: 'dynamic', dynamicRole: autoProfile.videoRole, label: '动态头像',
      mediaKind: 'video', avatarRatio: 'portrait', videoUrls: autoProfile.videoUrls, imageUrls: autoProfile.staticUrls, focalY: dynFocalY,
    });
  }

  const r2Key = resolveCanonicalActorKey(autoProfile.canonicalKey || key, WUWA_R2_ALT2_MAP);
  const r2Entry = r2Key ? WUWA_R2_ALT2_MAP[r2Key] : null;
  if (r2Entry) {
    for (const r2Form of r2Entry.forms) {
      for (const num of [1, 2]) {
        const mode = num === 1 ? 'alt1' : 'alt2';
        presets.push({
          id: `${mode}-${r2Form}`, mode, r2Form,
          label: formatAltFormLabel(r2Form, num),
          mediaKind: 'image', avatarRatio: 'portrait', imageUrls: [buildR2CgUrl(r2Entry.cgChar, r2Form, num)], focalY: 0,
        });
      }
    }
  }

  if (forms.length > 0) {
    for (const form of forms) {
      if (!form.standingPath) continue;
      presets.push({
        id: `standing-${form.id}`, mode: 'standing', formId: form.id,
        label: form.id === 'default' ? '官方立绘' : `立绘 · ${form.label}`,
        mediaKind: 'image', avatarRatio: 'portrait', imageUrls: buildGithubAssetUrls(form.standingPath), focalY: 12,
      });
    }
  } else if (autoProfile.standingUrls.length > 0) {
    presets.push({ id: 'standing', mode: 'standing', label: '官方立绘', mediaKind: 'image', avatarRatio: 'portrait', imageUrls: autoProfile.standingUrls, focalY: 12 });
  }

  if (autoProfile.avatarUrls.length > 0) {
    presets.push({ id: 'avatar', mode: 'avatar', label: '飞讯头像', mediaKind: 'image', avatarRatio: 'square', imageUrls: autoProfile.avatarUrls, focalY: 15 });
  }
  presets.push({ id: 'monogram', mode: 'monogram', label: '文字徽章', mediaKind: 'monogram', avatarRatio: 'square', focalY: 50 });
  return presets;
}

function isMeaningfulCustomEntry(entry) {
  if (!entry || typeof entry !== 'object') return false;
  if (entry.mode && entry.mode !== 'default') return true;
  if (entry.formId || entry.r2Form || entry.accentHex || entry.accentRgb || entry.customUrl || entry.url || entry.idbKey) return true;
  return Array.isArray(entry.favorites) && entry.favorites.length > 0;
}

function buildActorSearchText(canonicalKey, displayName, truth, dynamicToCanonicalBase) {
  const tokens = [canonicalKey, displayName];
  if (canonicalKey === PLAYER_DIALOGUE_KEY) {
    tokens.push('我', '主角', '玩家', '漂泊者', truth.cleanUserName, truth.profileName, truth.mvuPlayerName);
  } else {
    const groupAliases = ACTOR_ALIAS_GROUPS[canonicalKey];
    if (groupAliases) tokens.push(...groupAliases);
    for (const [alias, dynTarget] of Object.entries(WUWA_DYNAMIC_ROLE_ALIASES)) {
      if (dynTarget === canonicalKey || dynamicToCanonicalBase[dynTarget] === canonicalKey) tokens.push(alias);
    }
    if (canonicalKey === ROVER_KEY_MALE) tokens.push('漂泊者', '男漂泊者', '男漂');
    if (canonicalKey === ROVER_KEY_FEMALE) tokens.push('漂泊者', '女漂泊者', '女漂');
  }
  return Array.from(new Set(tokens.map((t) => String(t || '').trim().toLowerCase()).filter(Boolean))).join(' ');
}

/** 构造可管理角色目录（置顶 __PLAYER__、独立男女漂泊者槽位、去重旧漂泊者键） */
export function buildManageableDialogueActors(options, { resolveProfileFn, normalizeNonRoverCanonical, dynamicToCanonicalBase }) {
  const truth = extractRoverTruth(options);
  const customAvatars = options?.customAvatars && typeof options.customAvatars === 'object' ? options.customAvatars : {};
  const mvuRoles = truth.rolesObj || {};
  const keySet = new Set([ROVER_KEY_MALE, ROVER_KEY_FEMALE]);
  const onSceneSet = new Set();

  const addActorKey = (raw) => {
    const k = String(raw || '').trim();
    if (!k || k === PLAYER_DIALOGUE_KEY || k === '玩家' || k === '{{user}}') return '';
    if (ROVER_SPEAKER_ALIASES.has(stripOuterPairedQuotes(k)) || k === 'NPC漂泊者') {
      const ctx = resolveSpeakerContext(k, options);
      if (ctx.ownerKind === 'npc-rover' && (ctx.canonicalKey === ROVER_KEY_MALE || ctx.canonicalKey === ROVER_KEY_FEMALE)) {
        keySet.add(ctx.canonicalKey);
        return ctx.canonicalKey;
      }
      return '';
    }
    const base = normalizeNonRoverCanonical(k);
    if (base && base !== '漂泊者') keySet.add(base);
    return base;
  };

  for (const k of Object.keys(FEIXUN_DB.characters || {})) addActorKey(k);
  for (const r of WUWA_DYNAMIC_ROLE_LIST) addActorKey(r);
  for (const k of Object.keys(WUWA_R2_ALT2_MAP)) if (k !== '女漂泊者') addActorKey(k);
  for (const k of Object.keys(WUWA_STANDING_ILLUS_MAP)) if (!k.includes('【') && !k.includes('（') && k !== '漂泊者') addActorKey(k);
  for (const k of Object.keys(WUWA_EXTRA_AVATAR_MAP)) if (!k.includes('【') && !k.includes('（')) addActorKey(k);
  for (const [roleKey, roleObj] of Object.entries(mvuRoles)) {
    if (!roleObj || typeof roleObj !== 'object') continue;
    const norm = addActorKey(roleKey);
    if (norm && roleObj['是否在场'] === true) onSceneSet.add(norm);
  }
  for (const k of Object.keys(customAvatars)) {
    if (!customAvatars[k]) continue;
    const trimmed = k.trim();
    if (!trimmed || trimmed === PLAYER_DIALOGUE_KEY || trimmed === '漂泊者' || (truth.cleanUserName && trimmed === truth.cleanUserName)) continue;
    addActorKey(trimmed);
  }

  const playerProfile = resolveProfileFn(PLAYER_DIALOGUE_KEY, options);
  const playerCustom = isMeaningfulCustomEntry(playerProfile.customEntry);
  const playerItem = {
    canonicalKey: PLAYER_DIALOGUE_KEY, actorKey: PLAYER_DIALOGUE_KEY,
    displayName: truth.cleanUserName || truth.profileName || truth.mvuPlayerName || '主角',
    region: '主角', parentRegion: '主角', isPinned: true, isPlayer: true,
    isCustomized: playerCustom, hasCustom: playerCustom, isOnScene: true,
    hasDynamic: playerProfile.hasDynamicAsset, hasAlt1: Boolean(playerProfile.alt1Url), hasAlt2: Boolean(playerProfile.alt2Url),
    mediaKind: playerProfile.mediaKind, sourceTag: playerProfile.sourceTag,
    videoUrls: playerProfile.videoUrls, previewUrls: playerProfile.staticUrls,
    searchText: buildActorSearchText(PLAYER_DIALOGUE_KEY, playerProfile.displayName, truth, dynamicToCanonicalBase),
    profile: playerProfile,
  };

  const items = [];
  for (const canonicalKey of keySet) {
    const profile = resolveProfileFn(canonicalKey, { ...options, forceActorSlot: true });
    const region = (CHAR_REGION_MAP[canonicalKey] || [])[0] || '';
    const parentRegion = region ? REGION_PARENT_MAP[region] || (region === ALL_REGIONS_TAG ? ALL_REGIONS_TAG : region) : '其他';
    const customized = isMeaningfulCustomEntry(profile.customEntry);
    items.push({
      canonicalKey, actorKey: canonicalKey, displayName: profile.displayName, region, parentRegion,
      isPinned: false, isPlayer: false, isCustomized: customized, hasCustom: customized,
      isOnScene: onSceneSet.has(canonicalKey), hasDynamic: profile.hasDynamicAsset,
      hasAlt1: Boolean(profile.alt1Url), hasAlt2: Boolean(profile.alt2Url),
      mediaKind: profile.mediaKind, sourceTag: profile.sourceTag,
      videoUrls: profile.videoUrls, previewUrls: profile.staticUrls,
      searchText: buildActorSearchText(canonicalKey, profile.displayName, truth, dynamicToCanonicalBase),
      profile,
    });
  }

  items.sort((a, b) => {
    if (a.isOnScene !== b.isOnScene) return a.isOnScene ? -1 : 1;
    if (a.isCustomized !== b.isCustomized) return a.isCustomized ? -1 : 1;
    if (a.hasDynamic !== b.hasDynamic) return a.hasDynamic ? -1 : 1;
    const aAlt = Boolean(a.hasAlt1 || a.hasAlt2);
    const bAlt = Boolean(b.hasAlt1 || b.hasAlt2);
    if (aAlt !== bAlt) return aAlt ? -1 : 1;
    const ab = Object.hasOwn(FEIXUN_DB.characters, a.canonicalKey);
    const bb = Object.hasOwn(FEIXUN_DB.characters, b.canonicalKey);
    if (ab !== bb) return ab ? -1 : 1;
    return a.displayName.localeCompare(b.displayName, 'zh-CN');
  });
  return [playerItem, ...items];
}
