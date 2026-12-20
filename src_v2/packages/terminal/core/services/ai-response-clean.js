/**
 * @file ai-response-clean.js
 * @description AI 响应思考标签清洗、软失败判定与容错 JSON 抽取纯函数
 */

export const AI_SOFT_FAIL_PATTERNS = Object.freeze([
  '[请求失败:', '[请求失败：', '[Request Failed',
  '[API 错误]', '[API错误]', 'API错误',
  'OpenAI endpoint failed', '生成失败',
]);

const STRIP_BOILERPLATE_RX =
  /###\s*正文|我即浪潮，(?:这就来看看|开始本轮构思|开始简短核对)。|浪潮推理中：|守护者(?:收到，这就来看看。|推理中：)|好的，我将进行符合需求的创作：|Responding budget exceeded\.|OK！结束构建，开始(?:输出|撰写)！|好的，让我严格按照格式思考。/gi;
const BUILD_HALF_CLOSED_RX = /^[\s\S]*?<\/build\s*>/i;
const BODY_OR_STRUCT_START_RX = /<(?:sms|UpdateVariable|OracleSuggestions|content|fx_skip)\b|\{|ALL_AVAILABLE|UNAVAILABLE:/i;
const BUILD_CLOSE_PHRASE_RX = /OK！结束构建，开始(?:输出|撰写)！/;

export function stripThinkTags(text) {
  let out = String(text || '')
    .replace(/<!--\s*<\/?[a-zA-Z]*think[a-zA-Z]*>\s*-->/gi, '')
    .replace(/<!--\s*begin_of_Subtext_think\s*-->[\s\S]*?<!--\s*end_of_Subtext_think\s*-->/gi, '')
    .replace(/<!--\s*(?:begin|end)_of_Subtext_think\s*-->/gi, '')
    .replace(/<build\b[^>]*>[\s\S]*?<\/build\s*>/gi, '')
    .replace(/<konatan_planning~>[\s\S]*?<\/konatan_planning~>/gi, '')
    .replace(/^[\s\S]*?<\/konatan_planning~>/i, '')
    .replace(/<konatan_planning~>[\s\S]*$/gi, '')
    .replace(/<[a-zA-Z]*think[a-zA-Z]*>[\s\S]*?<\/[a-zA-Z]*think[a-zA-Z]*>/gi, '')
    .replace(/[\s\S]*<\/[a-zA-Z]*think[a-zA-Z]*>/gi, '')
    .replace(/<\/?[a-zA-Z]*think[a-zA-Z]*>/gi, '')
    .replace(/<CoT>[\s\S]*?<\/CoT>/gi, '')
    .replace(/<\/?CoT>/gi, '');

  const halfBuild = out.match(BUILD_HALF_CLOSED_RX);
  if (halfBuild) {
    const bodyStart = out.match(BODY_OR_STRUCT_START_RX);
    if (!bodyStart || bodyStart.index >= halfBuild[0].length) {
      out = out.slice(halfBuild[0].length);
    }
  }
  out = out
    .replace(/<\/build\s*>/gi, '')
    .replace(/<build\b[^>]*>[\s\S]*$/gi, (seg) => {
      const m = seg.match(BUILD_CLOSE_PHRASE_RX);
      return m ? seg.slice(m.index + m[0].length) : '';
    });

  return out.replace(STRIP_BOILERPLATE_RX, '').trim();
}

function matchesSoftFailPattern(text, patterns) {
  if (!text) return false;
  const lower = text.toLowerCase();
  return patterns.some((pat) => {
    const p = String(pat || '');
    if (!p) return false;
    return /^[A-Za-z0-9\s[\]:_-]+$/.test(p) ? lower.includes(p.toLowerCase()) : text.includes(p);
  });
}

/** 统一软失败判定：覆盖空文本、4 类接口/反代错误特征串与自定义附加特征 */
export function isAiSoftFailure(rawText, visibleTextOrOpts, maybeOpts = {}) {
  if (typeof rawText !== 'string' || !rawText.trim()) return true;
  const opts = typeof visibleTextOrOpts === 'object' && visibleTextOrOpts !== null ? visibleTextOrOpts : maybeOpts || {};
  const visible = typeof visibleTextOrOpts === 'string' ? visibleTextOrOpts : stripThinkTags(rawText);
  if (!opts.allowEmptyVisible && !visible.trim()) return true;
  const extra = Array.isArray(opts.extraPatterns) ? opts.extraPatterns : [];
  const patterns = extra.length > 0 ? [...AI_SOFT_FAIL_PATTERNS, ...extra] : AI_SOFT_FAIL_PATTERNS;
  return matchesSoftFailPattern(rawText, patterns) || matchesSoftFailPattern(visible, patterns);
}

function tryParseJsonCandidate(str, repairTrailingComma = true) {
  if (!str) return null;
  try { return JSON.parse(str); } catch {
    if (!repairTrailingComma) return null;
    try { return JSON.parse(str.replace(/,\s*([}\]])/g, '$1')); } catch { return null; }
  }
}

function extractBalancedJsonBlocks(text, openChar, closeChar) {
  const blocks = [];
  let inStr = false;
  let escaped = false;
  let depth = 0;
  let start = -1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === openChar) {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === closeChar) {
      depth--;
      if (depth === 0 && start >= 0) {
        blocks.push(text.slice(start, i + 1));
        start = -1;
      } else if (depth < 0) depth = 0;
    }
  }
  return blocks;
}

function extractJsonByKind(rawText, openChar, closeChar, isMatch, options = {}) {
  const { repairTrailingComma = true, preferLast = true, stripThink = true, throwOnError = false } = options || {};
  const base = stripThink ? stripThinkTags(rawText) : String(rawText || '').trim();
  const fenced = [...base.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((m) => m[1].trim());
  const candidates = [...(preferLast ? fenced.reverse() : fenced), base];

  for (const chunk of candidates) {
    const direct = tryParseJsonCandidate(chunk, repairTrailingComma);
    if (isMatch(direct)) return direct;
    const blocks = extractBalancedJsonBlocks(chunk, openChar, closeChar);
    for (const block of preferLast ? blocks.reverse() : blocks) {
      const parsed = tryParseJsonCandidate(block, repairTrailingComma);
      if (isMatch(parsed)) return parsed;
    }
    const first = chunk.indexOf(openChar);
    const last = chunk.lastIndexOf(closeChar);
    if (first >= 0 && last > first) {
      const sliceParsed = tryParseJsonCandidate(chunk.slice(first, last + 1), repairTrailingComma);
      if (isMatch(sliceParsed)) return sliceParsed;
    }
  }
  if (throwOnError) throw new Error('模型未返回有效 JSON 数据');
  return null;
}

export function extractJsonObject(text, options = {}) {
  return extractJsonByKind(text, '{', '}', (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v)), options);
}

export function extractJsonArray(text, options = {}) {
  return extractJsonByKind(text, '[', ']', (v) => Array.isArray(v), options);
}
