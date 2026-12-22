import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PLAYER_DIALOGUE_KEY,
  ROVER_KEY_MALE,
  ROVER_KEY_FEMALE,
  DIALOGUE_STYLE_PRESETS,
  DIALOGUE_STATIC_SOURCES,
  WUWA_DYNAMIC_VIDEO_SLUG_MAP,
  WUWA_DYNAMIC_ROLE_LIST,
  WUWA_DYNAMIC_ROLE_ALIASES,
  WUWA_CHAR_FORMS,
  WUWA_CHAR_ACCENT_RGB,
  WUWA_R2_ALT2_MAP,
  WUWA_STANDING_ILLUS_MAP,
} from '../packages/terminal/data/dialogue-avatars-data.js';
import {
  OPAQUE_AVATAR_FILES,
  TRANSPARENT_AVATAR_FILES,
} from '../shared/contracts/character-assets.js';
import { FEIXUN_DB } from '../packages/terminal/data/feixun-db.js';
import {
  buildWuwaDynamicVideoUrls,
  buildWuwaDynamicPosterUrls,
  buildR2Alt1Url,
  buildR2Alt2Url,
  hexToRgbTuple,
  rgbTupleToHex,
  resolveDialogueSpeakerProfile,
  resolveEditableActorKey,
  listManageableDialogueActors,
  listCharacterAvatarPresets,
  getRoverContextSignature,
} from '../packages/terminal/core/dialogue-avatar-resolver.js';
import {
  getTavernUserPersonaAvatar,
  getChatProtagonistProfile,
  detectHostChatTheme,
  resolveDialogueTheme,
} from '../packages/terminal/core/host-env.js';
import {
  ALT1_STATIC_RE,
  ALT_STATIC_RE,
  PORTRAIT_STATIC_RE,
  getStaticSourcePriority,
  isTransparentStandingUrl,
  isTransparentAvatarUrl,
  isTransparentMediaUrl,
  isPortraitStaticUrl,
  resolveEffectiveAvatarMedia,
} from '../packages/terminal/core/dialogue-media-decision.js';
import {
  DEFAULT_DIALOGUE_BEAUTIFY_CFG,
  loadMiniappsConfig,
  peekDialogueBeautifyConfig,
  getDialogueBeautifyConfig,
  updateDialogueBeautifyConfig,
  setCustomDialogueAvatar,
  addDialogueAvatarFavorite,
  removeDialogueAvatarFavorite,
  clearCustomDialogueAvatar,
  deleteCustomAvatarBlob,
  teardownMiniappsStore,
} from '../packages/terminal/core/miniapps-store.js';
import { parseDialogueLine } from '../packages/terminal/core/dialogue-parser.js';
import {
  getLiveVideoBlobUrl,
  warmVideoInBackground,
  getLiveVideoPosterUrl,
  getCachedVideoPosterUrl,
  saveVideoPosterBlob,
  clearVideoCache,
  teardownDialogueMediaCache,
} from '../packages/terminal/core/dialogue-media-cache.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = path.resolve(__dirname, '../..');

function makeFakeMp4Buffer(size = 512) {
  const buf = new Uint8Array(size);
  // ISO BMFF ftyp box at offset 4..7
  buf[3] = 0x18;
  buf[4] = 0x66; buf[5] = 0x74; buf[6] = 0x79; buf[7] = 0x70;
  buf[8] = 0x69; buf[9] = 0x73; buf[10] = 0x6f; buf[11] = 0x6d;
  return buf.buffer;
}

test('dialogue-avatars-data: 77 self-hosted dynamic roles via buildGithubAssetUrls, pure Male/Female Rover split, zero upstream daofengpianlen refs', () => {
  assert.equal(PLAYER_DIALOGUE_KEY, '__PLAYER__');
  assert.equal(ROVER_KEY_MALE, '漂泊者（男）');
  assert.equal(ROVER_KEY_FEMALE, '漂泊者（女）');
  assert.deepEqual([...DIALOGUE_STYLE_PRESETS], ['theater', 'folio', 'bubble']);
  assert.deepEqual([...DIALOGUE_STATIC_SOURCES], ['alt1', 'alt2', 'standing', 'avatar']);
  assert.ok(buildR2Alt1Url('今汐').endsWith('/SFW/%E9%80%9A%E7%94%A8/1.webp'));
  assert.ok(buildR2Alt2Url('今汐').endsWith('/SFW/%E9%80%9A%E7%94%A8/2.webp'));
  assert.equal(WUWA_DYNAMIC_ROLE_LIST.length, 77);
  assert.equal(new Set(WUWA_DYNAMIC_ROLE_LIST).size, 77);
  assert.equal(Object.keys(WUWA_DYNAMIC_VIDEO_SLUG_MAP).length, 77);
  assert.equal(new Set(Object.values(WUWA_DYNAMIC_VIDEO_SLUG_MAP)).size, 77);

  // Self-hosted MP4 URLs routed 100% through daisenpodiesimple-dot/wuwa-release DynamicAvatars/<slug>.mp4
  const videoUrls = buildWuwaDynamicVideoUrls('今汐');
  assert.equal(videoUrls.length, 6);
  assert.ok(videoUrls.every((u) => u.includes('daisenpodiesimple-dot/wuwa-release')));
  assert.ok(videoUrls.every((u) => u.endsWith('/DynamicAvatars/jinxi.mp4')));
  assert.equal(videoUrls.some((u) => u.includes('daofengpianlen') || u.includes('Wuthering-Waves')), false);

  assert.ok(buildWuwaDynamicVideoUrls('卡提希娅【芙露德莉斯】')[0].endsWith('/DynamicAvatars/katixiya_fuludelisi.mp4'));
  assert.ok(buildWuwaDynamicVideoUrls('漂泊者【男】')[0].endsWith('/DynamicAvatars/rover_male.mp4'));
  assert.ok(buildWuwaDynamicVideoUrls('漂泊者【女】')[0].endsWith('/DynamicAvatars/rover_female.mp4'));
  assert.deepEqual(buildWuwaDynamicVideoUrls('不存在的动态角色'), []);

  for (const role of WUWA_DYNAMIC_ROLE_LIST) {
    const slug = WUWA_DYNAMIC_VIDEO_SLUG_MAP[role];
    assert.match(slug, /^[a-z0-9_]+$/, `expected ASCII slug for dynamic role: ${role}`);
    assert.ok(WUWA_CHAR_ACCENT_RGB[role], `missing accent RGB for dynamic role: ${role}`);
    const mp4Path = path.join(WORKSPACE_ROOT, 'DynamicAvatars', `${slug}.mp4`);
    assert.ok(fs.existsSync(mp4Path), `missing local DynamicAvatars/${slug}.mp4 for role: ${role}`);
    const head = Buffer.alloc(12);
    const fd = fs.openSync(mp4Path, 'r');
    try { fs.readSync(fd, head, 0, 12, 0); } finally { fs.closeSync(fd); }
    assert.equal(head.subarray(4, 8).toString('ascii'), 'ftyp', `invalid MP4 ftyp header: DynamicAvatars/${slug}.mp4`);
  }

  // Zero daofengpianlen references in dialogue-avatars-data.js & dialogue-dynamic-videos.js
  for (const rel of [
    'src_v2/packages/terminal/data/dialogue-avatars-data.js',
    'src_v2/packages/terminal/data/dialogue-dynamic-videos.js',
  ]) {
    const src = fs.readFileSync(path.join(WORKSPACE_ROOT, rel), 'utf8');
    assert.equal(src.includes('daofengpianlen'), false, `${rel} must have zero daofengpianlen refs`);
  }

  // Zero 404 日常.jpg poster URLs
  assert.deepEqual(buildWuwaDynamicPosterUrls('今汐'), []);

  // Male/Female Rover strict separation (no gender-ambiguous StandingIllus['漂泊者'] or mixed WUWA_CHAR_FORMS['漂泊者'])
  assert.equal(Object.hasOwn(WUWA_STANDING_ILLUS_MAP, '漂泊者'), false);
  assert.equal(Object.hasOwn(WUWA_CHAR_FORMS, '漂泊者'), false);
  assert.equal(WUWA_STANDING_ILLUS_MAP[ROVER_KEY_MALE], 'OpeningLogos/RoverMale.webp');
  assert.equal(WUWA_STANDING_ILLUS_MAP[ROVER_KEY_FEMALE], 'OpeningLogos/RoverFemale.webp');
  assert.equal(Object.hasOwn(WUWA_R2_ALT2_MAP, ROVER_KEY_MALE), false);
  assert.ok(WUWA_R2_ALT2_MAP[ROVER_KEY_FEMALE]);

  assert.equal(WUWA_DYNAMIC_ROLE_ALIASES['景燃'], '景然');
  assert.equal(WUWA_CHAR_ACCENT_RGB['漂泊者【男】'], '78, 152, 228');
  assert.equal(WUWA_CHAR_ACCENT_RGB['漂泊者（男）'], '78, 152, 228');
  assert.equal(WUWA_CHAR_ACCENT_RGB['漂泊者'], '88, 158, 226');
  assert.equal(WUWA_CHAR_ACCENT_RGB['漂泊者【女】'], '208, 178, 124');
  assert.equal(WUWA_CHAR_ACCENT_RGB['漂泊者（女）'], '208, 178, 124');
  assert.equal(hexToRgbTuple('#5EA5A4'), '94, 165, 164');
  assert.equal(rgbTupleToHex('94, 165, 164'), '#5ea5a4');
});

test('Rover Topology 1 & 2: Single Male/Female Rover (dynamic-first, unified static priority, zero female leak)', () => {
  // Case 1: Single Male Rover with default initvar (NPC漂泊者.是否存在: false, 性别: '女')
  const maleStat = {
    玩家: { 是否是漂泊者: true, 性别: '男' },
    世界: { NPC漂泊者: { 是否存在: false, 性别: '女' } },
  };
  const byRover = resolveDialogueSpeakerProfile('漂泊者', { mvuSnapshot: maleStat, userName: 'Nueve' });
  const byName = resolveDialogueSpeakerProfile('Nueve', { mvuSnapshot: maleStat, userName: 'Nueve' });
  for (const p of [byRover, byName]) {
    assert.equal(p.isPlayer, true);
    assert.equal(p.canonicalKey, PLAYER_DIALOGUE_KEY);
    assert.equal(p.actorKey, PLAYER_DIALOGUE_KEY);
    assert.equal(p.mediaKind, 'video', 'Male Rover plays official dynamic video first when dynamicEnabled');
    assert.equal(p.videoRole, '漂泊者【男】');
    assert.equal(p.sourceTag, '动态');
    assert.equal(p.accentRgb, '78, 152, 228');
    assert.ok(p.staticUrls[0].includes('OpeningLogos/RoverMale.webp'), 'canonical alt2->standing->avatar falls back to standing when alt2 missing');
    assert.ok(p.staticUrls.some((u) => u.includes('Avatars/rovermale.webp')), 'avatar remains in fallback chain');
    assert.ok(p.standingUrls[0].includes('OpeningLogos/RoverMale.webp'), 'standingUrls exposed for bust mode');
    assert.equal(p.staticUrls.some((u) => u.includes('piaobozhe.webp') || u.includes(encodeURIComponent('女漂泊者'))), false);
    assert.equal(p.staticUrls.some((u) => u.includes('%E6%97%A5%E5%B8%B8.jpg')), false);
    assert.equal(p.alt1Url, '');
    assert.equal(p.alt2Url, '');
  }
  assert.deepEqual(byRover.staticUrls, byName.staticUrls, '漂泊者 and userName must produce identical static chain');
  assert.equal(byRover.focalY, 12, 'Male Rover dynamic video default focalY must be 12');

  const maleStaticDefault = resolveDialogueSpeakerProfile('漂泊者', { mvuSnapshot: maleStat, userName: 'Nueve', dynamicEnabled: false });
  assert.equal(maleStaticDefault.mediaKind, 'image');
  assert.ok(maleStaticDefault.staticUrls[0].includes('OpeningLogos/RoverMale.webp'));
  const maleStaticMedia = resolveEffectiveAvatarMedia(maleStaticDefault, { stylePreset: 'theater', dynamicEnabled: false, forceSquare: false });
  assert.equal(maleStaticMedia.focalY, 12, 'Male Rover lacking alt2 falls back to standing bust (focalY: 12)');
  assert.equal(maleStaticMedia.useBustCutout, true);

  const maleStaticAvatar = resolveDialogueSpeakerProfile('漂泊者', { mvuSnapshot: maleStat, userName: 'Nueve', dynamicEnabled: false, defaultStaticSource: 'avatar' });
  assert.equal(maleStaticAvatar.mediaKind, 'image');
  assert.equal(maleStaticAvatar.focalY, 15, 'Static square avatar default focalY must be 15');
  assert.ok(maleStaticAvatar.staticUrls[0].includes('Avatars/rovermale.webp'));

  // Case 2: Single Female Rover -> dynamic video first (focalY: 12), canonical alt2->standing->avatar fallback chain
  const femaleStat = {
    玩家: { 是否是漂泊者: true, 性别: '女' },
    世界: { NPC漂泊者: { 是否存在: false, 性别: '男' } },
  };
  const fByRover = resolveDialogueSpeakerProfile('漂泊者', { mvuSnapshot: femaleStat, userName: 'Nueve' });
  const fByName = resolveDialogueSpeakerProfile('Nueve', { mvuSnapshot: femaleStat, userName: 'Nueve' });
  assert.equal(fByRover.isPlayer, true);
  assert.equal(fByRover.canonicalKey, PLAYER_DIALOGUE_KEY);
  assert.equal(fByRover.mediaKind, 'video');
  assert.equal(fByRover.videoRole, '漂泊者【女】');
  assert.equal(fByRover.focalY, 12);
  const fCustomFocal = resolveDialogueSpeakerProfile('漂泊者', {
    mvuSnapshot: femaleStat, userName: 'Nueve',
    customAvatars: { [PLAYER_DIALOGUE_KEY]: { mode: 'dynamic', focalY: 36 } },
  });
  assert.equal(fCustomFocal.focalY, 36, 'Explicit customEntry.focalY override must be preserved');
  assert.equal(fByRover.accentRgb, '208, 178, 124');
  assert.equal(fByRover.sourceTag, '动态');
  assert.ok(fByRover.alt1Url.endsWith('/SFW/%E9%80%9A%E7%94%A8/1.webp'));
  assert.ok(fByRover.alt2Url.endsWith('/SFW/%E9%80%9A%E7%94%A8/2.webp'));
  assert.ok(fByRover.staticUrls[0].endsWith('/SFW/%E9%80%9A%E7%94%A8/1.webp'), 'Female Rover canonical static chain starts with alt1');
  assert.ok(fByRover.staticUrls[1].endsWith('/SFW/%E9%80%9A%E7%94%A8/2.webp'), 'Female Rover canonical static chain falls back to alt2');
  assert.ok(fByRover.standingUrls[0].includes('OpeningLogos/RoverFemale.webp'));
  assert.ok(fByRover.avatarUrls[0].includes('Avatars/roverfemale.webp'));
  assert.deepEqual(fByRover.staticUrls, fByName.staticUrls);
});

