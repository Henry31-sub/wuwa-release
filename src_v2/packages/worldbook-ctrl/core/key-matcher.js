/**
 * @file key-matcher.js
 * @description 世界书策略关键词匹配器（兼容跨 realm RegExp、/pattern/flags 字符串与「心」防误伤规则）
 */

const REGEX_LITERAL_RE = /^\/(.+)\/([dgimsuvy]*)$/;
const OUTER_QUOTE_RE = /^[\s'"“”‘’「」『』]+|[\s'"“”‘’「」『』]+$/g;
const XIN_QUOTED_RE = /(?:'心'|"心"|‘心’|“心”|「心」|『心』)/;
const XIN_STANDALONE_RE = /(?:^|[\s、,，;；:：/|（(\[【])心(?:$|[\s、,，;；:：/|。！？.!?（(）)\]】])/;

/**
 * 跨 realm 安全判断是否为 RegExp 实例（iframe 内 parent-realm RegExp 的 instanceof 可能为 false）
 * @param {unknown} val
 * @returns {boolean}
 */
export function isRegExpLike(val) {
  return Boolean(
    val && (val instanceof RegExp || Object.prototype.toString.call(val) === '[object RegExp]')
  );
}

/**
 * 将策略关键词规范化为无状态本地 RegExp（剥离 g/y 避免 lastIndex 污染）或非空字符串
 * @param {unknown} rawKey
 * @returns {RegExp | string | null}
 */
export function compileStrategyKey(rawKey) {
  if (isRegExpLike(rawKey)) {
    if (typeof rawKey.source !== 'string') return null;
    const safeFlags = String(rawKey.flags || '').replace(/[gy]/g, '');
    try {
      return new RegExp(rawKey.source, safeFlags);
    } catch {
      return null;
    }
  }
  if (typeof rawKey === 'string') {
    const trimmed = rawKey.trim();
    if (!trimmed) return null;
    const match = trimmed.match(REGEX_LITERAL_RE);
    if (match) {
      const safeFlags = match[2].replace(/[gy]/g, '');
      try {
        return new RegExp(match[1], safeFlags);
      } catch {
        return trimmed || null;
      }
    }
    return rawKey.length > 0 ? rawKey : null;
  }
  return null;
}

/**
 * 带末尾数字边界保护的子串匹配（防止 v2.1 误匹配 v2.10）
 * @param {string} text
 * @param {string} keyword
 * @returns {boolean}
 */
export function matchKeywordWithBoundary(text, keyword) {
  if (typeof text !== 'string' || typeof keyword !== 'string') return false;
  const textLower = text.toLowerCase();
  const keyLower = keyword.toLowerCase();
  if (!keyLower) return false;
  let idx = textLower.indexOf(keyLower);
  while (idx !== -1) {
    const afterChar = textLower[idx + keyLower.length] || '';
    if (!/\d$/.test(keyLower) || !/\d/.test(afterChar)) return true;
    idx = textLower.indexOf(keyLower, idx + 1);
  }
  return false;
}

/**
 * 匹配单条策略关键词（支持 RegExp、/regex/flags 字面量与普通字符串）
 * @param {string} text
 * @param {unknown} rawKey
 * @param {{ boundaryForDigit?: boolean }} [opts]
 * @returns {boolean}
 */
export function matchStrategyKey(text, rawKey, opts = {}) {
  if (typeof text !== 'string' || !text) return false;
  const compiled = compileStrategyKey(rawKey);
  if (!compiled) return false;
  if (compiled instanceof RegExp) return compiled.test(text);
  if (opts.boundaryForDigit) return matchKeywordWithBoundary(text, compiled);
  return text.toLowerCase().includes(compiled.toLowerCase());
}

/**
 * 策略关键词数组任意命中判定
 * @param {string} text
 * @param {unknown[]} keys
 * @param {{ boundaryForDigit?: boolean }} [opts]
 * @returns {boolean}
 */
export function matchAnyStrategyKey(text, keys, opts = {}) {
  return Array.isArray(keys) && keys.some((key) => matchStrategyKey(text, key, opts));
}

/**
 * 安全检查策略关键词源码或字符串是否包含指定字面量（兼容 RegExp）
 * @param {unknown} rawKey
 * @param {string | string[]} needles
 * @returns {boolean}
 */
export function keyContainsLiteral(rawKey, needles) {
  const source = isRegExpLike(rawKey)
    ? String(rawKey.source || '')
    : typeof rawKey === 'string'
      ? rawKey
      : '';
  if (!source) return false;
  const list = Array.isArray(needles) ? needles : [needles];
  return list.some((n) => typeof n === 'string' && n.length > 0 && source.includes(n));
}

/**
 * 判定配对条目是否为 ♀️🦊「心」 [Pro]/[Lite]
 * @param {{ coreKey?: string, displayName?: string } | null | undefined} pair
 * @returns {boolean}
 */
export function isXinPairEntry(pair) {
  return Boolean(pair && (pair.coreKey === '心' || String(pair.displayName || '').includes('「心」')));
}

/**
 * 剥离角色名首尾引号与空白
 * @param {unknown} rawName
 * @returns {string}
 */
export function stripRoleQuotes(rawName) {
  return String(rawName ?? '').trim().replace(OUTER_QUOTE_RE, '').trim();
}

/**
 * 精准匹配角色名是否为「心」（排除 鉴心/溯心/安心/核心 等含心词）
 * @param {unknown} rawName
 * @param {{ allowParenSuffix?: boolean }} [opts]
 * @returns {boolean}
 */
export function matchXinRoleName(rawName, opts = {}) {
  const bare = stripRoleQuotes(rawName);
  if (bare === '心') return true;
  if (opts.allowParenSuffix) {
    if (/^心\s*[（(]/.test(bare)) return true;
    const parenIdx = bare.search(/[（(]/);
    if (parenIdx > 0 && stripRoleQuotes(bare.slice(0, parenIdx)) === '心') return true;
  }
  return false;
}

/**
 * 在主线下一节点自由文本中精准匹配「心」（仅引号变体或分隔符独立单字，不误伤含心词）
 * @param {string} text
 * @returns {boolean}
 */
export function matchXinInNextEventText(text) {
  if (typeof text !== 'string' || !text) return false;
  return XIN_QUOTED_RE.test(text) || XIN_STANDALONE_RE.test(text);
}
