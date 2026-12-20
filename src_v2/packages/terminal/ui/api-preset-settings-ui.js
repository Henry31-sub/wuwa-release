/**
 * @file api-preset-settings-ui.js
 * @description API 设置页「生成预设」卡片绑定：内置预设（Izumi / 图灵）切换与双向记忆、常驻状态摘要、按需恢复推荐与正交防路由混淆
 */

import { escHtml } from '../../../shared/utils/dom.js';
import { FX_THINK_MODE_NAMES } from '../data/ai-prompts-data.js';
import { WAVE_SPLIT_RULES, ZHUYIN_MAP, SENSITIVE_WORDS_EN, SENSITIVE_WORDS_ZH } from '../data/prompt-shield-dict.js';
import { hasEffectiveTuringJbSlots } from '../data/turing-prompts-data.js';
import {
  DEFAULT_BUILTIN_PRESET_ENGINE, DEFAULT_TURING_TOOL_WRAP, PRESET_ENGINES, PRESET_SCHEMA_VER,
  TOOL_CALL_MODES, TURING_CHANNELS,
  detectModelAdaptProfile, isMeowssiahToolModeEnabled, migratePresetSchemaView, normalizeJbEnhanceOptions,
  normalizePresetEngine, normalizeToolCallMode, normalizeTuringChannel, resolveAutoAdaptModel,
  resolveEffectiveJbShieldFlags,
} from '../core/prompt-shield-config.js';
import { DISABLE_BUILTIN_PRESET_CONFIRM, isBuiltinPresetEnabled } from '../core/preset-dispatch.js';
import { detectExternalTuringConflict } from '../core/tool-call-turing.js';
import { getHostDoc, getHostWin } from '../core/host-env.js';
import { getFxGlobalConfig, saveFxGlobalConfig } from '../core/storage-config.js';
import { fxAutoDetectModelSource, fxDetectThinkingMode } from '../core/preset-prompts.js';
import { createSettingsBinder } from './kit/settings-form.js';
import { setConditionalVisible } from './kit/conditional-fold.js';
import { confirmDialog } from './kit/dialog.js';

export const VALID_THINK_MODES = new Set(['gemini', 'gflash', 'glm', 'deepseek']);
export const EXTERNAL_TURING_CONFLICT_NOTE = '提示：检测到酒馆正在运行外部图灵脚本，建议仅保留一处';
export const EXTERNAL_TURING_CONFLICT_SUFFIX = EXTERNAL_TURING_CONFLICT_NOTE;
export { normalizeToolCallMode, DISABLE_BUILTIN_PRESET_CONFIRM };

export const TOOL_CALL_MODE_HINTS = Object.freeze({
  off: '以纯文本直接发送，适合不支持工具调用的渠道',
  langchao: '通过工具格式携带上下文，兼容大多数渠道',
  meowssiah: '工具通道分离思考与正文，适合易截断渠道',
});

export const TURING_CHANNEL_HINTS = Object.freeze({
  auto: '模型名含 vertex / vt 时自动用 V 渠道（黑暗图灵），其余用普通渠道（光明图灵）',
  normal: '手动固定为普通渠道（光明图灵）',
  vertex: '手动固定为 V 渠道（黑暗图灵）',
});

export const TURING_JB_SUBTITLES = Object.freeze({
  normal: '附加图灵破限条目以减少拒答，默认关闭；与下方防路由混淆互不影响',
  vertex: 'V 渠道已默认启用基础守则，开启仅附加 V 渠道额外条目；与防路由混淆互不影响',
});

export const normalizeSelectableToolMode = (rawMode) => (
  typeof rawMode === 'string' && rawMode.trim().toLowerCase() === TOOL_CALL_MODES.OFF ? TOOL_CALL_MODES.OFF : normalizeToolCallMode(rawMode)
);

export const RESET_RECOMMENDED_PRESET_CONFIRM = Object.freeze({
  title: '恢复推荐设置？',
  message: '将恢复内置预设与防路由混淆为默认推荐配置，不会改动 API 地址、密钥、模型与连接方案。',
  cancelText: '取消', confirmText: '恢复推荐',
});

