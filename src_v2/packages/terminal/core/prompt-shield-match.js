/**
 * @file prompt-shield-match.js
 * @description 终端在飞请求锚点提取、内置模板过滤与请求指纹匹配纯函数
 */

import { FEIXUN_THINK_ENHANCE_PROMPT } from '../data/ai-prompts-data.js';
import {
  KONATA_ACCEPT_PROMPT,
  KONATA_B1_USER_PROMPT,
  KONATA_BOILERPLATE_STRINGS as KONATA_BOILERPLATE_LIST,
} from '../data/konata-prompts-data.js';
import {
  TURING_BOILERPLATE_STRINGS as TURING_BOILERPLATE_LIST,
  TURING_MAIN_SHARED_MARKERS as TURING_SHARED_MARKER_LIST,
} from '../data/turing-prompts-data.js';
import { WUWA_CTX_BEGIN, WUWA_CTX_END } from './tool-call-helpers.js';
import {
  extractMessageTextParts,
  isCtxBoundaryText,
  isCtxBoundaryContent,
  stripCtxMarkersText,
  findLastPromptObjIdx,
  findLastUserMessageText,
} from './tool-call-context.js';

export const KONATA_BOILERPLATE_STRINGS = new Set(KONATA_BOILERPLATE_LIST.map((s) => s.trim()));
export const TURING_BOILERPLATE_STRINGS = new Set(TURING_BOILERPLATE_LIST.map((s) => s.trim()));
const ALL_BOILERPLATE_LIST = [...KONATA_BOILERPLATE_LIST, ...TURING_BOILERPLATE_LIST, FEIXUN_THINK_ENHANCE_PROMPT];
export const BUILTIN_BOILERPLATE_STRINGS = new Set(ALL_BOILERPLATE_LIST.map((s) => s.trim()));
export const KONATA_BOILERPLATE_LINES = new Set(
  KONATA_BOILERPLATE_LIST.flatMap((s) => s.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length >= 8))
);
export const BUILTIN_BOILERPLATE_LINES = new Set(
  ALL_BOILERPLATE_LIST.flatMap((s) => s.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length >= 8))
);
const BUILTIN_BOILERPLATE_ALL_LINES = new Set(
  ALL_BOILERPLATE_LIST.flatMap((s) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))
);
const STRUCTURAL_SHORT_LINE_RX = /^(?:[{}[\],]+|<\/?[A-Za-z_\u4e00-\u9fff][\w:.~\-\u4e00-\u9fff]*(?:\s[^<>]*)?\/?>|\{[^}\r\n]{1,12}\})$/;
export const KONATA_MAIN_SHARED_MARKERS = [KONATA_ACCEPT_PROMPT, KONATA_B1_USER_PROMPT];
export const TURING_MAIN_SHARED_MARKERS = [...TURING_SHARED_MARKER_LIST];
export const BUILTIN_MAIN_SHARED_MARKERS = [...KONATA_MAIN_SHARED_MARKERS, ...TURING_MAIN_SHARED_MARKERS];

function isBoilerplateLine(rawLine, nextLine) {
  return BUILTIN_BOILERPLATE_LINES.has(String(rawLine || '').trim())
    || BUILTIN_BOILERPLATE_LINES.has(String(nextLine || '').replace(/<!--[^>]*-->/g, '').trim());
}