test('Rover Topology 3: Unset / unknown gender NEVER leaks inactive NPC 性别="女"', () => {
  const unknownStat = {
    玩家: { 是否是漂泊者: true, 性别: '未知' },
    世界: { NPC漂泊者: { 是否存在: false, 性别: '女' } },
  };
  const p1 = resolveDialogueSpeakerProfile('漂泊者', { mvuSnapshot: unknownStat, userName: 'Nueve' });
  assert.equal(p1.isPlayer, true);
  assert.equal(p1.canonicalKey, PLAYER_DIALOGUE_KEY);
  assert.equal(p1.mediaKind, 'monogram');
  assert.deepEqual(p1.staticUrls, []);
  assert.equal(p1.videoRole, '');

  const p2 = resolveDialogueSpeakerProfile('漂泊者', {});
  assert.equal(p2.isPlayer, true);
  assert.equal(p2.mediaKind, 'monogram');
  assert.deepEqual(p2.staticUrls, []);
});

test('Rover Topology 4 & 5: Dual-Rover coexistence routes NPC Rover to left with strict gender match', () => {
  // Case 4: Male player Nueve + Female NPC Rover
  const dualMF = {
    玩家: { 是否是漂泊者: true, 性别: '男' },
    世界: { NPC漂泊者: { 是否存在: true, 性别: '女' } },
  };
  for (const spk of ['Nueve', '男漂泊者', '玩家', '{{user}}']) {
    const p = resolveDialogueSpeakerProfile(spk, { mvuSnapshot: dualMF, userName: 'Nueve' });
    assert.equal(p.isPlayer, true, `${spk} must be player`);
    assert.equal(p.canonicalKey, PLAYER_DIALOGUE_KEY);
    assert.equal(p.mediaKind, 'video');
    assert.equal(p.videoRole, '漂泊者【男】');
    assert.ok(p.staticUrls[0].includes('OpeningLogos/RoverMale.webp'));
    assert.ok(p.staticUrls.some((u) => u.includes('Avatars/rovermale.webp')));
  }
  for (const spk of ['漂泊者', '女漂泊者', '漂泊者（女）', 'NPC漂泊者']) {
    const p = resolveDialogueSpeakerProfile(spk, { mvuSnapshot: dualMF, userName: 'Nueve' });
    assert.equal(p.isPlayer, false, `${spk} must be left-side NPC Rover`);
    assert.equal(p.canonicalKey, ROVER_KEY_FEMALE);
    assert.equal(p.videoRole, '漂泊者【女】');
    assert.equal(p.mediaKind, 'video');
  }

  // Case 5: Female player Nueve + Male NPC Rover
  const dualFM = {
    玩家: { 是否是漂泊者: true, 性别: '女' },
    世界: { NPC漂泊者: { 是否存在: true, 性别: '男' } },
  };
  for (const spk of ['Nueve', '女漂泊者']) {
    const p = resolveDialogueSpeakerProfile(spk, { mvuSnapshot: dualFM, userName: 'Nueve' });
    assert.equal(p.isPlayer, true);
    assert.equal(p.canonicalKey, PLAYER_DIALOGUE_KEY);
    assert.equal(p.mediaKind, 'video');
    assert.equal(p.videoRole, '漂泊者【女】');
  }
  for (const spk of ['漂泊者', '男漂泊者', '漂泊者（男）']) {
    const p = resolveDialogueSpeakerProfile(spk, { mvuSnapshot: dualFM, userName: 'Nueve' });
    assert.equal(p.isPlayer, false);
    assert.equal(p.canonicalKey, ROVER_KEY_MALE);
    assert.equal(p.mediaKind, 'video');
    assert.equal(p.videoRole, '漂泊者【男】');
    assert.ok(p.staticUrls[0].includes('OpeningLogos/RoverMale.webp'));
    assert.ok(p.staticUrls.some((u) => u.includes('Avatars/rovermale.webp')));
    assert.equal(p.staticUrls.some((u) => u.includes('piaobozhe.webp') || u.includes('RoverFemale')), false);
  }
});

test('Rover Topology 6, 7, 8, 9, 10: Custom Rover / OC modes, fxUserAvatar & Persona avatar priority and default filtering', () => {
  // Case 6: 自定义漂泊者 NEVER gets canon Rover portrait
  const customRoverOpts = {
    mvuSnapshot: { 玩家: { 是否是漂泊者: true, 性别: '女' }, 世界: { NPC漂泊者: { 是否存在: false, 性别: '女' } } },
    chatProfile: { 模式: '自定义漂泊者' },
    userName: '夜澜',
  };
  const crMonogram = resolveDialogueSpeakerProfile('夜澜', customRoverOpts);
  assert.equal(crMonogram.isPlayer, true);
  assert.equal(crMonogram.mediaKind, 'monogram');
  assert.deepEqual(crMonogram.staticUrls, []);

  const crPersona = resolveDialogueSpeakerProfile('夜澜', { ...customRoverOpts, personaAvatarUrl: '/User Avatars/custom-oc.png' });
  assert.equal(crPersona.mediaKind, 'image');
  assert.equal(crPersona.staticUrls[0], '/User Avatars/custom-oc.png');

  // Case 10: Default SillyTavern persona avatars are filtered out
  const crDefaultPersona = resolveDialogueSpeakerProfile('夜澜', { ...customRoverOpts, personaAvatarUrl: '/User Avatars/user-default.png' });
  assert.equal(crDefaultPersona.mediaKind, 'monogram');

  // Case 9: 默认模式彻底解耦 fxUserAvatar（保留酒馆人设图），仅显式 mode='feixun-user' 才用终端头像，custom-url 仍最高优先
  const crFx = resolveDialogueSpeakerProfile('夜澜', {
    ...customRoverOpts,
    fxUserAvatar: 'data:image/webp;base64,AAAA',
    personaAvatarUrl: '/User Avatars/custom-oc.png',
  });
  assert.equal(crFx.staticUrls[0], '/User Avatars/custom-oc.png');
  assert.equal(crFx.isUserProvidedAvatar, true);

  const crExplicitFx = resolveDialogueSpeakerProfile('夜澜', {
    ...customRoverOpts,
    fxUserAvatar: 'data:image/webp;base64,AAAA',
    personaAvatarUrl: '/User Avatars/custom-oc.png',
    customAvatars: { [PLAYER_DIALOGUE_KEY]: { mode: 'feixun-user' } },
  });
  assert.equal(crExplicitFx.staticUrls[0], 'data:image/webp;base64,AAAA');
  assert.equal(crExplicitFx.isUserProvidedAvatar, true);
  assert.equal(crExplicitFx.sourceTag, '已自定义');

  const crOverride = resolveDialogueSpeakerProfile('夜澜', {
    ...customRoverOpts,
    fxUserAvatar: 'data:image/webp;base64,AAAA',
    customAvatars: { [PLAYER_DIALOGUE_KEY]: { mode: 'custom-url', customUrl: 'https://example.com/override.webp' } },
  });
  assert.equal(crOverride.staticUrls[0], 'https://example.com/override.webp');
  assert.equal(crOverride.sourceTag, '已自定义');
  assert.equal(crOverride.isUserProvidedAvatar, true);

  // Case 7: OC + NPC Rover
  const ocWithNpc = {
    mvuSnapshot: { 玩家: { 是否是漂泊者: false }, 世界: { NPC漂泊者: { 是否存在: true, 性别: '女' } } },
    chatProfile: { 模式: '共鸣者' },
    userName: '阿星',
  };
  assert.equal(resolveDialogueSpeakerProfile('阿星', ocWithNpc).isPlayer, true);
  assert.equal(resolveDialogueSpeakerProfile('阿星', ocWithNpc).mediaKind, 'monogram');
  const npcR = resolveDialogueSpeakerProfile('漂泊者', ocWithNpc);
  assert.equal(npcR.isPlayer, false);
  assert.equal(npcR.canonicalKey, ROVER_KEY_FEMALE);

  // Case 8: Pure OC whose Tavern name happens to be '漂泊者'
  const ocNamedRover = {
    mvuSnapshot: { 玩家: { 是否是漂泊者: false }, 世界: { NPC漂泊者: { 是否存在: false, 性别: '女' } } },
    chatProfile: { 模式: '完全自定义' },
    userName: '漂泊者',
  };
  const ocSelf = resolveDialogueSpeakerProfile('漂泊者', ocNamedRover);
  assert.equal(ocSelf.isPlayer, true);
  assert.equal(ocSelf.canonicalKey, PLAYER_DIALOGUE_KEY);
  assert.equal(ocSelf.mediaKind, 'monogram');
  assert.deepEqual(ocSelf.staticUrls, []);
});

test('Other 76 dynamic characters, v4.0 dynamic roster, clean sourceTag, and PR #32 aliases', () => {
  const chisa = resolveDialogueSpeakerProfile('朽叶千咲');
  assert.equal(chisa.canonicalKey, '千咲');
  assert.equal(chisa.mediaKind, 'video');
  assert.equal(chisa.sourceTag, '动态');
  assert.equal(chisa.videoUrls.length, 6);
  assert.ok(chisa.staticUrls[0].endsWith('/SFW/%E9%80%9A%E7%94%A8/1.webp'));
  assert.ok(chisa.staticUrls[1].endsWith('/SFW/%E9%80%9A%E7%94%A8/2.webp'));
  assert.equal(chisa.staticUrls.some((u) => u.includes('%E6%97%A5%E5%B8%B8.jpg')), false);

  const jingran = resolveDialogueSpeakerProfile('景燃');
  assert.equal(jingran.canonicalKey, '景燃');
  assert.equal(jingran.videoRole, '景然');
  assert.equal(jingran.mediaKind, 'video');
  assert.ok(jingran.staticUrls[0].includes('StandingIllus/jingran.webp'));
  assert.ok(jingran.staticUrls.some((u) => u.includes('Avatars/jingran.webp')));
  assert.equal(jingran.staticUrls.some((u) => u.includes('%E6%97%A5%E5%B8%B8.jpg')), false);

  const v4Roles = [
    ['塞谬塞', 'saimiusai', ['塞缪塞']],
    ['安娜', 'anna', []],
    ['格尔黛', 'geerdai', ['格爾黛']],
    ['爱普利', 'aipuli', ['愛普利']],
    ['砂', 'sha', ['潮砂']],
    ['艾娅', 'aiya', ['艾婭']],
    ['露希尔', 'luxier', ['露希爾']],
  ];
  const manageableActors = listManageableDialogueActors({});
  for (const [role, slug, aliases] of v4Roles) {
    for (const input of [role, ...aliases]) {
      const p = resolveDialogueSpeakerProfile(input);
      assert.equal(p.canonicalKey, role, `${input} 应归一为 ${role}`);
      assert.equal(p.mediaKind, 'video', `${input} 默认应优先启用动态头像`);
      assert.equal(p.hasDynamicAsset, true);
      assert.equal(p.sourceTag, '动态');
      assert.equal(p.videoRole, role);
      assert.equal(p.videoUrls.length, 6);
      assert.ok(p.videoUrls.every((u) => u.endsWith(`/DynamicAvatars/${slug}.mp4`)));
    }
    const actorItem = manageableActors.find((a) => a.canonicalKey === role);
    assert.ok(actorItem, `可管理角色列表应收录 4.0 角色 ${role}`);
    assert.equal(actorItem.hasDynamic, true);
    const presets = listCharacterAvatarPresets(role, {});
    assert.equal(presets[0]?.label, '自动 · 动态', `${role} 首项预设应为 自动 · 动态`);
    assert.ok(presets.some((t) => t.mode === 'dynamic' && t.videoUrls?.every((u) => u.endsWith(`/DynamicAvatars/${slug}.mp4`))), `${role} 应提供动态头像预设`);
  }

  const lucy = resolveDialogueSpeakerProfile('露西');
  assert.equal(lucy.mediaKind, 'image');
  assert.equal(lucy.sourceTag, '');

  const npc = resolveDialogueSpeakerProfile('巡尉');
  assert.equal(npc.mediaKind, 'monogram');
  assert.equal(npc.sourceTag, '');
  assert.equal(npc.monogram, '巡');

  const yyLate = resolveDialogueSpeakerProfile('秧秧', { plotWeight: 3503 });
  assert.equal(yyLate.videoRole, '秧秧【玄翎】');
  assert.equal(yyLate.formLabel, '玄翎');
});

