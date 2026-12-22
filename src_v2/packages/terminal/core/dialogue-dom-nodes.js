/**
 * @file dialogue-dom-nodes.js
 * @description 正文美化深层 DOM 遍历、DAL 排除规则（excludedSlot）、<q> 引号解包、安全内联格式化与无损隐藏/还原
 */

import { asElement } from '../../../shared/utils/dom.js';
import { parseDialogueLine } from './dialogue-parser.js';
import { isDialogueImageUrlLoaded } from './dialogue-stream-cache.js';

const COVER_MARKER = String.fromCharCode(12304, 40483, 28526, 23553, 38754, 12305);
const OPENING_MARKER = String.fromCharCode(91, 35282, 33394, 21019, 24314, 19982, 25925, 20107, 24320, 22330, 93);

export const EXCLUDED_SLOT_SEL =
  'pre,code,think,thinking,thought,analysis,reasoning,options,selection,script,style,svg,table,' +
  'textarea,input,button,form,iframe,.mes_edit_textarea,.wuwa-status-bar,#wuwa-live-statusbar,' +
  '.wuwa-live-statusbar-host,.wuwa-cg-card,.cg-card,[data-cg-card],.fx-floor-card,.fx-inline-sms,' +
  '.fx-inline-econ,[data-opening-index-panel],#cover-container,[data-wuwa-dlg-card],[data-wuwa-dlg-modal]';

// 保留兼容别名
export const PROTECTED_SEL = EXCLUDED_SLOT_SEL;

const BLOCK_MEDIA_SKIP_SEL = `${EXCLUDED_SLOT_SEL},img,video,audio,a,select`;
const STORY_DETAILS_SUMMARY_RE = /正文|剧情|对话|story|plot/i;
const WRAPPER_TAGS = new Set(['DIV', 'SECTION', 'ARTICLE', 'BLOCKQUOTE', 'MAIN', 'DETAILS']);
const BLOCK_CHILD_TAGS = new Set([
  'P', 'DIV', 'SECTION', 'ARTICLE', 'BLOCKQUOTE', 'MAIN', 'DETAILS', 'SUMMARY',
  'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HR', 'PRE', 'TABLE', 'FORM',
]);
const SAFE_SPEECH_INLINE_TAGS = new Set(['EM', 'STRONG', 'S', 'DEL', 'U', 'I', 'B']);
const SAFE_NARR_INLINE_TAGS = new Set(['EM', 'STRONG', 'B', 'I', 'S', 'DEL', 'SPAN', 'U', 'SUB', 'SUP', 'MARK', 'Q']);

export function mkEl(doc, tag, cls, text, attrs) {
  const el = doc.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined && text !== null) el.textContent = String(text);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    }
  }
  return el;
}

export function isOpeningOrCoverFloor(mesEl) {
  if (!mesEl || mesEl.querySelector?.('[data-opening-index-panel], #cover-container')) return true;
  if (String(mesEl.getAttribute?.('mesid') || '') !== '0') return false;
  const txt = String(mesEl.textContent || '');
  return txt.includes(COVER_MARKER) || txt.includes(OPENING_MARKER);
}

/** 判定 `<details>` 是否显式标记为正文/剧情折叠容器（允许穿透） */
export function isAllowedStoryDetails(detailsEl) {
  if (!detailsEl || detailsEl.tagName !== 'DETAILS') return false;
  for (const child of Array.from(detailsEl.childNodes || [])) {
    if (child.nodeType === 1 && child.tagName === 'SUMMARY') {
      return STORY_DETAILS_SUMMARY_RE.test(String(child.textContent || '').trim());
    }
  }
  return false;
}

/** DAL 级排除区判定：跳过思维链/代码/表单/状态栏/图鉴/已生成卡片及非正文 `<details>` */
export function excludedSlot(node, stopRoot = null) {
  let cur = node?.nodeType === 1 ? node : node?.parentElement || null;
  while (cur && cur !== stopRoot) {
    if (cur.tagName === 'SUMMARY') return true;
    if (cur.matches?.(EXCLUDED_SLOT_SEL)) return true;
    if (cur.tagName === 'DETAILS' && !isAllowedStoryDetails(cur)) return true;
    cur = cur.parentElement;
  }
  return false;
}

