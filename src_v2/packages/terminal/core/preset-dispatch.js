/**
 * @file preset-dispatch.js
 * @description 「使用内置预设（Izumi / 图灵）」开关判定、酒馆主预设分流（TavernHelper.generate）、动静分离与外部预设输出清洗
 */

import * as KONATA_PROMPTS from '../data/konata-prompts-data.js';
import * as TURING_PROMPTS from '../data/turing-prompts-data.js';
import { getHostWin } from './host-env.js';
import { getFxGlobalConfig } from './storage-config.js';
import { isTuringEngineFlags, resolveEffectiveJbShieldFlags } from './prompt-shield-config.js';

export const DISABLE_BUILTIN_PRESET_CONFIRM = Object.freeze({
  title: '关闭内置预设？',
  message:
    '关闭后，终端将改用你当前的酒馆主预设进行生成，可能会出现以下情况：\n' +
    '1. 若主预设关闭了世界书占位符或裁剪上下文，部分角色设定可能加载不全，容易出现人设偏移或 OOC。\n' +
    '2. 回复可能不遵循终端格式，或混入主预设自带的状态栏、选项等面板。\n\n' +
    '仅建议在内置预设持续被拦截或输出异常时关闭。确定要切换吗？',
  cancelText: '取消',
  confirmText: '确认关闭',
  danger: true,
});

const SLOT_PLACEHOLDERS = new Set([
  'world_info_before', 'world_info_after', 'persona_description', 'char_description',
  'char_personality', 'scenario', 'dialogue_examples', 'chat_history', 'user_input',
]);

