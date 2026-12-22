/**
 * @file journey-assets.js
 * @description 漂泊行迹插画路径映射表与人物头像路径映射表（全量引用 GitHub 静态文件，零内联 Base64）
 */

import {
  isRoverActorAlias,
  isYangyangXuanling,
  normalizeGenderToVariant,
  resolveCanonicalActorKey,
  resolveRoverAvatarVariant,
} from '../../../shared/contracts/actor-identity.js';
import {
  AVATAR_PATHS,
  YANGYANG_XUANLING_AVATAR_PATH,
} from '../../../shared/contracts/character-assets.js';

export { YANGYANG_XUANLING_AVATAR_PATH };

export const JOURNEY_ART_PATHS = Object.freeze({
  'atlas-f': 'JourneyArt/atlas/atlas_rover_f.webp',
  'atlas-m': 'JourneyArt/atlas/atlas_rover_m.webp',
  T_TaskTreeMainModel01: 'JourneyArt/atlas/ribbon_model_01.webp',
  T_TaskTreeMainModel02: 'JourneyArt/atlas/ribbon_model_02.webp',
  bottom01: 'JourneyArt/atlas/bottom_terrain.webp',
  'rover-m': 'JourneyArt/atlas/rover_portrait_m.webp',
  'rover-f': 'JourneyArt/atlas/rover_portrait_f.webp',
  'scene-jin': 'JourneyArt/regions/scene_jinzhou.webp',
  'cover-jin': 'JourneyArt/regions/cover_jinzhou.webp',
  'seal-jin': 'JourneyArt/regions/seal_jinzhou.webp',
  'rom-jin': 'JourneyArt/regions/roman_01.webp',
  'scene-rina': 'JourneyArt/regions/scene_rinascita.webp',
  'cover-rina': 'JourneyArt/regions/cover_rinascita.webp',
  'seal-rina': 'JourneyArt/regions/seal_rinascita.webp',
  'rom-rina': 'JourneyArt/regions/roman_02.webp',
  'scene-lahai': 'JourneyArt/regions/scene_lahai_roi.webp',
  'cover-lahai': 'JourneyArt/regions/cover_lahai_roi.webp',
  'seal-lahai': 'JourneyArt/regions/seal_lahai_roi.webp',
  'rom-lahai': 'JourneyArt/regions/roman_03.webp',
  'scene-meng': 'JourneyArt/regions/scene_mengzhou.webp',
  'cover-meng': 'JourneyArt/regions/cover_mengzhou.webp',
  'seal-meng': 'JourneyArt/regions/seal_mengzhou.webp',
  'rom-meng': 'JourneyArt/regions/roman_04.webp',
  'scene-newfed': 'JourneyArt/regions/scene_new_federation.webp',
  'cover-newfed': 'JourneyArt/regions/cover_new_federation.webp',
  'seal-newfed': 'JourneyArt/regions/seal_new_federation.webp',
  'rom-newfed': 'JourneyArt/regions/roman_05.webp',
  'node-110000': 'JourneyArt/nodes/node_110000.webp',
  'node-110000-f': 'JourneyArt/nodes/node_110000_f.webp',
  'node-110030': 'JourneyArt/nodes/node_110030.webp',
  'node-110061': 'JourneyArt/nodes/node_110061.webp',
  'node-110061-f': 'JourneyArt/nodes/node_110061_f.webp',
  'node-120030': 'JourneyArt/nodes/node_120030.webp',
  'node-120030-f': 'JourneyArt/nodes/node_120030_f.webp',
  'node-110070': 'JourneyArt/nodes/node_110070.webp',
  'node-110070-f': 'JourneyArt/nodes/node_110070_f.webp',
  'node-120040': 'JourneyArt/nodes/node_120040.webp',
  'node-112000': 'JourneyArt/nodes/node_112000.webp',
  'node-112000-f': 'JourneyArt/nodes/node_112000_f.webp',
  'node-120050': 'JourneyArt/nodes/node_120050.webp',
  'node-110080': 'JourneyArt/nodes/node_110080.webp',
  'node-120060': 'JourneyArt/nodes/node_120060.webp',
  'node-120070': 'JourneyArt/nodes/node_120070.webp',
  'node-210000': 'JourneyArt/nodes/node_210000.webp',
  'node-210020': 'JourneyArt/nodes/node_210020.webp',
  'node-210020-f': 'JourneyArt/nodes/node_210020_f.webp',
  'node-210030': 'JourneyArt/nodes/node_210030.webp',
  'node-210030-f': 'JourneyArt/nodes/node_210030_f.webp',
  'node-220010': 'JourneyArt/nodes/node_220010.webp',
  'node-220010-f': 'JourneyArt/nodes/node_220010_f.webp',
  'node-220020': 'JourneyArt/nodes/node_220020.webp',
  'node-210040': 'JourneyArt/nodes/node_210040.webp',
  'node-210040-f': 'JourneyArt/nodes/node_210040_f.webp',
  'node-220040': 'JourneyArt/nodes/node_220040.webp',
  'node-220040-f': 'JourneyArt/nodes/node_220040_f.webp',
  'node-220050': 'JourneyArt/nodes/node_220050.webp',
  'node-210050': 'JourneyArt/nodes/node_210050.webp',
  'node-210050-f': 'JourneyArt/nodes/node_210050_f.webp',
  'node-210070': 'JourneyArt/nodes/node_210070.webp',
  'node-210080': 'JourneyArt/nodes/node_210080.webp',
  'node-210090': 'JourneyArt/nodes/node_210090.webp',
  'node-210110': 'JourneyArt/nodes/node_210110.webp',
  'node-210120': 'JourneyArt/nodes/node_210120.webp',
  'node-210120-f': 'JourneyArt/nodes/node_210120_f.webp',
  'node-310010': 'JourneyArt/nodes/node_310010.webp',
  'node-310010-f': 'JourneyArt/nodes/node_310010_f.webp',
  'node-310020': 'JourneyArt/nodes/node_310020.webp',
  'node-310020-f': 'JourneyArt/nodes/node_310020_f.webp',
  'node-310030': 'JourneyArt/nodes/node_310030.webp',
  'node-310030-f': 'JourneyArt/nodes/node_310030_f.webp',
  'node-311000': 'JourneyArt/nodes/node_311000.webp',
  'node-311000-f': 'JourneyArt/nodes/node_311000_f.webp',
  'node-310040': 'JourneyArt/nodes/node_310040.webp',
  'node-310040-f': 'JourneyArt/nodes/node_310040.webp',
  'node-312000': 'JourneyArt/nodes/node_312000.webp',
  'node-312000-f': 'JourneyArt/nodes/node_312000.webp',
  'node-310050': 'JourneyArt/nodes/node_310050.webp',
  'node-315000': 'JourneyArt/nodes/node_315000.webp',
  'node-315000-f': 'JourneyArt/nodes/node_315000_f.webp',
  'node-316000': 'JourneyArt/nodes/node_316000.webp',
  'node-410010': 'JourneyArt/nodes/node_410010.webp',
  'node-410010-f': 'JourneyArt/nodes/node_410010_f.webp',
  'node-410020': 'JourneyArt/nodes/node_410020.webp',
  'node-410020-f': 'JourneyArt/nodes/node_410020_f.webp',
  'node-410030': 'JourneyArt/nodes/node_410030.webp',
  'node-410030-f': 'JourneyArt/nodes/node_410030_f.webp',
  'node-410040': 'JourneyArt/nodes/node_410040.webp',
  'node-410050': 'JourneyArt/nodes/node_410050.webp',
  'node-510000': 'JourneyArt/nodes/node_510000.webp',
  'node-510010': 'JourneyArt/nodes/node_510010.webp',
  'node-510010-f': 'JourneyArt/nodes/node_510010_f.webp',
  'sq-fallen-leaves': 'JourneyArt/nodes/sq_fallen_leaves.webp',
  'sq-old-man-whale': 'JourneyArt/nodes/sq_old_man_whale.webp',
  'sq-old-man-whale-f': 'JourneyArt/nodes/sq_old_man_whale_f.webp',
  'sq-your-summer': 'JourneyArt/nodes/sq_your_summer.webp',
  'sq-zephyr-journey': 'JourneyArt/nodes/sq_zephyr_journey.webp',
  'sq-edgerunners': 'JourneyArt/nodes/sq_edgerunners.webp',
  'sq-moonlike-heart': 'JourneyArt/nodes/sq_moonlike_heart.webp',
});