export const detectExternalTuringRunning = (hostWin = getHostWin()) => detectExternalTuringConflict(hostWin);
export const resolveToolCallModeFromOptions = (rawOpts) => { const n = normalizeJbEnhanceOptions(rawOpts); return n.tool_call ? n.tool_call_mode : TOOL_CALL_MODES.OFF; };
export const formatToolCallModeHint = (mode) => TOOL_CALL_MODE_HINTS[normalizeSelectableToolMode(mode)] || TOOL_CALL_MODE_HINTS.langchao;
export const formatTuringChannelHint = (channel) => TURING_CHANNEL_HINTS[normalizeTuringChannel(channel)] || TURING_CHANNEL_HINTS.auto;
export const formatTuringJbSubtitle = (isVertex) => (isVertex ? TURING_JB_SUBTITLES.vertex : TURING_JB_SUBTITLES.normal);
export const formatThinkShortName = (mode) => (mode === 'gflash' ? '通用非预填充' : (FX_THINK_MODE_NAMES[mode] || mode));
export const formatModelSourceVia = (via) => {
  const t = String(via || '').trim();
  return !t ? '' : (t.includes('自定义') ? '自定义 API' : (t.includes('酒馆') ? '酒馆连接' : t));
};

/** 仅按当前生效态判定是否偏离推荐设置（不因折叠的隐藏手动记忆误显「恢复推荐」） */
export function isDeviatingFromRecommended(snap, flags = null) {
  if (!snap || typeof snap !== 'object') return false;
  if (!snap.use_builtin_preset || !snap.auto_adapt_model || !snap.jb_enhance || !snap.jb_random_perturb || !snap.jb_keyword_replace) return true;
  const isTuring = Boolean(flags ? flags.is_turing_engine : snap.is_turing_engine);
  return isTuring && (normalizeTuringChannel(snap.turing_channel) !== TURING_CHANNELS.AUTO || Boolean(snap.turing_jb_enhance));
}

function buildJbOpts(toolMode, randomPerturb, keywordReplace) {
  const mode = normalizeSelectableToolMode(toolMode);
  return normalizeJbEnhanceOptions({
    tool_call: mode !== TOOL_CALL_MODES.OFF,
    tool_call_mode: mode === TOOL_CALL_MODES.OFF ? TOOL_CALL_MODES.LANGCHAO : mode,
    random_perturb: Boolean(randomPerturb), keyword_replace: Boolean(keywordReplace),
  });
}

/** 格式化常驻状态摘要（第 1 行为当前生效方案，第 2 行仅在生效图灵且检测到外部图灵时显示冲突提醒） */
export function formatPresetStatusSummary({ cfg = null, model = '', via = '', source = '', apiUrl = '', externalTuringRunning = false } = {}) {
  const view = migratePresetSchemaView(cfg);
  const autoOn = resolveAutoAdaptModel(view);
  const flags = resolveEffectiveJbShieldFlags(view, { modelName: model, source, apiUrl, useBuiltinPreset: true });
  const isTuring = flags.is_turing_engine;
  let core = '';
  if (isTuring) {
    const chLabel = flags.is_turing_vertex ? 'V 渠道 · 黑暗' : '普通 · 光明';
    const wrapLabel = flags.turing_tool_wrap ? '防截断' : '纯文本';
    const effectiveJb = Boolean(flags.turing_jb_enhance && hasEffectiveTuringJbSlots(flags.turing_channel));
    core = `图灵 · ${chLabel} · ${wrapLabel}${effectiveJb ? ' · 加强破限' : ''}`;
  } else {
    const mode = flags.tool_call ? flags.tool_call_mode : TOOL_CALL_MODES.OFF;
    const thinkKey = autoOn ? detectModelAdaptProfile(model).thinkingMode : (VALID_THINK_MODES.has(view.fx_custom_api?.thinking_mode) ? view.fx_custom_api.thinking_mode : 'gemini');
    core = mode === TOOL_CALL_MODES.MEOWSSIAH ? 'Izumi · 小猫之神' : `Izumi · ${mode === TOOL_CALL_MODES.LANGCHAO ? '浪潮' : '纯文本'} · ${formatThinkShortName(thinkKey)}`;
  }
  const viaPart = formatModelSourceVia(via);
  const modelTag = String(model || '').trim() || '未填模型';
  const viaLabel = viaPart ? `${viaPart} ${modelTag}` : modelTag;
  const suffix = autoOn
    ? (isTuring && flags.turing_channel_setting !== TURING_CHANNELS.AUTO ? `自动适配 · 渠道手动 · ${viaLabel}` : `自动 · ${viaLabel}`)
    : '手动指定';
  return { line1: `当前生效：${core}（${suffix}）`, conflict: isTuring && externalTuringRunning ? EXTERNAL_TURING_CONFLICT_NOTE : '', isTuring };
}