/** 判断元素是否为应递归穿透的结构包装容器（div/section/article/blockquote/main/允许的 details） */
export function isStructuralWrapper(el) {
  if (!el || el.nodeType !== 1 || !WRAPPER_TAGS.has(el.tagName)) return false;
  if (el.tagName === 'DETAILS') return isAllowedStoryDetails(el);
  for (const child of Array.from(el.childNodes || [])) {
    if (child.nodeType === 1) {
      if (BLOCK_CHILD_TAGS.has(child.tagName) || child.matches?.(EXCLUDED_SLOT_SEL)) return true;
    }
  }
  return false;
}

export function restoreHiddenNode(el) {
  if (!el || el.nodeType !== 1) return;
  if (el.getAttribute?.('data-wuwa-dlg-orig-wrap') === '1') {
    const p = el.parentNode;
    if (p) {
      while (el.firstChild) p.insertBefore(el.firstChild, el);
      el.remove();
    }
    return;
  }
  el.removeAttribute?.('data-wuwa-dlg-hidden');
  el.hidden = false;
  if (el.style) el.style.display = '';
}

export function restoreSingleFloor(textEl, videoIo) {
  if (!textEl) return;
  textEl.querySelectorAll?.('video.wuwa-dlg-avatar-video').forEach((v) => videoIo?.unobserve?.(v));
  textEl.querySelectorAll?.('[data-wuwa-dlg-generated="1"]').forEach((el) => el.remove());
  textEl.querySelectorAll?.('[data-wuwa-dlg-hidden="1"]').forEach((el) => restoreHiddenNode(el));
}

export function hideOriginalNode(doc, node) {
  if (!node) return null;
  if (node.nodeType === 1 && node.getAttribute?.('data-wuwa-dlg-hidden') === '1') {
    node.hidden = true;
    if (node.style) node.style.display = 'none';
    return node;
  }
  if (node.nodeType === 3 && node.parentNode) {
    if (node.parentElement?.getAttribute?.('data-wuwa-dlg-orig-wrap') === '1') {
      node.parentElement.hidden = true;
      return node.parentElement;
    }
    const wrap = mkEl(doc, 'span', '', null, { 'data-wuwa-dlg-hidden': '1', 'data-wuwa-dlg-orig-wrap': '1' });
    wrap.hidden = true;
    node.parentNode.insertBefore(wrap, node);
    wrap.appendChild(node);
    return wrap;
  }
  node.setAttribute('data-wuwa-dlg-hidden', '1');
  node.hidden = true;
  if (node.style) node.style.display = 'none';
  return node;
}

/** 展开内联装饰节点（将 SillyTavern 原生 `<q>` 解包为 `「...」` 并保留安全强调标签栈） */
export function unwrapInlineDecorators(nodes, tagStack = []) {
  const pieces = [];
  for (const node of Array.from(nodes || [])) {
    if (!node) continue;
    if (node.nodeType === 3) {
      const text = String(node.textContent || '');
      if (text) pieces.push({ text, tagStack });
      continue;
    }
    if (node.nodeType !== 1) continue;
    const tag = String(node.tagName || '').toUpperCase();
    if (tag === 'Q') {
      const inner = unwrapInlineDecorators(node.childNodes, tagStack);
      const innerText = inner.map((p) => p.text).join('');
      const trimmed = innerText.trim();
      const alreadyQuoted =
        (trimmed.startsWith('「') && trimmed.endsWith('」')) ||
        (trimmed.startsWith('“') && trimmed.endsWith('”'));
      if (!alreadyQuoted) pieces.push({ text: '「', tagStack: [] });
      pieces.push(...inner);
      if (!alreadyQuoted) pieces.push({ text: '」', tagStack: [] });
      continue;
    }
    const nextStack = SAFE_SPEECH_INLINE_TAGS.has(tag) ? [...tagStack, tag] : tagStack;
    pieces.push(...unwrapInlineDecorators(node.childNodes, nextStack));
  }
  return pieces;
}

function slicePiecesByRange(pieces, start, end) {
  const out = [];
  let offset = 0;
  for (const p of pieces) {
    const pLen = p.text.length;
    const pStart = offset;
    const pEnd = offset + pLen;
    offset = pEnd;
    if (pEnd <= start || pStart >= end) continue;
    const s = Math.max(0, start - pStart);
    const e = Math.min(pLen, end - pStart);
    if (e > s) out.push({ text: p.text.slice(s, e), tagStack: p.tagStack });
  }
  return out;
}

