/**
 * @file api-summary-modals-ui.js
 * @description 飞讯独立自定义 API 设置视图与连接方案管理（记忆归档弹窗已拆至 summary-modal-ui.js 并在此兼容重导出）
 */

import { escHtml, DisposableStore } from '../../../shared/utils/dom.js';
import { getHostDoc, getHostWin, getJQ, resolveApiFn, apiUpdateVariablesWith, apiDeleteVariable } from '../core/host-env.js';
import { uiState, uiHooks } from '../core/state.js';
import { fxEncodeKey, fxDecodeKey, getFxGlobalConfig, saveFxGlobalConfig } from '../core/storage-config.js';
import { PRESET_SCHEMA_VER, TOOL_CALL_MODES, normalizeJbEnhanceOptions, normalizePresetEngine, normalizeTuringChannel } from '../core/prompt-shield-config.js';
import { registerRuntimeResettable } from '../core/services/store-kit.js';
import { createSettingsBinder } from './kit/settings-form.js';
import { confirmDialog, promptDialog } from './kit/dialog.js';
import { showToast } from './kit/toast.js';
import { openOverlayView } from './shell-layout.js';
import { clearThinkPolling } from './shell/shell-router.js';
import { bindApiPresetSettings, normalizeSelectableToolMode, VALID_THINK_MODES } from './api-preset-settings-ui.js';
import { renderSummaryList, openSummaryModal, bindSummaryModalEvents } from './summary-modal-ui.js';

export { clearThinkPolling, renderSummaryList, openSummaryModal, bindSummaryModalEvents };

let openApiViewImpl = () => {};
let activeApiStore = null;

/** 打开独立自定义 API 设置视图 */
export function openApiSettingsView() {
  uiHooks.ensureRouteMounted?.('overlay:api');
  openApiViewImpl();
}

function readFlatApiModel() {
  const api = getFxGlobalConfig().fx_custom_api || {};
  return {
    enabled: Boolean(api.enabled), apiurl: api.apiurl || '',
    key_raw: api.key_enc ? fxDecodeKey(api.key_enc) : '',
    model: api.model || '', temperature: api.temperature ?? 1, should_stream: Boolean(api.should_stream),
  };
}

/** 根据当前生成预设快照构建完整 preset_profile（随连接方案同步保存） */
export function buildConnectionPresetProfile(presetSnap = {}) {
  const autoAdapt = presetSnap.auto_adapt_model !== false && presetSnap.thinking_mode_auto !== false;
  const thinkMode = VALID_THINK_MODES.has(presetSnap.thinking_mode) ? presetSnap.thinking_mode : 'gemini';
  const toolMode = normalizeSelectableToolMode(presetSnap.jb_tool_call_mode);
  return {
    use_builtin_preset: presetSnap.use_builtin_preset !== false,
    auto_adapt_model: autoAdapt,
    builtin_preset_engine: normalizePresetEngine(presetSnap.builtin_preset_engine),
    turing_tool_wrap: presetSnap.turing_tool_wrap !== false,
    turing_channel: normalizeTuringChannel(presetSnap.turing_channel),
    turing_jb_enhance: Boolean(presetSnap.turing_jb_enhance),
    thinking_mode: thinkMode,
    jb_enhance: presetSnap.jb_enhance !== false,
    jb_enhance_options: normalizeJbEnhanceOptions({
      tool_call: toolMode !== TOOL_CALL_MODES.OFF,
      tool_call_mode: toolMode === TOOL_CALL_MODES.OFF ? TOOL_CALL_MODES.LANGCHAO : toolMode,
      random_perturb: presetSnap.jb_random_perturb !== false,
      keyword_replace: presetSnap.jb_keyword_replace !== false,
    }),
  };
}