export function collectAnchorsFromText(rawText, nextText, anchors) {
  const rawTrimmed = String(rawText || '').trim();
  if (!rawTrimmed || isCtxBoundaryText(rawTrimmed) || BUILTIN_BOILERPLATE_STRINGS.has(rawTrimmed)) return;
  const rawLines = rawTrimmed.split(/\r?\n/);
  const nextLines = String(nextText || '').trim().split(/\r?\n/);
  const candidates = [];
  for (let i = 0; i < nextLines.length; i++) {
    const line = nextLines[i].trim();
    if (line.length < 24 || line.startsWith('<!--') || isCtxBoundaryText(line)) continue;
    if (line.includes(WUWA_CTX_BEGIN) || line.includes(WUWA_CTX_END) || isBoilerplateLine(rawLines[i], line)) continue;
    candidates.push(line);
  }
  if (candidates.length > 0) {
    anchors.add(candidates[0].slice(0, 120));
    if (candidates.length > 1) anchors.add(candidates[candidates.length - 1].slice(0, 120));
    return;
  }
  const hasNonBoilerplateLine = rawLines.some((rawLine) => {
    const rl = rawLine.trim();
    const clean = rl.replace(/<!--[^>]*-->/g, '').trim();
    if (!clean || rl.startsWith('<!--') || rl.startsWith('[//]: #') || isCtxBoundaryText(clean)) return false;
    if (clean.includes(WUWA_CTX_BEGIN) || clean.includes(WUWA_CTX_END)) return false;
    if (STRUCTURAL_SHORT_LINE_RX.test(clean)) return false;
    return !BUILTIN_BOILERPLATE_ALL_LINES.has(rl) && !BUILTIN_BOILERPLATE_ALL_LINES.has(clean);
  });
  if (!hasNonBoilerplateLine) return;
  const nextTrimmed = stripCtxMarkersText(nextText);
  if (nextTrimmed.length >= 12 && !BUILTIN_BOILERPLATE_LINES.has(rawTrimmed)) anchors.add(nextTrimmed.slice(0, 120));
}

export function collectReadOnlyAnchors(cfg, anchors) {
  if (typeof cfg.user_input === 'string' && cfg.user_input.trim()) {
    collectAnchorsFromText(cfg.user_input, cfg.user_input, anchors);
  }
  if (!Array.isArray(cfg.ordered_prompts)) return;
  const lastObjIdx = findLastPromptObjIdx(cfg.ordered_prompts);
  cfg.ordered_prompts.forEach((item, idx) => {
    if (!item || typeof item !== 'object' || item.content === undefined || isCtxBoundaryContent(item.content)) return;
    if (idx === lastObjIdx && item.role === 'assistant') return;
    for (const part of extractMessageTextParts(item.content)) collectAnchorsFromText(part, part, anchors);
  });
}

export function assignUserInputExactFallback(entry, cfg) {
  if (typeof cfg.user_input === 'string' && cfg.user_input.trim()) {
    entry.userInputExact = stripCtxMarkersText(cfg.user_input);
  } else if (Array.isArray(cfg.ordered_prompts)) {
    const lastOrdUser = stripCtxMarkersText(findLastUserMessageText(cfg.ordered_prompts));
    if (lastOrdUser && !BUILTIN_BOILERPLATE_STRINGS.has(lastOrdUser)) entry.userInputExact = lastOrdUser;
  }
}

export function findMatchingInFlightEntry(markers, messages) {
  const allParts = [];
  for (const msg of messages) allParts.push(...extractMessageTextParts(msg?.content));
  const allText = allParts.join('\n');

  for (const entry of markers.values()) {
    if (entry && typeof entry === 'object' && entry.reqMarker && allText.includes(entry.reqMarker)) return entry;
  }

  const lastUserText = findLastUserMessageText(messages);
  const lastUserClean = stripCtxMarkersText(lastUserText);
  const msgHasKonataPreset = allParts.some((t) => KONATA_MAIN_SHARED_MARKERS.some((k) => t.includes(k)));
  const msgHasTuringPreset = allParts.some((t) => TURING_MAIN_SHARED_MARKERS.some((k) => t.includes(k)));
  for (const entry of markers.values()) {
    if (!entry || typeof entry !== 'object' || entry.reqMarker) continue;
    for (const anchor of entry.anchors || []) {
      if (anchor && allText.includes(anchor)) return entry;
    }
    if (
      entry.userInputExact
      && (lastUserText === entry.userInputExact || lastUserClean === entry.userInputExact)
      && (!msgHasKonataPreset || entry.hasKonataFront)
      && (!msgHasTuringPreset || entry.hasTuringFront)
    ) {
      return entry;
    }
  }
  return null;
}
