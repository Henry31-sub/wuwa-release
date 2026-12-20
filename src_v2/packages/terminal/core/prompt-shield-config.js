/**
 * @file prompt-shield-config.js
 * @description 终端内置预设引擎（Izumi / 图灵）、防路由混淆子开关默认配置、一次性 Schema 迁移与正交有效开关快照计算
 */

export const PRESET_SCHEMA_VER = 2;
export const PRESET_ENGINES = Object.freeze({ IZUMI: 'izumi', TURING: 'turing' });
export const TURING_CHANNELS = Object.freeze({ AUTO: 'auto', NORMAL: 'normal', VERTEX: 'vertex' });
export const TURING_VERTEX_MODEL_RX = /(?:vertex|(?:^|[^a-z0-9])vt(?=$|[^a-z0-9]))/i;
export const DEFAULT_BUILTIN_PRESET_ENGINE = PRESET_ENGINES.IZUMI;
export const DEFAULT_TURING_TOOL_WRAP = true;
export const TOOL_CALL_MODES = Object.freeze({ OFF: 'off', LANGCHAO: 'langchao', MEOWSSIAH: 'meowssiah', TURING: 'turing' });

/** 暂未取得小猫之神授权前关闭该渠道（保留全部底层逻辑；拿到授权后改为 true 即可一键恢复） */
export const DEFAULT_MEOWSSIAH_ENABLED = false;
let meowssiahToolModeEnabled = DEFAULT_MEOWSSIAH_ENABLED;

export const isMeowssiahToolModeEnabled = () => meowssiahToolModeEnabled;
export const setMeowssiahToolModeEnabled = (enabled) => {
  meowssiahToolModeEnabled = Boolean(enabled);
};

const VALID_IZUMI_MODES = new Set([TOOL_CALL_MODES.LANGCHAO, TOOL_CALL_MODES.MEOWSSIAH]);

function coerceEnabledToolCallMode(mode) {
  return !meowssiahToolModeEnabled && mode === TOOL_CALL_MODES.MEOWSSIAH ? TOOL_CALL_MODES.LANGCHAO : mode;
}

export const DEFAULT_JB_ENHANCE_OPTIONS = Object.freeze({
  tool_call: true,
  tool_call_mode: TOOL_CALL_MODES.LANGCHAO,
  random_perturb: true,
  keyword_replace: true,
});

export const JB_ENHANCE_OPTION_KEYS = Object.freeze(Object.keys(DEFAULT_JB_ENHANCE_OPTIONS));

/** 归一化内置预设引擎标识（'izumi' | 'turing'） */
export function normalizePresetEngine(raw) {
  return typeof raw === 'string' && raw.trim().toLowerCase() === PRESET_ENGINES.TURING
    ? PRESET_ENGINES.TURING
    : PRESET_ENGINES.IZUMI;
}

const VALID_TURING_CHANNELS = new Set(Object.values(TURING_CHANNELS));
const VERTEX_API_HOST_RX = /(?:^|[.-])aiplatform\.googleapis\.com$/i;

/** 归一化图灵渠道设置（'auto' | 'normal' | 'vertex'） */
export function normalizeTuringChannel(raw) {
  const key = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return VALID_TURING_CHANNELS.has(key) ? key : TURING_CHANNELS.AUTO;
}

/** 按当前上下文推导图灵子渠道（仅判 normal / vertex，绝不干预主引擎选择） */
export function detectTuringChannelFromContext(ctx = {}) {
  const { modelName = '', source = '', apiUrl = '' } = ctx && typeof ctx === 'object' ? ctx : {};
  if (TURING_VERTEX_MODEL_RX.test(String(modelName || ''))) return TURING_CHANNELS.VERTEX;
  if (String(source || '').trim().toLowerCase() === 'vertexai') return TURING_CHANNELS.VERTEX;
  const rawUrl = String(apiUrl || '').trim();
  if (rawUrl) {
    try { if (VERTEX_API_HOST_RX.test(new URL(rawUrl).hostname)) return TURING_CHANNELS.VERTEX; } catch { /* ignore */ }
  }
  return TURING_CHANNELS.NORMAL;
}

/** 推导当前实际生效的图灵子渠道（'normal' | 'vertex'） */
export function resolveEffectiveTuringChannel(cfg, ctx = {}) {
  const setting = normalizeTuringChannel(cfg?.turing_channel);
  return setting === TURING_CHANNELS.AUTO ? detectTuringChannelFromContext(ctx) : setting;
}