/** 将连接方案应用到全局配置：显式解构防污染 fx_custom_api，老方案缺 preset_profile 保留现状 */
export function applyConnectionPresetToConfig(cfg, preset) {
  const curCfg = cfg && typeof cfg === 'object' ? cfg : {};
  const { preset_profile, auto_adapt_model, ...apiFields } = preset || {};
  const curThink = VALID_THINK_MODES.has(curCfg.fx_custom_api?.thinking_mode) ? curCfg.fx_custom_api.thinking_mode : 'gemini';
  const nextApi = { ...apiFields, thinking_mode: VALID_THINK_MODES.has(apiFields.thinking_mode) ? apiFields.thinking_mode : curThink };
  const nextCfg = { ...curCfg, fx_custom_api: nextApi };
  if (preset_profile && typeof preset_profile === 'object') {
    if (typeof preset_profile.use_builtin_preset === 'boolean') nextCfg.use_builtin_preset = preset_profile.use_builtin_preset;
    if (typeof preset_profile.auto_adapt_model === 'boolean') nextCfg.auto_adapt_model = preset_profile.auto_adapt_model;
    else if (typeof auto_adapt_model === 'boolean') nextCfg.auto_adapt_model = auto_adapt_model;
    if (typeof preset_profile.builtin_preset_engine === 'string') nextCfg.builtin_preset_engine = normalizePresetEngine(preset_profile.builtin_preset_engine);
    if (typeof preset_profile.turing_tool_wrap === 'boolean') nextCfg.turing_tool_wrap = preset_profile.turing_tool_wrap;
    if (typeof preset_profile.turing_channel === 'string') nextCfg.turing_channel = normalizeTuringChannel(preset_profile.turing_channel);
    if (typeof preset_profile.turing_jb_enhance === 'boolean') nextCfg.turing_jb_enhance = preset_profile.turing_jb_enhance;
    if (typeof preset_profile.jb_enhance === 'boolean') nextCfg.jb_enhance = preset_profile.jb_enhance;
    if (preset_profile.jb_enhance_options && typeof preset_profile.jb_enhance_options === 'object') {
      nextCfg.jb_enhance_options = normalizeJbEnhanceOptions({ ...(curCfg.jb_enhance_options || {}), ...preset_profile.jb_enhance_options });
    }
    if (VALID_THINK_MODES.has(preset_profile.thinking_mode)) nextApi.thinking_mode = preset_profile.thinking_mode;
    nextCfg.preset_schema_ver = PRESET_SCHEMA_VER;
  } else if (typeof auto_adapt_model === 'boolean') {
    nextCfg.auto_adapt_model = auto_adapt_model;
  }
  nextApi.thinking_mode_auto = nextCfg.auto_adapt_model !== false;
  return nextCfg;
}

