/**
 * @file dialogue-avatars-data.js
 * @description 正文美化角色头像静态字典（动态 MP4 角色表、形态表、主题色 RGB、R2 与官方立绘/头像映射）
 */

import { ROVER_KEY_MALE, ROVER_KEY_FEMALE } from '../../../shared/contracts/actor-identity.js';
import {
  STANDING_ILLUS_PATHS,
  STANDING_ILLUS_ALT_PATHS,
  ROVER_STANDING_PATHS,
  AVATAR_PATHS,
  ROVER_AVATAR_PATHS,
  YANGYANG_XUANLING_AVATAR_PATH,
} from '../../../shared/contracts/character-assets.js';
import {
  WUWA_DYNAMIC_VIDEO_SLUG_MAP,
  buildWuwaDynamicVideoUrls,
} from './dialogue-dynamic-videos.js';

export {
  ROVER_KEY_MALE,
  ROVER_KEY_FEMALE,
  WUWA_DYNAMIC_VIDEO_SLUG_MAP,
  buildWuwaDynamicVideoUrls,
};
export const PLAYER_DIALOGUE_KEY = '__PLAYER__';
export const DIALOGUE_STYLE_PRESETS = Object.freeze(['theater', 'folio', 'bubble']);
export const DIALOGUE_STATIC_SOURCES = Object.freeze(['alt1', 'alt2', 'standing', 'avatar']);
export const WUWA_R2_BASE = 'https://wuwaimages.dpdns.org/';

/** 构造 R2 CG 通用立绘 URL（num=1 或 2，空角色名返回空串） */
export function buildR2CgUrl(cgChar, form = '默认', num = 1) {
  const charKey = String(cgChar || '').trim();
  if (!charKey) return '';
  const formKey = String(form || '默认').trim() || '默认';
  return `${WUWA_R2_BASE}${encodeURIComponent(`${charKey}/${formKey}/SFW/通用/${num === 2 ? 2 : 1}.webp`).replace(/%2F/g, '/')}`;
}

/** 漂泊者按性别严格隔离的官方资产定义（彻底杜绝男漂混用女漂立绘或 R2 图） */
export const ROVER_OFFICIAL_ASSETS = Object.freeze({
  m: Object.freeze({
    canonicalKey: ROVER_KEY_MALE,
    dynamicRole: '漂泊者【男】',
    standingPaths: Object.freeze([ROVER_STANDING_PATHS.m]),
    avatarPaths: Object.freeze([ROVER_AVATAR_PATHS.m, 'JourneyArt/atlas/rover_portrait_m.webp']),
    r2CgChar: '',
  }),
  f: Object.freeze({
    canonicalKey: ROVER_KEY_FEMALE,
    dynamicRole: '漂泊者【女】',
    standingPaths: Object.freeze([ROVER_STANDING_PATHS.f, ROVER_STANDING_PATHS.legacy]),
    avatarPaths: Object.freeze([ROVER_AVATAR_PATHS.f, 'JourneyArt/atlas/rover_portrait_f.webp']),
    r2CgChar: '女漂泊者',
  }),
});

/** 自托管动态头像视频角色全集（77 项，对应本仓库 DynamicAvatars/<slug>.mp4） */
export const WUWA_DYNAMIC_ROLE_LIST = Object.freeze([
  '秧秧', '维里奈', '炽霞', '菲比', '卡提希娅', '露帕', '弗洛洛', '爱弥斯', '琳奈', '千咲',
  '嘉贝莉娜', '卜灵', '灯灯', '折枝', '珂莱塔', '今汐', '赞妮', '白芷', '长离', '丹瑾',
  '安可', '洛可可', '吟霖', '夏空', '尤诺', '奥古斯塔', '莫宁', '鉴心', '守岸人', '椿',
  '釉瑚', '坎特蕾拉', '桃祈', '散华', '西格莉卡', '洛瑟菈', '绯雪', '达妮娅', '穗穗', '清宵',
  '锁暝', '莉莉', '娜波摩', '心', '玛格烈特', '罗斯玛丽', '今汐【桃夭灼灼】', '千咲【蜜桃冰】',
  '卡提希娅【芙露德莉斯】', '漂泊者【女】', '珂莱塔【夏日旖旎】', '琳奈【薄荷糖】', '秧秧【玄翎】',
  '莫宁【呢绒梦】', '长离【桂枝宁芙】', '布兰特', '仇远', '相里要', '秋水', '忌炎',
  '卡卡罗', '凌阳', '渊武', '陆·赫斯', '莫特斐', '伤痕', '克里斯托弗', '景然', '漂泊者【男】', '阿布',
  '塞谬塞', '安娜', '格尔黛', '爱普利', '砂', '艾娅', '露希尔',
]);

