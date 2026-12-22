/**
 * @file character-assets.js
 * @description 跨包共享的角色官方立绘（StandingIllus）与头像（Avatars）路径单一真源（纯常量，支持 esbuild tree-shaking）
 */

import { resolveCanonicalActorKey } from './actor-identity.js';

export const WUWA_GITHUB_ASSET_BASE =
  'https://testingcf.jsdelivr.net/gh/daisenpodiesimple-dot/wuwa-release@main/';

/**
 * 将仓库相对路径拼装为完整 GitHub 静态资源 URL
 * @param {string} relPath
 * @returns {string}
 */
export function toGithubAssetUrl(relPath) {
  const clean = String(relPath || '').trim().replace(/^\/+/, '');
  return clean ? `${WUWA_GITHUB_ASSET_BASE}${clean}` : '';
}

/**
 * 将 `{ [key]: relPath }` 映射表批量转换为完整 GitHub 静态资源 URL 映射表
 * @param {Record<string, string>} relMap
 * @returns {Record<string, string>}
 */
export function mapValuesToGithubAssetUrls(relMap) {
  const out = {};
  for (const [key, relPath] of Object.entries(relMap || {})) {
    out[key] = toGithubAssetUrl(relPath);
  }
  return out;
}

/** 漂泊者立绘相对路径（按 legacy / 男 / 女 严格区分） */
export const ROVER_STANDING_PATHS = /* @__PURE__ */ Object.freeze({
  legacy: 'StandingIllus/piaobozhe.webp',
  m: 'OpeningLogos/RoverMale.webp',
  f: 'OpeningLogos/RoverFemale.webp',
});

/** 漂泊者头像相对路径（男 / 女 严格区分） */
export const ROVER_AVATAR_PATHS = /* @__PURE__ */ Object.freeze({
  m: 'Avatars/rovermale.webp',
  f: 'Avatars/roverfemale.webp',
});

/** 秧秧（玄翎）官方头像相对路径 */
export const YANGYANG_XUANLING_AVATAR_PATH = 'Avatars/yangyang_new.webp';

/** 拥有官方备选立绘的角色相对路径表 */
export const STANDING_ILLUS_ALT_PATHS = /* @__PURE__ */ Object.freeze({
  秧秧: 'StandingIllus/yangyang_new.webp',
});

