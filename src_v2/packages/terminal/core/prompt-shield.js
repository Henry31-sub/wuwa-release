/**
 * @file prompt-shield.js
 * @description 终端加强破限调度层（总开关+子开关隔离控制、在飞请求追踪、主聊天隔离、外部预设防撞车与输出自动还原）
 */

import { SHIELD_WORDS } from '../data/prompt-shield-dict.js';
import { sharedQueue } from './state.js';
import { getHostWin } from './host-env.js';
import { getFxGlobalConfig } from './storage-config.js';
import { registerRuntimeResettable } from './services/store-kit.js';
import { resolveEffectiveJbShieldFlags } from './prompt-shield-config.js';
import { applyTerminalToolCallPolicy, WUWA_CTX_BEGIN, WUWA_CTX_END } from './tool-call-bridge.js';
import {
  markContextPrompt, isContextPromptItem, stripContextMeta, isTextPartObj,
  extractMessageTextParts, hasNonEmptyMessageContent,
  isCtxBoundaryContent, prependMarkerToContent,
  findLastPromptObjIdx, wrapContextPromptRuns,
} from './tool-call-context.js';
import {
  randInt, pick, randomSafeToken, buildShieldCommentBlock, isWholeProtected,
  looksAlreadyShielded, hasEchoedShieldComment, sanitizeShieldText,
  reverseSanitizedText, hideTrailingPartialZhuyin, stripEchoedShieldComments,
} from './prompt-shield-sanitize.js';
import {
  KONATA_BOILERPLATE_STRINGS,
  TURING_BOILERPLATE_STRINGS,
  TURING_MAIN_SHARED_MARKERS,
  collectAnchorsFromText,
  collectReadOnlyAnchors,
  assignUserInputExactFallback,
  findMatchingInFlightEntry,
} from './prompt-shield-match.js';

export {
  buildShieldCommentBlock, hideTrailingPartialZhuyin, reverseSanitizedText,
  markContextPrompt, findMatchingInFlightEntry,
};

/** 获取存于 sharedQueue 的在飞终端请求标记池（跨热重载存活，随 CHAT_CHANGED / teardown 自动重置） */
export function getInFlightMarkers() {
  if (!(sharedQueue.inFlightMarkers instanceof Map)) sharedQueue.inFlightMarkers = new Map();
  return sharedQueue.inFlightMarkers;
}

export function clearInFlightMarkers() { getInFlightMarkers().clear(); }

function ensureShieldResetRegistered() {
  if (sharedQueue._shieldResetRegistered) return;
  sharedQueue._shieldResetRegistered = true;
  registerRuntimeResettable('terminal:prompt-shield', () => { clearInFlightMarkers(); });
}

export function isJbEnhanceEnabled() {
  try { return getFxGlobalConfig()?.jb_enhance !== false; } catch { return true; }
}

export function getEffectiveJbShieldFlags(options = {}) {
  let cfg = null;
  try { cfg = getFxGlobalConfig(); } catch { cfg = null; }
  const opts = typeof options === 'string' ? { modelName: options } : (options && typeof options === 'object' ? options : {});
  const ch = (typeof opts.modelName !== 'string' || typeof opts.source !== 'string' || typeof opts.apiUrl !== 'string')
    ? resolveFallbackChannelInfo() : null;
  return resolveEffectiveJbShieldFlags(cfg, {
    ...opts,
    modelName: typeof opts.modelName === 'string' ? opts.modelName : (ch?.model || ''),
    source: typeof opts.source === 'string' ? opts.source : (ch?.source || ''),
    apiUrl: typeof opts.apiUrl === 'string' ? opts.apiUrl : (ch?.apiUrl || ''),
  });
}

export function isJbSubFeatureEnabled(key, options = {}) {
  return Boolean(getEffectiveJbShieldFlags(options)[key]);
}

export function shieldTextContent(text, { prefix = '', suffix = '', flags = null } = {}) {
  const effective = flags && typeof flags === 'object' ? flags : getEffectiveJbShieldFlags();
  if (typeof text !== 'string' || !text.trim() || isWholeProtected(text)) return text;
  if (!effective.keyword_replace && !effective.random_perturb) return text;
  let next = sanitizeShieldText(text, effective);
  if (effective.random_perturb) {
    if (prefix) next = `${prefix}\n${next}`;
    if (suffix) next = `${next}\n${suffix}`;
  }
  return next;
}