export function formatAutoAdaptStatus({ model = '', via = '', source = '', apiUrl = '', externalTuringRunning = false } = {}) {
  const { line1, conflict } = formatPresetStatusSummary({ cfg: { use_builtin_preset: true, auto_adapt_model: true }, model, via, source, apiUrl, externalTuringRunning });
  return conflict ? `${line1}\n${conflict}` : line1;
}

export function readPresetSettingsSnapshot(cfg) {
  const view = migratePresetSchemaView(cfg);
  const [api, jbOpts, autoAdapt] = [view.fx_custom_api || {}, normalizeJbEnhanceOptions(view.jb_enhance_options), resolveAutoAdaptModel(view)];
  return {
    use_builtin_preset: isBuiltinPresetEnabled(view), auto_adapt_model: autoAdapt,
    builtin_preset_engine: normalizePresetEngine(view.builtin_preset_engine), turing_tool_wrap: view.turing_tool_wrap !== false,
    turing_channel: normalizeTuringChannel(view.turing_channel), turing_jb_enhance: Boolean(view.turing_jb_enhance), preset_schema_ver: PRESET_SCHEMA_VER,
    jb_enhance: view.jb_enhance !== false, jb_tool_call: Boolean(jbOpts.tool_call), jb_tool_call_mode: resolveToolCallModeFromOptions(jbOpts),
    jb_random_perturb: Boolean(jbOpts.random_perturb), jb_keyword_replace: Boolean(jbOpts.keyword_replace),
    thinking_mode_auto: autoAdapt, thinking_mode: VALID_THINK_MODES.has(api.thinking_mode) ? api.thinking_mode : 'gemini',
  };
}

function renderWordlistOnce(doc) {
  const wlEl = doc.getElementById('fx-jb-wordlist');
  if (!wlEl || wlEl.innerHTML) return;
  const splitWords = WAVE_SPLIT_RULES.map((r) => r.target);
  const zyKeys = Object.keys(ZHUYIN_MAP);
  wlEl.innerHTML = [
    '<summary>查看词表</summary><div class="fx-jb-wordlist-body">',
    `<div><b>关键词拆分（${splitWords.length}）：</b>${escHtml(splitWords.join('、'))}</div>`,
    `<div><b>注音转换（${zyKeys.length}）：</b>${escHtml(zyKeys.join('、'))}</div>`,
    `<div><b>中文零宽（${SENSITIVE_WORDS_ZH.length}）：</b>${escHtml(SENSITIVE_WORDS_ZH.join('、'))}</div>`,
    `<div><b>英文零宽（${SENSITIVE_WORDS_EN.length}）：</b>${escHtml(SENSITIVE_WORDS_EN.join(', '))}</div></div>`,
  ].join('');
}

function syncSegButtons(segEl, activeVal, { allowMeowssiah = true } = {}) {
  if (!segEl) return;
  for (const btn of Array.from(segEl.querySelectorAll('button[data-val]'))) {
    const val = btn.getAttribute('data-val');
    if (val === TOOL_CALL_MODES.MEOWSSIAH) btn.hidden = !allowMeowssiah;
    const active = val === activeVal;
    btn.classList?.toggle('on', active); btn.setAttribute?.('aria-pressed', String(active));
  }
}

function syncTuringChannelSeg(segEl, activeVal) {
  if (!segEl) return;
  const target = normalizeTuringChannel(activeVal);
  for (const btn of Array.from(segEl.querySelectorAll('button[data-turing-channel]'))) {
    const active = normalizeTuringChannel(btn.getAttribute('data-turing-channel')) === target;
    btn.classList?.toggle('on', active); btn.classList?.toggle('is-active', active); btn.setAttribute?.('aria-pressed', String(active));
  }
}