/** 绑定独立 API 设置与记忆归档弹窗事件 */
export function bindApiAndSummaryModalsEvents(disposables) {
  const [p$, doc] = [getJQ(), getHostDoc()];
  if (!p$ || !doc) return;

  activeApiStore?.dispose();
  const store = new DisposableStore();
  activeApiStore = store;
  if (disposables?.add) disposables.add(() => store.dispose());
  else registerRuntimeResettable('terminal:api-settings', () => { activeApiStore?.dispose(); activeApiStore = null; }, { scope: 'teardown' });
  store.add(() => { clearThinkPolling(); if (activeApiStore === store) activeApiStore = null; });

  const presetSettings = bindApiPresetSettings({ doc, hostWin: getHostWin(), store });

  const syncPresetDelState = (selectedOverride) => {
    const delBtn = doc.getElementById('fx-api-preset-del');
    if (!delBtn) return;
    const selVal = selectedOverride !== undefined ? selectedOverride : (doc.getElementById('fx-api-preset')?.value ?? p$('#fx-api-preset').val() ?? '');
    delBtn.disabled = !String(selVal || '');
  };

  const refreshPresetDropdown = (selected = '') => {
    const presets = getFxGlobalConfig().fx_custom_api_presets || {};
    const $sel = p$('#fx-api-preset').empty().append('<option value="">— 未选方案 —</option>');
    Object.keys(presets).forEach((name) => $sel.append(`<option value="${escHtml(name)}">${escHtml(name)}</option>`));
    $sel.val(selected || '');
    const selEl = doc.getElementById('fx-api-preset');
    if (selEl && selEl.value !== (selected || '')) selEl.value = selected || '';
    syncPresetDelState(selected || '');
  };

  const syncModelSelectOptions = () => {
    const api = getFxGlobalConfig().fx_custom_api || {};
    const $sel = p$('#fx-api-modelselect').empty().append('<option value="">点击右侧获取</option>');
    if (Array.isArray(api.model_list)) {
      api.model_list.forEach((m) => $sel.append(`<option value="${escHtml(m)}">${escHtml(m)}</option>`));
      if (api.model) $sel.val(api.model);
    }
  };

  const persistFlatApiModel = async (next) => {
    const cfg = getFxGlobalConfig();
    const curApi = cfg.fx_custom_api || {};
    cfg.fx_custom_api = {
      ...curApi,
      enabled: Boolean(next.enabled), apiurl: String(next.apiurl || ''),
      key_enc: fxEncodeKey(String(next.key_raw || '')),
      model: String(next.model || p$('#fx-api-modelselect').val() || ''),
      source: 'openai',
      temperature: Number.isFinite(Number(next.temperature)) ? Number(next.temperature) : 1,
      should_stream: Boolean(next.should_stream),
      model_list: curApi.model_list || [],
    };
    await saveFxGlobalConfig(cfg);
  };

  const apiBinder = createSettingsBinder({
    root: '#fx-view-api', doc, disposables: store, load: readFlatApiModel, save: persistFlatApiModel,
    fields: {
      enabled: { type: 'checkbox', selector: '#fx-api-enable', defaultValue: false },
      apiurl: { type: 'text', selector: '#fx-api-url', defaultValue: '', saveOnInput: true },
      key_raw: { type: 'text', selector: '#fx-api-key', defaultValue: '', saveOnInput: true },
      model: { type: 'text', selector: '#fx-api-model', defaultValue: '', saveOnInput: true },
      temperature: { type: 'range', selector: '#fx-api-temp', numberSelector: '#fx-api-temp-val', min: 0, max: 2, step: 0.1, precision: 1, defaultValue: 1 },
      should_stream: { type: 'checkbox', selector: '#fx-api-stream', defaultValue: false },
    },
    onSync: (snap) => {
      p$('#fx-api-fields').toggleClass('is-open', Boolean(snap.enabled));
      refreshPresetDropdown();
      syncModelSelectOptions();
    },
    onChange: (next, changedKey) => {
      if (changedKey === 'enabled') p$('#fx-api-fields').toggleClass('is-open', Boolean(next.enabled));
      if (changedKey === 'model' || changedKey === 'enabled' || changedKey === 'apiurl') presetSettings.updateThinkUI();
    },
  });

  const initApiUI = () => { apiBinder.sync(); presetSettings.sync(); };

  openApiViewImpl = () => {
    openOverlayView('api', {
      beforeSync: initApiUI,
      afterSync: () => {
        clearThinkPolling();
        uiState.thinkPollTimer = setInterval(() => {
          if (uiState.disposed || uiState.activeOverlayView !== 'api') { clearThinkPolling(); return; }
          try { presetSettings.updateThinkUI(); } catch { /* ignore */ }
        }, 2000);
      },
    });
  };

  const listenById = (id, ev, fn) => { const el = doc.getElementById(id); if (el) store.listen(el, ev, fn); };

  listenById('fx-api-btn', 'click', () => openApiViewImpl());

  listenById('fx-api-preset', 'change', async (e) => {
    const name = String(e.target?.value || '');
    syncPresetDelState(name);
    if (!name) return;
    const cfg = getFxGlobalConfig();
    const preset = (cfg.fx_custom_api_presets || {})[name];
    if (!preset) return;
    await saveFxGlobalConfig(applyConnectionPresetToConfig(cfg, preset));
    initApiUI();
    p$('#fx-api-preset').val(name);
    const selEl = doc.getElementById('fx-api-preset');
    if (selEl) selEl.value = name;
    syncPresetDelState(name);
    showToast(`已切换到方案：${name}`, { type: 'success' });
  });

  listenById('fx-api-preset-saveas', 'click', async () => {
    const name = await promptDialog({
      title: '另存为方案', message: '请输入方案名称：', placeholder: '输入方案名称',
      trim: true, validate: (v) => (v ? true : '方案名称不能为空'),
    });
    if (!name) return;
    if (Object.prototype.hasOwnProperty.call(getFxGlobalConfig().fx_custom_api_presets || {}, name)) {
      const ok = await confirmDialog({
        title: '覆盖已有方案？', message: `方案「${name}」已存在，确定要覆盖吗？`,
        cancelText: '取消', confirmText: '覆盖保存', danger: true,
      });
      if (!ok) return;
    }
    const [snap, presetSnap, cfg] = [apiBinder.read(), presetSettings.read(), getFxGlobalConfig()];
    if (!cfg.fx_custom_api_presets) cfg.fx_custom_api_presets = {};
    const profile = buildConnectionPresetProfile(presetSnap);
    cfg.fx_custom_api_presets[name] = {
      enabled: Boolean(snap.enabled), apiurl: String(snap.apiurl || ''),
      key_enc: fxEncodeKey(String(snap.key_raw || '')),
      model: String(snap.model || p$('#fx-api-modelselect').val() || ''),
      source: 'openai',
      temperature: Number.isFinite(Number(snap.temperature)) ? Number(snap.temperature) : 1,
      thinking_mode_auto: profile.auto_adapt_model, thinking_mode: profile.thinking_mode,
      should_stream: Boolean(snap.should_stream),
      model_list: cfg.fx_custom_api?.model_list || [],
      preset_profile: profile,
    };
    await saveFxGlobalConfig(cfg);
    refreshPresetDropdown(name);
    showToast(`已保存方案：${name}`, { type: 'success' });
  });

  listenById('fx-api-preset-del', 'click', async () => {
    const name = String(doc.getElementById('fx-api-preset')?.value ?? p$('#fx-api-preset').val() ?? '');
    if (!name) return;
    const ok = await confirmDialog({ title: '删除方案', message: `确认删除方案「${name}」？`, danger: true });
    if (!ok) return;
    try {
      const done = await apiUpdateVariablesWith((v) => {
        if (v.fx_global_config?.fx_custom_api_presets?.[name]) delete v.fx_global_config.fx_custom_api_presets[name];
        return v;
      }, { type: 'global' });
      if (!done) await apiDeleteVariable(`fx_global_config.fx_custom_api_presets.${name}`, { type: 'global' });
      refreshPresetDropdown();
      showToast(`已删除方案：${name}`, { type: 'success' });
    } catch (err) {
      showToast(`删除方案失败：${err.message || err}`, { type: 'error' });
    }
  });

  listenById('fx-api-modelselect', 'change', async (e) => {
    const m = String(e.target?.value || '');
    if (m) p$('#fx-api-model').val(m);
    await apiBinder.save(m ? { model: m } : null);
    presetSettings.updateThinkUI();
  });

  listenById('fx-api-fetchmodels', 'click', async () => {
    const [url, key] = [String(p$('#fx-api-url').val() || '').trim(), String(p$('#fx-api-key').val() || '')];
    if (!url) { showToast('请先填写 API 地址', { type: 'warning' }); return; }
    const getModelListFn = resolveApiFn('getModelList');
    if (!getModelListFn) { showToast('当前环境不支持获取模型列表', { type: 'error' }); return; }
    p$('#fx-api-fetchmodels').text('...');
    try {
      const models = await getModelListFn({ apiurl: url, key: key || undefined });
      const $sel = p$('#fx-api-modelselect').empty().append('<option value="">选择模型</option>');
      (models || []).forEach((m) => $sel.append(`<option value="${escHtml(m)}">${escHtml(m)}</option>`));
      const cfg = getFxGlobalConfig();
      if (cfg.fx_custom_api) { cfg.fx_custom_api.model_list = models || []; await saveFxGlobalConfig(cfg); }
      showToast(`获取到 ${(models || []).length} 个模型`, { type: 'success' });
    } catch (e) {
      showToast(`获取模型列表失败：${e.message || e}`, { type: 'error' });
    } finally { p$('#fx-api-fetchmodels').text('获取'); }
  });

  bindSummaryModalEvents(store);
}