export const ACTOR_AVATAR_PATHS = AVATAR_PATHS;

function normalizeVariant(roverVariant) {
  const s = String(roverVariant ?? 'm').trim().toLowerCase();
  if (s === 'f' || s === 'female' || s === '女' || s === '女性' || s === '女漂') return 'f';
  if (s === 'm' || s === 'male' || s === '男' || s === '男性' || s === '男漂') return 'm';
  return 'neutral';
}

function resolveArtKey(keyOrPath) {
  if (!keyOrPath) return '';
  const k = String(keyOrPath).trim();
  if (Object.hasOwn(JOURNEY_ART_PATHS, k)) return JOURNEY_ART_PATHS[k];
  if (Object.hasOwn(JOURNEY_ART_PATHS, `scene-${k}`)) return JOURNEY_ART_PATHS[`scene-${k}`];
  if (Object.hasOwn(JOURNEY_ART_PATHS, `cover-${k}`)) return JOURNEY_ART_PATHS[`cover-${k}`];
  if (k.startsWith('JourneyArt/')) return k;
  return '';
}

/**
 * 根据章节元数据与漂泊者性别变体解析章节题图相对路径
 * @param {string | { art?: string, femaleArt?: string, artF?: string, regionId?: string, region?: string } | null | undefined} meta
 * @param {'m' | 'f' | 'neutral'} [roverVariant='m']
 * @param {string} [regionFallbackKey='cover-jin']
 * @returns {string}
 */