function makeAdaptProfile(family, thinkingMode, isTuring = false) {
  return {
    family,
    engine: isTuring ? PRESET_ENGINES.TURING : PRESET_ENGINES.IZUMI,
    turingToolWrap: isTuring,
    toolCall: true,
    toolCallMode: isTuring ? TOOL_CALL_MODES.TURING : TOOL_CALL_MODES.LANGCHAO,
    thinkingMode,
  };
}

/** 按当前模型名统一推导「内置预设引擎 + 工具封装 + 思维链模式」自动适配策略（唯一真源） */
export function detectModelAdaptProfile(modelName) {
  const m = String(modelName || '').trim().toLowerCase();
  if (m.includes('gemini')) {
    if (/gemini[-_/\s]*4(?:\.\d+)?(?=$|[^0-9.])/i.test(m)) return makeAdaptProfile('gemini4', 'gflash', true);
    if (/(?:2\.5|3\.0|3\.1)(?!\d)/.test(m) || /(?:^|[^0-9.])3(?:[^0-9.]|$)/.test(m)) {
      return makeAdaptProfile('gemini_prefill', 'gemini');
    }
    return makeAdaptProfile('gemini_noprefill', 'gflash');
  }
  if (m.includes('glm')) return makeAdaptProfile('glm', 'glm');
  if (m.includes('deepseek')) return makeAdaptProfile('deepseek', 'deepseek');
  return makeAdaptProfile(m ? 'other' : 'unknown', 'gflash');
}

/** 推导「自动适配当前模型」开关：所有未显式关闭过该开关的新旧存档一律默认开启 */
export function resolveAutoAdaptModel(globalConfig) {
  const cfg = globalConfig && typeof globalConfig === 'object' ? globalConfig : {};
  return cfg.auto_adapt_model !== false;
}

/** 归一化 Izumi 工具调用模式（仅返回 'langchao' | 'meowssiah'；不再存 'turing'） */
export function normalizeToolCallMode(rawMode, legacyOutputFlag) {
  if (typeof rawMode === 'string') {
    const key = rawMode.trim().toLowerCase();
    if (VALID_IZUMI_MODES.has(key)) return coerceEnabledToolCallMode(key);
  }
  const fallback = legacyOutputFlag === true ? TOOL_CALL_MODES.MEOWSSIAH : TOOL_CALL_MODES.LANGCHAO;
  return coerceEnabledToolCallMode(fallback);
}

function resolveLegacyBoolPair(primary, fallbackA, fallbackB, defaultVal = true) {
  if (typeof primary === 'boolean') return primary;
  const hasA = typeof fallbackA === 'boolean';
  const hasB = typeof fallbackB === 'boolean';
  if (hasA && hasB) return fallbackA || fallbackB;
  if (hasA) return fallbackA;
  if (hasB) return fallbackB;
  return defaultVal;
}

/** 归一化防路由混淆与 Izumi 工具子开关（不再持久化 tool_call_mode: 'turing'） */
export function normalizeJbEnhanceOptions(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let toolCall;
  let toolCallMode;
  const rawModeKey = typeof src.tool_call_mode === 'string' ? src.tool_call_mode.trim().toLowerCase() : '';
  if (rawModeKey === TOOL_CALL_MODES.OFF) {
    toolCall = false;
    toolCallMode = TOOL_CALL_MODES.LANGCHAO;
  } else if (VALID_IZUMI_MODES.has(rawModeKey)) {
    toolCall = typeof src.tool_call === 'boolean' ? src.tool_call : true;
    toolCallMode = coerceEnabledToolCallMode(rawModeKey);
  } else if (rawModeKey === TOOL_CALL_MODES.TURING) {
    toolCall = typeof src.tool_call === 'boolean' ? src.tool_call : true;
    toolCallMode = TOOL_CALL_MODES.LANGCHAO;
  } else if (typeof src.tool_call_output === 'boolean') {
    toolCall = typeof src.tool_call === 'boolean' ? src.tool_call : true;
    toolCallMode = normalizeToolCallMode(undefined, src.tool_call_output);
  } else if (src.tool_call === false) {
    toolCall = false;
    toolCallMode = TOOL_CALL_MODES.LANGCHAO;
  } else if (src.tool_call === true) {
    toolCall = true;
    toolCallMode = coerceEnabledToolCallMode(TOOL_CALL_MODES.MEOWSSIAH);
  } else {
    toolCall = true;
    toolCallMode = TOOL_CALL_MODES.LANGCHAO;
  }

  return {
    tool_call: toolCall,
    tool_call_mode: toolCallMode,
    random_perturb: resolveLegacyBoolPair(src.random_perturb, src.random_comment, src.whitespace_jitter),
    keyword_replace: resolveLegacyBoolPair(undefined, src.keyword_replace, src.keyword_split),
  };
}