test('Actor list, key isolation, visual presets (clean Chinese labels), and getRoverContextSignature', () => {
  const maleStat = {
    玩家: { 是否是漂泊者: true, 性别: '男' },
    世界: { NPC漂泊者: { 是否存在: false, 性别: '女' } },
    角色: { 朽叶千咲: { 是否在场: true } },
  };
  const customAvatars = {
    [PLAYER_DIALOGUE_KEY]: { mode: 'custom-url', customUrl: 'https://example.com/player.webp' },
    漂泊者: { mode: 'custom-url', customUrl: 'https://example.com/legacy.webp' },
  };
  const list = listManageableDialogueActors({ mvuSnapshot: maleStat, userName: 'Nueve', customAvatars });
  const keys = list.map((x) => x.canonicalKey);

  // __PLAYER__ pinned at [0], no legacy '漂泊者' duplicate
  assert.equal(list[0].canonicalKey, PLAYER_DIALOGUE_KEY);
  assert.equal(list[0].isPinned, true);
  assert.equal(list[0].isCustomized, true);
  assert.ok(list[0].searchText.includes('我') && list[0].searchText.includes('主角') && list[0].searchText.includes('漂泊者'));
  assert.equal(keys.includes('漂泊者'), false);
  assert.equal(keys.length, new Set(keys).size);

  // Male Rover card isolated from __PLAYER__ override and 100% pure male assets
  const maleCard = list.find((x) => x.canonicalKey === ROVER_KEY_MALE);
  assert.ok(maleCard);
  assert.equal(maleCard.isCustomized, false);
  assert.equal(maleCard.profile.alt2Url, '');
  assert.equal(maleCard.profile.forms.length, 0);
  assert.ok(maleCard.previewUrls[0].includes('OpeningLogos/RoverMale.webp'));
  assert.ok(maleCard.profile.standingUrls[0].includes('OpeningLogos/RoverMale.webp'));
  assert.ok(maleCard.profile.avatarUrls[0].includes('Avatars/rovermale.webp'));
  assert.equal(maleCard.previewUrls.some((u) => u.includes('piaobozhe.webp') || u.includes('RoverFemale')), false);

  // forceActorSlot isolation: editing 漂泊者（男） NEVER reroutes to __PLAYER__
  const forcedMale = resolveDialogueSpeakerProfile(ROVER_KEY_MALE, {
    mvuSnapshot: maleStat, userName: 'Nueve', customAvatars, forceActorSlot: true,
  });
  assert.equal(forcedMale.isPlayer, false);
  assert.equal(forcedMale.canonicalKey, ROVER_KEY_MALE);
  assert.equal(forcedMale.actorKey, ROVER_KEY_MALE);
  assert.equal(forcedMale.customEntry, null);

  // T3 Dual-Rover onScene detection for stat_data.角色['漂泊者'] (P1-7)
  const dualOnScene = listManageableDialogueActors({
    mvuSnapshot: {
      玩家: { 是否是漂泊者: true, 性别: '男' },
      世界: { NPC漂泊者: { 是否存在: true, 性别: '女' } },
      角色: { 漂泊者: { 是否在场: true, 性别: '女' } },
    },
    userName: 'Nueve',
  });
  const npcFemaleItem = dualOnScene.find((x) => x.canonicalKey === ROVER_KEY_FEMALE);
  assert.equal(npcFemaleItem?.isOnScene, true);
  assert.equal(dualOnScene.some((x) => x.canonicalKey === '漂泊者'), false);

  // Presets: pure Male Rover presets, dynamic-first, zero 首字/通用2 jargon, dynamic auto label
  const malePresets = listCharacterAvatarPresets(ROVER_KEY_MALE, { mvuSnapshot: maleStat });
  assert.equal(malePresets[0].label, '自动 · 动态');
  assert.equal(malePresets[1].mode, 'dynamic');
  assert.equal(malePresets.some((t) => t.mode === 'alt1' || t.mode === 'alt2'), false);
  assert.equal(malePresets.some((t) => t.label.includes('通用2') || t.label.includes('首字')), false);
  assert.ok(malePresets.some((t) => t.mode === 'standing' && t.label === '官方立绘'));
  assert.ok(malePresets.some((t) => t.mode === 'monogram' && t.label === '文字徽章'));

  const maleStaticPresets = listCharacterAvatarPresets(ROVER_KEY_MALE, { mvuSnapshot: maleStat, dynamicEnabled: false });
  assert.equal(maleStaticPresets[0].label, '自动 · 立绘');
  const maleFolioStaticPresets = listCharacterAvatarPresets(ROVER_KEY_MALE, { mvuSnapshot: maleStat, stylePreset: 'folio', dynamicEnabled: false });
  assert.equal(maleFolioStaticPresets[0].label, '自动 · 立绘');
  const maleAvatarStaticPresets = listCharacterAvatarPresets(ROVER_KEY_MALE, { mvuSnapshot: maleStat, stylePreset: 'folio', dynamicEnabled: false, defaultStaticSource: 'avatar' });
  assert.equal(maleAvatarStaticPresets[0].label, '自动 · 头像');

  // Dynamic auto labels: 原著男漂传 fxUserAvatar/persona 仍优先动态，保留「终端头像」主动选项且零「自动 · 飞讯」；OC 传 persona 为「自动 · 人设」
  const playerFxPresets = listCharacterAvatarPresets(PLAYER_DIALOGUE_KEY, {
    mvuSnapshot: maleStat,
    fxUserAvatar: 'data:image/webp;base64,AA',
    dynamicEnabled: true,
  });
  assert.equal(playerFxPresets[0].label, '自动 · 动态');
  assert.equal(playerFxPresets[0].mediaKind, 'video');
  assert.equal(playerFxPresets.some((t) => t.mode === 'feixun-user' && t.label === '终端头像'), true);
  assert.equal(playerFxPresets.some((t) => t.label.includes('首字') || t.label === '自动 · 飞讯'), false);

  const canonPersonaPresets = listCharacterAvatarPresets(PLAYER_DIALOGUE_KEY, {
    mvuSnapshot: maleStat,
    personaAvatarUrl: '/User Avatars/oc.png',
    dynamicEnabled: true,
  });
  assert.equal(canonPersonaPresets[0].label, '自动 · 动态');

  const ocPersonaPresets = listCharacterAvatarPresets(PLAYER_DIALOGUE_KEY, {
    mvuSnapshot: { 玩家: { 是否是漂泊者: false, 性别: '男' }, 世界: { NPC漂泊者: { 是否存在: false } } },
    chatProfile: { 模式: '完全自定义' },
    personaAvatarUrl: '/User Avatars/oc.png',
  });
  assert.equal(ocPersonaPresets[0].label, '自动 · 人设');
  const npcMonogramPresets = listCharacterAvatarPresets('巡尉');
  assert.equal(npcMonogramPresets[0].label, '自动 · 徽章');

  // Presets for Jinxi & Yangyang: clean short labels, zero 通用2/首字
  const jinxiPresets = listCharacterAvatarPresets('今汐');
  assert.equal(jinxiPresets[0].label, '自动 · 动态');
  assert.ok(jinxiPresets.some((t) => t.mode === 'dynamic' && t.label === '动态头像'));
  assert.ok(jinxiPresets.some((t) => t.mode === 'alt1' && t.label === '插图 1'));
  assert.ok(jinxiPresets.some((t) => t.mode === 'alt2' && t.label === '插图 2'));
  assert.ok(jinxiPresets.some((t) => t.mode === 'alt1' && t.label === '插图1 · 桃夭灼灼'));
  assert.ok(jinxiPresets.some((t) => t.mode === 'alt2' && t.label === '插图2 · 桃夭灼灼'));
  assert.ok(jinxiPresets.some((t) => t.mode === 'monogram' && t.label === '文字徽章'));
  assert.equal(jinxiPresets.some((t) => t.label.includes('通用2') || t.label.includes('首字')), false);

  const jinxiStaticAlt1 = listCharacterAvatarPresets('今汐', { dynamicEnabled: false, defaultStaticSource: 'alt1' });
  assert.equal(jinxiStaticAlt1[0].label, '自动 · 插图1');
  const jinxiStaticAlt2 = listCharacterAvatarPresets('今汐', { dynamicEnabled: false, defaultStaticSource: 'alt2' });
  assert.equal(jinxiStaticAlt2[0].label, '自动 · 插图2');
  const jinxiStaticStanding = listCharacterAvatarPresets('今汐', { dynamicEnabled: false, defaultStaticSource: 'standing' });
  assert.equal(jinxiStaticStanding[0].label, '自动 · 立绘');
  const jinxiStaticAvatar = listCharacterAvatarPresets('今汐', { dynamicEnabled: false, defaultStaticSource: 'avatar' });
  assert.equal(jinxiStaticAvatar[0].label, '自动 · 头像');

  const yyPresets = listCharacterAvatarPresets('秧秧');
  assert.ok(yyPresets.some((t) => t.mode === 'alt1' && t.label === '插图1 · 玄翎'));
  assert.ok(yyPresets.some((t) => t.mode === 'alt2' && t.label === '插图2 · 玄翎'));
  assert.ok(yyPresets.some((t) => t.mode === 'standing' && t.label === '立绘 · 玄翎'));

  // resolveEditableActorKey (P1-5)
  const singleCtx = { mvuSnapshot: maleStat, userName: 'Nueve' };
  assert.equal(resolveEditableActorKey(PLAYER_DIALOGUE_KEY, singleCtx), PLAYER_DIALOGUE_KEY);
  assert.equal(resolveEditableActorKey('我', singleCtx), PLAYER_DIALOGUE_KEY);
  assert.equal(resolveEditableActorKey('主角', singleCtx), PLAYER_DIALOGUE_KEY);
  assert.equal(resolveEditableActorKey('玩家', singleCtx), PLAYER_DIALOGUE_KEY);
  assert.equal(resolveEditableActorKey('{{user}}', singleCtx), PLAYER_DIALOGUE_KEY);
  assert.equal(resolveEditableActorKey('Nueve', singleCtx), PLAYER_DIALOGUE_KEY);
  assert.equal(resolveEditableActorKey('漂泊者', singleCtx), PLAYER_DIALOGUE_KEY);
  assert.equal(resolveEditableActorKey('朽叶千咲', singleCtx), '千咲');
  assert.equal(resolveEditableActorKey('女漂泊者', singleCtx), ROVER_KEY_FEMALE);
  assert.equal(resolveEditableActorKey('男漂泊者', singleCtx), ROVER_KEY_MALE);
  assert.equal(resolveEditableActorKey('景然', singleCtx), '景燃');
  assert.equal(resolveEditableActorKey('  夜归巡尉  ', singleCtx), '夜归巡尉');
  const dualCtx = {
    mvuSnapshot: { 玩家: { 是否是漂泊者: true, 性别: '男' }, 世界: { NPC漂泊者: { 是否存在: true, 性别: '女' } } },
    userName: 'Nueve',
  };
  assert.equal(resolveEditableActorKey('漂泊者', dualCtx), ROVER_KEY_FEMALE);

  // Source-level copy red-line check: zero 首字 in dialogue-avatar-presets.js
  const presetsSrc = fs.readFileSync(path.join(WORKSPACE_ROOT, 'src_v2/packages/terminal/core/dialogue-avatar-presets.js'), 'utf8');
  assert.equal(presetsSrc.includes('首字'), false, 'dialogue-avatar-presets.js must not contain banned term 首字');

  // getRoverContextSignature: ignores unrelated MVU changes & default fxUserAvatar changes, reacts to gender/mode/plotWeight & explicit feixun-user
  const sigA = getRoverContextSignature({ mvuSnapshot: { ...maleStat, 玩家: { ...maleStat.玩家, 贝币: 100 } }, userName: 'Nueve', fxUserAvatar: 'https://a.example/1.webp' });
  const sigB = getRoverContextSignature({ mvuSnapshot: { ...maleStat, 玩家: { ...maleStat.玩家, 贝币: 9999 } }, userName: 'Nueve', fxUserAvatar: 'https://a.example/2.webp' });
  const sigC = getRoverContextSignature({ mvuSnapshot: { ...maleStat, 玩家: { ...maleStat.玩家, 性别: '女' } }, userName: 'Nueve' });
  const sigD = getRoverContextSignature({ mvuSnapshot: maleStat, userName: 'Nueve', plotWeight: 3600 });
  const sigFx1 = getRoverContextSignature({ mvuSnapshot: maleStat, userName: 'Nueve', fxUserAvatar: 'https://a.example/1.webp', customAvatars: { [PLAYER_DIALOGUE_KEY]: { mode: 'feixun-user' } } });
  const sigFx2 = getRoverContextSignature({ mvuSnapshot: maleStat, userName: 'Nueve', fxUserAvatar: 'https://a.example/2.webp', customAvatars: { [PLAYER_DIALOGUE_KEY]: { mode: 'feixun-user' } } });
  assert.equal(sigA, sigB);
  assert.notEqual(sigA, sigC);
  assert.notEqual(sigA, sigD);
  assert.notEqual(sigFx1, sigFx2);
});

