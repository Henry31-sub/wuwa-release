/**
 * @file dialogue-parser.js
 * @description 正文中文对白高容错语法解析与同角色连续对白合并器（零 DOM 依赖，支持多拍/弯引号/包裹名，严格抗误匹配与抗流式半句）
 */

const MAX_SPEAKER_LEN = 18;

const REJECTED_EXACT_SPEAKERS = new Set([
  '他', '她', '它', '祂', '我', '你', '您', '咱', '咱们',
  '我们', '你们', '他们', '她们', '它们', '自己', '大家', '众人',
  '有人', '某人', '旁人', '无人', '没人', '所有人', '每个人', '彼此', '双方', '对方',
  '旁白', '心声', '独白', '内心', '画外音', '系统提示', '提示', '备注', '说明',
  '注', '例如', '示例', '比如', '格式', '规则', '总结', '小结', '标题', '正文',
  '动作', '神态', '心理', '译文', '台词',
]);

const MARKDOWN_PREFIX_RE = /^(?:#{1,6}\s|>|[-*+]\s|\d+[.、]\s|```|~~~|---+$|\*\*\*+$)/;
const CHAPTER_OR_RULE_RE = /^第[零一二三四五六七八九十百千万两\d]+[条章节步幕回段项轮天日次页卷篇部]/;
const PRONOUN_NARRATIVE_RE = /^(?:他|她|它|祂|我|你|您|自己|众人|大家|有人|某人)(?:们)?(?:说|道|问|笑|叹|喊|叫|轻声|低声|冷冷|微笑|淡淡|开口|继续|补充|回答|嘀咕|心想|暗想|喃喃|皱眉|抬头|转身|点点头)/;
const NARRATIVE_VERB_SUFFIX_RE = /(?:说道|问道|笑道|喊道|叹道|答道|低声说|轻声说|冷冷说|开口道|回答道|自言自语|心想|暗道)$/;
const SPEAKER_BAD_PUNCT_RE = /[，。！？；、,!?;:"'‘’“”《》<>【】「」『』〔〕[\]{}|\\/= ~+*#@$%^&]/;
const FORM_SUFFIX_RE = /^(.+?)(?:（([^（）]{1,12})）|\(([^()]{1,12})\)|【([^【】]{1,12})】)$/;
const BRACE_SPEAKER_RE = /^\{([^{}\r\n]+)\}\s*(?:[：:]\s*)?/;
const BOLD_SPEAKER_RE = /^\*\*([^*\r\n]+)\*\*\s*(?:[：:]\s*)?/;

function hasUnbalancedPairs(line) {
  for (const [open, close] of [['「', '」'], ['“', '”'], ['【', '】'], ['〔', '〕']]) {
    let depth = 0;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === open) depth += 1;
      else if (line[i] === close && --depth < 0) return true;
    }
    if (depth !== 0) return true;
  }
  return false;
}

const hasInvalidDot = (s) =>
  s.startsWith('.') || s.endsWith('.') || s.includes('..') ||
  s.startsWith('·') || s.endsWith('·') || s.includes('··');

/** 校验说话人名称是否合法（显式放行 `{{user}}`、`「心」`、内部非边界点号与形态后缀） */
export function isValidSpeakerName(rawSpeaker) {
  const speaker = String(rawSpeaker || '').trim();
  if (!speaker || speaker.length > MAX_SPEAKER_LEN) return false;
  if (speaker === '{{user}}' || speaker === '「心」') return true;
  if (/[<>]/.test(speaker)) return false;

  const formMatch = speaker.match(FORM_SUFFIX_RE);
  const baseName = formMatch ? formMatch[1].trim() : speaker;
  const formText = formMatch ? (formMatch[2] || formMatch[3] || formMatch[4] || '').trim() : '';

  if (!baseName || baseName.length > MAX_SPEAKER_LEN) return false;
  if (REJECTED_EXACT_SPEAKERS.has(speaker) || REJECTED_EXACT_SPEAKERS.has(baseName)) return false;
  if (CHAPTER_OR_RULE_RE.test(baseName) || PRONOUN_NARRATIVE_RE.test(baseName) || NARRATIVE_VERB_SUFFIX_RE.test(baseName)) return false;

  const baseCheck = baseName.replace(/ /g, '');
  if (baseName !== '「心」' && (!baseCheck || hasInvalidDot(baseCheck) || SPEAKER_BAD_PUNCT_RE.test(baseCheck) || /[()]|[（）]/.test(baseCheck))) return false;
  if (formMatch) {
    const formCheck = formText.replace(/ /g, '');
    if (!formCheck || hasInvalidDot(formCheck) || SPEAKER_BAD_PUNCT_RE.test(formCheck)) return false;
  }
  return true;
}