/**
 * 无副作用纯视图：按 preset_schema_ver: 2 规则执行一次性老存档静默迁移，绝不原地修改入参
 * - 必须在调用 normalizeJbEnhanceOptions 之前读取原始 tool_call_mode === 'turing'
 * - 迁移收口统一将残余 tool_call_mode === 'turing' 重置为 'langchao'
 */
export function migratePresetSchemaView(rawCfg) {
  const src = rawCfg && typeof rawCfg === 'object' ? rawCfg : {};
  const rawOpts = src.jb_enhance_options && typeof src.jb_enhance_options === 'object' ? src.jb_enhance_options : {};
  if (Number(src.preset_schema_ver) >= PRESET_SCHEMA_VER) {
    return {
      ...src,
      builtin_preset_engine: normalizePresetEngine(src.builtin_preset_engine),
      turing_tool_wrap: typeof src.turing_tool_wrap === 'boolean' ? src.turing_tool_wrap : DEFAULT_TURING_TOOL_WRAP,
      turing_channel: normalizeTuringChannel(src.turing_channel),
      turing_jb_enhance: Boolean(src.turing_jb_enhance),
      preset_schema_ver: PRESET_SCHEMA_VER,
      jb_enhance_options: normalizeJbEnhanceOptions(rawOpts),
    };
  }

  const rawModeKey = typeof rawOpts.tool_call_mode === 'string' ? rawOpts.tool_call_mode.trim().toLowerCase() : '';
  const wasLegacyTuring = rawModeKey === TOOL_CALL_MODES.TURING;
  const legacyToolOff = rawOpts.tool_call === false || rawModeKey === TOOL_CALL_MODES.OFF;
  const jbOff = src.jb_enhance === false;
  const manualAdapt = src.auto_adapt_model === false;
  const hasExplicitEngine = typeof src.builtin_preset_engine === 'string' && src.builtin_preset_engine.trim().length > 0;
  const hasExplicitWrap = typeof src.turing_tool_wrap === 'boolean';

  const nextOpts = normalizeJbEnhanceOptions(rawOpts);
  let engine = hasExplicitEngine ? normalizePresetEngine(src.builtin_preset_engine) : DEFAULT_BUILTIN_PRESET_ENGINE;
  let turingWrap = hasExplicitWrap ? src.turing_tool_wrap : DEFAULT_TURING_TOOL_WRAP;

  if (!jbOff && !legacyToolOff && wasLegacyTuring) {
    engine = PRESET_ENGINES.TURING;
    turingWrap = hasExplicitWrap ? src.turing_tool_wrap : true;
    nextOpts.tool_call = true;
    nextOpts.tool_call_mode = TOOL_CALL_MODES.LANGCHAO;
  } else if (jbOff && manualAdapt && !hasExplicitEngine && !hasExplicitWrap) {
    nextOpts.tool_call = false;
    turingWrap = false;
  }

  if (nextOpts.tool_call_mode === TOOL_CALL_MODES.TURING) {
    nextOpts.tool_call_mode = TOOL_CALL_MODES.LANGCHAO;
  }

  return {
    ...src,
    builtin_preset_engine: engine,
    turing_tool_wrap: turingWrap,
    turing_channel: normalizeTuringChannel(src.turing_channel),
    turing_jb_enhance: Boolean(src.turing_jb_enhance),
    preset_schema_ver: PRESET_SCHEMA_VER,
    jb_enhance_options: nextOpts,
  };
}

/** 原地应用 preset_schema_ver: 2 迁移结果（供 normalizeFxGlobalConfig 单行调用） */
export function migratePresetSchemaInPlace(cfg) {
  if (!cfg || typeof cfg !== 'object') return migratePresetSchemaView(cfg);
  const view = migratePresetSchemaView(cfg);
  cfg.builtin_preset_engine = view.builtin_preset_engine;
  cfg.turing_tool_wrap = view.turing_tool_wrap;
  cfg.turing_channel = view.turing_channel; cfg.turing_jb_enhance = view.turing_jb_enhance;
  cfg.preset_schema_ver = view.preset_schema_ver;
  cfg.jb_enhance_options = view.jb_enhance_options;
  return cfg;
}

/** 统一判定有效标志快照是否处于光明图灵引擎 */
export function isTuringEngineFlags(flags) {
  if (!flags || typeof flags !== 'object') return false;
  if (typeof flags.is_turing_engine === 'boolean') return flags.is_turing_engine;
  return flags.preset_engine === PRESET_ENGINES.TURING || flags.is_turing_mode === true;
}

