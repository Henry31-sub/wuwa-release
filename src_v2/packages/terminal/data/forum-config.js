/**
 * @file forum-config.js
 * @description 索拉论坛五区配置、地区好友解锁门槛、多属地预设、静态兜底关键词锚点池与默认昵称
 */

const FACTION_LOGO_BASE =
  'https://testingcf.jsdelivr.net/gh/daisenpodiesimple-dot/wuwa-release@main/FactionLogos/';

/** 单个论坛开启所需的对应地区已解锁好友最低人数 */
export const FORUM_UNLOCK_MIN_FRIENDS = 3;

export const FORUM_CHANNELS = [
  {
    id: 'huanglong',
    name: '今涯论坛',
    region: '瑝珑',
    desc: '上今涯，知天下',
    ip: '今州',
    ipPool: ['今州', '玄方地界', '乘霄山', '明庭', '梦州', '越州', '重州', '华胥研究院'],
    orbClass: 'is-huanglong',
    logoUrl: `${FACTION_LOGO_BASE}01_huanglong.png`,
  },
  {
    id: 'rinascita',
    name: '假面沙龙',
    region: '黎那汐塔',
    desc: '戴上面具，畅所欲言',
    ip: '拉古那',
    ipPool: ['拉古那', '七丘', '黎乔利群岛', '莉莉兰德', '阿维纽林', '桑古伊斯狩原'],
    orbClass: 'is-rinascita',
    logoUrl: `${FACTION_LOGO_BASE}04_rinascita.png`,
  },
  {
    id: 'lahai',
    name: '星炬论坛',
    region: '拉海洛',
    desc: '星炬校园日常与情报',
    ip: '星炬学院',
    ipPool: ['星炬学院', '拉海洛', '罗伊冰原', '浮光林', '坠剑湖', '冰原运输港', '深空联合'],
    orbClass: 'is-lahai',
    logoUrl: `${FACTION_LOGO_BASE}06_startorch.png`,
  },
  {
    id: 'blackshores',
    name: '黑海岸内网',
    region: '黑海岸',
    desc: '黑海岸成员内部交流',
    ip: '黑海岸',
    ipPool: ['黑海岸', '泰缇斯枢纽', '今州', '拉古那', '拉海洛'],
    orbClass: 'is-blackshores',
    logoUrl: `${FACTION_LOGO_BASE}03_black_shores.png`,
  },
  {
    id: 'newfed',
    name: '柯林奇奇闻',
    region: '新联邦',
    desc: '头版快讯与联邦热议',
    ip: '普罗维亚',
    ipPool: ['普罗维亚', '水牛岩', '无法地带', '旧伊甸', '布法罗山脉', '阿尔戈港', '大盐瑚泉', '荒弃平原', '沉落海'],
    orbClass: 'is-newfed',
    logoUrl: `${FACTION_LOGO_BASE}10_new_fed.png`,
    minFriends: 5,
  },
];

export const FORUM_CHANNEL_MAP = Object.fromEntries(FORUM_CHANNELS.map((item) => [item.id, item]));

export const FORUM_IP_PRESETS = [
  '瑝珑',
  '今州',
  '乘霄山',
  '玄方地界',
  '梦州',
  '越州',
  '重州',
  '明庭',
  '黎那汐塔',
  '拉古那',
  '七丘',
  '黎乔利群岛',
  '莉莉兰德',
  '拉海洛',
  '星炬学院',
  '罗伊冰原',
  '浮光林',
  '黑海岸',
  '新联邦',
  '普罗维亚',
  '水牛岩',
  '无法地带',
  '旧伊甸',
  '布法罗山脉',
  '阿尔戈港',
  '大盐瑚泉',
  '荒弃平原',
  '沉落海',
  '未知',
];

export const FORUM_RANDOM_NICKS = [
  '匿名共鸣者',
  '今州散步中',
  '拉古那晚风',
  '星炬赶早八',
  '黑海岸值班员',
  '乘霄山云游客',
  '七丘观赛席',
  '声骸研究员',
  '路过的巡尉',
  '贡多拉乘客',
  '冰原信号塔',
  '玄方听雨客',
  '浮光林迷路人',
  '重州打工人',
  '黎乔利甩竿手',
  '普罗维亚夜班车',
  '水牛岩淘金客',
  '阿尔戈港听潮人',
];

/** 刷新弹窗展示五个主论坛（各自内部多属地由 AI 自然分布） */
export const FORUM_REFRESH_OPTIONS = FORUM_CHANNELS.map((ch) => ({
  id: ch.id,
  forum: ch.id,
  label: ch.name,
  region: ch.region,
}));

/**
 * 各地区论坛对应的静态兜底关键词锚点池（动态从世界书提取不足或离线预览时补足）
 */