export function getChapterArtPath(meta, roverVariant = 'm', regionFallbackKey = 'cover-jin') {
  const fallback = resolveArtKey(regionFallbackKey) || JOURNEY_ART_PATHS['cover-jin'];
  if (!meta) return fallback;
  if (typeof meta === 'string') return resolveArtKey(meta) || fallback;

  const variant = normalizeVariant(roverVariant);
  const femaleKey = meta.femaleArt || meta.artF;
  const regKey = meta.regionId || meta.region;
  if (variant === 'neutral' && femaleKey) {
    return (regKey && resolveArtKey(`scene-${regKey}`)) || fallback;
  }
  if (variant === 'f' && femaleKey) {
    return resolveArtKey(femaleKey) || resolveArtKey(meta.art) || fallback;
  }
  return resolveArtKey(meta.art) || fallback;
}

/**
 * 根据登场人物名称、漂泊者性别变体与可选上下文（角色自身性别、NPC漂泊者性别、剧情权重）解析头像相对路径
 * @param {string} name
 * @param {'m' | 'f' | 'neutral'} [roverVariant='m']
 * @param {{ actorGender?: string, npcRoverGender?: string, plotWeight?: number } | null} [opts=null]
 * @returns {string}
 */
export function getActorAvatarPath(name, roverVariant = 'm', opts = null) {
  const actor = String(name || '').trim();
  if (!actor) return '';
  if (isRoverActorAlias(actor)) {
    const variant = resolveRoverAvatarVariant(actor, {
      actorGender: opts?.actorGender,
      npcRoverGender: opts?.npcRoverGender,
      fallbackVariant: normalizeGenderToVariant(roverVariant),
    });
    if (variant === 'f') return JOURNEY_ART_PATHS['rover-f'];
    if (variant === 'm') return JOURNEY_ART_PATHS['rover-m'];
    return '';
  }
  if (isYangyangXuanling(actor, opts?.plotWeight)) {
    return YANGYANG_XUANLING_AVATAR_PATH;
  }
  const matchedKey = resolveCanonicalActorKey(actor, ACTOR_AVATAR_PATHS);
  return matchedKey ? ACTOR_AVATAR_PATHS[matchedKey] : '';
}
