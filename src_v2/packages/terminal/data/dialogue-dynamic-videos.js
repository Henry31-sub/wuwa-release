/**
 * @file dialogue-dynamic-videos.js
 * @description 正文美化动态头像 MP4 自托管路由表（全量走本仓库 DynamicAvatars/<slug>.mp4 + 6 路统一优选）
 */

import { buildGithubAssetUrls } from '../../../shared/utils/github-assets.js';

/** 77 项角色/形态名 -> DynamicAvatars/<slug>.mp4 无冲突 ASCII 文件名映射 */
export const WUWA_DYNAMIC_VIDEO_SLUG_MAP = Object.freeze({
  秧秧: 'yangyang',
  维里奈: 'weilinai',
  炽霞: 'chixia',
  菲比: 'feibi',
  卡提希娅: 'katixiya',
  露帕: 'lupa',
  弗洛洛: 'fuluoluo',
  爱弥斯: 'aimisi',
  琳奈: 'linnai',
  千咲: 'qianxiao',
  嘉贝莉娜: 'jiabeilina',
  卜灵: 'buling',
  灯灯: 'dengdeng',
  折枝: 'zhezhi',
  珂莱塔: 'kelaita',
  今汐: 'jinxi',
  赞妮: 'zanni',
  白芷: 'baizhi',
  长离: 'changli',
  丹瑾: 'danjin',
  安可: 'anke',
  洛可可: 'luokeke',
  吟霖: 'yinlin',
  夏空: 'xiakong',
  尤诺: 'younuo',
  奥古斯塔: 'aogusita',
  莫宁: 'moning',
  鉴心: 'jianxin',
  守岸人: 'shouanren',
  椿: 'chun',
  釉瑚: 'youhu',
  坎特蕾拉: 'kanteleila',
  桃祈: 'taoqi',
  散华: 'sanhua',
  西格莉卡: 'xigelika',
  洛瑟菈: 'luosela',
  绯雪: 'feixue',
  达妮娅: 'daniya',
  穗穗: 'suisui',
  清宵: 'qingxiao',
  锁暝: 'suoming',
  莉莉: 'lili',
  娜波摩: 'nabomo',
  心: 'xin',
  玛格烈特: 'mageliete',
  罗斯玛丽: 'luosimali',
  '今汐【桃夭灼灼】': 'jinxi_taoyao',
  '千咲【蜜桃冰】': 'qianxiao_mitaobing',
  '卡提希娅【芙露德莉斯】': 'katixiya_fuludelisi',
  '漂泊者【女】': 'rover_female',
  '珂莱塔【夏日旖旎】': 'kelaita_xiari',
  '琳奈【薄荷糖】': 'linnai_bohetang',
  '秧秧【玄翎】': 'yangyang_xuanling',
  '莫宁【呢绒梦】': 'moning_nirongmeng',
  '长离【桂枝宁芙】': 'changli_guizhi',
  布兰特: 'bulante',
  仇远: 'qiuyuan',
  相里要: 'xiangliyao',
  秋水: 'qiushui',
  忌炎: 'jiyan',
  卡卡罗: 'kakaluo',
  凌阳: 'lingyang',
  渊武: 'yuanwu',
  '陆·赫斯': 'luhesi',
  莫特斐: 'motefei',
  伤痕: 'shanghen',
  克里斯托弗: 'kelisituofu',
  景然: 'jingran',
  '漂泊者【男】': 'rover_male',
  阿布: 'abu',
  塞谬塞: 'saimiusai',
  安娜: 'anna',
  格尔黛: 'geerdai',
  爱普利: 'aipuli',
  砂: 'sha',
  艾娅: 'aiya',
  露希尔: 'luxier',
});

/**
 * 构造自托管角色动态 MP4 候选线路（统一走本仓库 github-assets 6 路优选）
 * @param {string} videoRole
 * @returns {string[]}
 */
export function buildWuwaDynamicVideoUrls(videoRole) {
  const role = String(videoRole || '').trim();
  if (!role || !Object.hasOwn(WUWA_DYNAMIC_VIDEO_SLUG_MAP, role)) return [];
  return buildGithubAssetUrls(`DynamicAvatars/${WUWA_DYNAMIC_VIDEO_SLUG_MAP[role]}.mp4`);
}