test('host-env: getTavernUserPersonaAvatar filters default avatars & getChatProtagonistProfile reads safely', () => {
  const prevGetPersona = globalThis.getPersonaAvatarPath;
  const prevST = globalThis.SillyTavern;
  const prevGetVars = globalThis.getVariables;
  try {
    globalThis.getPersonaAvatarPath = () => 'User Avatars/user-default.png';
    globalThis.SillyTavern = { getContext: () => ({ user_avatar: 'ai4.png' }) };
    assert.equal(getTavernUserPersonaAvatar(), '');

    globalThis.getPersonaAvatarPath = () => 'User Avatars/my_rover.webp';
    assert.equal(getTavernUserPersonaAvatar(), '/User Avatars/my_rover.webp');

    globalThis.getPersonaAvatarPath = undefined;
    globalThis.SillyTavern = { getContext: () => ({ user_avatar: 'custom_oc.png' }) };
    assert.equal(getTavernUserPersonaAvatar(), '/User Avatars/custom_oc.png');

    globalThis.getVariables = () => ({ 主角档案: { 模式: '自定义漂泊者', 基础信息: { 姓名: '夜澜' } } });
    assert.equal(getChatProtagonistProfile()?.模式, '自定义漂泊者');

    globalThis.getVariables = () => { throw new Error('boom'); };
    assert.equal(getChatProtagonistProfile(), null);
  } finally {
    globalThis.getPersonaAvatarPath = prevGetPersona;
    globalThis.SillyTavern = prevST;
    globalThis.getVariables = prevGetVars;
  }
});

test('miniapps-store: defaults, legacy avatarStyle/frameStyle ignore, defaultStaticSource/forceSquare validation & 漂泊者->__PLAYER__ migration', async () => {
  const lsMap = new Map();
  const prevLS = globalThis.localStorage;
  try {
    globalThis.localStorage = {
      getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
      setItem: (k, v) => lsMap.set(k, String(v)),
      removeItem: (k) => lsMap.delete(k),
    };
    teardownMiniappsStore();
    assert.equal(DEFAULT_DIALOGUE_BEAUTIFY_CFG.enabled, true);
    assert.equal(DEFAULT_DIALOGUE_BEAUTIFY_CFG.stylePreset, 'theater');
    assert.equal(DEFAULT_DIALOGUE_BEAUTIFY_CFG.dynamicEnabled, true);
    assert.equal(DEFAULT_DIALOGUE_BEAUTIFY_CFG.defaultStaticSource, 'alt1');
    assert.equal(DEFAULT_DIALOGUE_BEAUTIFY_CFG.forceSquare, false);
    assert.equal(Object.hasOwn(DEFAULT_DIALOGUE_BEAUTIFY_CFG, 'avatarStyle'), false);
    assert.equal(Object.hasOwn(DEFAULT_DIALOGUE_BEAUTIFY_CFG, 'frameStyle'), false);

    // Empty storage defaults ON; explicit { enabled: false } stays OFF
    assert.equal(loadMiniappsConfig().dialogueBeautify.enabled, true);
    teardownMiniappsStore();
    lsMap.set('wuwa_miniapps_config_v1', JSON.stringify({ dialogueBeautify: { enabled: false } }));
    assert.equal(loadMiniappsConfig().dialogueBeautify.enabled, false);
    teardownMiniappsStore();

    // Legacy mirror migration: avatarStyle/frameStyle safely ignored, invalid defaultStaticSource -> alt2, forceSquare -> boolean, customAvatars['漂泊者'] -> '__PLAYER__'
    lsMap.set('wuwa_miniapps_config_v1', JSON.stringify({
      dialogueBeautify: {
        enabled: true,
        avatarStyle: 'bust',
        frameStyle: 'portrait',
        defaultStaticSource: 'unknown-source',
        forceSquare: 1,
        customAvatars: {
          漂泊者: { mode: 'custom-url', url: '/User Avatars/my_rover.png', focalX: 48, focalY: 28, zoom: 1.5 },
        },
      },
    }));
    const loaded = loadMiniappsConfig().dialogueBeautify;
    assert.equal(Object.hasOwn(loaded, 'avatarStyle'), false);
    assert.equal(Object.hasOwn(loaded, 'frameStyle'), false);
    assert.equal(loaded.defaultStaticSource, 'alt1');
    assert.equal(loaded.forceSquare, true);
    assert.equal(loaded.stylePreset, 'theater');
    assert.equal(Boolean(loaded.customAvatars['漂泊者']), false);
    assert.equal(loaded.customAvatars[PLAYER_DIALOGUE_KEY]?.customUrl, '/User Avatars/my_rover.png');
    assert.equal(loaded.customAvatars[PLAYER_DIALOGUE_KEY]?.zoom, 1.5);

    // Config updates for stylePreset / defaultStaticSource / forceSquare
    const updated = updateDialogueBeautifyConfig({ stylePreset: 'folio', defaultStaticSource: 'standing', forceSquare: false });
    assert.equal(updated.stylePreset, 'folio');
    assert.equal(updated.defaultStaticSource, 'standing');
    assert.equal(updated.forceSquare, false);

    // Favorites add (cap at 12) + remove fallback
    let cfg;
    for (let i = 1; i <= 14; i++) {
      cfg = addDialogueAvatarFavorite('今汐', { id: `fav_${i}`, label: `图${i}`, kind: 'url', url: `https://example.com/${i}.webp` });
    }
    assert.equal(cfg.customAvatars['今汐'].favorites.length, 12);
    assert.equal(cfg.customAvatars['今汐'].activeFavoriteId, 'fav_14');
    assert.equal(cfg.customAvatars['今汐'].customUrl, 'https://example.com/14.webp');

    const afterRemove = removeDialogueAvatarFavorite('今汐', 'fav_14');
    assert.equal(afterRemove.customAvatars['今汐'].favorites.length, 11);
    assert.equal(afterRemove.customAvatars['今汐'].activeFavoriteId, 'fav_13');

    const cleared = clearCustomDialogueAvatar('今汐');
    assert.equal(cleared.customAvatars['今汐'], undefined);

    const delRes = await deleteCustomAvatarBlob('');
    assert.equal(typeof delRes, 'boolean');
    assert.equal(delRes, false);

    // Ensure setCustomDialogueAvatar maps '漂泊者' -> '__PLAYER__'
    const mapped = setCustomDialogueAvatar('漂泊者', { mode: 'persona' });
    assert.equal(mapped.customAvatars[PLAYER_DIALOGUE_KEY]?.mode, 'persona');
    assert.equal(mapped.customAvatars['漂泊者'], undefined);
  } finally {
    teardownMiniappsStore();
    globalThis.localStorage = prevLS;
  }
});

test('dialogue-media-cache: non-blocking IDB accelerator wraps octet-stream MP4 as video/mp4 and never throws on failure', async () => {
  await clearVideoCache();
  assert.equal(getLiveVideoBlobUrl('今汐'), '');

  // Reject HTML 200 error page, succeed on second mirror returning application/octet-stream with ftyp magic
  const fakeMp4 = makeFakeMp4Buffer(512);
  let readyCallbackUrl = '';
  const mockFetch = async (url) => {
    if (url.includes('mirror1')) {
      return { ok: true, status: 200, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => new Uint8Array(300).buffer };
    }
    return { ok: true, status: 200, headers: new Headers({ 'content-type': 'application/octet-stream' }), arrayBuffer: async () => fakeMp4 };
  };
  const blobUrl = await warmVideoInBackground(
    '今汐',
    ['https://mirror1.example/a.mp4', 'https://mirror2.example/a.mp4'],
    (u) => { readyCallbackUrl = u; },
    { fetchFn: mockFetch, timeoutMs: 2000 }
  );
  assert.ok(blobUrl.startsWith('blob:'));
  assert.equal(readyCallbackUrl, blobUrl);
  assert.equal(getLiveVideoBlobUrl('今汐'), blobUrl);

  // All mirrors failing must resolve to '' cleanly without throwing
  const failRes = await warmVideoInBackground('不存在的角色', ['https://fail.example/x.mp4'], null, {
    fetchFn: async () => { throw new Error('network_down'); },
    timeoutMs: 1000,
  });
  assert.equal(failRes, '');
  teardownDialogueMediaCache();
});

test('dev_card worldbook entry: 11_📌正文美化（可关）[mvu_plot] exists, defaults ON, and obeys formatting red lines', () => {
  const wbPath = path.join(WORKSPACE_ROOT, 'dev_card/card/世界书/11_📌正文美化（可关）[mvu_plot].txt');
  const yamlPath = path.join(WORKSPACE_ROOT, 'dev_card/card/index.yaml');
  assert.equal(fs.existsSync(wbPath), true);

  const wbText = fs.readFileSync(wbPath, 'utf8');
  assert.equal(wbText.includes('——'), false, 'worldbook entry must contain zero em-dashes');
  assert.equal(wbText.includes('<%'), false, 'worldbook entry must contain zero EJS tags');
  assert.equal(wbText.includes('【动作'), false, 'Format 1B worldbook must not instruct 【动作】');
  assert.equal(wbText.includes('【后动作'), false, 'Format 1B worldbook must not instruct 【后动作】');
  assert.equal(wbText.includes('【轻拂袖角'), false, 'Format 1B worldbook must not contain bracket action examples');
  for (const banned of ['通用2', '立绘通用2', '首字', '阅读增强']) {
    assert.equal(wbText.includes(banned), false, `worldbook entry must not contain banned term: ${banned}`);
  }
  assert.ok(wbText.includes('姓名「台词」'), 'Format 1B worldbook must specify 姓名「台词」');
  assert.ok(wbText.includes('今汐') && wbText.includes('秧秧') && wbText.includes('巡尉'));

  const yamlText = fs.readFileSync(yamlPath, 'utf8');
  const entryIdx = yamlText.indexOf('名称: 11_📌正文美化（可关）[mvu_plot]');
  assert.ok(entryIdx > 0, 'entry must be registered in dev_card/card/index.yaml');
  const snippet = yamlText.slice(entryIdx, entryIdx + 260);
  assert.ok(snippet.includes('启用: true'));
  assert.ok(snippet.includes('顺序: 1011'));
  assert.ok(snippet.includes('文件: 世界书/11_📌正文美化（可关）[mvu_plot]'));
});

