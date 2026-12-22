#!/usr/bin/env node
/**
 * 跨游戏通用世界书成稿自动质检脚本（零依赖，需 Node.js >= 18）
 * 检查项目：
 *   1. 0 破折号（——）、0 中文空格停顿（须用 ·）、0 未替换占位符
 *   2. 禁词表绝对禁词 / 禁用句式 / 禁用比喻 / 禁用动作 / 语气形容（自动豁免逐字原台词区块）
 *   3. 资料库元数据、报告编号、幕后工作流词、冗余不对称/生僻服装黑话、现代角色古风评书词、非古风条目半文言缩略腔轻度提醒（WARN）
 *   4. 分区性爱经验禁区（<*_NSFW> 与 <*_Personality> 内严禁写处女/经验词，允许在 YAML 基本信息出现）
 *   5. XML 标签闭合配对与根标签首尾校验、EJS 语法与严禁声明变量校验
 *   6. 直角引号「」/『』配对与嵌套检查
 *   7. 按条目类型（pro / lite / story / normal）做专项结构、逐字原台词、疑似电报塞砖提醒与纯观测体量参考
 *   8. 可选：锁定旧 <*_NSFW> 块 100% 逐字符核验（并跳过块内扫描）、增量更新模式（--incremental）
 *
 * 用法：
 *   node check-entry.mjs <成品文件.md> [--type pro|lite|story|normal]
 *     [--paired-lite] [--lite-only] [--incremental] [--corpus <语料库路径>]
 *     [--exempt-classical] [--locked-nsfw <旧Pro路径>] [--locked-nsfw-fix-close]
 */

import fs from 'node:fs';
import path from 'node:path';

const ABSOLUTE_BANNED = [
  '共犯', '极其', '一丝', '一抹', '四肢百骸', '不易察觉', '生理性', '虔诚',
  '沙哑', '嘶哑', '磁性', '指节泛白', '骨节发白', '不容质疑', '不容置疑',
  '不容拒绝', '不容抗拒', '不容错辨', '高亢', '尖叫', '狂热', '凄厉', '惨叫',
  '甬道', '弓起', '反弓', '溺水', '浮木', '神明', '绝望', '恶劣', '禁忌',
  '戏谑', '精确', '精密', '水光潋滟', '细若蚊呐', '几不可查', '几不可闻',
  '微不可察', '难以察觉', '若有若无', '揉入骨血', '薄茧', '献祭', '祭品',
  '心湖', '小猫爪子', '小兽', '幼兽', '巨兽', '机械', '机器', '机器人',
  '玩偶', '提线木偶', '手术刀', '雕塑', '精心雕琢', '艺术品', '刀子',
  '淬毒', '拉满的弓', '拉满之弓', '推了推不存在的眼镜', '野兽般', '惩罚性',
];

const BANNED_REGEXES = [
  { name: '禁用句式(不是…而是…)', re: /不是[^，。！？\n]{1,24}而是/g },
  { name: '禁用句式(不是因为…而…)', re: /不是因为[^，。！？\n]{1,24}而/g },
  { name: '禁用句式(不仅…更…)', re: /不仅[^，。！？\n]{1,24}更/g },
  { name: '禁用句式(并非…而…)', re: /并非[^，。！？\n]{1,24}而/g },
  { name: '禁用句式(与其说…不如说…)', re: /与其说[^，。！？\n]{1,24}不如说/g },
  { name: '禁用动作(手指泛白/画圈)', re: /(?:指尖|指节|指甲|手指|手掌|拳头|关节)[^，。！？\n]{0,6}(?:泛白|发白|画圈|研磨)/g },
  { name: '禁用动作(嘴角弧度)', re: /嘴角[^，。！？\n]{0,8}弧度/g },
  { name: '禁用动作(弓起身体)', re: /(?:弓起|反弓)[^，。！？\n]{0,6}(?:身体|腰|背|脊椎)/g },
  { name: '禁用表达(语气形容)', re: /语气(?:冰冷|温柔|平静|冷淡|轻柔|沉重|严肃|低沉|冷漠|温和|柔和|凝重|笃定|坚定|轻快|散漫|慵懒|疲惫|无奈|讥讽|嘲讽|克制|客气|疏离|强硬|锋利|欢快|得意|兴奋)/g },
  { name: '禁用表达(石子涟漪)', re: /(?:石子[^，。！？\n]{0,10}涟漪|涟漪[^，。！？\n]{0,6}泛起)/g },
];