/** 非漂泊者官方立绘相对路径全集（58 项，键名 '心' 与状态栏/正文美化一致） */
export const STANDING_ILLUS_PATHS = /* @__PURE__ */ Object.freeze({
  秧秧: 'StandingIllus/yangyang.webp',
  炽霞: 'StandingIllus/chixia.webp',
  白芷: 'StandingIllus/baizhi.webp',
  散华: 'StandingIllus/sanhua.webp',
  今汐: 'StandingIllus/jinxi.webp',
  鉴心: 'StandingIllus/jianxin.webp',
  椿: 'StandingIllus/chun.webp',
  弗洛洛: 'StandingIllus/fuluoluo.webp',
  安可: 'StandingIllus/anke.webp',
  吟霖: 'StandingIllus/yinlin.webp',
  桃祈: 'StandingIllus/taoqi.webp',
  长离: 'StandingIllus/changli.webp',
  折枝: 'StandingIllus/zhezhi.webp',
  守岸人: 'StandingIllus/shouanren.webp',
  灯灯: 'StandingIllus/dengdeng.webp',
  珂莱塔: 'StandingIllus/kelaita.webp',
  赞妮: 'StandingIllus/zanni.webp',
  菲比: 'StandingIllus/feibi.webp',
  洛可可: 'StandingIllus/luokeke.webp',
  卡提希娅: 'StandingIllus/katixiya.webp',
  夏空: 'StandingIllus/xiakong.webp',
  坎特蕾拉: 'StandingIllus/kanteleila.webp',
  露帕: 'StandingIllus/lupa.webp',
  尤诺: 'StandingIllus/younuo.webp',
  嘉贝莉娜: 'StandingIllus/jiabeilina.webp',
  千咲: 'StandingIllus/qianxiao.webp',
  莫宁: 'StandingIllus/moning.webp',
  琳奈: 'StandingIllus/linnai.webp',
  爱弥斯: 'StandingIllus/aimisi.webp',
  西格莉卡: 'StandingIllus/xigelika.webp',
  绯雪: 'StandingIllus/feixue.webp',
  达妮娅: 'StandingIllus/daniya.webp',
  露西: 'StandingIllus/luxi.webp',
  丽贝卡: 'StandingIllus/libeika.webp',
  洛瑟菈: 'StandingIllus/luosela.webp',
  丹瑾: 'StandingIllus/danjin.webp',
  维里奈: 'StandingIllus/weilinai.webp',
  釉瑚: 'StandingIllus/youhu.webp',
  奥古斯塔: 'StandingIllus/aogusita.webp',
  卜灵: 'StandingIllus/buling.webp',
  穗穗: 'StandingIllus/suisui.webp',
  清宵: 'StandingIllus/qingxiao.webp',
  锁暝: 'StandingIllus/suoming.webp',
  莉莉: 'StandingIllus/lili.webp',
  心: 'StandingIllus/xin.webp',
  安娜: 'StandingIllus/anna.webp',
  露希尔: 'StandingIllus/luxier.webp',
  凌阳: 'StandingIllus/lingyang.webp',
  莫特斐: 'StandingIllus/motefei.webp',
  布兰特: 'StandingIllus/bulante.webp',
  景燃: 'StandingIllus/jingran.webp',
  卡卡罗: 'StandingIllus/kakaluo.webp',
  渊武: 'StandingIllus/yuanwu.webp',
  相里要: 'StandingIllus/xiangliyao.webp',
  秋水: 'StandingIllus/qiushui.webp',
  忌炎: 'StandingIllus/jiyan.webp',
  仇远: 'StandingIllus/qiuyuan.webp',
  '陆·赫斯': 'StandingIllus/luhesi.webp',
});