export function resolveFallbackChannelInfo(opts = {}) {
  const empty = { model: '', source: '', apiUrl: '', via: 'tavern', isCustomApi: false };
  try {
    if (!opts?.ignoreCustomApi) {
      const c = getFxGlobalConfig()?.fx_custom_api;
      if (c && c.enabled && c.apiurl) {
        return { model: String(c.model || '').trim(), source: 'custom', apiUrl: String(c.apiurl || '').trim(), via: 'custom', isCustomApi: true };
      }
    }
    const st = globalThis.SillyTavern || getHostWin()?.SillyTavern;
    const ctx = st && typeof st.getContext === 'function' ? st.getContext() : null;
    if (!ctx) return empty;
    const oai = ctx.chatCompletionSettings || ctx.oai_settings || {};
    const source = String(oai.chat_completion_source || '').trim().toLowerCase();
    let model = '';
    if (typeof ctx.getChatCompletionModel === 'function') {
      let m = '';
      try { m = ctx.getChatCompletionModel(oai) || ''; } catch { /* ignore */ }
      if (!m && source) { try { m = ctx.getChatCompletionModel(oai.chat_completion_source) || ''; } catch { /* ignore */ } }
      if (m) model = String(m).trim();
    }
    if (!model) {
      const srcMap = {
        openai: oai.openai_model, openrouter: oai.openrouter_model,
        makersuite: oai.makersuite_model, google: oai.makersuite_model,
        vertexai: oai.vertexai_model || oai.google_model || oai.makersuite_model,
        claude: oai.claude_model,
        mistralai: oai.mistralai_model, deepseek: oai.deepseek_model, custom: oai.custom_model_id,
      };
      model = String(srcMap[source] || oai.custom_model_id || '').trim();
    }
    if (!model && ctx.mainApi === 'textgenerationwebui') {
      const tg = ctx.textCompletionSettings || {};
      model = String(tg.model_name || tg.custom_model_id || '').trim();
    }
    return { model, source, apiUrl: '', via: 'tavern', isCustomApi: false };
  } catch { return empty; }
}

export function resolveFallbackModelHint() { return resolveFallbackChannelInfo().model; }
export function resolveFallbackSourceHint() { return resolveFallbackChannelInfo().source; }

function pruneExpiredMarkers() {
  const markers = getInFlightMarkers();
  const now = Date.now();
  for (const [key, entry] of markers.entries()) {
    const until = typeof entry === 'number' ? entry : entry?.expiresAt;
    if (!Number.isFinite(until) || until <= now) markers.delete(key);
  }
}

function processStringPart(text, { flags, prefix = '', suffix = '', processedTexts, anchors, skipAlreadyShielded = false }) {
  if (typeof text !== 'string' || !text.trim() || processedTexts?.has(text)) return text;
  if (isWholeProtected(text)) {
    processedTexts?.add(text);
    if (anchors) collectAnchorsFromText(text, text, anchors);
    return text;
  }
  let effectiveFlags = flags;
  let [nextPrefix, nextSuffix] = [prefix, suffix];
  if (skipAlreadyShielded && looksAlreadyShielded(text)) {
    if (!flags.keyword_replace) {
      processedTexts?.add(text);
      return text;
    }
    effectiveFlags = { ...flags, random_perturb: false };
    nextPrefix = '';
    nextSuffix = '';
  }
  const next = shieldTextContent(text, { prefix: nextPrefix, suffix: nextSuffix, flags: effectiveFlags });
  processedTexts?.add(next);
  if (anchors) collectAnchorsFromText(text, next, anchors);
  return next;
}

function processMessageContent(content, opts) {
  if (typeof content === 'string') return processStringPart(content, opts);
  if (!Array.isArray(content)) return content;
  const textIdx = [];
  content.forEach((p, idx) => { if (typeof p === 'string' || isTextPartObj(p)) textIdx.push(idx); });
  const [firstIdx, lastIdx] = [textIdx[0] ?? -1, textIdx[textIdx.length - 1] ?? -1];
  return content.map((part, idx) => {
    const partOpts = { ...opts, prefix: idx === firstIdx ? opts.prefix : '', suffix: idx === lastIdx ? opts.suffix : '' };
    if (typeof part === 'string') return processStringPart(part, partOpts);
    return isTextPartObj(part) ? { ...part, text: processStringPart(part.text, partOpts) } : part;
  });
}

const isTailLockItem = (item) => Boolean(
  item && typeof item === 'object' && (
    item._wuwaTailLock === true
    || extractMessageTextParts(item.content).some((t) => /<think_rules>/i.test(t))
  )
);

/**
 * 在调用 generateRaw 前对发送副本执行加强破限处理并登记在飞请求指纹（始终追踪，即使总开关关闭）
 */