const METADATA_LEAKS = [
  { name: '戏外/占位词', re: /(?:未公开|未提及|未明确|暂无|不详|待考|待补充|官方资料|官方档案|旧条目|旧称|资料库|角色故事|语音里|原台词|抽卡|实机|立绘|配音)/g },
  { name: '幕后工作流/菜单词', re: /(?:伴星|剧透|语料|初稿|定稿|提示词|底色衍生|主色调衍生|点缀衍生|写自述|写鉴定|MBTI|视奸)/g },
  { name: '报告/档案编号', re: /(?:RA\d+-G|RA-F\d+-G|EX\d+|A\.A-\d+|R-III|频谱检验报告)/g },
  { name: '未知占位词', re: /(?:[:：]\s*未知\b|年龄[:：]\s*未知|生日[:：]\s*未知)/g },
  { name: '草稿标注残留', re: /【(?:官方|推断|待确认|存疑)】|\bTODO\b/g },
  { name: '戏外CV/星级', re: /(?<![A-Za-z])CV(?![A-Za-z])|(?:五星|四星)(?!好评)/g },
];

const STYLE_REDLINES = [
  { name: '冗余不对称描述', re: /不对称|非对称/g },
  { name: '生僻服装黑话', re: /A字短袍裙|硬质机能|声痕窗|廓形|拼接|翼刺状护踵/g },
  { name: '编造声痕节点词', re: /中心嵌细小星芒节点/g },
];

const CLASSICAL_CLICHE_RE = /便是|倒也|犯不着|照拂|考校|斤两|您留步|不兴|怪乏味|志不在此|讲礼数|拗劲|何妨|莫非|甚是|须知|颇有|总归/g;
const CLASSICAL_REGION_RE = /瑝珑|今州|乘霄|梦州|玄方/;
const SEMI_CLASSICAL_RE = /予其|约其于|确系|实为|查知|获知|方知|暗忖|以身殉|残躯|安然长逝|之忌|听罢|破云冲霄/g;
const VIRGIN_BLOCK_RE = /处女|性爱经验|并无经验|没有经验|第一次/g;

const HESITATION_CLICHES = [
  { name: 'H6否肯式情绪解释', re: /不是不[^，。！？\n]{1,10}[，,]?\s*是不/g },
  { name: 'H7二选一情绪摘要', re: /不知道该[^，。！？\n]{1,8}还是该/g },
  { name: 'H8瞬时反应摘要', re: /(?:愣了一下|怔了一瞬|顿了顿|一时没反应过来)/g },
  { name: 'H9抽象复杂感摘要', re: /(?:心情很复杂|说不上来什么感觉|很难形容那种感觉)/g },
];

function parseArgs(argv) {
  const opts = {
    file: '',
    type: 'auto',
    pairedLite: false,
    liteOnly: false,
    incremental: false,
    corpus: '',
    exemptClassical: false,
    lockedNsfw: '',
    lockedNsfwFixClose: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--type' && argv[i + 1]) opts.type = argv[++i].toLowerCase();
    else if (a === '--paired-lite') opts.pairedLite = true;
    else if (a === '--lite-only') opts.liteOnly = true;
    else if (a === '--incremental') opts.incremental = true;
    else if (a === '--corpus' && argv[i + 1]) opts.corpus = argv[++i];
    else if (a === '--exempt-classical') opts.exemptClassical = true;
    else if (a === '--locked-nsfw' && argv[i + 1]) opts.lockedNsfw = argv[++i];
    else if (a === '--locked-nsfw-fix-close') opts.lockedNsfwFixClose = true;
    else if (!a.startsWith('--') && !opts.file) opts.file = a;
  }
  return opts;
}

function estimateTokens(text) {
  const cjk = (text.match(/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/g) || []).length;
  const nonSpace = text.replace(/\s+/g, '').length;
  const other = Math.max(0, nonSpace - cjk);
  return Math.round(cjk * 1.15 + other * 0.45);
}

function detectType(text) {
  if (/_Personality>/.test(text)) return 'pro';
  if (/<Character_Lite_/.test(text) || /^\s*台词精选:/m.test(text)) return 'lite';
  if (/<Story_v/.test(text)) return 'story';
  return 'normal';
}