/** 非漂泊者官方头像相对路径全集（73 项，含 15 位 NPC，键名 '「心」' 对齐 ACTOR_ALIAS_GROUPS） */
export const AVATAR_PATHS = /* @__PURE__ */ Object.freeze({
  秧秧: 'Avatars/yangyang.webp',
  炽霞: 'Avatars/chixia.webp',
  白芷: 'Avatars/baizhi.webp',
  散华: 'Avatars/sanhua.webp',
  今汐: 'Avatars/jinxi.webp',
  鉴心: 'Avatars/jianxin.webp',
  椿: 'Avatars/chun.webp',
  弗洛洛: 'Avatars/fuluoluo.webp',
  安可: 'Avatars/anke.webp',
  吟霖: 'Avatars/yinlin.webp',
  桃祈: 'Avatars/taoqi.webp',
  长离: 'Avatars/changli.webp',
  折枝: 'Avatars/zhezhi.webp',
  守岸人: 'Avatars/shouanren.webp',
  灯灯: 'Avatars/dengdeng.webp',
  珂莱塔: 'Avatars/kelaita.webp',
  赞妮: 'Avatars/zanni.webp',
  菲比: 'Avatars/feibi.webp',
  洛可可: 'Avatars/luokeke.webp',
  卡提希娅: 'Avatars/katixiya.webp',
  夏空: 'Avatars/xiakong.webp',
  坎特蕾拉: 'Avatars/kanteleila.webp',
  露帕: 'Avatars/lupa.webp',
  尤诺: 'Avatars/younuo.webp',
  嘉贝莉娜: 'Avatars/jiabeilina.webp',
  千咲: 'Avatars/qianxiao.webp',
  莫宁: 'Avatars/moning.webp',
  琳奈: 'Avatars/linnai.webp',
  爱弥斯: 'Avatars/aimisi.webp',
  西格莉卡: 'Avatars/xigelika.webp',
  绯雪: 'Avatars/feixue.webp',
  达妮娅: 'Avatars/daniya.webp',
  露西: 'Avatars/luxi.webp',
  丽贝卡: 'Avatars/libeika.webp',
  洛瑟菈: 'Avatars/luosela.webp',
  丹瑾: 'Avatars/danjin.webp',
  维里奈: 'Avatars/weilinai.webp',
  釉瑚: 'Avatars/youhu.webp',
  奥古斯塔: 'Avatars/aogusita.webp',
  卜灵: 'Avatars/buling.webp',
  穗穗: 'Avatars/suisui.webp',
  清宵: 'Avatars/qingxiao.webp',
  锁暝: 'Avatars/suoming.webp',
  莉莉: 'Avatars/lili.webp',
  布兰特: 'Avatars/bulante.webp',
  忌炎: 'Avatars/jiyan.webp',
  相里要: 'Avatars/xiangliyao.webp',
  莫特斐: 'Avatars/motefei.webp',
  渊武: 'Avatars/yuanwu.webp',
  秋水: 'Avatars/qiushui.webp',
  凌阳: 'Avatars/lingyang.webp',
  卡卡罗: 'Avatars/kakaluo.webp',
  '陆·赫斯': 'Avatars/luhesi.webp',
  仇远: 'Avatars/qiuyuan.webp',
  伤痕: 'Avatars/shanghen.webp',
  克里斯托弗: 'Avatars/kelisituofu.webp',
  科波拉: 'Avatars/kebola.webp',
  阿布: 'Avatars/abu.webp',
  蒂娜: 'Avatars/dina.webp',
  莉莉贝: 'Avatars/lilibei.webp',
  佩洛: 'Avatars/peiluo.webp',
  梅塔: 'Avatars/meita.webp',
  偃师: 'Avatars/yanshi.webp',
  礼荣: 'Avatars/lirong.webp',
  卡瓦莎: 'Avatars/kawasha.webp',
  芬莱克: 'Avatars/fenlaike.webp',
  涅索: 'Avatars/niesuo.webp',
  景燃: 'Avatars/jingran.webp',
  '「心」': 'Avatars/xinyuehu.webp',
  璇情: 'Avatars/xuanqing.webp',
  安娜: 'Avatars/anna.webp',
  IRIS: 'Avatars/iris.png',
  露希尔: 'Avatars/luxier.webp',
});

/** 经像素审计确认无透明通道的官方头像文件名集合（13 项 RGB 不透明头像） */
export const OPAQUE_AVATAR_FILES = /* @__PURE__ */ Object.freeze(new Set([
  'abu.webp', 'dina.webp', 'fenlaike.webp', 'kawasha.webp', 'kebola.webp', 'kelisituofu.webp',
  'lilibei.webp', 'lirong.webp', 'meita.webp', 'niesuo.webp', 'peiluo.webp', 'shanghen.webp', 'yanshi.webp',
]));

/** 经像素审计确认带透明通道的官方头像文件名白名单（63 项 RGBA 透明头像，派生自官方路径真源） */
export const TRANSPARENT_AVATAR_FILES = /* @__PURE__ */ Object.freeze(new Set(
  [...Object.values(AVATAR_PATHS), ...Object.values(ROVER_AVATAR_PATHS), YANGYANG_XUANLING_AVATAR_PATH]
    .map((p) => String(p || '').split('/').pop().toLowerCase())
    .filter((f) => f && !OPAQUE_AVATAR_FILES.has(f))
));

/**
 * 按共享规范身份表解析角色官方头像完整 URL（未命中返回 null）
 * @param {string} name
 * @returns {string | null}
 */
export function resolveSharedAvatarUrl(name) {
  const key = resolveCanonicalActorKey(name, AVATAR_PATHS);
  return key ? toGithubAssetUrl(AVATAR_PATHS[key]) : null;
}