/** 绑定 API 设置页「生成预设」卡片交互 */
export function bindApiPresetSettings({
  doc = getHostDoc(), hostWin = getHostWin(), store,
  getConfig = getFxGlobalConfig, saveConfig = saveFxGlobalConfig, confirm = confirmDialog,
  detectModelSource = fxAutoDetectModelSource, detectThinkingMode = fxDetectThinkingMode,
} = {}) {
  const noop = { sync: () => {}, read: () => readPresetSettingsSnapshot(getConfig()), updateThinkUI: () => {} };
  if (!doc || !store) return noop;

  let [disposed, confirmingDisable, confirmingReset] = [false, false, false];
  store.add(() => { disposed = true; });
  const byId = (id) => doc.getElementById(id);
  const chk = (id, fb) => { const e = byId(id); return e ? Boolean(e.checked) : fb; };
  const setHidden = (id, hidden) => { const e = byId(id); if (e) e.hidden = Boolean(hidden); };
  const setText = (id, text) => { const e = byId(id); if (e) e.textContent = text; };
  const builtinEl = byId('fx-use-builtin-preset');

  const readTuringChannelFromDom = (fallback) => {
    const seg = byId('fx-turing-channel-seg');
    const activeBtn = seg && Array.from(seg.querySelectorAll('button[data-turing-channel]')).find(
      (b) => b.classList?.contains('is-active') || b.classList?.contains('on') || b.getAttribute?.('aria-pressed') === 'true'
    );
    return normalizeTuringChannel(activeBtn?.getAttribute?.('data-turing-channel') ?? fallback);
  };

  const readLiveUiState = () => {
    const snap = readPresetSettingsSnapshot(getConfig());
    const [engineEl, toolEl, thinkEl] = [byId('fx-preset-engine'), byId('fx-jb-tool-mode'), byId('fx-api-think-select')];
    const rawThink = thinkEl ? thinkEl.value : snap.thinking_mode;
    return {
      use_builtin_preset: chk('fx-use-builtin-preset', snap.use_builtin_preset), auto_adapt_model: chk('fx-api-think-auto', snap.auto_adapt_model),
      builtin_preset_engine: engineEl ? normalizePresetEngine(engineEl.value) : snap.builtin_preset_engine,
      turing_tool_wrap: chk('fx-turing-tool-wrap', snap.turing_tool_wrap), turing_channel: readTuringChannelFromDom(snap.turing_channel),
      turing_jb_enhance: chk('fx-api-turing-jb-enhance', snap.turing_jb_enhance),
      jb_tool_call_mode: toolEl ? normalizeSelectableToolMode(toolEl.value) : snap.jb_tool_call_mode,
      thinking_mode: VALID_THINK_MODES.has(rawThink) ? rawThink : detectThinkingMode(''),
      jb_enhance: chk('fx-cfg-jbenhance', snap.jb_enhance),
      jb_random_perturb: chk('fx-cfg-jb-random-perturb', snap.jb_random_perturb), jb_keyword_replace: chk('fx-cfg-jb-keyword-replace', snap.jb_keyword_replace),
    };
  };

  const updateThinkUI = () => {
    const cur = readLiveUiState();
    const isTuringManual = cur.builtin_preset_engine === PRESET_ENGINES.TURING;
    byId('fx-api-think-manual')?.classList?.toggle('is-open', !cur.auto_adapt_model);

    const engineHidden = byId('fx-preset-engine'); if (engineHidden) engineHidden.value = cur.builtin_preset_engine;
    syncSegButtons(byId('fx-preset-engine-seg'), cur.builtin_preset_engine);
    setHidden('fx-preset-izumi-pane', isTuringManual); setHidden('fx-preset-turing-pane', !isTuringManual);

    const toolHidden = byId('fx-jb-tool-mode'); if (toolHidden) toolHidden.value = cur.jb_tool_call_mode;
    syncSegButtons(byId('fx-jb-tool-mode-seg'), cur.jb_tool_call_mode, { allowMeowssiah: isMeowssiahToolModeEnabled() });
    setText('fx-jb-tool-mode-hint', formatToolCallModeHint(cur.jb_tool_call_mode));

    const isMeow = cur.jb_tool_call_mode === TOOL_CALL_MODES.MEOWSSIAH;
    setHidden('fx-api-think-select-wrap', isMeow); setHidden('fx-api-think-override-hint', !isMeow);

    const src = detectModelSource() || {};
    const liveCfg = {
      use_builtin_preset: cur.use_builtin_preset, auto_adapt_model: cur.auto_adapt_model,
      builtin_preset_engine: cur.builtin_preset_engine, turing_tool_wrap: cur.turing_tool_wrap,
      turing_channel: cur.turing_channel, turing_jb_enhance: cur.turing_jb_enhance, preset_schema_ver: PRESET_SCHEMA_VER,
      jb_enhance: cur.jb_enhance, jb_enhance_options: buildJbOpts(cur.jb_tool_call_mode, cur.jb_random_perturb, cur.jb_keyword_replace),
      fx_custom_api: { thinking_mode: cur.thinking_mode, thinking_mode_auto: cur.auto_adapt_model },
    };
    const flags = resolveEffectiveJbShieldFlags(liveCfg, { modelName: src.model || '', source: src.source || '', apiUrl: src.apiUrl || '' });

    setHidden('fx-turing-extra-options', !(cur.use_builtin_preset !== false && flags.is_turing_engine));
    syncTuringChannelSeg(byId('fx-turing-channel-seg'), cur.turing_channel);
    setText('fx-turing-channel-hint', formatTuringChannelHint(cur.turing_channel));
    setText('fx-turing-jb-subtitle', formatTuringJbSubtitle(flags.is_turing_vertex));
    setHidden('fx-turing-jb-empty-hint', !(flags.turing_jb_enhance && !hasEffectiveTuringJbSlots(flags.turing_channel)));

    const infoEl = byId('fx-api-think-auto-info');
    if (infoEl) {
      const { line1, conflict } = formatPresetStatusSummary({
        cfg: { ...liveCfg, use_builtin_preset: true },
        model: src.model || '', via: src.via || '', source: src.source || '', apiUrl: src.apiUrl || '',
        externalTuringRunning: detectExternalTuringRunning(hostWin),
      });
      infoEl.hidden = false; if (infoEl.style) infoEl.style.display = '';
      infoEl.textContent = conflict ? `${line1}\n${conflict}` : line1;
      infoEl.classList?.toggle('has-conflict', Boolean(conflict));
    }
    setHidden('fx-jb-empty-hint', !(cur.jb_enhance && !cur.jb_random_perturb && !cur.jb_keyword_replace));
    setHidden('fx-preset-reset-rec', !isDeviatingFromRecommended(cur, flags));
  };

  const applyBuiltinVisibility = (useBuiltin, { immediate = false } = {}) => {
    setConditionalVisible(byId('fx-builtin-preset-options'), Boolean(useBuiltin), { immediate });
    setConditionalVisible(byId('fx-builtin-preset-off-hint'), !useBuiltin, { hidden: true, immediate });
  };

  const persistSubOptions = async (next) => {
    const [cfg, autoAdapt] = [getConfig(), next.thinking_mode_auto !== false];
    await saveConfig({
      ...cfg, auto_adapt_model: autoAdapt, builtin_preset_engine: normalizePresetEngine(next.builtin_preset_engine),
      turing_tool_wrap: next.turing_tool_wrap !== false, turing_channel: readTuringChannelFromDom(next.turing_channel),
      turing_jb_enhance: Boolean(next.turing_jb_enhance), preset_schema_ver: PRESET_SCHEMA_VER,
      jb_enhance: Boolean(next.jb_enhance), jb_enhance_options: buildJbOpts(next.jb_tool_call_mode, next.jb_random_perturb, next.jb_keyword_replace),
      fx_custom_api: { ...(cfg.fx_custom_api || {}), thinking_mode_auto: autoAdapt, thinking_mode: VALID_THINK_MODES.has(next.thinking_mode) ? next.thinking_mode : 'gemini' },
    });
  };

  const subBinder = createSettingsBinder({
    root: '#fx-builtin-preset-options', doc, disposables: store,
    load: () => readPresetSettingsSnapshot(getConfig()), save: persistSubOptions,
    fields: {
      builtin_preset_engine: { type: 'seg', selector: '#fx-preset-engine-seg', hiddenSelector: '#fx-preset-engine', buttonSelector: 'button[data-val]', defaultValue: DEFAULT_BUILTIN_PRESET_ENGINE },
      turing_tool_wrap: { type: 'checkbox', selector: '#fx-turing-tool-wrap', defaultValue: DEFAULT_TURING_TOOL_WRAP },
      turing_jb_enhance: { type: 'checkbox', selector: '#fx-api-turing-jb-enhance', defaultValue: false },
      jb_enhance: { type: 'checkbox', selector: '#fx-cfg-jbenhance', defaultValue: true },
      jb_tool_call_mode: { type: 'seg', selector: '#fx-jb-tool-mode-seg', hiddenSelector: '#fx-jb-tool-mode', buttonSelector: 'button[data-val]', defaultValue: TOOL_CALL_MODES.LANGCHAO },
      jb_random_perturb: { type: 'checkbox', selector: '#fx-cfg-jb-random-perturb', defaultValue: true },
      jb_keyword_replace: { type: 'checkbox', selector: '#fx-cfg-jb-keyword-replace', defaultValue: true },
      thinking_mode_auto: { type: 'checkbox', selector: '#fx-api-think-auto', defaultValue: true },
      thinking_mode: { type: 'select', selector: '#fx-api-think-select', defaultValue: 'gemini' },
    },
    onSync: (snap) => {
      setConditionalVisible(byId('fx-jb-options'), Boolean(snap.jb_enhance), { immediate: true });
      syncTuringChannelSeg(byId('fx-turing-channel-seg'), snap.turing_channel);
      renderWordlistOnce(doc); updateThinkUI();
    },
    onChange: (next, changedKey) => {
      if (changedKey === 'jb_enhance') setConditionalVisible(byId('fx-jb-options'), Boolean(next.jb_enhance));
      updateThinkUI();
    },
  });

  const syncAll = (cfgOverride = null) => {
    const snap = readPresetSettingsSnapshot(cfgOverride || getConfig());
    if (builtinEl) builtinEl.checked = snap.use_builtin_preset;
    applyBuiltinVisibility(snap.use_builtin_preset, { immediate: true });
    subBinder.sync(snap);
    return snap;
  };

  if (builtinEl) {
    store.listen(builtinEl, 'change', async () => {
      if (!builtinEl.checked) {
        builtinEl.checked = true;
        if (confirmingDisable) return;
        confirmingDisable = true;
        try {
          if (!(await confirm(DISABLE_BUILTIN_PRESET_CONFIRM)) || disposed) return;
          builtinEl.checked = false;
          applyBuiltinVisibility(false); updateThinkUI();
          await saveConfig({ ...getConfig(), use_builtin_preset: false });
        } finally { confirmingDisable = false; }
        return;
      }
      applyBuiltinVisibility(true); updateThinkUI();
      await saveConfig({ ...getConfig(), use_builtin_preset: true });
    });
  }

  const turingSegEl = byId('fx-turing-channel-seg');
  if (turingSegEl) {
    store.listen(turingSegEl, 'click', (ev) => {
      const t = ev?.target;
      const btn = typeof t?.closest === 'function' ? t.closest('button[data-turing-channel]') : (t?.getAttribute?.('data-turing-channel') ? t : null);
      if (!btn || !turingSegEl.contains(btn)) return;
      const ch = normalizeTuringChannel(btn.getAttribute('data-turing-channel'));
      syncTuringChannelSeg(turingSegEl, ch);
      subBinder.save({ turing_channel: ch }).catch(() => {});
    });
  }

  const resetRecEl = byId('fx-preset-reset-rec');
  if (resetRecEl) {
    store.listen(resetRecEl, 'click', async () => {
      if (confirmingReset) return;
      confirmingReset = true;
      try {
        if (!(await confirm(RESET_RECOMMENDED_PRESET_CONFIRM)) || disposed) return;
        const cfg = getConfig();
        const nextCfg = {
          ...cfg, use_builtin_preset: true, auto_adapt_model: true,
          builtin_preset_engine: DEFAULT_BUILTIN_PRESET_ENGINE, turing_tool_wrap: DEFAULT_TURING_TOOL_WRAP,
          turing_channel: TURING_CHANNELS.AUTO, turing_jb_enhance: false,
          preset_schema_ver: PRESET_SCHEMA_VER, jb_enhance: true,
          jb_enhance_options: buildJbOpts(TOOL_CALL_MODES.LANGCHAO, true, true),
          fx_custom_api: { ...(cfg.fx_custom_api || {}), thinking_mode: 'gemini', thinking_mode_auto: true },
        };
        await saveConfig(nextCfg); syncAll(nextCfg);
      } finally { confirmingReset = false; }
    });
  }

  return {
    sync: syncAll,
    read: () => {
      const sub = subBinder.read();
      const autoAdapt = sub.thinking_mode_auto !== false;
      return {
        ...sub, use_builtin_preset: builtinEl ? Boolean(builtinEl.checked) : isBuiltinPresetEnabled(getConfig()),
        auto_adapt_model: autoAdapt, thinking_mode_auto: autoAdapt,
        builtin_preset_engine: normalizePresetEngine(sub.builtin_preset_engine),
        turing_tool_wrap: sub.turing_tool_wrap !== false,
        turing_channel: readTuringChannelFromDom(sub.turing_channel),
        turing_jb_enhance: Boolean(sub.turing_jb_enhance),
      };
    },
    updateThinkUI,
  };
}