test('dialogue-media-decision: getStaticSourcePriority、透明/不透明头像契约与单一真源（folio/theater/bubble × forceSquare × 动态/插图1/插图2/立绘/头像）', () => {
  assert.deepEqual(getStaticSourcePriority('alt1'), ['alt1', 'alt2', 'standing', 'avatar']);
  assert.deepEqual(getStaticSourcePriority('alt2'), ['alt2', 'alt1', 'standing', 'avatar']);
  assert.deepEqual(getStaticSourcePriority('standing'), ['standing', 'alt1', 'alt2', 'avatar']);
  assert.deepEqual(getStaticSourcePriority('avatar'), ['avatar', 'alt1', 'alt2', 'standing']);
  assert.deepEqual(getStaticSourcePriority('invalid'), ['alt1', 'alt2', 'standing', 'avatar']);
  assert.deepEqual(getStaticSourcePriority(undefined), ['alt1', 'alt2', 'standing', 'avatar']);

  assert.ok(ALT1_STATIC_RE instanceof RegExp);
  assert.ok(ALT_STATIC_RE instanceof RegExp);
  assert.equal(ALT1_STATIC_RE.test('https://wuwaimages.dpdns.org/今汐/默认/SFW/通用/1.webp'), true);
  assert.equal(ALT1_STATIC_RE.test('https://wuwaimages.dpdns.org/%E4%BB%8A%E6%B1%90/%E9%BB%98%E8%AE%A4/SFW/%E9%80%9A%E7%94%A8/1.webp'), true);
  assert.equal(ALT1_STATIC_RE.test('https://wuwaimages.dpdns.org/今汐/默认/SFW/通用/2.webp'), false);
  assert.equal(ALT_STATIC_RE.test('https://wuwaimages.dpdns.org/今汐/默认/SFW/通用/1.webp'), true);
  assert.equal(ALT_STATIC_RE.test('https://wuwaimages.dpdns.org/今汐/默认/SFW/通用/2.webp'), true);
  assert.equal(ALT_STATIC_RE.test('https://cdn.example/Avatars/jinxi.webp'), false);

  // OPAQUE_AVATAR_FILES (13 RGB) & TRANSPARENT_AVATAR_FILES (63 RGBA) positive allowlist contract
  assert.equal(OPAQUE_AVATAR_FILES.size, 13);
  assert.equal(TRANSPARENT_AVATAR_FILES.size, 63);
  for (const f of ['abu.webp', 'dina.webp', 'shanghen.webp', 'kelisituofu.webp', 'yanshi.webp']) {
    assert.equal(OPAQUE_AVATAR_FILES.has(f), true, `OPAQUE_AVATAR_FILES must include ${f}`);
    assert.equal(TRANSPARENT_AVATAR_FILES.has(f), false, `TRANSPARENT_AVATAR_FILES must exclude ${f}`);
  }
  for (const f of ['jinxi.webp', 'xinyuehu.webp', 'iris.png', 'xuanqing.webp', 'rovermale.webp', 'roverfemale.webp']) {
    assert.equal(TRANSPARENT_AVATAR_FILES.has(f), true, `TRANSPARENT_AVATAR_FILES must include ${f}`);
    assert.equal(OPAQUE_AVATAR_FILES.has(f), false, `OPAQUE_AVATAR_FILES must exclude ${f}`);
  }

  assert.equal(isTransparentStandingUrl('https://cdn.example/StandingIllus/jinxi.webp'), true);
  assert.equal(isTransparentStandingUrl('https://cdn.example/OpeningLogos/RoverMale.webp'), true);
  assert.equal(isTransparentStandingUrl('https://cdn.example/OpeningLogos/RoverFemale.webp'), true);
  assert.equal(isTransparentStandingUrl('https://wuwaimages.dpdns.org/SFW/通用/1.webp'), false);
  assert.equal(isTransparentStandingUrl('https://wuwaimages.dpdns.org/SFW/通用/2.webp'), false);
  assert.equal(isTransparentStandingUrl('https://cdn.example/Avatars/rovermale.webp'), false);
  assert.equal(isTransparentStandingUrl('/User Avatars/custom.png'), false);

  for (const u of [
    'https://cdn.example/Avatars/jinxi.webp',
    'https://cdn.example/Avatars/xinyuehu.webp',
    'https://cdn.example/Avatars/iris.png',
    'https://cdn.example/Avatars/xuanqing.webp',
    'https://cdn.example/Avatars/rovermale.webp',
    'https://cdn.example/Avatars/roverfemale.webp',
    'https://cdn.example/JourneyArt/atlas/rover_portrait_m.webp',
    'https://cdn.example/JourneyArt/atlas/rover_portrait_f.webp',
  ]) {
    assert.equal(isTransparentAvatarUrl(u), true, `isTransparentAvatarUrl must accept ${u}`);
    assert.equal(isTransparentMediaUrl(u), true, `isTransparentMediaUrl must accept ${u}`);
  }
  for (const f of OPAQUE_AVATAR_FILES) {
    assert.equal(isTransparentAvatarUrl(`https://cdn.example/Avatars/${f}`), false, `opaque ${f} must be rejected`);
    assert.equal(isTransparentMediaUrl(`https://cdn.example/Avatars/${f}`), false, `opaque ${f} must be rejected by isTransparentMediaUrl`);
  }
  for (const u of [
    '/User Avatars/jinxi.webp',
    '/User Avatars/custom.png',
    'https://foo.example/Avatars/custom_opaque.jpg',
    'https://example.com/random.webp',
    'https://wuwaimages.dpdns.org/SFW/通用/1.webp',
    'https://wuwaimages.dpdns.org/SFW/通用/2.webp',
  ]) {
    assert.equal(isTransparentAvatarUrl(u), false, `isTransparentAvatarUrl must reject ${u}`);
  }

  const jinxiVideoProfile = {
    mediaKind: 'video',
    activeMode: 'default',
    videoRole: '今汐',
    videoUrls: ['https://m1.example/a.mp4'],
    alt1Url: 'https://wuwaimages.dpdns.org/SFW/通用/1.webp',
    alt2Url: 'https://wuwaimages.dpdns.org/SFW/通用/2.webp',
    staticUrls: ['https://wuwaimages.dpdns.org/SFW/通用/1.webp', 'https://wuwaimages.dpdns.org/SFW/通用/2.webp'],
    standingUrls: ['https://cdn.example/StandingIllus/jinxi.webp'],
    avatarUrls: ['https://cdn.example/Avatars/jinxi.webp'],
    focalX: 50,
    focalY: 30,
  };
  const jinxiAlt2Profile = {
    ...jinxiVideoProfile,
    mediaKind: 'image',
    staticUrls: ['https://wuwaimages.dpdns.org/SFW/通用/2.webp', 'https://wuwaimages.dpdns.org/SFW/通用/1.webp'],
  };
  const jinxiStandingProfile = {
    ...jinxiVideoProfile,
    mediaKind: 'image',
    staticUrls: ['https://cdn.example/StandingIllus/jinxi.webp', 'https://wuwaimages.dpdns.org/SFW/通用/1.webp', 'https://wuwaimages.dpdns.org/SFW/通用/2.webp', 'https://cdn.example/Avatars/jinxi.webp'],
  };
  const jinxiAvatarProfile = {
    ...jinxiVideoProfile,
    mediaKind: 'image',
    staticUrls: ['https://cdn.example/Avatars/jinxi.webp', 'https://wuwaimages.dpdns.org/SFW/通用/1.webp'],
  };
  const abuAvatarProfile = {
    mediaKind: 'image',
    activeMode: 'default',
    staticUrls: ['https://cdn.example/Avatars/abu.webp'],
    standingUrls: [],
    avatarUrls: ['https://cdn.example/Avatars/abu.webp'],
    focalX: 50,
    focalY: 15,
  };

  // 1. forceSquare=false: 动态视频三风格均 portrait，零 bust cutout
  for (const stylePreset of ['theater', 'folio', 'bubble']) {
    const vid = resolveEffectiveAvatarMedia(jinxiVideoProfile, { stylePreset, dynamicEnabled: true, forceSquare: false });
    assert.equal(vid.renderKind, 'video');
    assert.equal(vid.avatarMode, 'portrait');
    assert.equal(vid.avatarRatio, 'portrait');
    assert.equal(vid.useBustCutout, false);
    assert.equal(vid.isTransparentMedia, false);
    assert.equal(vid.autoLabel, '自动 · 动态');
  }

  // 2. forceSquare=false + alt1 / alt2 插图：零 theater bust 劫持！三风格均保持 portrait + focalY=0 + 自动 · 插图1/插图2
  for (const stylePreset of ['theater', 'folio', 'bubble']) {
    const alt1Res = resolveEffectiveAvatarMedia(jinxiVideoProfile, { stylePreset, dynamicEnabled: false, defaultStaticSource: 'alt1', forceSquare: false });
    assert.equal(alt1Res.renderKind, 'image');
    assert.equal(alt1Res.avatarMode, 'portrait');
    assert.equal(alt1Res.avatarRatio, 'portrait');
    assert.equal(alt1Res.useBustCutout, false);
    assert.equal(alt1Res.isTransparentMedia, false);
    assert.equal(alt1Res.topUrl, 'https://wuwaimages.dpdns.org/SFW/通用/1.webp');
    assert.equal(alt1Res.focalY, 0);
    assert.equal(alt1Res.autoLabel, '自动 · 插图1');

    const alt2Res = resolveEffectiveAvatarMedia(jinxiAlt2Profile, { stylePreset, dynamicEnabled: false, defaultStaticSource: 'alt2', forceSquare: false });
    assert.equal(alt2Res.renderKind, 'image');
    assert.equal(alt2Res.avatarMode, 'portrait');
    assert.equal(alt2Res.avatarRatio, 'portrait');
    assert.equal(alt2Res.useBustCutout, false);
    assert.equal(alt2Res.isTransparentMedia, false);
    assert.equal(alt2Res.topUrl, 'https://wuwaimages.dpdns.org/SFW/通用/2.webp');
    assert.equal(alt2Res.focalY, 0);
    assert.equal(alt2Res.autoLabel, '自动 · 插图2');
  }

  // 3. forceSquare=false + 透明立绘：theater 启用 bust cutout (isCutoutInBox=false, isTransparentMedia=true)，folio/bubble 走 cutout-in-box portrait
  const theaterStand = resolveEffectiveAvatarMedia(jinxiStandingProfile, { stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'standing', forceSquare: false });
  assert.equal(theaterStand.renderKind, 'image');
  assert.equal(theaterStand.avatarMode, 'bust');
  assert.equal(theaterStand.avatarRatio, 'portrait');
  assert.equal(theaterStand.useBustCutout, true);
  assert.equal(theaterStand.isCutoutInBox, false);
  assert.equal(theaterStand.isTransparentMedia, true);
  assert.equal(theaterStand.topUrl, 'https://cdn.example/StandingIllus/jinxi.webp');
  assert.equal(theaterStand.focalY, 12);
  assert.equal(theaterStand.autoLabel, '自动 · 立绘');

  for (const stylePreset of ['folio', 'bubble']) {
    const standRes = resolveEffectiveAvatarMedia(jinxiStandingProfile, { stylePreset, dynamicEnabled: false, defaultStaticSource: 'standing', forceSquare: false });
    assert.equal(standRes.avatarMode, 'portrait');
    assert.equal(standRes.avatarRatio, 'portrait');
    assert.equal(standRes.useBustCutout, false);
    assert.equal(standRes.isTransparentCutout, true);
    assert.equal(standRes.isTransparentMedia, true);
    assert.equal(standRes.isCutoutInBox, true);
    assert.equal(standRes.focalY, 12);
    assert.equal(standRes.zoom, 1.14);
    assert.equal(standRes.transformOrigin, '50% 22%');
    assert.equal(standRes.autoLabel, '自动 · 立绘');
  }

  // 4. forceSquare=false + 1:1 头像：透明头像 isTransparentMedia=true 且 isCutoutInBox=false；不透明头像（阿布）isTransparentMedia=false
  for (const [stylePreset, expectedMode] of [['theater', 'square'], ['folio', 'rounded-square'], ['bubble', 'circle']]) {
    const avRes = resolveEffectiveAvatarMedia(jinxiAvatarProfile, { stylePreset, dynamicEnabled: false, defaultStaticSource: 'avatar', forceSquare: false });
    assert.equal(avRes.avatarMode, expectedMode);
    assert.equal(avRes.avatarRatio, 'square');
    assert.equal(avRes.useBustCutout, false);
    assert.equal(avRes.isCutoutInBox, false);
    assert.equal(avRes.isTransparentMedia, true);
    assert.equal(avRes.autoLabel, '自动 · 头像');

    const abuRes = resolveEffectiveAvatarMedia(abuAvatarProfile, { stylePreset, dynamicEnabled: false, defaultStaticSource: 'avatar', forceSquare: false });
    assert.equal(abuRes.avatarMode, expectedMode);
    assert.equal(abuRes.avatarRatio, 'square');
    assert.equal(abuRes.isCutoutInBox, false);
    assert.equal(abuRes.isTransparentMedia, false);
  }

  // 5. forceSquare=true 完整矩阵：3 风格 × (dynamic / alt1 / alt2 / standing / avatar) 全部强制 square 且 useBustCutout=false
  //    theater 透明立绘 isCutoutInBox=false + isTransparentMedia=true；folio/bubble 保持 isCutoutInBox=true + zoom=1.22 + '50% 22%'
  for (const [stylePreset, expectedMode] of [['theater', 'square'], ['folio', 'rounded-square'], ['bubble', 'circle']]) {
    for (const [label, prof, opts] of [
      ['dynamic', jinxiVideoProfile, { dynamicEnabled: true }],
      ['alt1', jinxiVideoProfile, { dynamicEnabled: false, defaultStaticSource: 'alt1' }],
      ['alt2', jinxiAlt2Profile, { dynamicEnabled: false, defaultStaticSource: 'alt2' }],
      ['standing', jinxiStandingProfile, { dynamicEnabled: false, defaultStaticSource: 'standing' }],
      ['avatar', jinxiAvatarProfile, { dynamicEnabled: false, defaultStaticSource: 'avatar' }],
    ]) {
      const sq = resolveEffectiveAvatarMedia(prof, { stylePreset, ...opts, forceSquare: true });
      assert.equal(sq.avatarRatio, 'square', `${stylePreset}/${label} forceSquare=true must be square`);
      assert.equal(sq.useBustCutout, false, `${stylePreset}/${label} forceSquare=true must disable bust cutout`);
      assert.equal(sq.avatarMode, expectedMode, `${stylePreset}/${label} forceSquare=true avatarMode`);
      if (label === 'dynamic') assert.equal(sq.focalY, 4, `${stylePreset}/dynamic forceSquare=true default focalY must be 4`);
      if (label === 'standing') {
        assert.equal(sq.isTransparentMedia, true);
        assert.equal(sq.focalY, 12);
        if (stylePreset === 'theater') {
          assert.equal(sq.isCutoutInBox, false);
          assert.ok(sq.zoom > 1 && sq.zoom <= 1.22, 'theater 1:1 standing keeps mild face/chest zoom');
        } else {
          assert.equal(sq.isCutoutInBox, true);
          assert.equal(sq.zoom, 1.22);
          assert.equal(sq.transformOrigin, '50% 22%');
        }
      }
    }
  }

  // 用户自设图 => square + useBustCutout=false + autoLabel='自动 · 人设'
  const userProvided = resolveEffectiveAvatarMedia({
    isPlayer: true,
    isUserProvidedAvatar: true,
    mediaKind: 'image',
    activeMode: 'feixun-user',
    staticUrls: ['https://cdn.example/Avatars/rovermale.webp'],
    standingUrls: ['https://cdn.example/OpeningLogos/RoverMale.webp'],
  }, { stylePreset: 'theater', dynamicEnabled: false, forceSquare: false });
  assert.equal(userProvided.avatarMode, 'square');
  assert.equal(userProvided.avatarRatio, 'square');
  assert.equal(userProvided.useBustCutout, false);
  assert.equal(userProvided.autoLabel, '自动 · 人设');

  // isPortraitStaticUrl: 匹配透明立绘 + 编码/未编码 R2 竖版静绘，拒绝 1:1 头像/自定义图
  assert.ok(PORTRAIT_STATIC_RE instanceof RegExp);
  assert.equal(isPortraitStaticUrl('https://cdn.example/StandingIllus/jinxi.webp'), true);
  assert.equal(isPortraitStaticUrl('https://cdn.example/OpeningLogos/RoverMale.webp'), true);
  assert.equal(isPortraitStaticUrl('https://cdn.example/OpeningLogos/RoverFemale.webp'), true);
  assert.equal(isPortraitStaticUrl('https://wuwaimages.dpdns.org/今汐/默认/SFW/通用/1.webp'), true);
  assert.equal(isPortraitStaticUrl('https://wuwaimages.dpdns.org/%E4%BB%8A%E6%B1%90/%E9%BB%98%E8%AE%A4/SFW/%E9%80%9A%E7%94%A8/1.webp'), true);
  assert.equal(isPortraitStaticUrl('https://wuwaimages.dpdns.org/今汐/默认/SFW/通用/2.webp'), true);
  assert.equal(isPortraitStaticUrl('https://wuwaimages.dpdns.org/%E4%BB%8A%E6%B1%90/%E9%BB%98%E8%AE%A4/SFW/%E9%80%9A%E7%94%A8/2.webp'), true);
  assert.equal(isPortraitStaticUrl('https://cdn.example/Avatars/rovermale.webp'), false);
  assert.equal(isPortraitStaticUrl('/User Avatars/custom.png'), false);
  assert.equal(isPortraitStaticUrl('https://example.com/random.webp'), false);

  // custom-upload IDB / monogram / 显式 customEntry.focalY 保护
  const idbUpload = resolveEffectiveAvatarMedia({
    mediaKind: 'image', activeMode: 'custom-upload', customIdbKey: 'dlg_av_1',
    staticUrls: ['https://wuwaimages.dpdns.org/SFW/通用/2.webp'],
  }, { stylePreset: 'theater', dynamicEnabled: false, forceSquare: false });
  assert.equal(idbUpload.renderKind, 'idb-image');
  assert.equal(idbUpload.avatarRatio, 'square');

  const monoRes = resolveEffectiveAvatarMedia({ mediaKind: 'monogram' }, { stylePreset: 'bubble' });
  assert.equal(monoRes.avatarRatio, 'square');

  const customFocalPortrait = resolveEffectiveAvatarMedia({
    ...jinxiVideoProfile, focalY: 42, customEntry: { mode: 'alt2', focalY: 42 },
  }, { stylePreset: 'theater', dynamicEnabled: false, forceSquare: false });
  assert.equal(customFocalPortrait.avatarRatio, 'portrait');
  assert.equal(customFocalPortrait.focalY, 42);

  // Presets avatarRatio & default focalY contract
  const jinxiPresetList = listCharacterAvatarPresets('今汐');
  for (const t of jinxiPresetList) {
    assert.ok(t.avatarRatio === 'portrait' || t.avatarRatio === 'square', `preset ${t.id} must declare avatarRatio`);
  }
  assert.equal(jinxiPresetList.find((t) => t.id === 'auto')?.avatarRatio, 'portrait');
  const jinxiDyn = jinxiPresetList.find((t) => t.mode === 'dynamic');
  assert.equal(jinxiDyn?.avatarRatio, 'portrait');
  assert.equal(jinxiDyn?.focalY, 12);
  const jinxiAlt1 = jinxiPresetList.find((t) => t.mode === 'alt1');
  assert.equal(jinxiAlt1?.avatarRatio, 'portrait');
  assert.equal(jinxiAlt1?.focalY, 0);
  const jinxiAlt2 = jinxiPresetList.find((t) => t.mode === 'alt2');
  assert.equal(jinxiAlt2?.avatarRatio, 'portrait');
  assert.equal(jinxiAlt2?.focalY, 0);
  const jinxiStand = jinxiPresetList.find((t) => t.mode === 'standing');
  assert.equal(jinxiStand?.avatarRatio, 'portrait');
  assert.equal(jinxiStand?.focalY, 12);
  const jinxiAv = jinxiPresetList.find((t) => t.mode === 'avatar');
  assert.equal(jinxiAv?.avatarRatio, 'square');
  assert.equal(jinxiAv?.focalY, 15);
  assert.equal(jinxiPresetList.find((t) => t.mode === 'monogram')?.avatarRatio, 'square');

  const playerPresets = listCharacterAvatarPresets(PLAYER_DIALOGUE_KEY, {
    mvuSnapshot: { 玩家: { 是否是漂泊者: true, 性别: '女' }, 世界: { NPC漂泊者: { 是否存在: false } } },
    fxUserAvatar: 'data:image/webp;base64,AA',
    personaAvatarUrl: '/User Avatars/oc.png',
  });
  assert.equal(playerPresets.find((t) => t.mode === 'feixun-user')?.avatarRatio, 'square');
  assert.equal(playerPresets.find((t) => t.mode === 'feixun-user')?.focalY, 15);
  assert.equal(playerPresets.find((t) => t.mode === 'persona')?.avatarRatio, 'square');
  assert.equal(playerPresets.find((t) => t.mode === 'persona')?.focalY, 15);
  assert.equal(playerPresets.find((t) => t.id === 'dynamic-female')?.focalY, 12);
  assert.equal(playerPresets.find((t) => t.id === 'dynamic-female')?.avatarRatio, 'portrait');
  assert.equal(playerPresets.find((t) => t.id === 'dynamic-male')?.focalY, 12);
  assert.equal(playerPresets.find((t) => t.id === 'dynamic-male')?.avatarRatio, 'portrait');
  assert.equal(playerPresets.find((t) => t.id === 'alt1-female')?.focalY, 0);
  assert.equal(playerPresets.find((t) => t.id === 'alt1-female')?.avatarRatio, 'portrait');
  assert.equal(playerPresets.find((t) => t.id === 'alt1-female')?.label, '女漂插图1');
  assert.equal(playerPresets.find((t) => t.id === 'alt2-female')?.focalY, 0);
  assert.equal(playerPresets.find((t) => t.id === 'alt2-female')?.avatarRatio, 'portrait');
  assert.equal(playerPresets.find((t) => t.id === 'alt2-female')?.label, '女漂插图2');

  // P1-4: 非 custom 模式（default / standing）下残留 customUrl / customIdbKey 不得劫持 renderKind 或 staticUrls
  const residualDefault = resolveEffectiveAvatarMedia({
    mediaKind: 'image',
    activeMode: 'default',
    customUrl: 'https://stale.example/old.webp',
    customIdbKey: 'idb_stale_1',
    staticUrls: ['https://cdn.example/StandingIllus/jinxi.webp'],
    standingUrls: ['https://cdn.example/StandingIllus/jinxi.webp'],
  }, { stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'standing', forceSquare: false });
  assert.equal(residualDefault.renderKind, 'image');
  assert.equal(residualDefault.customIdbKey, '');
  assert.equal(residualDefault.topUrl, 'https://cdn.example/StandingIllus/jinxi.webp');
  assert.equal(residualDefault.staticUrls.includes('https://stale.example/old.webp'), false);
  assert.equal(residualDefault.useBustCutout, true);
});