/** 构造全部关闭的有效开关快照（用于关闭「使用内置预设」时统一归零） */
export function createAllDisabledJbFlags() {
  return {
    use_builtin_preset: false, preset_engine: PRESET_ENGINES.IZUMI, is_turing_engine: false, turing_tool_wrap: false,
    turing_channel_setting: TURING_CHANNELS.AUTO, turing_channel: TURING_CHANNELS.NORMAL,
    is_turing_vertex: false, turing_jb_enhance: false,
    masterEnabled: false, obfuscation_enabled: false, jb_enhance: false,
    tool_call_mode: TOOL_CALL_MODES.OFF, tool_call: false, tool_call_output: false,
    is_turing_mode: false, uses_tool_output: false,
    random_perturb: false, keyword_replace: false, needs_bridge: false, anyEnabled: false,
  };
}

function applyEngineToolOverrides(state, overrideFlags) {
  if (typeof overrideFlags.preset_engine === 'string') {
    state.presetEngine = normalizePresetEngine(overrideFlags.preset_engine);
  }
  if (typeof overrideFlags.turing_tool_wrap === 'boolean') {
    state.turingToolWrap = overrideFlags.turing_tool_wrap;
  }
  if (typeof overrideFlags.tool_call_mode === 'string') {
    const ovMode = overrideFlags.tool_call_mode.trim().toLowerCase();
    if (ovMode === TOOL_CALL_MODES.TURING) {
      state.presetEngine = PRESET_ENGINES.TURING;
      state.turingToolWrap = typeof overrideFlags.turing_tool_wrap === 'boolean'
        ? overrideFlags.turing_tool_wrap
        : (typeof overrideFlags.tool_call === 'boolean' ? overrideFlags.tool_call : true);
    } else if (ovMode === TOOL_CALL_MODES.OFF) {
      if (state.presetEngine === PRESET_ENGINES.TURING) state.turingToolWrap = false;
      state.izumiToolOn = false;
      state.izumiToolMode = TOOL_CALL_MODES.LANGCHAO;
    } else if (VALID_IZUMI_MODES.has(ovMode)) {
      if (typeof overrideFlags.preset_engine !== 'string') state.presetEngine = PRESET_ENGINES.IZUMI;
      state.izumiToolOn = typeof overrideFlags.tool_call === 'boolean' ? overrideFlags.tool_call : true;
      state.izumiToolMode = coerceEnabledToolCallMode(ovMode);
    }
  } else if (typeof overrideFlags.tool_call_output === 'boolean') {
    if (typeof overrideFlags.preset_engine !== 'string') state.presetEngine = PRESET_ENGINES.IZUMI;
    state.izumiToolMode = coerceEnabledToolCallMode(
      overrideFlags.tool_call_output ? TOOL_CALL_MODES.MEOWSSIAH : TOOL_CALL_MODES.LANGCHAO
    );
    if (typeof overrideFlags.tool_call === 'boolean') state.izumiToolOn = overrideFlags.tool_call;
  } else if (typeof overrideFlags.tool_call === 'boolean') {
    if (state.presetEngine === PRESET_ENGINES.TURING && typeof overrideFlags.turing_tool_wrap !== 'boolean') {
      state.turingToolWrap = overrideFlags.tool_call;
    } else {
      state.izumiToolOn = overrideFlags.tool_call;
    }
  }
}

/**
 * 基于全局配置与调用侧覆写计算本轮请求的正交有效开关快照
 * - 关闭 use_builtin_preset 时全量归 false
 * - jb_enhance 仅控制防路由混淆（random_perturb / keyword_replace），绝不连坐预设引擎或工具封装
 * @param {Record<string, any>|null|undefined} globalConfig
 * @param {string | { enabled?: boolean, useBuiltinPreset?: boolean, modelName?: string, flags?: Record<string, any> }} [options]
 */