function findOuterColonIndex(prefix) {
  let depth = 0;
  for (let i = 0; i < prefix.length; i++) {
    const ch = prefix[i];
    if (ch === '【') depth += 1;
    else if (ch === '】') depth = Math.max(0, depth - 1);
    else if (depth === 0 && (ch === '：' || ch === ':')) return i;
  }
  return -1;
}

function extractSpeakerHeader(line) {
  if (line.startsWith('「心」')) {
    const formTail = line.slice(3).match(/^\s*(?:（[^（）]{1,12}）|\([^()]{1,12}\))/);
    const rawSpeaker = formTail ? `「心」${formTail[0]}` : '「心」';
    const rest = line.slice(rawSpeaker.length).replace(/^\s*(?:[：:]\s*)?/, '');
    return { rawSpeaker, restStart: line.length - rest.length };
  }
  if (line.startsWith('{{user}}')) {
    const rest = line.slice(8).replace(/^\s*(?:[：:]\s*)?/, '');
    return { rawSpeaker: '{{user}}', restStart: line.length - rest.length };
  }
  if (line.startsWith('{') && !line.startsWith('{{')) {
    const m = line.match(BRACE_SPEAKER_RE);
    return m ? { rawSpeaker: m[1].trim(), restStart: m[0].length } : null;
  }
  if (line.startsWith('**')) {
    const m = line.match(BOLD_SPEAKER_RE);
    return m ? { rawSpeaker: m[1].trim(), restStart: m[0].length } : null;
  }

  let firstQuote = -1;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '「' || line[i] === '“') { firstQuote = i; break; }
  }
  if (firstQuote <= 0) return null;
  const prefix = line.slice(0, firstQuote);
  const colonIdx = findOuterColonIndex(prefix);
  if (colonIdx > 0) return { rawSpeaker: prefix.slice(0, colonIdx).trim(), restStart: colonIdx + 1 };

  const firstBracket = prefix.indexOf('【');
  if (firstBracket === 0) return null;
  if (firstBracket > 0) return { rawSpeaker: prefix.slice(0, firstBracket).trim(), restStart: firstBracket };
  return { rawSpeaker: prefix.trim(), restStart: firstQuote };
}

function findMatchingClose(line, startPos, openCh, closeCh) {
  let depth = 1;
  for (let i = startPos + 1; i < line.length; i++) {
    const c = line[i];
    if (c === openCh) depth += 1;
    else if (c === closeCh && --depth === 0) return i;
  }
  return -1;
}

function parseDialogueBeats(line, restStart, leadOffset) {
  const tokens = [];
  let pos = restStart;
  const len = line.length;

  while (pos < len) {
    while (pos < len && /\s/.test(line[pos])) pos += 1;
    if (pos >= len) break;
    const ch = line[pos];
    if (ch === '【' || ch === '〔') {
      const end = line.indexOf(ch === '【' ? '】' : '〕', pos + 1);
      if (end === -1) return null;
      const text = line.slice(pos + 1, end).trim();
      if (!text) return null;
      tokens.push({ type: ch === '【' ? 'action' : 'translation', text });
      pos = end + 1;
      continue;
    }
    if (ch === '「' || ch === '“') {
      const end = findMatchingClose(line, pos, ch, ch === '「' ? '」' : '”');
      if (end === -1) return null;
      const rawContent = line.slice(pos + 1, end);
      const trimmed = rawContent.trim();
      if (!trimmed) return null;
      const speechStart = leadOffset + pos + 1 + (rawContent.length - rawContent.trimStart().length);
      tokens.push({ type: 'speech', text: trimmed, speechStart, speechEnd: speechStart + trimmed.length });
      pos = end + 1;
      continue;
    }
    return null;
  }

  const beats = [];
  let pendingActions = [];
  for (const tok of tokens) {
    if (tok.type === 'action') { pendingActions.push(tok.text); continue; }
    if (tok.type === 'speech') {
      beats.push({
        preActions: pendingActions, preAction: pendingActions.join(' '),
        speech: tok.text, speechStart: tok.speechStart, speechEnd: tok.speechEnd,
        translation: '', postActions: [], postAction: '',
      });
      pendingActions = [];
      continue;
    }
    if (!beats.length || pendingActions.length > 0 || beats[beats.length - 1].translation) return null;
    beats[beats.length - 1].translation = tok.text;
  }

  if (!beats.length) return null;
  if (pendingActions.length > 0) {
    const last = beats[beats.length - 1];
    last.postActions = pendingActions;
    last.postAction = pendingActions.join(' ');
  }
  return beats;
}