function attachRichPieces(parsed, pieces) {
  if (!parsed || !Array.isArray(parsed.beats)) return parsed;
  const hasRichTag = pieces.some((p) => p.tagStack.length > 0);
  if (!hasRichTag) return parsed;
  for (const beat of parsed.beats) {
    if (Number.isFinite(beat.speechStart) && Number.isFinite(beat.speechEnd)) {
      beat.speechPieces = slicePiecesByRange(pieces, beat.speechStart, beat.speechEnd);
    }
  }
  return parsed;
}

function splitNodesIntoLineSegments(childNodes) {
  const segs = [[]];
  for (const child of Array.from(childNodes || [])) {
    if (child.nodeType === 1 && child.tagName === 'BR') {
      segs.push([]);
      continue;
    }
    if (child.nodeType === 3) {
      const raw = String(child.textContent || '');
      if (/[\r\n]/.test(raw)) {
        const parts = raw.split(/\r?\n/);
        parts.forEach((part, idx) => {
          if (idx > 0) segs.push([]);
          if (part) segs[segs.length - 1].push({ nodeType: 3, textContent: part });
        });
        continue;
      }
    }
    segs[segs.length - 1].push(child);
  }
  return segs;
}

function analyzeLineSegments(node, segs) {
  const analyzed = segs
    .map((nodes) => {
      const pieces = unwrapInlineDecorators(nodes);
      const rawText = pieces.map((p) => p.text).join('');
      const trimmed = rawText.trim();
      const parsed = trimmed ? attachRichPieces(parseDialogueLine(rawText), pieces) : null;
      return { text: trimmed, nodes, parsed };
    })
    .filter((s) => s.text.length > 0);
  const dlgCount = analyzed.filter((s) => s.parsed).length;
  if (!dlgCount) return { kind: 'other' };
  if (dlgCount === analyzed.length) {
    return analyzed.length === 1
      ? { kind: 'p-dlg', node, parsed: analyzed[0].parsed }
      : { kind: 'p-multi-dlg', node, items: analyzed.map((s) => s.parsed) };
  }
  return { kind: 'p-mixed', node, segments: analyzed };
}

/** 分析块级候选节点（支持 `<p>`、叶子包装 `<div>`、`data-wuwa-dlg-orig-wrap` 还原视口、`<br>` / `\r?\n` 及 `<q>`） */
export function analyzeDirectBlock(node, stopRoot = null) {
  if (!node) return { kind: 'other' };

  // 透视之前被包裹隐藏的原始文本节点（供原位差分扫描使用，无需先销毁卡片）
  if (node.nodeType === 1 && node.getAttribute?.('data-wuwa-dlg-orig-wrap') === '1') {
    const innerText = node.firstChild;
    if (innerText && innerText.nodeType === 3) {
      const raw = String(innerText.textContent || '');
      if (!raw.trim()) return { kind: 'ws', node };
      if (/[\r\n]/.test(raw)) {
        const segs = raw.split(/\r?\n/).map((line) => (line ? [{ nodeType: 3, textContent: line }] : []));
        return analyzeLineSegments(node, segs);
      }
      const parsed = parseDialogueLine(raw);
      return parsed ? { kind: 'text-dlg', node, parsed } : { kind: 'other' };
    }
    return { kind: 'other' };
  }

  if (node.nodeType === 3) {
    const raw = String(node.textContent || '');
    if (!raw.trim()) return { kind: 'ws', node };
    if (/[\r\n]/.test(raw)) {
      const segs = raw.split(/\r?\n/).map((line) => (line ? [{ nodeType: 3, textContent: line }] : []));
      return analyzeLineSegments(node, segs);
    }
    const parsed = parseDialogueLine(raw);
    return parsed ? { kind: 'text-dlg', node, parsed } : { kind: 'other' };
  }

  const el = asElement(node);
  if (!el || el.getAttribute?.('data-wuwa-dlg-generated') === '1') return { kind: 'generated' };
  if (excludedSlot(el, stopRoot)) return { kind: 'other' };
  if (isStructuralWrapper(el)) return { kind: 'wrapper', node: el };

  const isLeafBlock = el.tagName === 'P' || WRAPPER_TAGS.has(el.tagName);
  if (!isLeafBlock || el.querySelector?.(BLOCK_MEDIA_SKIP_SEL)) return { kind: 'other' };

  const segs = splitNodesIntoLineSegments(el.childNodes);
  return analyzeLineSegments(el, segs);
}