/** 本地规范名/形态名/拼写差异 -> 动态视频角色键名（对应 DynamicAvatars/<slug>.mp4 映射键） */
export const WUWA_DYNAMIC_ROLE_ALIASES = Object.freeze({
  景燃: '景然',
  '漂泊者（女）': '漂泊者【女】',
  '漂泊者(女)': '漂泊者【女】',
  女漂泊者: '漂泊者【女】',
  '漂泊者（男）': '漂泊者【男】',
  '漂泊者(男)': '漂泊者【男】',
  男漂泊者: '漂泊者【男】',
  '秧秧（玄翎）': '秧秧【玄翎】',
  '秧秧(玄翎)': '秧秧【玄翎】',
  玄翎: '秧秧【玄翎】',
  '卡提希娅（芙露德莉斯）': '卡提希娅【芙露德莉斯】',
  '卡提希娅(芙露德莉斯)': '卡提希娅【芙露德莉斯】',
  芙露德莉斯: '卡提希娅【芙露德莉斯】',
  '今汐（桃夭灼灼）': '今汐【桃夭灼灼】',
  '今汐(桃夭灼灼)': '今汐【桃夭灼灼】',
  '千咲（蜜桃冰）': '千咲【蜜桃冰】',
  '千咲(蜜桃冰)': '千咲【蜜桃冰】',
  '珂莱塔（夏日旖旎）': '珂莱塔【夏日旖旎】',
  '珂莱塔(夏日旖旎)': '珂莱塔【夏日旖旎】',
  '琳奈（薄荷糖）': '琳奈【薄荷糖】',
  '琳奈(薄荷糖)': '琳奈【薄荷糖】',
  '莫宁（呢绒梦）': '莫宁【呢绒梦】',
  '莫宁(呢绒梦)': '莫宁【呢绒梦】',
  '长离（桂枝宁芙）': '长离【桂枝宁芙】',
  '长离(桂枝宁芙)': '长离【桂枝宁芙】',
  '绯雪【月沉霜】': '绯雪',
  '绯雪（月沉霜）': '绯雪',
  '绯雪(月沉霜)': '绯雪',
});

/** 多形态/皮肤角色可选形态表（仅非漂泊者角色，男/女漂泊者严格分键独立） */
export const WUWA_CHAR_FORMS = Object.freeze({
  今汐: Object.freeze([
    { id: 'default', label: '默认', dynamicRole: '今汐', r2Form: '默认', standingPath: 'StandingIllus/jinxi.webp' },
    { id: 'taoyao', label: '桃夭灼灼', dynamicRole: '今汐【桃夭灼灼】', r2Form: '桃夭灼灼服饰', standingPath: '' },
  ]),
  秧秧: Object.freeze([
    { id: 'default', label: '默认', dynamicRole: '秧秧', r2Form: '默认', standingPath: 'StandingIllus/yangyang.webp' },
    { id: 'xuanling', label: '玄翎', dynamicRole: '秧秧【玄翎】', r2Form: '玄翎形态', standingPath: 'StandingIllus/yangyang_new.webp' },
  ]),
  卡提希娅: Object.freeze([
    { id: 'default', label: '默认', dynamicRole: '卡提希娅', r2Form: '默认', standingPath: 'StandingIllus/katixiya.webp' },
    { id: 'fuludelisi', label: '芙露德莉斯', dynamicRole: '卡提希娅【芙露德莉斯】', r2Form: '芙露德莉斯形态', standingPath: '' },
  ]),
  千咲: Object.freeze([
    { id: 'default', label: '默认', dynamicRole: '千咲', r2Form: '默认', standingPath: 'StandingIllus/qianxiao.webp' },
    { id: 'mitaobing', label: '蜜桃冰', dynamicRole: '千咲【蜜桃冰】', r2Form: '默认', standingPath: '' },
  ]),
  珂莱塔: Object.freeze([
    { id: 'default', label: '默认', dynamicRole: '珂莱塔', r2Form: '默认', standingPath: 'StandingIllus/kelaita.webp' },
    { id: 'xiari', label: '夏日旖旎', dynamicRole: '珂莱塔【夏日旖旎】', r2Form: '默认', standingPath: '' },
  ]),
  琳奈: Object.freeze([
    { id: 'default', label: '默认', dynamicRole: '琳奈', r2Form: '默认', standingPath: 'StandingIllus/linnai.webp' },
    { id: 'bohetang', label: '薄荷糖', dynamicRole: '琳奈【薄荷糖】', r2Form: '默认', standingPath: '' },
  ]),
  莫宁: Object.freeze([
    { id: 'default', label: '默认', dynamicRole: '莫宁', r2Form: '默认', standingPath: 'StandingIllus/moning.webp' },
    { id: 'nirongmeng', label: '呢绒梦', dynamicRole: '莫宁【呢绒梦】', r2Form: '默认', standingPath: '' },
  ]),
  长离: Object.freeze([
    { id: 'default', label: '默认', dynamicRole: '长离', r2Form: '默认', standingPath: 'StandingIllus/changli.webp' },
    { id: 'guizhi', label: '桂枝宁芙', dynamicRole: '长离【桂枝宁芙】', r2Form: '默认', standingPath: '' },
  ]),
});