/** 解析单行中文对白（支持 `「...」`/`“...”`、`{角色名}`/`**角色名**`、形态后缀、连续多动作与单行多拍对白） */
export function parseDialogueLine(lineText) {
  if (typeof lineText !== 'string') return null;
  const leadOffset = lineText.length - lineText.trimStart().length;
  const line = lineText.trim();
  if (!line || line.includes('\n') || line.includes('\r')) return null;

  const lastChar = line[line.length - 1];
  if (lastChar !== '」' && lastChar !== '”' && lastChar !== '〕' && lastChar !== '】') return null;
  if (line[0] === '<' || MARKDOWN_PREFIX_RE.test(line) || hasUnbalancedPairs(line)) return null;

  const header = extractSpeakerHeader(line);
  if (!header || !isValidSpeakerName(header.rawSpeaker)) return null;
  const beats = parseDialogueBeats(line, header.restStart, leadOffset);
  if (!beats) return null;

  const first = beats[0];
  const last = beats[beats.length - 1];
  return {
    speaker: header.rawSpeaker,
    rawSpeaker: header.rawSpeaker,
    preAction: first.preAction,
    preActions: first.preActions,
    speech: beats.length === 1 ? first.speech : beats.map((b) => b.speech).join(' '),
    translation: first.translation,
    postAction: last.postAction,
    postActions: last.postActions,
    beats,
  };
}

function normalizeUtteranceItem(item) {
  const toArr = (arr, str) => (Array.isArray(arr) ? arr.filter(Boolean) : (str ? [String(str).trim()] : []));
  const rawBeats = Array.isArray(item.beats) && item.beats.length > 0
    ? item.beats.map((b) => {
      const preActions = toArr(b.preActions, b.preAction);
      const postActions = toArr(b.postActions, b.postAction);
      return {
        preActions, preAction: String(b.preAction || preActions.join(' ')).trim(),
        speech: String(b.speech || '').trim(),
        speechPieces: Array.isArray(b.speechPieces) ? b.speechPieces : null,
        translation: String(b.translation || '').trim(),
        postActions, postAction: String(b.postAction || postActions.join(' ')).trim(),
      };
    }).filter((b) => b.speech)
    : null;

  if (rawBeats && rawBeats.length > 0) {
    const first = rawBeats[0], last = rawBeats[rawBeats.length - 1];
    return {
      preAction: first.preAction, preActions: first.preActions,
      speech: rawBeats.length === 1 ? first.speech : rawBeats.map((b) => b.speech).join(' '),
      translation: first.translation,
      postAction: last.postAction, postActions: last.postActions,
      beats: rawBeats,
    };
  }
  const speech = String(item.speech || '').trim();
  if (!speech) return null;
  const preActions = toArr(item.preActions, item.preAction);
  const postActions = toArr(item.postActions, item.postAction);
  const preAction = String(item.preAction || preActions.join(' ')).trim();
  const postAction = String(item.postAction || postActions.join(' ')).trim();
  const translation = String(item.translation || '').trim();
  return {
    preAction, preActions, speech, translation, postAction, postActions,
    beats: [{ preActions, preAction, speech, speechPieces: Array.isArray(item.speechPieces) ? item.speechPieces : null, translation, postActions, postAction }],
  };
}

/** 合并相邻同角色对白行 */
export function groupConsecutiveDialogues(items, mergeConsecutive = true) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const groups = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const rawSpeaker = String(item.rawSpeaker || item.speaker || '').trim();
    const speaker = String(item.speaker || rawSpeaker).trim();
    const canonicalKey = String(item.canonicalKey || speaker).trim();
    if (!canonicalKey) continue;
    const isPlayer = Boolean(item.isPlayer);
    const utterance = normalizeUtteranceItem(item);
    if (!utterance) continue;

    const last = groups[groups.length - 1] || null;
    if (Boolean(mergeConsecutive) && last && last.canonicalKey === canonicalKey && last.isPlayer === isPlayer && last.rawSpeaker === rawSpeaker) {
      last.utterances.push(utterance);
      if (item.sourceNode) last.sourceNodes.push(item.sourceNode);
    } else {
      const nextGroup = { speaker, rawSpeaker, canonicalKey, isPlayer, utterances: [utterance], sourceNodes: item.sourceNode ? [item.sourceNode] : [] };
      if (item.profile) nextGroup.profile = item.profile;
      groups.push(nextGroup);
    }
  }
  return groups;
}