test('dialogue-avatar-resolver: defaultStaticSource 优先级回退链（4 池齐全/缺插图/缺立绘/缺动态）与 dynamicEnabled=true 规范兜底', () => {
  // 1. 4 池齐全角色（今汐 & 女漂泊者）
  const jxAlt1 = resolveDialogueSpeakerProfile('今汐', { dynamicEnabled: false, defaultStaticSource: 'alt1' });
  const jxAlt2 = resolveDialogueSpeakerProfile('今汐', { dynamicEnabled: false, defaultStaticSource: 'alt2' });
  const jxStand = resolveDialogueSpeakerProfile('今汐', { dynamicEnabled: false, defaultStaticSource: 'standing' });
  const jxAv = resolveDialogueSpeakerProfile('今汐', { dynamicEnabled: false, defaultStaticSource: 'avatar' });
  assert.ok(jxAlt1.staticUrls[0].endsWith('/SFW/%E9%80%9A%E7%94%A8/1.webp'));
  assert.ok(jxAlt1.staticUrls[1].endsWith('/SFW/%E9%80%9A%E7%94%A8/2.webp'));
  assert.ok(jxAlt2.staticUrls[0].endsWith('/SFW/%E9%80%9A%E7%94%A8/2.webp'));
  assert.ok(jxAlt2.staticUrls[1].endsWith('/SFW/%E9%80%9A%E7%94%A8/1.webp'));
  assert.ok(jxStand.staticUrls[0].includes('StandingIllus/jinxi.webp'));
  assert.ok(jxAv.staticUrls[0].includes('Avatars/jinxi.webp'));

  const femaleStat = { 玩家: { 是否是漂泊者: true, 性别: '女' }, 世界: { NPC漂泊者: { 是否存在: false } } };
  assert.ok(resolveDialogueSpeakerProfile('漂泊者', { mvuSnapshot: femaleStat, dynamicEnabled: false, defaultStaticSource: 'alt1' }).staticUrls[0].endsWith('/SFW/%E9%80%9A%E7%94%A8/1.webp'));
  assert.ok(resolveDialogueSpeakerProfile('漂泊者', { mvuSnapshot: femaleStat, dynamicEnabled: false, defaultStaticSource: 'alt2' }).staticUrls[0].endsWith('/SFW/%E9%80%9A%E7%94%A8/2.webp'));
  assert.ok(resolveDialogueSpeakerProfile('漂泊者', { mvuSnapshot: femaleStat, dynamicEnabled: false, defaultStaticSource: 'standing' }).staticUrls[0].includes('OpeningLogos/RoverFemale.webp'));
  assert.ok(resolveDialogueSpeakerProfile('漂泊者', { mvuSnapshot: femaleStat, dynamicEnabled: false, defaultStaticSource: 'avatar' }).staticUrls[0].includes('Avatars/roverfemale.webp'));

  // 2. 缺 alt1/alt2 插图（男漂泊者 / 鉴心）：alt1/alt2 顺延到 standing -> avatar
  const maleStat = { 玩家: { 是否是漂泊者: true, 性别: '男' }, 世界: { NPC漂泊者: { 是否存在: false } } };
  assert.ok(resolveDialogueSpeakerProfile('漂泊者', { mvuSnapshot: maleStat, dynamicEnabled: false, defaultStaticSource: 'alt1' }).staticUrls[0].includes('OpeningLogos/RoverMale.webp'));
  assert.ok(resolveDialogueSpeakerProfile('漂泊者', { mvuSnapshot: maleStat, dynamicEnabled: false, defaultStaticSource: 'alt2' }).staticUrls[0].includes('OpeningLogos/RoverMale.webp'));
  assert.ok(resolveDialogueSpeakerProfile('漂泊者', { mvuSnapshot: maleStat, dynamicEnabled: false, defaultStaticSource: 'standing' }).staticUrls[0].includes('OpeningLogos/RoverMale.webp'));
  assert.ok(resolveDialogueSpeakerProfile('漂泊者', { mvuSnapshot: maleStat, dynamicEnabled: false, defaultStaticSource: 'avatar' }).staticUrls[0].includes('Avatars/rovermale.webp'));

  assert.ok(resolveDialogueSpeakerProfile('鉴心', { dynamicEnabled: false, defaultStaticSource: 'alt1' }).staticUrls[0].includes('StandingIllus/jianxin.webp'));
  assert.ok(resolveDialogueSpeakerProfile('鉴心', { dynamicEnabled: false, defaultStaticSource: 'alt2' }).staticUrls[0].includes('StandingIllus/jianxin.webp'));
  assert.ok(resolveDialogueSpeakerProfile('鉴心', { dynamicEnabled: false, defaultStaticSource: 'standing' }).staticUrls[0].includes('StandingIllus/jianxin.webp'));
  assert.ok(resolveDialogueSpeakerProfile('鉴心', { dynamicEnabled: false, defaultStaticSource: 'avatar' }).staticUrls[0].includes('Avatars/jianxin.webp'));

  // 3. 缺 standing 立绘（塞谬塞仅 alt1+alt2；阿布/伤痕缺插图与立绘仅 avatar）
  for (const [src, expectedEnd] of [
    ['alt1', '/SFW/%E9%80%9A%E7%94%A8/1.webp'],
    ['alt2', '/SFW/%E9%80%9A%E7%94%A8/2.webp'],
    ['standing', '/SFW/%E9%80%9A%E7%94%A8/1.webp'],
    ['avatar', '/SFW/%E9%80%9A%E7%94%A8/1.webp'],
  ]) {
    const sm = resolveDialogueSpeakerProfile('塞谬塞', { dynamicEnabled: false, defaultStaticSource: src });
    assert.equal(sm.mediaKind, 'image');
    assert.ok(sm.staticUrls[0].endsWith(expectedEnd), `塞谬塞缺立绘与头像，${src} 应落到 ${expectedEnd}`);
  }

  for (const src of ['alt1', 'alt2', 'standing', 'avatar']) {
    const abby = resolveDialogueSpeakerProfile('阿布', { dynamicEnabled: false, defaultStaticSource: src });
    assert.equal(abby.mediaKind, 'image');
    assert.ok(abby.staticUrls[0].includes('Avatars/'), `阿布缺插图与立绘，${src} 均应回退到头像`);
  }

  // 4. 缺动态视频（露西 standing+avatar；IRIS 仅 avatar）：dynamicEnabled=true 走规范 alt1->alt2->standing->avatar，不受隐藏 defaultStaticSource 影响
  const lucyDyn = resolveDialogueSpeakerProfile('露西', { dynamicEnabled: true, defaultStaticSource: 'avatar' });
  assert.equal(lucyDyn.mediaKind, 'image');
  assert.ok(lucyDyn.staticUrls[0].includes('StandingIllus/'), 'dynamicEnabled=true 缺动态时走规范 alt1->alt2->standing->avatar，忽略隐藏 defaultStaticSource');
  const lucyStaticAv = resolveDialogueSpeakerProfile('露西', { dynamicEnabled: false, defaultStaticSource: 'avatar' });
  assert.ok(lucyStaticAv.staticUrls[0].includes('Avatars/'), 'dynamicEnabled=false 时应遵循 defaultStaticSource=avatar');

  const iris = resolveDialogueSpeakerProfile('IRIS', { dynamicEnabled: false, defaultStaticSource: 'alt1' });
  assert.equal(iris.mediaKind, 'image');
  assert.ok(iris.staticUrls[0].includes('Avatars/'));

  // 5. 单角色覆盖 mode !== 'default'（含 alt1 / alt2 / standing）优先于全局 defaultStaticSource，且 forceSquare 仍统一生效
  const overrideAlt1 = resolveDialogueSpeakerProfile('今汐', {
    dynamicEnabled: false,
    defaultStaticSource: 'avatar',
    customAvatars: { 今汐: { mode: 'alt1' } },
  });
  assert.ok(overrideAlt1.staticUrls[0].endsWith('/SFW/%E9%80%9A%E7%94%A8/1.webp'));
  assert.ok(overrideAlt1.staticUrls[1].endsWith('/SFW/%E9%80%9A%E7%94%A8/2.webp'));

  const overrideAlt2 = resolveDialogueSpeakerProfile('今汐', {
    dynamicEnabled: false,
    defaultStaticSource: 'avatar',
    customAvatars: { 今汐: { mode: 'alt2' } },
  });
  assert.ok(overrideAlt2.staticUrls[0].endsWith('/SFW/%E9%80%9A%E7%94%A8/2.webp'));
  assert.ok(overrideAlt2.staticUrls[1].endsWith('/SFW/%E9%80%9A%E7%94%A8/1.webp'));

  const overrideProf = resolveDialogueSpeakerProfile('今汐', {
    dynamicEnabled: false,
    defaultStaticSource: 'avatar',
    customAvatars: { 今汐: { mode: 'standing' } },
  });
  assert.ok(overrideProf.staticUrls[0].includes('StandingIllus/jinxi.webp'));
  const overrideSq = resolveEffectiveAvatarMedia(overrideProf, { stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'avatar', forceSquare: true });
  assert.equal(overrideSq.avatarRatio, 'square');
  assert.equal(overrideSq.useBustCutout, false);
  assert.equal(overrideSq.avatarMode, 'square');
});