export function resolveEffectiveJbShieldFlags(globalConfig, options = {}) {
  const opts = typeof options === 'string'
    ? { modelName: options }
    : (options && typeof options === 'object' ? options : {});
  const cfg = migratePresetSchemaView(globalConfig);

  const useBuiltinPreset = typeof opts.useBuiltinPreset === 'boolean'
    ? opts.useBuiltinPreset
    : cfg.use_builtin_preset !== false;
  if (!useBuiltinPreset) return createAllDisabledJbFlags();

  const obfuscationEnabled = typeof opts.enabled === 'boolean' ? opts.enabled : cfg.jb_enhance !== false;
  const normalized = cfg.jb_enhance_options;
  const overrideFlags = opts.flags && typeof opts.flags === 'object' ? opts.flags : null;
  const hasEngineOrToolOverride = Boolean(overrideFlags && (
    typeof overrideFlags.preset_engine === 'string' || typeof overrideFlags.turing_tool_wrap === 'boolean'
    || typeof overrideFlags.tool_call === 'boolean' || typeof overrideFlags.tool_call_mode === 'string'
    || typeof overrideFlags.tool_call_output === 'boolean'
  ));

  const state = {
    presetEngine: cfg.builtin_preset_engine,
    turingToolWrap: cfg.turing_tool_wrap !== false,
    izumiToolOn: normalized.tool_call,
    izumiToolMode: normalized.tool_call_mode,
  };

  if (!hasEngineOrToolOverride && resolveAutoAdaptModel(cfg)) {
    const profile = detectModelAdaptProfile(opts.modelName);
    state.presetEngine = profile.engine;
    if (state.presetEngine === PRESET_ENGINES.TURING) {
      state.turingToolWrap = profile.turingToolWrap !== false;
      state.izumiToolOn = false;
      state.izumiToolMode = TOOL_CALL_MODES.LANGCHAO;
    } else {
      state.turingToolWrap = false;
      const autoMode = coerceEnabledToolCallMode(profile.toolCallMode);
      state.izumiToolOn = autoMode !== TOOL_CALL_MODES.OFF;
      state.izumiToolMode = state.izumiToolOn ? autoMode : TOOL_CALL_MODES.LANGCHAO;
    }
  } else if (overrideFlags) {
    applyEngineToolOverrides(state, overrideFlags);
  }

  const isTuringEngine = state.presetEngine === PRESET_ENGINES.TURING;
  const effectiveTuringWrap = isTuringEngine ? Boolean(state.turingToolWrap) : false;
  const turingChannelSetting = normalizeTuringChannel(
    typeof overrideFlags?.turing_channel === 'string' ? overrideFlags.turing_channel : cfg.turing_channel
  );
  const turingChannel = resolveEffectiveTuringChannel({ turing_channel: turingChannelSetting }, opts);
  const isTuringVertex = Boolean(isTuringEngine && turingChannel === TURING_CHANNELS.VERTEX);
  const turingJbEnhance = Boolean(isTuringEngine && (
    typeof overrideFlags?.turing_jb_enhance === 'boolean' ? overrideFlags.turing_jb_enhance : cfg.turing_jb_enhance === true
  ));
  const effectiveIzumiMode = coerceEnabledToolCallMode(state.izumiToolMode);
  const effectiveToolCall = isTuringEngine ? effectiveTuringWrap : Boolean(state.izumiToolOn);
  const effectiveToolCallMode = isTuringEngine
    ? (effectiveTuringWrap ? TOOL_CALL_MODES.TURING : TOOL_CALL_MODES.OFF)
    : (effectiveToolCall ? effectiveIzumiMode : TOOL_CALL_MODES.OFF);
  const toolCallOutput = !isTuringEngine && effectiveToolCallMode === TOOL_CALL_MODES.MEOWSSIAH;
  const isTuringMode = isTuringEngine && effectiveTuringWrap;
  const randomPerturb = obfuscationEnabled && (
    typeof overrideFlags?.random_perturb === 'boolean' ? overrideFlags.random_perturb : normalized.random_perturb
  );
  const keywordReplace = obfuscationEnabled && (
    typeof overrideFlags?.keyword_replace === 'boolean' ? overrideFlags.keyword_replace : normalized.keyword_replace
  );

  return {
    use_builtin_preset: true,
    preset_engine: state.presetEngine,
    is_turing_engine: isTuringEngine,
    turing_tool_wrap: effectiveTuringWrap,
    turing_channel_setting: turingChannelSetting,
    turing_channel: turingChannel,
    is_turing_vertex: isTuringVertex,
    turing_jb_enhance: turingJbEnhance,
    masterEnabled: obfuscationEnabled,
    obfuscation_enabled: obfuscationEnabled,
    jb_enhance: obfuscationEnabled,
    tool_call_mode: effectiveToolCallMode,
    tool_call: effectiveToolCall,
    tool_call_output: toolCallOutput,
    is_turing_mode: isTuringMode,
    uses_tool_output: toolCallOutput || isTuringMode,
    random_perturb: randomPerturb,
    keyword_replace: keywordReplace,
    needs_bridge: Boolean(effectiveToolCall || isTuringEngine || randomPerturb),
    anyEnabled: Boolean(randomPerturb || keywordReplace || effectiveToolCall || isTuringEngine),
  };
}