function checkBrackets(line) {
  const issues = [];
  let depth1 = 0;
  let depth2 = 0;
  for (const ch of line) {
    if (ch === '「') {
      if (depth1 > 0) issues.push('直角引号「」内层嵌套应改用双直角引号『』');
      depth1++;
    } else if (ch === '」') {
      depth1--;
      if (depth1 < 0) issues.push('出现多余的闭引号」');
    } else if (ch === '『') {
      depth2++;
    } else if (ch === '』') {
      depth2--;
      if (depth2 < 0) issues.push('出现多余的双闭引号』');
    }
  }
  if (depth1 > 0) issues.push('直角引号「未闭合');
  if (depth2 > 0) issues.push('双直角引号『未闭合');
  return [...new Set(issues)];
}

function checkXmlBalance(lines, bodyStartIdx) {
  const stack = [];
  const errors = [];
  const tagRe = /<(\/?)([A-Za-z\u4e00-\u9fff][A-Za-z0-9_\u4e00-\u9fff-]*)(\s*\/?)>/g;
  let firstOpenTag = null;
  let lastCloseTag = null;

  lines.forEach((rawLine, idx) => {
    const lineNo = bodyStartIdx + idx + 1;
    const line = rawLine
      .replace(/<%[\s\S]*?%>/g, '')
      .replace(/<!--[\s\S]*?-->/g, '');
    for (const m of line.matchAll(tagRe)) {
      const isClose = m[1] === '/';
      const name = m[2];
      const isSelfClose = m[3].includes('/');
      if (isSelfClose) continue;
      if (!isClose) {
        if (!firstOpenTag) firstOpenTag = name;
        stack.push({ name, line: lineNo });
      } else {
        lastCloseTag = name;
        if (!stack.length || stack[stack.length - 1].name !== name) {
          errors.push(`L${lineNo} [XML标签] 闭合标签 </${name}> 与当前未闭合标签不匹配`);
        } else {
          stack.pop();
        }
      }
    }
  });
  for (const unclosed of stack) {
    errors.push(`L${unclosed.line} [XML标签] 开始标签 <${unclosed.name}> 未闭合`);
  }
  if (firstOpenTag && lastCloseTag && firstOpenTag !== lastCloseTag) {
    errors.push(`[XML标签] 根标签首尾不匹配: 开头 <${firstOpenTag}> vs 结尾 </${lastCloseTag}>`);
  }
  return errors;
}

function checkEjs(text) {
  const errors = [];
  const rawTags = [...text.matchAll(/<%([=_]?[\s\S]*?)_?%>/g)];
  if (!rawTags.length) return { tagCount: 0, errors };

  const compiledParts = [];
  for (let idx = 0; idx < rawTags.length; idx++) {
    const rawInner = rawTags[idx][1];
    const isOutput = rawInner.startsWith('=');
    const code = (isOutput ? rawInner.slice(1) : rawInner.replace(/^_/, '')).trim();
    if (!code) continue;

    const declMatch = code.match(/\b(const|let|var)\s+[A-Za-z_$]/);
    if (declMatch) {
      errors.push(`[EJS语法] 第 ${idx + 1} 个 EJS 标签禁止使用 ${declMatch[1]} 定义变量: ${code.slice(0, 70)}`);
    }
    compiledParts.push(isOutput ? `void(${code});` : code);
  }

  if (compiledParts.length) {
    try {
      new Function('getvar', 'getLocalVar', compiledParts.join('\n'));
    } catch (err) {
      errors.push(`[EJS语法] EJS 编译报错: ${err.message}`);
    }
  }
  return { tagCount: rawTags.length, errors };
}