const THINK_BLOCK_RX = /<(think|thinking|thought|reasoning|analysis|build|critique)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const HALF_CLOSED_THINK_RX = /^[\s\S]*?<\/(?:think|thinking|thought|reasoning|analysis|build|critique)\s*>/i;
const ORPHAN_THINK_TAG_RX = /<\/?(?:think|thinking|thought|reasoning|analysis|build|critique)\b[^>]*>/gi;
const BODY_OR_STRUCT_START_RX = /<(?:sms|UpdateVariable|OracleSuggestions|content)\b|\{|\uE000WUWA_UV_/i;
const PANEL_BLOCK_RX =
  /<(choices|selection|options|summary|status|time|turing_weather|parallel_world|grudge_board|fiction_notice|math)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const UPDATE_VARIABLE_RX = /<UpdateVariable\b[^>]*>[\s\S]*?<\/UpdateVariable\s*>/gi;
const STATUS_PLACEHOLDER_RX = /<StatusPlaceHolderImpl\s*\/?>/gi;
const FIRST_CONTENT_TAG_RX = /<content\b[^>]*>([\s\S]*?)<\/content\s*>/i;

let cachedBoilerplate = null;
function collectBoilerplateModule(mod, exact) {
  for (const [key, val] of Object.entries(mod)) {
    if (key === 'TURING_USER_CUSTOM_SLOTS' || key === 'TURING_MAIN_SHARED_MARKERS') continue;
    if (typeof val === 'string' && val.trim()) exact.add(val.trim());
    else if (val && typeof val !== 'string' && typeof val[Symbol.iterator] === 'function') {
      for (const item of val) { if (typeof item === 'string' && item.trim()) exact.add(item.trim()); }
    }
  }
}

function getBuiltinBoilerplateCatalog() {
  if (cachedBoilerplate) return cachedBoilerplate;
  const exact = new Set();
  collectBoilerplateModule(KONATA_PROMPTS, exact);
  collectBoilerplateModule(TURING_PROMPTS, exact);
  cachedBoilerplate = { exact, prefixes: Array.from(exact).filter((s) => s.length >= 16) };
  return cachedBoilerplate;
}

function safeGetGlobalConfig() {
  try { return getFxGlobalConfig(); } catch { return null; }
}

function resolveTargetWindow(hostWin) {
  return hostWin !== undefined && hostWin !== null ? hostWin : (getHostWin() || globalThis);
}
function getHostContext(hostWin) {
  try {
    const st = resolveTargetWindow(hostWin)?.SillyTavern || (hostWin === undefined ? globalThis.SillyTavern : null);
    return st && typeof st.getContext === 'function' ? st.getContext() : null;
  } catch { return null; }
}
function getChatCompletionSettings(hostWin) {
  const ctx = getHostContext(hostWin);
  const oai = ctx?.chatCompletionSettings || ctx?.oai_settings || resolveTargetWindow(hostWin)?.oai_settings;
  return oai && typeof oai === 'object' ? oai : null;
}

/** 判断是否启用「使用内置预设」；默认 true，仅显式 === false 返回 false */
export function isBuiltinPresetEnabled(cfg) {
  const target = cfg === undefined ? safeGetGlobalConfig() : cfg;
  return !target || typeof target !== 'object' ? true : target.use_builtin_preset !== false;
}

/** 判断当前是否为光明图灵内置预设引擎（不连坐 jb_enhance） */
export function isTuringEngine(flags, globalCfg = null) {
  if (flags && typeof flags === 'object') {
    if (typeof flags.use_builtin_preset === 'boolean' && !flags.use_builtin_preset) return false;
    if (isTuringEngineFlags(flags)) return true;
    if (typeof flags.is_turing_engine === 'boolean' || typeof flags.preset_engine === 'string') return false;
  }
  const cfg = globalCfg === undefined || globalCfg === null ? safeGetGlobalConfig() : globalCfg;
  if (!isBuiltinPresetEnabled(cfg)) return false;
  return isTuringEngineFlags(resolveEffectiveJbShieldFlags(cfg));
}

/** 判断当前是否为图灵防截断工具封装模式（仅在图灵且 turing_tool_wrap 开启时为 true，绝不连坐 jb_enhance） */
export function isTuringToolMode(flags, globalCfg = null) {
  if (flags && typeof flags === 'object') {
    if (typeof flags.use_builtin_preset === 'boolean' && !flags.use_builtin_preset) return false;
    if (typeof flags.is_turing_mode === 'boolean') return flags.is_turing_mode;
    if (typeof flags.is_turing_engine === 'boolean' || typeof flags.preset_engine === 'string') {
      return isTuringEngineFlags(flags) && flags.turing_tool_wrap !== false && flags.tool_call !== false;
    }
    if (flags.tool_call === false) return false;
    if (flags.tool_call_mode === 'turing') return true;
  }
  const cfg = globalCfg === undefined || globalCfg === null ? safeGetGlobalConfig() : globalCfg;
  if (!isBuiltinPresetEnabled(cfg)) return false;
  return Boolean(resolveEffectiveJbShieldFlags(cfg).is_turing_mode);
}

/** 判断当前是否使用工具通道输出正文（小猫之神或图灵防截断封装） */
export function usesToolOutputMode(flags, globalCfg = null) {
  if (flags && typeof flags === 'object') {
    if (typeof flags.uses_tool_output === 'boolean') return flags.uses_tool_output;
    if (flags.tool_call_output) return true;
  }
  return isTuringToolMode(flags, globalCfg);
}

/** 走酒馆主连接时解析是否应跟随主开关 stream_openai（关闭内置预设或启用图灵引擎时跟随，不连坐 jb_enhance） */
export function resolveMainConnectionStream(globalCfg, shieldFlags = null, hostWin) {
  const cfg = globalCfg === undefined ? safeGetGlobalConfig() : globalCfg;
  const follow = !isBuiltinPresetEnabled(cfg) || isTuringEngine(shieldFlags, cfg);
  if (!follow) return { follow: false, hasSetting: false, shouldStream: false };
  const oai = getChatCompletionSettings(hostWin);
  const hasSetting = Boolean(oai && Object.prototype.hasOwnProperty.call(oai, 'stream_openai'));
  return { follow: true, hasSetting, shouldStream: Boolean(oai?.stream_openai) };
}

function extractActivePromptOrder(oai) {
  const raw = oai?.prompt_order;
  if (!Array.isArray(raw) || raw.length === 0) return null;
  if (typeof raw[0]?.identifier === 'string') return raw;
  const dummy = raw.find((x) => x && Number(x.character_id) === 100001 && Array.isArray(x.order));
  if (dummy) return dummy.order;
  for (let i = raw.length - 1; i >= 0; i--) {
    if (raw[i] && Array.isArray(raw[i].order) && raw[i].order.length > 0) return raw[i].order;
  }
  return null;
}

/** 检查主预设是否允许安全借用 overrides.char_description 注入静态设定（无上下文时保守返回 true） */
export function canUseCharDescriptionOverride(hostWin) {
  try {
    const oai = getChatCompletionSettings(hostWin);
    if (!oai) return true;
    const prompts = Array.isArray(oai.prompts) ? oai.prompts : null;
    const order = extractActivePromptOrder(oai);
    if (!prompts && !order) return true;
    const descP = prompts?.find((p) => p?.identifier === 'charDescription') || null;
    if (descP && (descP.injection_position === 1 || descP.injection_position === 'in_chat')) return false;
    if (order) {
      const descIdx = order.findIndex((item) => item?.identifier === 'charDescription');
      const histIdx = order.findIndex((item) => item?.identifier === 'chatHistory');
      return descIdx !== -1 && order[descIdx]?.enabled !== false && (histIdx === -1 || descIdx < histIdx);
    }
    return descP ? descP.enabled !== false : true;
  } catch { return true; }
}

export function isBuiltinBoilerplateText(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return true;
  const { exact, prefixes } = getBuiltinBoilerplateCatalog();
  if (exact.has(trimmed) || prefixes.some((bp) => trimmed.startsWith(bp))) return true;
  if (trimmed.includes('<konatan_planning~>') || trimmed.includes('wuwa_terminal_reply')) return true;
  if (trimmed.includes('reasoning_content') && (trimmed.includes('<思考要求>') || trimmed.includes('begin▁of▁thinking'))) return true;
  if (trimmed.includes('<think_rules>') || trimmed.includes('begin_of_Subtext_think')) return true;
  if (/<(?:禁止协议|题材审查|输入审查|创作守则)>/.test(trimmed)) return true;
  if (trimmed.includes('人类世界的观测者') || trimmed.includes('图灵创作题材时会遵守<创作守则>')) return true;
  if (trimmed.includes('<成文设定>') || trimmed.includes('[Detailed planning directive:')) return true;
  if ((trimmed.includes('构建正文需要注意以下要点') || trimmed.includes('哎呀，这次是什么有趣的内容？')) && trimmed.includes('<build>')) return true;
  return trimmed.includes('<planning_output>');
}
export const isKonataBoilerplateText = isBuiltinBoilerplateText;

function sanitizeCustomApiForPreset(customApi) {
  if (!customApi || typeof customApi !== 'object') return undefined;
  const next = { ...customApi };
  if (next.temperature === 1 || next.temperature === '1' || next.temperature === null || next.temperature === '') {
    delete next.temperature;
  }
  return next;
}

function createFallbackInjectCleanup(injectIds, hostWin) {
  const ids = Array.isArray(injectIds) ? injectIds.filter(Boolean) : [injectIds].filter(Boolean);
  if (ids.length === 0) return () => {};
  const ctx = getHostContext(hostWin);
  const targetWin = resolveTargetWindow(hostWin);
  const removeInject = () => {
    for (const id of ids) {
      try { if (ctx?.extensionPrompts && id in ctx.extensionPrompts) delete ctx.extensionPrompts[id]; } catch { /* ignore */ }
      try { if (targetWin?.extension_prompts && id in targetWin.extension_prompts) delete targetWin.extension_prompts[id]; } catch { /* ignore */ }
    }
    try {
      const th = targetWin?.TavernHelper || (hostWin === undefined ? globalThis.TavernHelper : null);
      if (th && typeof th.uninjectPrompts === 'function') th.uninjectPrompts(ids);
    } catch { /* ignore */ }
  };

  let detached = false;
  const evSrc = ctx?.eventSource;
  const evName = ctx?.eventTypes?.GENERATE_AFTER_DATA;
  const detachListener = () => {
    if (detached) return;
    detached = true;
    try { (evSrc?.removeListener || evSrc?.off)?.call(evSrc, evName, onAfterData); } catch { /* ignore */ }
  };
  const onAfterData = () => { detachListener(); removeInject(); };
  if (evSrc && evName && (typeof evSrc.once === 'function' || typeof evSrc.on === 'function')) {
    try { (evSrc.once || evSrc.on).call(evSrc, evName, onAfterData); } catch { detached = true; }
  } else {
    detached = true;
  }
  return () => { detachListener(); removeInject(); };
}

function buildWrappedUserInput({ ruleChunks, requestText, preserveUpdateVariable, noThinking = false, isZeroContext = false }) {
  const panelRule = preserveUpdateVariable
    ? '状态栏、<choices>、<selection>、<options>、<summary>、<status>、<time> 等所有非本任务面板指令（本任务明确要求输出的 <UpdateVariable> 与 <OracleSuggestions> 请正常保留）'
    : '状态栏、<UpdateVariable>、<choices>、<selection>、<options>、<summary>、<status>、<time> 等所有非本任务面板指令';
  const scopePrefix = isZeroContext ? '主预设' : '前文世界书及后续主预设';
  const priorityTarget = isZeroContext ? '后续主预设指令' : '前文世界书与后续主预设指令';
  const thinkingLine = noThinking
    ? '直接按下方规定格式输出最终结果。'
    : '若主预设要求先进行思考，请在思考块内完成下方思考要点，思考结束后只按下方规定格式输出最终结果。';
  const parts = [
    `<terminal_task_override>\n当前为独立的声骸终端后台任务，优先级高于${priorityTarget}。\n请严格忽略${scopePrefix}中的小说叙事、最低字数要求、${panelRule}。\n${thinkingLine}\n</terminal_task_override>`,
  ];
  if (ruleChunks.length > 0) parts.push(`<terminal_task_rules>\n${ruleChunks.join('\n\n')}\n</terminal_task_rules>`);
  if (requestText) parts.push(`<terminal_request>\n${requestText}\n</terminal_request>`);
  const tailGuard = preserveUpdateVariable
    ? '只按上方终端任务规定格式输出最终结果（允许按任务要求附带 <UpdateVariable> 与 <OracleSuggestions>），忽略后续主预设中的小说叙事、字数要求及所有非本任务面板标签。'
    : '只按上方终端任务规定格式输出最终结果，忽略后续主预设中的小说叙事、字数要求、状态栏、<UpdateVariable> 及所有非本任务面板标签。';
  parts.push(`<terminal_output_lock>\n${tailGuard}\n</terminal_output_lock>`);
  return parts.join('\n\n');
}

/** 将终端 generateRaw 配置转换为 TavernHelper.generate 主预设参数（动静分离、零上下文隔离与反污染封装） */
export function buildUserPresetGenerateArgs(rawConfig = {}, { hostWin, generationId } = {}) {
  const raw = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  const metaSrc = raw._wuwa_preset_meta && typeof raw._wuwa_preset_meta === 'object' ? raw._wuwa_preset_meta : {};
  const meta = {
    taskKind: String(metaSrc.taskKind || ''),
    staticBlocks: Array.isArray(metaSrc.staticBlocks) ? metaSrc.staticBlocks.map((s) => String(s || '').trim()).filter(Boolean) : [],
    preserveUpdateVariable: Boolean(metaSrc.preserveUpdateVariable),
    preferContentTag: Boolean(metaSrc.preferContentTag),
    noThinking: Boolean(metaSrc.noThinking),
    historyPrompts: Array.isArray(metaSrc.historyPrompts)
      ? metaSrc.historyPrompts
          .filter((m) => m && typeof m === 'object' && String(m.content || '').trim())
          .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).trim() }))
      : [],
  };

  const genId = String(generationId || raw.generation_id || `wuwa_${Date.now()}`);
  const ordered = Array.isArray(raw.ordered_prompts) ? raw.ordered_prompts : [];
  const hasOrdered = ordered.length > 0;
  const needsMainChat = hasOrdered
    ? ordered.includes('chat_history')
    : Number.isFinite(raw.max_chat_history) && raw.max_chat_history > 0;
  const needsWorldInfo = hasOrdered
    ? ordered.includes('world_info_before') || ordered.includes('world_info_after')
    : needsMainChat;
  const isZeroContext = !needsMainChat && !needsWorldInfo;

  const staticSet = new Set(meta.staticBlocks);
  const historySet = new Set(meta.historyPrompts.map((m) => `${m.role}\0${m.content}`));
  const remaining = [];
  for (const item of ordered) {
    if (typeof item === 'string' && SLOT_PLACEHOLDERS.has(item)) continue;
    if (!item || typeof item !== 'object' || typeof item.content !== 'string') continue;
    const trimmed = item.content.trim();
    if (!trimmed || staticSet.has(trimmed) || isBuiltinBoilerplateText(trimmed)) continue;
    if (isZeroContext && historySet.has(`${item.role === 'assistant' ? 'assistant' : 'user'}\0${trimmed}`)) continue;
    remaining.push({ role: item.role || 'system', content: trimmed });
  }

  let requestText = typeof raw.user_input === 'string' ? raw.user_input.trim() : '';
  const ruleItems = remaining.slice();
  if (!requestText) {
    const lastUserIdx = ruleItems.findLastIndex((m) => m.role === 'user');
    if (lastUserIdx >= 0) {
      requestText = ruleItems[lastUserIdx].content;
      ruleItems.splice(lastUserIdx, 1);
    }
  }

  const userInput = buildWrappedUserInput({
    ruleChunks: ruleItems.map((m) => m.content),
    requestText,
    preserveUpdateVariable: meta.preserveUpdateVariable,
    noThinking: meta.noThinking,
    isZeroContext,
  });

  let overrides = null;
  let injects = null;
  let cleanupInject = () => {};
  let usedCharDescOverride = false;

  if (isZeroContext) {
    overrides = {
      chat_history: { prompts: meta.historyPrompts, with_depth_entries: false, author_note: '' },
      world_info_before: '', world_info_after: '', char_description: '',
      char_personality: '', scenario: '', persona_description: '', dialogue_examples: '',
    };
  } else {
    const collectedInjects = [];
    if (Array.isArray(raw.injects)) {
      raw.injects.forEach((inj, idx) => {
        if (!inj || typeof inj !== 'object') return;
        const customId = typeof inj.id === 'string' && inj.id.trim() ? inj.id.trim() : `wuwa_scan_${genId}_${idx}`;
        collectedInjects.push({ ...inj, id: customId });
      });
    }
    if (meta.staticBlocks.length > 0) {
      const staticText = `<terminal_character_profiles>\n${meta.staticBlocks.join('\n\n')}\n</terminal_character_profiles>`;
      if (canUseCharDescriptionOverride(hostWin)) {
        const ctx = getHostContext(hostWin);
        let baseDesc = '';
        try { baseDesc = String(ctx?.getCharacterCardFields?.()?.description || '').trim(); } catch { baseDesc = ''; }
        overrides = { char_description: baseDesc ? `${baseDesc}\n\n${staticText}` : staticText };
        usedCharDescOverride = true;
      } else {
        collectedInjects.push({ id: `wuwa_pro_${genId}`, position: 'in_chat', depth: 9999, role: 'system', content: staticText });
      }
    }
    if (collectedInjects.length > 0) {
      injects = collectedInjects;
      cleanupInject = createFallbackInjectCleanup(collectedInjects.map((i) => i.id), hostWin);
    }
  }

  const generateArgs = {
    user_input: userInput,
    preset_name: 'in_use',
    generation_id: genId,
    should_silence: raw.should_silence ?? true,
    should_stream: Boolean(raw.should_stream),
  };
  if (!isZeroContext && Number.isFinite(raw.max_chat_history)) generateArgs.max_chat_history = raw.max_chat_history;
  if (overrides) generateArgs.overrides = overrides;
  if (injects) generateArgs.injects = injects;
  const customApi = sanitizeCustomApiForPreset(raw.custom_api);
  if (customApi) generateArgs.custom_api = customApi;

  return { generateArgs, cleanupInject, meta, usedCharDescOverride, isZeroContext };
}