/** 角色专属主题色（RGB 三元组，覆盖全量 77 动态角色与本卡角色/NPC） */
export const WUWA_CHAR_ACCENT_RGB = Object.freeze({
  秧秧: '94, 165, 164',
  维里奈: '125, 181, 106',
  炽霞: '223, 92, 84',
  菲比: '213, 183, 106',
  卡提希娅: '217, 175, 63',
  露帕: '185, 79, 88',
  弗洛洛: '198, 75, 108',
  爱弥斯: '255, 126, 168',
  琳奈: '100, 182, 167',
  千咲: '216, 104, 126',
  嘉贝莉娜: '210, 104, 79',
  卜灵: '154, 130, 208',
  灯灯: '217, 172, 79',
  折枝: '213, 154, 175',
  珂莱塔: '134, 174, 203',
  今汐: '120, 201, 190',
  赞妮: '197, 154, 82',
  白芷: '128, 191, 168',
  长离: '221, 112, 87',
  丹瑾: '217, 101, 120',
  安可: '231, 143, 172',
  洛可可: '140, 120, 189',
  吟霖: '180, 95, 145',
  夏空: '98, 191, 160',
  尤诺: '145, 169, 215',
  奥古斯塔: '222, 105, 72',
  莫宁: '126, 147, 187',
  鉴心: '101, 165, 142',
  守岸人: '103, 169, 216',
  椿: '209, 77, 99',
  釉瑚: '118, 169, 214',
  坎特蕾拉: '154, 114, 200',
  桃祈: '217, 154, 167',
  散华: '143, 175, 201',
  西格莉卡: '106, 176, 200',
  洛瑟菈: '201, 111, 145',
  绯雪: '207, 108, 132',
  达妮娅: '255, 126, 168',
  穗穗: '199, 166, 93',
  清宵: '115, 127, 182',
  锁暝: '103, 101, 142',
  莉莉: '165, 107, 216',
  娜波摩: '92, 145, 201',
  心: '217, 128, 150',
  玛格烈特: '183, 123, 194',
  罗斯玛丽: '145, 104, 165',
  '今汐【桃夭灼灼】': '232, 154, 165',
  '千咲【蜜桃冰】': '237, 169, 157',
  '卡提希娅【芙露德莉斯】': '217, 175, 63',
  '漂泊者【女】': '208, 178, 124',
  '漂泊者（女）': '208, 178, 124',
  '珂莱塔【夏日旖旎】': '86, 183, 200',
  '琳奈【薄荷糖】': '113, 205, 181',
  '秧秧【玄翎】': '80, 111, 120',
  '莫宁【呢绒梦】': '167, 149, 197',
  '长离【桂枝宁芙】': '197, 162, 100',
  布兰特: '217, 119, 79',
  仇远: '101, 120, 140',
  相里要: '116, 123, 192',
  秋水: '92, 158, 187',
  忌炎: '77, 150, 133',
  卡卡罗: '123, 105, 178',
  凌阳: '201, 154, 84',
  渊武: '92, 127, 168',
  '陆·赫斯': '128, 117, 143',
  莫特斐: '169, 88, 101',
  伤痕: '151, 76, 87',
  克里斯托弗: '116, 100, 135',
  景然: '125, 151, 119',
  景燃: '125, 151, 119',
  '漂泊者【男】': '78, 152, 228',
  '漂泊者（男）': '78, 152, 228',
  漂泊者: '88, 158, 226',
  阿布: '216, 180, 78',
  露西: '186, 134, 214',
  丽贝卡: '86, 186, 168',
  IRIS: '104, 178, 224',
  璇情: '214, 152, 126',
  安娜: '196, 146, 134',
  露希尔: '150, 140, 204',
  塞谬塞: '184, 128, 158',
  格尔黛: '138, 168, 198',
  爱普利: '218, 164, 118',
  砂: '186, 76, 82',
  艾娅: '116, 178, 230',
  芬莱克: '134, 126, 152',
  蒂娜: '198, 136, 150',
  佩洛: '168, 150, 118',
  偃师: '124, 144, 158',
  卡瓦莎: '182, 142, 112',
  梅塔: '132, 158, 178',
  涅索: '126, 138, 162',
  礼荣: '158, 142, 116',
  科波拉: '150, 118, 136',
  莉莉贝: '212, 148, 176',
});