function checkFourVoices(bodyText, isIncremental = false) {
  const errors = [];
  const infos = [];
  const m = bodyText.match(/<[^/\s>]+_Personality>([\s\S]*?)<\/[^/\s>]+_Personality>/);
  if (!m) return { counts: null, errors, infos };

  const lines = m[1].replace(/\r\n/g, '\n').split('\n');
  const voiceDefs = [
    { key: '社会', re: /^###\s*声部一\s*[·・]\s*社会\s*$/ },
    { key: '内心', re: /^###\s*声部二\s*[·・]\s*内心\s*$/ },
    { key: '他者', re: /^###\s*声部三\s*[·・]\s*他者\s*$/ },
    { key: '作者', re: /^###\s*声部四\s*[·・]\s*作者\s*$/ },
  ];

  const counts = {};
  for (const vd of voiceDefs) {
    const startIdx = lines.findIndex(l => vd.re.test(l.trim()));
    if (startIdx < 0) {
      errors.push(`[Pro四声部] 缺少标题「### 声部·${vd.key}」`);
      counts[vd.key] = 0;
      continue;
    }
    const segLines = [];
    for (let i = startIdx + 1; i < lines.length; i++) {
      const t = lines[i].trim();
      if (/^---+$/.test(t) || /^###\s+/.test(t)) break;
      segLines.push(lines[i]);
    }
    const paragraphs = segLines
      .join('\n')
      .split(/\n\s*\n/)
      .map(p => p.trim())
      .filter(p => p && !/^<%[\s\S]*%>$/.test(p));

    counts[vd.key] = paragraphs.length;
    if (paragraphs.length === 0) {
      errors.push(`[Pro四声部] 声部「${vd.key}」内容为空 (0 条)`);
    } else if (paragraphs.length > 3) {
      const note = isIncremental
        ? '增量豁免；老角色既有优质内容请自然保留，切勿为压条数硬删'
        : '新建推荐 2~3 条；老角色既有优质内容或确有需要可自然保留，切勿为压条数硬删';
      infos.push(`[Pro四声部参考] 声部「${vd.key}」共 ${paragraphs.length} 条（${note}）`);
    }
  }
  return { counts, errors, infos };
}

function extractAnyNsfwBlock(text, allowMalformedClose = false) {
  const closePat = allowMalformedClose ? '<\\/?([^/\\s>]+)_NSFW>' : '<\\/\\1_NSFW>';
  const re = new RegExp(`<([^/\\s>]+)_NSFW>([\\s\\S]*?)${closePat}`);
  const m = text.match(re);
  if (!m) return null;
  return { tagName: `${m[1]}_NSFW`, inner: m[2].replace(/\r\n/g, '\n') };
}

function findFirstDiff(a, b) {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) {
      return `offset ${i}: old=${JSON.stringify(a.slice(Math.max(0, i - 10), i + 20))} vs new=${JSON.stringify(b.slice(Math.max(0, i - 10), i + 20))}`;
    }
  }
  if (a.length !== b.length) return `length mismatch: old=${a.length} vs new=${b.length}`;
  return '';
}

function checkLiteQuotes(bodyText, corpusText, isLiteOnly) {
  const errors = [];
  const infos = [];
  const lines = bodyText.split(/\r?\n/);
  const startIdx = lines.findIndex(l => /^\s*台词精选:\s*$/.test(l));
  if (startIdx < 0) {
    errors.push('[Lite台词] 缺少「台词精选:」区块');
    return { total: 0, missing: 0, errors, infos };
  }
  const quoteLines = [];
  for (let i = startIdx + 1; i < lines.length; i++) {
    const t = lines[i].trim();
    if (/^<\/|^[A-Za-z\u4e00-\u9fff_]+:\s*$/.test(t)) break;
    quoteLines.push(lines[i]);
  }
  const quotes = [...quoteLines.join('\n').matchAll(/^\s*-\s*"(.+)"$/gm)].map(m => m[1]);
  const minCount = isLiteOnly ? 5 : 8;
  const maxCount = 10;
  if (quotes.length === 0) {
    errors.push('[Lite台词] 「台词精选:」区块为空 (0 条)');
  } else if (quotes.length < minCount || quotes.length > maxCount) {
    infos.push(`[Lite台词参考] 共 ${quotes.length} 条（新建推荐 ${minCount}~${maxCount} 条；增量追加或素材有限时允许自然浮动，切勿为凑数注水或删老台词）`);
  }
  let missingCount = 0;
  if (corpusText) {
    for (const q of quotes) {
      const cleanedQuote = q.replace(/（战斗）$/, '').trim();
      if (!corpusText.includes(cleanedQuote)) {
        missingCount++;
        errors.push(`[Lite台词] 未在语料库中逐字命中: "${q}"`);
      }
    }
  }
  return { total: quotes.length, missing: missingCount, errors, infos };
}

const USAGE = '用法：node check-entry.mjs <成品文件.md> [--type pro|lite|story|normal] [--paired-lite] [--lite-only] [--incremental] [--corpus <语料库路径>] [--exempt-classical] [--locked-nsfw <旧Pro路径>] [--locked-nsfw-fix-close]';

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  console.log(USAGE);
  process.exit(0);
}
if (!opts.file) {
  console.log(USAGE);
  process.exit(1);
}

const abs = path.resolve(opts.file);
if (!fs.existsSync(abs)) {
  console.error(`找不到文件: ${abs}`);
  process.exit(1);
}

const fullText = fs.readFileSync(abs, 'utf8');
const allLines = fullText.split(/\r?\n/);

let bodyStartIdx = allLines.findIndex(l => /^<[A-Za-z\u4e00-\u9fff][A-Za-z0-9_\u4e00-\u9fff-]*>/.test(l.trim()));
if (bodyStartIdx < 0) bodyStartIdx = 0;

const bodyLines = allLines.slice(bodyStartIdx);
const bodyText = bodyLines.join('\n');
const type = opts.type === 'auto' ? detectType(bodyText) : opts.type;
const isClassicalRegion = CLASSICAL_REGION_RE.test(path.basename(abs)) || CLASSICAL_REGION_RE.test(bodyText);

const errors = [];
const warnings = [];
const infos = [];

// 0. 未替换占位符与锁定 NSFW 块校验
if (/<!--\s*PERSONALITY_SLOT\s*-->|\bPERSONALITY_SLOT\b/.test(bodyText)) {
  errors.push('[占位符] 存在未替换的残留占位符 PERSONALITY_SLOT');
}

const hasLockedNsfw = Boolean(opts.lockedNsfw);
if (hasLockedNsfw && type === 'pro') {
  const lockedAbs = path.resolve(opts.lockedNsfw);
  if (!fs.existsSync(lockedAbs)) {
    errors.push(`[锁定NSFW] 找不到指定的旧 Pro 文件: ${lockedAbs}`);
  } else {
    const oldText = fs.readFileSync(lockedAbs, 'utf8');
    const oldBlock = extractAnyNsfwBlock(oldText, opts.lockedNsfwFixClose);
    const newBlock = extractAnyNsfwBlock(bodyText, false);
    if (!oldBlock) errors.push(`[锁定NSFW] 旧文件中未找到 <*_NSFW> 区块: ${lockedAbs}`);
    else if (!newBlock) errors.push('[锁定NSFW] 新文件中未找到正确闭合的 <*_NSFW>...</*_NSFW> 区块');
    else if (oldBlock.inner !== newBlock.inner) {
      errors.push(`[锁定NSFW] 锁定 NSFW 块与旧版不一致！差异: ${findFirstDiff(oldBlock.inner, newBlock.inner)}`);
    }
  }
}

// 状态追踪
let inQuoteExempt = false;
let inLitePersonality = false;
let inProSelfStatement = false;
let inProPersonality = false;
let inNsfwBlock = false;
let inExperienceBlock = false;
let experienceBlockIndent = -1;
let selfStatementChars = 0;
let personalityChars = 0;

for (let i = 0; i < bodyLines.length; i++) {
  const lineNo = bodyStartIdx + i + 1;
  const line = bodyLines[i];
  const trimmed = line.trim();

  // 更新区段状态
  if (/^台词精选:\s*$/.test(trimmed) || /^-\s*必然触发台词\/梗：/.test(trimmed)) {
    inQuoteExempt = true;
  } else if (inQuoteExempt) {
    if (/^<\/|^[A-Za-z\u4e00-\u9fff_]+:\s*$|^---$|^::|^>|^-\s*(?:描写重点|伏笔)/.test(trimmed)) {
      inQuoteExempt = false;
    }
  }

  if (type === 'lite') {
    if (/^性格:\s*$/.test(trimmed)) inLitePersonality = true;
    else if (inLitePersonality && /^[^\s-][^:：]*:\s*$/.test(trimmed)) inLitePersonality = false;
  }

  if (type !== 'story') {
    const indent = line.search(/\S/);
    if (/^(?:个人经历|近期经历|近期记忆|过往经历|经历)[:：]\s*$/.test(trimmed)) {
      inExperienceBlock = true;
      experienceBlockIndent = indent;
    } else if (inExperienceBlock && trimmed && !/^<%[\s\S]*%>$/.test(trimmed)) {
      if (/^<\//.test(trimmed) || /^---+$/.test(trimmed) || (indent >= 0 && indent <= experienceBlockIndent && !/^-/.test(trimmed))) {
        inExperienceBlock = false;
        experienceBlockIndent = -1;
      }
    }
  }

  if (/<[^/\s>]+_NSFW>/.test(trimmed)) { inNsfwBlock = true; continue; }
  if (/<\/[^/\s>]+_NSFW>/.test(trimmed)) { inNsfwBlock = false; continue; }

  if (/<[^/\s>]+_Personality>/.test(trimmed)) inProPersonality = true;
  if (/<\/[^/\s>]+_Personality>/.test(trimmed)) { inProPersonality = false; inProSelfStatement = false; }
  if (inProPersonality && /^###\s+.*性格自述/.test(trimmed)) inProSelfStatement = true;
  else if (inProSelfStatement && (/^---$/.test(trimmed) || /^###\s+声部/.test(trimmed))) inProSelfStatement = false;

  if (inProSelfStatement && !/^###/.test(trimmed)) selfStatementChars += trimmed.length;
  if (inProPersonality && !/^<\/?/.test(trimmed)) personalityChars += trimmed.length;

  // 若启用 --locked-nsfw，跳过锁定 NSFW 块内部的文本红线扫描
  if (hasLockedNsfw && inNsfwBlock) continue;

  // 忽略纯 EJS 控制行与 HTML 注释行
  if (/^<%[\s\S]*%>$/.test(trimmed) || /^<!--[\s\S]*-->$/.test(trimmed)) continue;

  // 1. 引号检查（全篇均检，原台词也应配对闭合）
  for (const bi of checkBrackets(line)) {
    errors.push(`L${lineNo} [引号配对] ${bi} -> ${trimmed.slice(0, 60)}`);
  }

  // 2. 元数据、报告编号、幕后词检查（非豁免区）
  if (!inQuoteExempt) {
    for (const rule of METADATA_LEAKS) {
      const m = line.match(rule.re);
      if (m) errors.push(`L${lineNo} [${rule.name}] 命中「${m.join(' / ')}」 -> ${trimmed.slice(0, 60)}`);
    }
    for (const rule of STYLE_REDLINES) {
      const m = line.match(rule.re);
      if (m) errors.push(`L${lineNo} [${rule.name}] 命中「${m.join(' / ')}」 -> ${trimmed.slice(0, 60)}`);
    }
    // 中文间空格停顿（跳过 Markdown 标题行）
    if (!/^#{1,6}\s/.test(trimmed) && /[\u4e00-\u9fff] [\u4e00-\u9fff]/.test(line)) {
      errors.push(`L${lineNo} [中文空格停顿] 停顿请用中文分隔号「·」而非空格 -> ${trimmed.slice(0, 60)}`);
    }
    // 现代角色古风评书词
    if (!opts.exemptClassical) {
      const cm = line.match(CLASSICAL_CLICHE_RE);
      if (cm) {
        if (type === 'pro' || type === 'lite') {
          errors.push(`L${lineNo} [古风评书词] 命中「${cm.join(' / ')}」（古风角色可加 --exempt-classical） -> ${trimmed.slice(0, 60)}`);
        } else {
          warnings.push(`L${lineNo} [古风评书词] 命中「${cm.join(' / ')}」 -> ${trimmed.slice(0, 60)}`);
        }
      }
    }
    // 非古风条目半文言缩略腔轻度提醒（仅 WARN，排除古风地区并跳过原台词引号）
    if (!opts.exemptClassical && !isClassicalRegion && !/^\s*-\s*["「“]/.test(line)) {
      const lineWithoutQuotes = line.replace(/「[^」]*」|『[^』]*』|"[^"]*"|“[^”]*”/g, '');
      const scm = lineWithoutQuotes.match(SEMI_CLASSICAL_RE);
      if (scm) {
        warnings.push(`L${lineNo} [半文言缩略腔] 命中「${[...new Set(scm)].join(' / ')}」，非古风条目建议改用自然流畅的现代白话 -> ${trimmed.slice(0, 60)}`);
      }
    }
  }

  // 3. 破折号检查（逐字原台词豁免）
  if (!inQuoteExempt && line.includes('——')) {
    errors.push(`L${lineNo} [破折号] 正文不得出现破折号「——」 -> ${trimmed.slice(0, 60)}`);
  }

  // 4. 禁词表检查（逐字原台词豁免）
  if (!inQuoteExempt) {
    for (const w of ABSOLUTE_BANNED) {
      if (line.includes(w)) {
        errors.push(`L${lineNo} [绝对禁词] 命中「${w}」 -> ${trimmed.slice(0, 60)}`);
      }
    }
    for (const r of BANNED_REGEXES) {
      const m = line.match(r.re);
      if (m) errors.push(`L${lineNo} [${r.name}] 命中「${m[0]}」 -> ${trimmed.slice(0, 60)}`);
    }
  }

  // 5. 分区处女/经验词禁区校验（仅 <*_NSFW> 与 <*_Personality> 块内禁写）
  if ((inNsfwBlock || inProPersonality) && !inQuoteExempt) {
    const vm = line.match(VIRGIN_BLOCK_RE);
    if (vm) {
      const zone = inNsfwBlock ? 'NSFW' : 'Personality';
      errors.push(`L${lineNo} [分区经验词禁区(${zone})] 命中「${vm.join(' / ')}」 -> ${trimmed.slice(0, 60)}`);
    }
  }

  // 6. Lite 专项检查
  if (type === 'lite') {
    if (/^\s*(?:说话方式|交互要点):\s*$/.test(line)) {
      errors.push(`L${lineNo} [Lite结构] 禁止单列注水模块「${trimmed}」`);
    }
    if (inLitePersonality && /^\s*-\s*[^，。！？\s]{2,14}：/.test(line)) {
      errors.push(`L${lineNo} [Lite性格] 禁止使用「短语：」冒号标签体 -> ${trimmed.slice(0, 60)}`);
    }
  }

  // 7. Pro 性格专项检查
  if (inProPersonality && !inQuoteExempt) {
    for (const h of HESITATION_CLICHES) {
      const m = line.match(h.re);
      if (m) warnings.push(`L${lineNo} [${h.name}] 建议改写「${m[0]}」 -> ${trimmed.slice(0, 60)}`);
    }
  }
  if (inProSelfStatement) {
    const stage = line.match(/[（(][^）)]{1,14}(?:笑|叹|顿|低头|抬头|移开视线|沉默|摇了摇头|摊手|耸肩|转身)[^）)]{0,10}[）)]/);
    if (stage) {
      warnings.push(`L${lineNo} [自述舞台旁白] 第一人称自述建议把动作融进话里，去掉旁白括号「${stage[0]}」`);
    }
  }

  // 7.5 电报塞砖轻度提醒（剧情或经历区块单条 bullet 含 >=4 个中文分号）
  if ((type === 'story' || inExperienceBlock) && !inQuoteExempt && /^\s*-\s+/.test(line)) {
    const semiCount = (line.match(/；/g) || []).length;
    if (semiCount >= 4) {
      warnings.push(`L${lineNo} [疑似电报塞砖] 单条含 ${semiCount} 个分号，请核查是否因压字数把多件独立事件硬挤成电报句，建议自然拆句补足过渡 -> ${trimmed.slice(0, 60)}`);
    }
  }
}

// 8. XML 标签闭合与 EJS 编译校验
errors.push(...checkXmlBalance(bodyLines, bodyStartIdx));
const ejsRes = checkEjs(bodyText);
errors.push(...ejsRes.errors);

// 9. Pro 四声部结构校验 & Lite 台词精选逐字核验
let voiceRes = { counts: null, errors: [], infos: [] };
if (type === 'pro') {
  voiceRes = checkFourVoices(bodyText, opts.incremental);
  errors.push(...voiceRes.errors);
  infos.push(...voiceRes.infos);
}

let quoteRes = null;
if (type === 'lite') {
  let corpusText = '';
  if (opts.corpus) {
    const corpusAbs = path.resolve(opts.corpus);
    if (!fs.existsSync(corpusAbs)) {
      errors.push(`[语料库] 找不到指定的语料库文件: ${corpusAbs}`);
    } else {
      corpusText = fs.readFileSync(corpusAbs, 'utf8');
    }
  }
  quoteRes = checkLiteQuotes(bodyText, corpusText, opts.liteOnly);
  errors.push(...quoteRes.errors);
  infos.push(...quoteRes.infos);
}

// 10. 体量统计与参考观测（全部归入 infos，绝不进 errors/warnings，绝不导致 exit(1)）
const nonSpaceChars = bodyText.replace(/\s+/g, '').length;
const estTokens = estimateTokens(bodyText);

if (opts.incremental) {
  infos.push(`[增量体量观测] 当前非空白 ${nonSpaceChars} 字 / 估算约 ${estTokens} token（增量模式允许自然超出新建参考值，严禁为压数字删减既有内容）`);
} else if (type === 'pro') {
  if (selfStatementChars > 1800) {
    infos.push(`[Pro篇幅参考] 性格自述约 ${selfStatementChars} 字（超出新建参考 1100~1500 字；如内容扎实无重复可自然保留，切勿删老设定或砍虚词）`);
  }
  if (personalityChars > 3500) {
    infos.push(`[Pro篇幅参考] Personality 整体约 ${personalityChars} 字（超出新建参考 2200~3000 字；如内容扎实无重复可自然保留，切勿删老设定或砍虚词）`);
  }
  if (estTokens > 8500) {
    infos.push(`[Pro体量参考] 估算约 ${estTokens} token（超出新建参考 5500~7200 token；如内容扎实无重复可自然保留，切勿删老设定或砍虚词）`);
  }
} else if (type === 'lite') {
  if (opts.liteOnly) {
    if (estTokens > 2300) {
      infos.push(`[Lite体量参考] NPC 单 Lite 估算约 ${estTokens} token（超出新建参考 1100~1900 token；如内容扎实无重复可自然保留）`);
    } else if (estTokens < 900) {
      infos.push(`[Lite体量参考] 估算约 ${estTokens} token，偏短，请确认是否遗漏必要模块`);
    }
  } else if (opts.pairedLite) {
    if (estTokens > 2400) {
      infos.push(`[Lite体量参考] 配套 Pro Lite 估算约 ${estTokens} token（超出新建参考 ~2000 token；增量更新或高戏份自然超出属正常，切勿删旧经历）`);
    } else if (estTokens < 900) {
      infos.push(`[Lite体量参考] 估算约 ${estTokens} token，偏短，请确认是否遗漏必要模块`);
    }
  } else {
    if (estTokens > 3000) {
      infos.push(`[Lite体量参考] 纯 Lite 估算约 ${estTokens} token（超出新建参考 2100~2600 token；增量更新或高戏份自然超出属正常，切勿删旧经历）`);
    } else if (estTokens < 900) {
      infos.push(`[Lite体量参考] 估算约 ${estTokens} token，偏短，请确认是否遗漏必要模块`);
    }
  }
} else if (type === 'story') {
  if (/<Story_v[^>]*_Brief>/.test(bodyText)) {
    if (nonSpaceChars < 900) {
      infos.push(`[剧情梗概篇幅参考] 非空白 ${nonSpaceChars} 字，偏短，请确认是否遗漏关键情节`);
    } else if (nonSpaceChars > 2800) {
      infos.push(`[剧情梗概篇幅参考] 非空白 ${nonSpaceChars} 字（大长篇若无废话注水亦可自然保留）`);
    }
  } else {
    if (nonSpaceChars < 2500) {
      infos.push(`[剧情Part篇幅参考] 非空白 ${nonSpaceChars} 字，偏短，请确认是否存在跳步遗漏`);
    } else if (nonSpaceChars > 9500) {
      infos.push(`[剧情Part篇幅参考] 非空白 ${nonSpaceChars} 字（极长剧本可按需考虑是否多拆一部，无注水亦可保留）`);
    }
  }
}

console.log(`=== 世界书质检报告 ===`);
console.log(`文件: ${path.basename(abs)}`);
console.log(`类型: ${type} | 非空白字数: ${nonSpaceChars} | 估算 token: ${estTokens}${ejsRes.tagCount ? ` | EJS标签: ${ejsRes.tagCount}` : ''}`);
if (opts.incremental) {
  console.log('模式: 增量更新（允许总 Token 自然超出参考值，严禁为压数字删减既有内容）');
}
if (type === 'pro') {
  const vInfo = voiceRes.counts
    ? ` | 四声部: 社会=${voiceRes.counts['社会']}, 内心=${voiceRes.counts['内心']}, 他者=${voiceRes.counts['他者']}, 作者=${voiceRes.counts['作者']}`
    : '';
  console.log(`Pro 性格统计: 自述 ${selfStatementChars} 字 | Personality 合计 ${personalityChars} 字${vInfo}`);
}
if (type === 'lite' && quoteRes) {
  console.log(`Lite 台词精选: ${quoteRes.total} 条${opts.corpus ? ` | 语料未命中: ${quoteRes.missing} 条` : ''}`);
}
console.log(`结果: ${errors.length === 0 ? 'PASS' : 'FAIL'}（错误 ${errors.length} 项，提醒 ${warnings.length} 项，体量参考 ${infos.length} 项）`);

if (errors.length) {
  console.log('\n[错误 — 必须修正]');
  for (const e of errors) console.log('  - ' + e);
}
if (warnings.length) {
  console.log('\n[提醒 — 建议核查]');
  for (const w of warnings) console.log('  - ' + w);
}
if (infos.length) {
  console.log('\n[体量参考 — 仅供观测，非违规项；增量更新与长内容自然超出无需删减]');
  for (const info of infos) console.log('  - ' + info);
}

process.exit(errors.length === 0 ? 0 : 1);