export const FORUM_FALLBACK_KEYWORDS = {
  huanglong: {
    all: [
      '瑝珑', '今州城', '边庭', '华胥研究院', '乘霄山', '夜归军', '巡尉',
      '追月节', '呜呜物流', '玄方地界', '玄方城', '定玄卫', '机傀', '今州冒菜', '酿肉豆腐',
    ],
    今州: [
      '今州城', '边庭', '华胥研究院', '乘霄山', '落泉居', '夜归军', '巡尉',
      '追月节', '呜呜物流', '攀花', '今州冒菜', '酿肉豆腐',
    ],
    玄方地界: [
      '玄方地界', '玄方城', '悬天构', '雾隐阁', '定玄卫', '琢钧堂',
      '昭明商会', '机傀', '云帛机骑', '锦霞珠',
    ],
  },
  rinascita: {
    all: [
      '黎那汐塔', '拉古那城', '银行街', '莫塔里家族', '翡萨烈家族', '隐海修会',
      '奥德赛歌剧院', '愚人剧团', '狂欢节', '贡多拉', '七丘', '大角斗赛', '荣耀狮像', '热海皇梨披萨',
    ],
    拉古那: [
      '拉古那城', '黎那汐塔', '银行街', '莫塔里家族', '翡萨烈家族', '隐海修会',
      '奥德赛歌剧院', '愚人剧团', '狂欢节', '贡多拉', '热海皇梨披萨',
    ],
    七丘: [
      '七丘', '卡庇托山城', '烈日酒馆', '列奥尼达广场', '桑古伊斯', '四方殿',
      '大角斗赛', '荣耀之丘', '荣耀狮像', '荣耀烤肉',
    ],
  },
  lahai: {
    all: [
      '星炬学院', '拉海洛', '深空联合', '拉贝尔学部', '星炬食堂', '科考摩托',
      '换日庆典', '飞行雪绒', '浮光林', '坠剑湖', '罗伊冰原', '冰原运输港', '天槎空间站',
    ],
  },
  blackshores: {
    all: [
      '黑海岸', '泰缇斯系统', '黑海岸地表', '泰提斯枢纽', '花房', '调律大厅',
      '谬误收容所', '先行公约', '信标', '声骸', '悲鸣', '索诺拉', '咕咕河豚',
    ],
  },
  newfed: {
    all: [
      '新联邦', '普罗维亚', '布法罗山脉', '水牛岩', '旧伊甸', '无法地带',
      '阿尔戈港', '大盐瑚泉', '荒弃平原', '沉落海', '柯林奇联合广播公司',
      '灰岭能源', '哈默韦医疗中心', '共鸣限擎', '淘金客', '幽灵猎犬',
      '远海遗声', '蜃影', '暴雨季',
    ],
    布法罗山脉: [
      '布法罗山脉', '水牛岩', '旧伊甸', '无法地带', '沉落海', '大盐瑚泉',
      '荒弃平原', '淘金客', '幽灵猎犬', '共鸣限擎', '灰岭能源', '蜃影', '暴雨季',
    ],
  },
};

/** 兼容既有引用的导出别名 */
export const FORUM_WORLD_KEYWORD_POOLS = FORUM_FALLBACK_KEYWORDS;

/** 已知角色在论坛中可能使用的经典马甲彩蛋（仅作可选提示，绝不强制每次出场） */
export const FORUM_KNOWN_ALIASES = {
  卜灵: '地上仙（知名灵异与打假博主，喜欢当标题党）',
  安可: '天下咩（喜欢在论坛围观故事和凑热闹）',
  洛瑟菈: '潜水围观学生梗的神秘马甲（不暴露校长身份）',
};

/**
 * 将地区名、地名或论坛名归一化为五个标准论坛 ID 之一；无法识别返回空串
 */
export function resolveForumIdFromHint(hint) {
  const s = String(hint || '').trim();
  if (!s) return '';
  if (FORUM_CHANNEL_MAP[s]) return s;
  if (/今涯|瑝珑|今州|乘霄|虹镇|玄方|明庭|梦州|越州|重州|华胥|边庭/.test(s)) return 'huanglong';
  if (/假面|沙龙|黎那汐塔|拉古那|七丘|黎乔利|莉莉兰德|阿维纽林|桑古伊斯|莫塔里|翡萨烈/.test(s)) {
    return 'rinascita';
  }
  if (/星炬|拉海洛|冰原|罗伊|浮光林|深空|坠剑湖|黯原|天槎/.test(s)) return 'lahai';
  if (/黑海岸|泰缇斯/.test(s)) return 'blackshores';
  if (/柯林奇奇闻|联邦广场|新联邦|普罗维亚|布法罗|水牛岩|旧伊甸|沉落海|无法地带|荒弃平原|大盐瑚泉|柯林奇|科林奇|灰岭|哈默韦|穹顶城|阿尔戈港|黑石网|媒体飞瀑|铁鲸落|康耐特|翎鹰聚落|普罗米厄峰|沙中海渊|穹泉山底|水牛酒吧|极饿餐厅|卡文迪什|浮士德/.test(s)) {
    return 'newfed';
  }
  return '';
}

/** 校验并补全某论坛下的属地标签 */
export function normalizeForumIp(forumId, rawIp) {
  const cleaned = String(rawIp || '').trim().slice(0, 16);
  if (cleaned) return cleaned;
  return FORUM_CHANNEL_MAP[forumId]?.ip || '未知';
}