/** 安全克隆白名单内联排版节点（零属性透传，纯文本安全兜底） */
export function appendSafeInlineNodes(doc, nodes, targetEl) {
  for (const node of nodes || []) {
    if (!node) continue;
    if (node.nodeType === 3) {
      const txt = String(node.textContent || '');
      if (txt) targetEl.appendChild(doc.createTextNode(txt));
      continue;
    }
    if (node.nodeType === 1 && SAFE_NARR_INLINE_TAGS.has(String(node.tagName || '').toUpperCase())) {
      const cloned = doc.createElement(String(node.tagName).toLowerCase());
      appendSafeInlineNodes(doc, Array.from(node.childNodes || []), cloned);
      targetEl.appendChild(cloned);
      continue;
    }
    const fallbackText = String(node.textContent || '');
    if (fallbackText) targetEl.appendChild(doc.createTextNode(fallbackText));
  }
}

function appendTaggedText(doc, text, tagStack, targetEl) {
  if (!text) return;
  if (!tagStack || !tagStack.length) {
    targetEl.appendChild(doc.createTextNode(text));
    return;
  }
  let root = null;
  let cur = null;
  for (const tag of tagStack) {
    if (!SAFE_SPEECH_INLINE_TAGS.has(tag)) continue;
    const el = doc.createElement(tag.toLowerCase());
    if (!root) root = el;
    else cur.appendChild(el);
    cur = el;
  }
  if (!root) {
    targetEl.appendChild(doc.createTextNode(text));
    return;
  }
  cur.appendChild(doc.createTextNode(text));
  targetEl.appendChild(root);
}

/** 渲染单拍台词内容：保留安全内联强调（em/strong/s/del/u/i/b）、拆分句内【动作】并按风格包裹「…」引号 */
export function renderSpeechContent(doc, beat, targetEl, wrapQuotes = true) {
  const pieces = Array.isArray(beat?.speechPieces) && beat.speechPieces.length > 0
    ? beat.speechPieces
    : [{ text: String(beat?.speech || ''), tagStack: [] }];
  const plain = String(beat?.speech || '').trim();
  const alreadyQuoted =
    (plain.startsWith('「') && plain.endsWith('」')) ||
    (plain.startsWith('“') && plain.endsWith('”'));
  const needQuotes = Boolean(wrapQuotes) && !alreadyQuoted;

  if (needQuotes) targetEl.appendChild(doc.createTextNode('「'));
  for (const piece of pieces) {
    const raw = String(piece?.text || '');
    if (!raw) continue;
    if (!raw.includes('【')) {
      appendTaggedText(doc, raw, piece.tagStack, targetEl);
      continue;
    }
    const parts = raw.split(/(【[^【】\r\n]+】)/g);
    for (const part of parts) {
      if (!part) continue;
      if (part.startsWith('【') && part.endsWith('】')) {
        const inner = part.slice(1, -1).trim();
        if (inner) targetEl.appendChild(mkEl(doc, 'span', 'wuwa-dlg-inline-act', inner));
      } else {
        appendTaggedText(doc, part, piece.tagStack, targetEl);
      }
    }
  }
  if (needQuotes) targetEl.appendChild(doc.createTextNode('」'));
}

export const createMonogramEl = (doc, mono, isPlayer) =>
  mkEl(doc, 'span', isPlayer ? 'wuwa-dlg-monogram is-rover-seal' : 'wuwa-dlg-monogram', String(mono || '话').slice(0, 1), { 'aria-hidden': 'true' });

export function createStaticImgEl(doc, urls, alt, mono, posStyle = null) {
  const primaryUrl = urls[0] || '';
  const alreadyLoaded = Boolean(primaryUrl && isDialogueImageUrlLoaded(primaryUrl));
  const img = mkEl(doc, 'img', alreadyLoaded ? 'wuwa-dlg-avatar-img is-loaded' : 'wuwa-dlg-avatar-img', null, {
    alt, loading: alreadyLoaded ? 'eager' : 'lazy', decoding: 'async',
    'data-fallback-urls': JSON.stringify(urls.slice(1)),
    'data-monogram': mono,
  });
  if (posStyle && img.style) {
    img.style.objectPosition = posStyle.objectPosition;
    if (posStyle.transform) {
      img.style.transform = posStyle.transform;
      img.style.transformOrigin = posStyle.transformOrigin || posStyle.objectPosition;
    }
  }
  if (primaryUrl) img.src = primaryUrl;
  if (!alreadyLoaded && img.complete && Number(img.naturalWidth) > 0) img.classList.add('is-loaded');
  return img;
}