export function shieldGenerateConfig(rawCfg, options = {}) {
  pruneExpiredMarkers();
  const cfg = rawCfg && typeof rawCfg === 'object' ? { ...rawCfg } : {};
  const flags = getEffectiveJbShieldFlags(options);
  let contextMask = [];
  let tailLockMask = [];
  if (Array.isArray(cfg.ordered_prompts)) {
    contextMask = cfg.ordered_prompts.map(isContextPromptItem);
    tailLockMask = cfg.ordered_prompts.map(isTailLockItem);
    cfg.ordered_prompts = cfg.ordered_prompts.map(stripContextMeta);
  }

  const markers = getInFlightMarkers();
  ensureShieldResetRegistered();
  const reqMarker = flags.random_perturb
    ? `<!-- ${pick(SHIELD_WORDS)}-turn rev.${randInt(1000, 9999)} (${randomSafeToken(10)}) -->`
    : '';
  const markerKey = reqMarker || `fx-shield-${Date.now()}-${randomSafeToken(10)}`;
  const processedTexts = new Set();
  const anchors = new Set();
  const hasKonataFront = Array.isArray(cfg.ordered_prompts) && cfg.ordered_prompts.some(
    (m) => m && typeof m === 'object' && typeof m.content === 'string' && KONATA_BOILERPLATE_STRINGS.has(m.content.trim())
  );
  const hasTuringFront = Array.isArray(cfg.ordered_prompts) && cfg.ordered_prompts.some(
    (m) => m && typeof m === 'object' && typeof m.content === 'string' && (
      TURING_BOILERPLATE_STRINGS.has(m.content.trim())
      || TURING_MAIN_SHARED_MARKERS.some((k) => m.content.includes(k))
    )
  );
  const entry = {
    expiresAt: Date.now() + 90000, flags, reqMarker: '', processedTexts, anchors, hasKonataFront, hasTuringFront, userInputExact: '',
  };
  entry.shieldOutgoing = (msgs) => applyShieldToOutgoingMessages(msgs, entry);
  markers.set(markerKey, entry);

  const release = () => { getInFlightMarkers().delete(markerKey); };
  if (!flags.anyEnabled) {
    collectReadOnlyAnchors(cfg, anchors);
    if (anchors.size === 0) assignUserInputExactFallback(entry, cfg);
    return { config: cfg, flags, release };
  }

  if (typeof cfg.user_input === 'string' && cfg.user_input.trim()) {
    cfg.user_input = processStringPart(cfg.user_input, {
      flags,
      prefix: flags.random_perturb ? buildShieldCommentBlock(3, 6, false) : '',
      suffix: flags.random_perturb ? buildShieldCommentBlock(4, 8, true) : '',
      processedTexts,
      anchors,
    });
  }

  if (Array.isArray(cfg.injects)) {
    cfg.injects = cfg.injects.map((inj) => (!inj || typeof inj !== 'object' || inj.content === undefined
      ? inj : { ...inj, content: processMessageContent(inj.content, { flags, processedTexts }) }));
  }

  let reqMarkerInjected = false;
  if (Array.isArray(cfg.ordered_prompts)) {
    let firstSystemDone = false;
    let firstAssistantDone = false;
    const lastObjIdx = findLastPromptObjIdx(cfg.ordered_prompts);
    cfg.ordered_prompts = cfg.ordered_prompts.map((item, idx) => {
      if (!item || typeof item !== 'object' || item.content === undefined || isCtxBoundaryContent(item.content)) return item;
      if (idx === lastObjIdx && item.role === 'assistant') return item;
      const isCtx = Boolean(contextMask[idx]);
      let [prefix, suffix] = ['', ''];
      if (flags.random_perturb) {
        if (item.role === 'system' && !firstSystemDone && !isCtx) {
          firstSystemDone = true;
          reqMarkerInjected = true;
          prefix = `${reqMarker}\n${buildShieldCommentBlock(8, 16, true)}`;
        } else if (item.role === 'assistant' && !firstAssistantDone && !isCtx) {
          firstAssistantDone = true;
          prefix = buildShieldCommentBlock(3, 6, true);
        }
        if (idx === lastObjIdx) {
          const tailNoise = buildShieldCommentBlock(4, 8, true);
          if (tailLockMask[idx]) prefix = prefix ? `${prefix}\n${tailNoise}` : tailNoise;
          else suffix = tailNoise;
        }
      }
      return { ...item, content: processMessageContent(item.content, { flags, prefix, suffix, processedTexts, anchors }) };
    });
  }

  if (flags.random_perturb && !reqMarkerInjected) {
    const pickTargetIdx = (preferOuter) => (Array.isArray(cfg.ordered_prompts)
      ? cfg.ordered_prompts.findIndex((m, idx) => (
        (!preferOuter || !contextMask[idx]) && m && typeof m === 'object'
        && hasNonEmptyMessageContent(m.content) && !isCtxBoundaryContent(m.content)
        && !(idx === cfg.ordered_prompts.length - 1 && m.role === 'assistant')
      ))
      : -1);
    const outerIdx = pickTargetIdx(true);
    const targetIdx = outerIdx >= 0 ? outerIdx : (typeof cfg.user_input === 'string' && cfg.user_input.trim() ? -1 : pickTargetIdx(false));
    if (targetIdx >= 0) {
      cfg.ordered_prompts[targetIdx] = { ...cfg.ordered_prompts[targetIdx], content: prependMarkerToContent(cfg.ordered_prompts[targetIdx].content, reqMarker) };
      for (const p of extractMessageTextParts(cfg.ordered_prompts[targetIdx].content)) processedTexts.add(p);
      reqMarkerInjected = true;
    } else if (typeof cfg.user_input === 'string' && cfg.user_input.trim()) {
      cfg.user_input = `${reqMarker}\n${cfg.user_input}`;
      processedTexts.add(cfg.user_input);
      reqMarkerInjected = true;
    }
  }
  entry.reqMarker = reqMarkerInjected ? reqMarker : '';
  if (!entry.reqMarker && anchors.size === 0) assignUserInputExactFallback(entry, cfg);

  if (flags.tool_call) {
    if (Array.isArray(cfg.ordered_prompts)) {
      cfg.ordered_prompts = wrapContextPromptRuns(cfg.ordered_prompts, contextMask);
    } else if (typeof cfg.user_input === 'string' && cfg.user_input.trim()) {
      cfg.user_input = `${WUWA_CTX_BEGIN}\n${cfg.user_input}\n${WUWA_CTX_END}`;
      processedTexts.add(cfg.user_input);
    }
  }

  return { config: cfg, flags, release };
}