test('host-env: detectHostChatTheme 4 级探测与 resolveDialogueTheme', () => {
  const makeMockEnv = ({ previewTheme = '', styles = new Map(), rootVars = {}, matchMedia = null } = {}) => {
    const els = {
      mesText: { _k: 'mesText' },
      mes: { _k: 'mes' },
      chat: { _k: 'chat' },
      body: { _k: 'body' },
      root: {
        _k: 'root',
        getAttribute: (k) => (k === 'data-preview-theme' ? previewTheme : ''),
        style: { getPropertyValue: (n) => rootVars[n] || '' },
      },
    };
    const doc = {
      documentElement: els.root,
      body: els.body,
      querySelector: (sel) => (sel === '#chat .mes_text' ? els.mesText : sel === '#chat .mes' ? els.mes : null),
      getElementById: (id) => (id === 'chat' ? els.chat : null),
    };
    const win = {
      getComputedStyle: (el) => {
        const st = styles.get(el?._k) || {};
        return {
          color: st.color || '',
          backgroundColor: st.backgroundColor || '',
          getPropertyValue: (n) => (el === els.root ? (rootVars[n] || '') : ''),
        };
      },
      matchMedia: matchMedia || (() => ({ matches: false })),
    };
    return { doc, win };
  };

  // L0: data-preview-theme 显式优先
  const l0 = makeMockEnv({ previewTheme: 'light', styles: new Map([['mesText', { color: 'rgb(240, 240, 240)' }]]) });
  assert.equal(detectHostChatTheme(l0.doc, l0.win), 'light');

  // L1: 深色酒馆浅字 + 半透明壁纸（透明底白字）=> dark
  const l1Dark = makeMockEnv({ styles: new Map([['mesText', { color: 'rgb(220, 228, 238)' }], ['mes', { backgroundColor: 'rgba(0, 0, 0, 0.1)' }]]) });
  assert.equal(detectHostChatTheme(l1Dark.doc, l1Dark.win), 'dark');

  // L1: 浅色酒馆深字 => light
  const l1Light = makeMockEnv({ styles: new Map([['mesText', { color: '#1f2937' }]]) });
  assert.equal(detectHostChatTheme(l1Light.doc, l1Light.win), 'light');

  // L2: 文字落入 115..140 中性灰模糊带时回退探测不透明底色
  const l2Light = makeMockEnv({ styles: new Map([['mesText', { color: 'rgb(128, 128, 128)' }], ['mes', { backgroundColor: 'rgba(245, 247, 250, 0.92)' }]]) });
  assert.equal(detectHostChatTheme(l2Light.doc, l2Light.win), 'light');
  const l2Dark = makeMockEnv({ styles: new Map([['mesText', { color: 'rgb(128, 128, 128)' }], ['mes', { backgroundColor: 'rgba(18, 22, 32, 0.85)' }]]) });
  assert.equal(detectHostChatTheme(l2Dark.doc, l2Dark.win), 'dark');

  // L3: 防哑 stub matchMedia: () => ({ matches: true }) 误判浅色 -> 安全兜底 dark
  const l3Stub = makeMockEnv({ matchMedia: () => ({ matches: true }) });
  assert.equal(detectHostChatTheme(l3Stub.doc, l3Stub.win), 'dark');
  const l3RealLight = makeMockEnv({ matchMedia: (q) => ({ matches: q.includes('light') }) });
  assert.equal(detectHostChatTheme(l3RealLight.doc, l3RealLight.win), 'light');

  // resolveDialogueTheme 优先级：explicit > cfg.themeMode > host
  assert.equal(resolveDialogueTheme({ themeMode: 'light' }, { doc: l1Dark.doc, win: l1Dark.win, explicit: 'dark' }), 'dark');
  assert.equal(resolveDialogueTheme({ themeMode: 'light' }, { doc: l1Dark.doc, win: l1Dark.win }), 'light');
  assert.equal(resolveDialogueTheme({ themeMode: 'auto' }, { doc: l1Light.doc, win: l1Light.win }), 'light');
});

test('dialogue-media-cache: IDB v2 posters store（saveVideoPosterBlob / getLiveVideoPosterUrl / getCachedVideoPosterUrl / clearVideoCache）', async () => {
  await clearVideoCache();
  assert.equal(getLiveVideoPosterUrl('今汐'), '');
  assert.equal(await getCachedVideoPosterUrl('今汐'), '');

  // 小于 64B 的非法 Blob 拒绝写入
  const tiny = new Blob([new Uint8Array(16)], { type: 'image/webp' });
  assert.equal(await saveVideoPosterBlob('今汐', tiny), '');

  // 合法 Poster Blob 写入并可通过同步/异步接口读取
  const validPoster = new Blob([new Uint8Array(256)], { type: 'image/webp' });
  const posterUrl = await saveVideoPosterBlob('今汐', validPoster);
  assert.ok(posterUrl.startsWith('blob:'));
  assert.equal(getLiveVideoPosterUrl('今汐'), posterUrl);
  assert.equal(await getCachedVideoPosterUrl('今汐'), posterUrl);

  // clearVideoCache 同步清空 posters
  await clearVideoCache();
  assert.equal(getLiveVideoPosterUrl('今汐'), '');

  // P1-5: clearVideoCache 递增 epoch，正在进行中的下载完成后必须被丢弃且不回写内存缓存
  let releaseFetch = null;
  const inflightPromise = warmVideoInBackground(
    '长离',
    ['https://slow.example/cl.mp4'],
    null,
    {
      fetchFn: () => new Promise((resolve) => {
        releaseFetch = () => resolve({
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'video/mp4' }),
          arrayBuffer: async () => makeFakeMp4Buffer(512),
        });
      }),
      timeoutMs: 3000,
    },
  );
  await new Promise((r) => setTimeout(r, 10));
  await clearVideoCache();
  releaseFetch?.();
  const staleRes = await inflightPromise;
  assert.equal(staleRes, '', 'clearVideoCache 后完成的在途下载必须丢弃');
  assert.equal(getLiveVideoBlobUrl('长离'), '', '过期在途下载不得回写 videoBlobPool');
  teardownDialogueMediaCache();
});