const r2Entry = (cgChar, forms = ['默认']) =>
  Object.freeze({ cgChar, defaultForm: forms[0], forms: Object.freeze(forms) });

/** R2 CG 静态立绘映射（支持 SFW/通用/1.webp 与 2.webp，保留导出名向后兼容） */
export const WUWA_R2_ALT2_MAP = Object.freeze({
  今汐: r2Entry('今汐', ['默认', '桃夭灼灼服饰']),
  千咲: r2Entry('千咲'),
  卡提希娅: r2Entry('卡提希娅', ['默认', '芙露德莉斯形态']),
  女漂泊者: r2Entry('女漂泊者'),
  '漂泊者（女）': r2Entry('女漂泊者'),
  奥古斯塔: r2Entry('奥古斯塔'),
  尤诺: r2Entry('尤诺'),
  弗洛洛: r2Entry('弗洛洛'),
  清宵: r2Entry('清宵'),
  爱弥斯: r2Entry('爱弥斯'),
  珂莱塔: r2Entry('珂莱塔'),
  琳奈: r2Entry('琳奈'),
  秧秧: r2Entry('秧秧', ['默认', '玄翎形态']),
  穗穗: r2Entry('穗穗'),
  绯雪: r2Entry('绯雪'),
  赞妮: r2Entry('赞妮'),
  守岸人: r2Entry('守岸人'),
  长离: r2Entry('长离'),
  椿: r2Entry('椿'),
  菲比: r2Entry('菲比'),
  达妮娅: r2Entry('达妮娅'),
  桃祈: r2Entry('桃祈'),
  莫宁: r2Entry('莫宁'),
  炽霞: r2Entry('炽霞'),
  白芷: r2Entry('白芷'),
  坎特蕾拉: r2Entry('坎特蕾拉'),
  洛瑟菈: r2Entry('洛瑟菈'),
  吟霖: r2Entry('吟霖'),
  嘉贝莉娜: r2Entry('嘉贝莉娜'),
  心: r2Entry('心'),
  莉莉: r2Entry('莉莉'),
  卜灵: r2Entry('卜灵'),
  丹瑾: r2Entry('丹瑾'),
  安可: r2Entry('安可'),
  灯灯: r2Entry('灯灯'),
  西格莉卡: r2Entry('西格莉卡'),
  折枝: r2Entry('折枝'),
  洛可可: r2Entry('洛可可'),
  夏空: r2Entry('夏空'),
  维里奈: r2Entry('维里奈'),
  散华: r2Entry('散华'),
  釉瑚: r2Entry('釉瑚'),
  锁暝: r2Entry('锁暝'),
  露帕: r2Entry('露帕'),
  塞谬塞: r2Entry('塞谬塞'),
  格尔黛: r2Entry('格尔黛'),
  爱普利: r2Entry('爱普利'),
  安娜: r2Entry('安娜'),
});

/** GitHub 官方立绘路径映射（派生自共享 character-assets，漂泊者按男/女严格分键，禁止性别模糊键） */
export const WUWA_STANDING_ILLUS_MAP = Object.freeze({
  ...STANDING_ILLUS_PATHS,
  [ROVER_KEY_MALE]: ROVER_STANDING_PATHS.m,
  [ROVER_KEY_FEMALE]: ROVER_STANDING_PATHS.f,
  '秧秧【玄翎】': STANDING_ILLUS_ALT_PATHS.秧秧,
  '秧秧（玄翎）': STANDING_ILLUS_ALT_PATHS.秧秧,
});

/** 飞讯内置库之外的 GitHub Avatars/ 补充映射（派生自共享 character-assets） */
export const WUWA_EXTRA_AVATAR_MAP = Object.freeze({
  ...AVATAR_PATHS,
  '秧秧【玄翎】': YANGYANG_XUANLING_AVATAR_PATH,
  '秧秧（玄翎）': YANGYANG_XUANLING_AVATAR_PATH,
});

/** 默认兜底主题色（未收录角色/路人） */
export const DEFAULT_ACTOR_ACCENT_RGB = '148, 163, 184';
export const DEFAULT_PLAYER_ACCENT_RGB = '186, 142, 68';