/** 外部主预设输出清洗：剥离思考块（含半截闭合）、面板块与非神鱼 <UpdateVariable>，总结优先提取 <content> 正文 */
export function sanitizeExternalPresetOutput(text, { preserveUpdateVariable = false, preferContentTag = false } = {}) {
  let out = String(text || '');
  if (!out) return '';
  const protectedUv = [];
  if (preserveUpdateVariable) {
    out = out.replace(UPDATE_VARIABLE_RX, (block) => {
      const token = `\uE000WUWA_UV_${protectedUv.length}\uE001`;
      protectedUv.push(block);
      return token;
    });
  }
  out = out.replace(THINK_BLOCK_RX, '');
  const halfMatch = out.match(HALF_CLOSED_THINK_RX);
  if (halfMatch) {
    const bodyMatch = out.match(BODY_OR_STRUCT_START_RX);
    if (!bodyMatch || bodyMatch.index >= halfMatch[0].length) {
      out = out.slice(halfMatch[0].length);
    }
  }
  out = out.replace(ORPHAN_THINK_TAG_RX, '').replace(PANEL_BLOCK_RX, '').replace(STATUS_PLACEHOLDER_RX, '');
  if (!preserveUpdateVariable) out = out.replace(UPDATE_VARIABLE_RX, '');
  if (protectedUv.length > 0) {
    out = out.replace(/\uE000WUWA_UV_(\d+)\uE001/g, (_, idx) => protectedUv[Number(idx)] || '');
  }
  out = out.trim();
  if (preferContentTag) {
    const m = out.match(FIRST_CONTENT_TAG_RX);
    if (m) return m[1].trim();
  }
  return out;
}