/** 对即将发送的 messages（含展开的世界书/聊天记录）补齐关键词替换与随机扰动，跳过边界标记与末尾 prefill */
export function applyShieldToOutgoingMessages(messages, entry) {
  if (!Array.isArray(messages) || !entry?.flags) return false;
  const { flags, processedTexts } = entry;
  if (!flags.random_perturb && !flags.keyword_replace) return false;
  let lastNonEmptyIdx = -1;
  messages.forEach((m, idx) => {
    if (m && typeof m === 'object' && hasNonEmptyMessageContent(m.content)) lastNonEmptyIdx = idx;
  });
  let changed = false;
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (!msg || typeof msg !== 'object') continue;
    if (msg.role === 'tool' || msg.role === 'function') continue;
    if (msg.role === 'assistant' && (i === messages.length - 1 || i === lastNonEmptyIdx)) continue;
    if (typeof msg.content !== 'string' && !Array.isArray(msg.content)) continue;
    const next = processMessageContent(msg.content, { flags, processedTexts, skipAlreadyShielded: true });
    if (next !== msg.content) {
      msg.content = next;
      changed = true;
    }
  }
  return changed;
}

/**
 * 监听酒馆 CHAT_COMPLETION_SETTINGS_READY：仅当命中终端自身的在飞请求时，
 * 对展开的历史/世界书消息补齐加强破限处理并执行工具调用注入/外部工具剥离，绝不触碰主聊天请求。
 */
export function handleTerminalShieldSettingsReady(data) {
  pruneExpiredMarkers();
  const markers = getInFlightMarkers();
  if (markers.size === 0 || !data || typeof data !== 'object' || !Array.isArray(data.messages)) return;
  const entry = findMatchingInFlightEntry(markers, data.messages);
  if (!entry) return;
  applyShieldToOutgoingMessages(data.messages, entry);
  const ch = resolveFallbackChannelInfo();
  applyTerminalToolCallPolicy(data, entry, { fallbackModel: ch.model, fallbackSource: ch.source, isCustomApi: ch.isCustomApi });
}

/** 根据发送时捕获的开关快照自动还原注音、零宽字符与回声注释 */
export function unmaskShieldedOutput(rawText, flags = null) {
  if (typeof rawText !== 'string' || !rawText) return '';
  const effective = flags && typeof flags === 'object' ? flags : getEffectiveJbShieldFlags();
  let out = rawText;
  if (effective.keyword_replace) out = reverseSanitizedText(out);
  if (effective.random_perturb || hasEchoedShieldComment(out)) out = stripEchoedShieldComments(out);
  return out;
}