test('actor-identity alignment: 裸「心」/别名全链路解析、双向 customAvatars、无重复槽位、防误匹配与别名+形态组合', () => {
  // 1. 裸「心」及全部等价写法均通过 actor-identity 归一至 「心」，且命中视频/立绘/头像/R2静绘/主题色/半身扣图
  for (const name of ['心', '「心」', '心月狐', '「心」（心月狐）', '心（心月狐）']) {
    const p = resolveDialogueSpeakerProfile(name);
    assert.equal(p.canonicalKey, '「心」', `${name} canonicalKey`);
    assert.equal(p.actorKey, '「心」', `${name} actorKey`);
    assert.equal(p.videoRole, '心', `${name} videoRole`);
    assert.equal(p.mediaKind, 'video', `${name} mediaKind`);
    assert.ok(p.standingUrls.some((u) => u.includes('StandingIllus/xin.webp')), `${name} standingUrls`);
    assert.ok(p.avatarUrls.some((u) => u.includes('Avatars/xinyuehu.webp')), `${name} avatarUrls`);
    assert.ok(p.alt1Url.includes(encodeURIComponent('心')) && p.alt1Url.endsWith('/SFW/%E9%80%9A%E7%94%A8/1.webp'), `${name} alt1Url`);
    assert.ok(p.alt2Url.includes(encodeURIComponent('心')) && p.alt2Url.endsWith('/SFW/%E9%80%9A%E7%94%A8/2.webp'), `${name} alt2Url`);
    assert.equal(p.accentRgb, '217, 128, 150', `${name} accentRgb`);

    const staticBust = resolveEffectiveAvatarMedia(
      resolveDialogueSpeakerProfile(name, { dynamicEnabled: false, defaultStaticSource: 'standing' }),
      { stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'standing', forceSquare: false },
    );
    assert.equal(staticBust.useBustCutout, true, `${name} theater standing static cutout`);
    assert.ok(staticBust.topUrl.includes('StandingIllus/xin.webp'));
  }

  assert.equal(resolveEditableActorKey('心'), '「心」');
  const xinPresets = listCharacterAvatarPresets('心');
  assert.ok(xinPresets.some((t) => t.mode === 'alt1' && t.imageUrls[0]?.includes(encodeURIComponent('心'))));
  assert.ok(xinPresets.some((t) => t.mode === 'alt2' && t.imageUrls[0]?.includes(encodeURIComponent('心'))));

  // 2. customAvatars 双向命中 + listManageableDialogueActors 去重（不产生「心」+「「心」」或「朽叶千咲」+「千咲」双槽位）
  const canonicalCustom = { '「心」': { mode: 'custom-url', customUrl: 'https://example.com/xin-canon.webp' } };
  assert.equal(resolveDialogueSpeakerProfile('心', { customAvatars: canonicalCustom }).staticUrls[0], 'https://example.com/xin-canon.webp');
  assert.equal(resolveDialogueSpeakerProfile('心月狐', { customAvatars: canonicalCustom }).staticUrls[0], 'https://example.com/xin-canon.webp');

  const legacyCustom = {
    心: { mode: 'custom-url', customUrl: 'https://example.com/xin-legacy.webp' },
    朽叶千咲: { mode: 'custom-url', customUrl: 'https://example.com/chisa-legacy.webp' },
  };
  assert.equal(resolveDialogueSpeakerProfile('「心」', { customAvatars: legacyCustom }).staticUrls[0], 'https://example.com/xin-legacy.webp');
  assert.equal(resolveDialogueSpeakerProfile('心月狐', { customAvatars: legacyCustom }).staticUrls[0], 'https://example.com/xin-legacy.webp');
  assert.equal(resolveDialogueSpeakerProfile('千咲', { customAvatars: legacyCustom }).staticUrls[0], 'https://example.com/chisa-legacy.webp');

  const actors = listManageableDialogueActors({ customAvatars: legacyCustom });
  assert.equal(actors.filter((a) => a.canonicalKey === '「心」').length, 1);
  assert.equal(actors.some((a) => a.canonicalKey === '心'), false);
  assert.equal(actors.filter((a) => a.canonicalKey === '千咲').length, 1);
  assert.equal(actors.some((a) => a.canonicalKey === '朽叶千咲'), false);

  // 3. 防子串误匹配
  const jianxin = resolveDialogueSpeakerProfile('鉴心');
  assert.equal(jianxin.canonicalKey, '鉴心');
  assert.equal(jianxin.standingUrls.some((u) => u.includes('StandingIllus/xin.webp')), false);
  const suxin = resolveDialogueSpeakerProfile('天演溯心');
  assert.equal(suxin.canonicalKey, '溯心');
  assert.equal(suxin.standingUrls.some((u) => u.includes('StandingIllus/xin.webp')), false);
  const lilibei = resolveDialogueSpeakerProfile('莉莉贝');
  assert.equal(lilibei.canonicalKey, '莉莉贝');
  assert.equal(lilibei.standingUrls.some((u) => u.includes('StandingIllus/lili.webp')), false);

  // 4. 别名 + 形态组合解析
  const fulu = resolveDialogueSpeakerProfile('「芙露德莉斯」');
  assert.equal(fulu.canonicalKey, '卡提希娅');
  assert.equal(fulu.formLabel, '芙露德莉斯');
  assert.equal(fulu.videoRole, '卡提希娅【芙露德莉斯】');

  const chisaForm = resolveDialogueSpeakerProfile('朽叶千咲（蜜桃冰）');
  assert.equal(chisaForm.canonicalKey, '千咲');
  assert.equal(chisaForm.formLabel, '蜜桃冰');
  assert.equal(chisaForm.videoRole, '千咲【蜜桃冰】');

  const carlottaForm = resolveDialogueSpeakerProfile('珂莱塔·莫塔里（夏日旖旎）');
  assert.equal(carlottaForm.canonicalKey, '珂莱塔');
  assert.equal(carlottaForm.formLabel, '夏日旖旎');
  assert.equal(carlottaForm.videoRole, '珂莱塔【夏日旖旎】');

  const jinxiForm = resolveDialogueSpeakerProfile('今汐 (桃夭灼灼)');
  assert.equal(jinxiForm.canonicalKey, '今汐');
  assert.equal(jinxiForm.formLabel, '桃夭灼灼');
  assert.equal(jinxiForm.videoRole, '今汐【桃夭灼灼】');

  const yyQuotedForm = resolveDialogueSpeakerProfile('「秧秧」（玄翎）');
  assert.equal(yyQuotedForm.canonicalKey, '秧秧');
  assert.equal(yyQuotedForm.formLabel, '玄翎');
  assert.equal(yyQuotedForm.videoRole, '秧秧【玄翎】');

  // 5. miniapps-store 别名键归一与冲突偏好（保留规范键且保护男女漂泊者）
  const lsMap = new Map();
  const prevLS = globalThis.localStorage;
  try {
    globalThis.localStorage = {
      getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
      setItem: (k, v) => lsMap.set(k, String(v)),
      removeItem: (k) => lsMap.delete(k),
    };
    teardownMiniappsStore();
    lsMap.set('wuwa_miniapps_config_v1', JSON.stringify({
      dialogueBeautify: {
        customAvatars: {
          心: { mode: 'standing' },
          '「心」': { mode: 'alt2' },
          朽叶千咲: { mode: 'standing' },
          '漂泊者（男）': { mode: 'standing' },
          '漂泊者（女）': { mode: 'alt2' },
        },
      },
    }));
    const cfg = loadMiniappsConfig().dialogueBeautify;
    assert.equal(cfg.customAvatars['心'], undefined);
    assert.equal(cfg.customAvatars['「心」']?.mode, 'alt2');
    assert.equal(cfg.customAvatars['朽叶千咲'], undefined);
    assert.equal(cfg.customAvatars['千咲']?.mode, 'standing');
    assert.equal(cfg.customAvatars[ROVER_KEY_MALE]?.mode, 'standing');
    assert.equal(cfg.customAvatars[ROVER_KEY_FEMALE]?.mode, 'alt2');
  } finally {
    teardownMiniappsStore();
    globalThis.localStorage = prevLS;
  }
});

test('Phase 4 hardening: prototype-key blocking, alias patch override, peekDialogueBeautifyConfig, dynamicRole non-default, and parser edge cases', () => {
  // 1. Resolver never leaks Object.prototype members (toString / __proto__ / constructor)
  for (const protoName of ['toString', '__proto__', 'constructor', 'valueOf']) {
    const p = resolveDialogueSpeakerProfile(protoName, { customAvatars: {} });
    assert.equal(p.customEntry, null, `${protoName} must not leak prototype customEntry`);
  }

  // 2. Store prototype-key blocking, alias patch override, peekDialogueBeautifyConfig zero-copy, and dynamicRole isNonDefaultEntry
  const lsMap = new Map();
  const prevLS = globalThis.localStorage;
  try {
    globalThis.localStorage = {
      getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
      setItem: (k, v) => lsMap.set(k, String(v)),
      removeItem: (k) => lsMap.delete(k),
    };
    teardownMiniappsStore();
    lsMap.set('wuwa_miniapps_config_v1', JSON.stringify({
      dialogueBeautify: {
        customAvatars: {
          ' constructor ': { mode: 'standing' },
          '「prototype」': { mode: 'standing' },
          '心': { mode: 'default', dynamicRole: '心' },
          '「心」': { mode: 'default' },
        },
      },
    }));

    const peek1 = peekDialogueBeautifyConfig();
    const peek2 = peekDialogueBeautifyConfig();
    assert.equal(peek1, peek2, 'peekDialogueBeautifyConfig must return cached live reference');
    const cloned = getDialogueBeautifyConfig();
    assert.notEqual(cloned, peek1, 'getDialogueBeautifyConfig must still deep-clone');

    assert.equal(Object.hasOwn(peek1.customAvatars, 'constructor'), false);
    assert.equal(Object.hasOwn(peek1.customAvatars, 'prototype'), false);
    assert.equal(Object.hasOwn(peek1.customAvatars, '「prototype」'), false);
    assert.equal(peek1.customAvatars['「心」']?.dynamicRole, '心', 'dynamicRole counts as non-default and must survive empty canonical entry');

    // Direct setter rejects trimmed & quoted forbidden keys
    const afterBadSet = setCustomDialogueAvatar(' constructor ', { mode: 'alt2' });
    assert.equal(Object.hasOwn(afterBadSet.customAvatars, 'constructor'), false);
    const afterBadQuote = setCustomDialogueAvatar('「prototype」', { mode: 'alt2' });
    assert.equal(Object.hasOwn(afterBadQuote.customAvatars, 'prototype'), false);
    assert.equal(Object.hasOwn(afterBadQuote.customAvatars, '「prototype」'), false);

    // updateDialogueBeautifyConfig alias patch overrides existing canonical entry
    setCustomDialogueAvatar('「心」', { mode: 'alt2' });
    const patched = updateDialogueBeautifyConfig({ customAvatars: { 心: { mode: 'standing' } } });
    assert.equal(patched.customAvatars['「心」']?.mode, 'standing');
    assert.equal(Object.hasOwn(patched.customAvatars, '心'), false);
  } finally {
    teardownMiniappsStore();
    globalThis.localStorage = prevLS;
  }

  // 3. Parser P2-1: reject whitespace-only parens & allow optional whitespace before parens for 「心」
  assert.equal(parseDialogueLine('今汐（   ）「你好。」'), null);
  assert.equal(parseDialogueLine('「心」（   ）「你好。」'), null);
  assert.equal(parseDialogueLine('「心」 (   )「你好。」'), null);
  const xinSpaceForm = parseDialogueLine('「心」 (心月狐)「你好。」');
  assert.ok(xinSpaceForm, '「心」 (心月狐)「你好。」 must parse cleanly');
  assert.equal(xinSpaceForm.speaker, '「心」 (心月狐)');
  assert.equal(xinSpaceForm.speech, '你好。');
});

test('dialogue-avatar-resolver: FEIXUN_DB.characters 被缓存改写为 blob: URL 时仍保留官方 Avatars/<file> 与透明扣图判定', () => {
  const jinxiChar = FEIXUN_DB.characters['今汐'];
  assert.ok(jinxiChar, 'FEIXUN_DB.characters["今汐"] must exist');
  const prevAvatar = jinxiChar.avatar;
  try {
    jinxiChar.avatar = 'blob:https://local/fake-uuid';

    // 1. 显式单角色 mode: 'avatar'（如头像编辑器点击「飞讯头像」）
    const explicitAv = resolveDialogueSpeakerProfile('今汐', {
      dynamicEnabled: false,
      customAvatars: { 今汐: { mode: 'avatar' } },
    });
    assert.ok(explicitAv.avatarUrls[0].includes('Avatars/jinxi.webp'), 'mode=avatar avatarUrls[0] must use canonical Avatars/jinxi.webp');
    assert.equal(explicitAv.avatarUrls[0].startsWith('blob:'), false, 'mode=avatar avatarUrls[0] must skip ephemeral blob: URL');
    assert.ok(explicitAv.staticUrls[0].includes('Avatars/jinxi.webp'));
    const explicitMedia = resolveEffectiveAvatarMedia(explicitAv, { stylePreset: 'theater', dynamicEnabled: false, forceSquare: false });
    assert.equal(explicitMedia.isTransparentMedia, true, 'theater explicit mode=avatar must preserve isTransparentMedia=true');
    assert.equal(explicitMedia.isCutoutInBox, false);

    // 2. 全局 defaultStaticSource: 'avatar'
    const defaultAv = resolveDialogueSpeakerProfile('今汐', {
      dynamicEnabled: false,
      defaultStaticSource: 'avatar',
    });
    assert.ok(defaultAv.avatarUrls[0].includes('Avatars/jinxi.webp'), 'defaultStaticSource=avatar avatarUrls[0] must use canonical Avatars/jinxi.webp');
    assert.equal(defaultAv.avatarUrls[0].startsWith('blob:'), false);
    const defaultMedia = resolveEffectiveAvatarMedia(defaultAv, { stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'avatar', forceSquare: false });
    assert.equal(defaultMedia.isTransparentMedia, true, 'theater defaultStaticSource=avatar must preserve isTransparentMedia=true');
    assert.equal(defaultMedia.isCutoutInBox, false);
  } finally {
    jinxiChar.avatar = prevAvatar;
  }
});
