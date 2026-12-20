import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TERMINAL_DIR = path.resolve(__dirname, '../packages/terminal');

const env = { global: {}, chat: {}, savedGlobal: null };
globalThis.SillyTavern = { getContext: () => ({ name1: '漂泊者' }) };
globalThis.getVariables = (o) => (o?.type === 'global' ? env.global : env.chat);
globalThis.insertOrAssignVariables = async (v, o) => {
  const target = o?.type === 'global' ? env.global : env.chat;
  Object.assign(target, v);
  if (o?.type === 'global' && v.fx_global_config) env.savedGlobal = structuredClone(v.fx_global_config);
};
globalThis.updateVariablesWith = async (fn, o) => {
  const target = o?.type === 'global' ? env.global : env.chat;
  const res = fn(target);
  if (o?.type === 'global' && target.fx_global_config) env.savedGlobal = structuredClone(target.fx_global_config);
  return res;
};
globalThis.getLastMessageId = () => -1;
globalThis.toastr = { info() {}, success() {}, warning() {}, error() {} };

const dict = await import('../packages/terminal/data/prompt-shield-dict.js');
const shieldCfg = await import('../packages/terminal/core/prompt-shield-config.js');
const sanitize = await import('../packages/terminal/core/prompt-shield-sanitize.js');
const shieldMatch = await import('../packages/terminal/core/prompt-shield-match.js');
const shield = await import('../packages/terminal/core/prompt-shield.js');
const storage = await import('../packages/terminal/core/storage-config.js');
const aiClient = await import('../packages/terminal/core/services/ai-client.js');
const aiGen = await import('../packages/terminal/core/ai-generate.js');
const aiPrompts = await import('../packages/terminal/data/ai-prompts-data.js');
const prompts = await import('../packages/terminal/data/konata-prompts-data.js');
const turingPrompts = await import('../packages/terminal/data/turing-prompts-data.js');
const { buildMomentsUserInput } = await import('../packages/terminal/data/moments-prompts.js');
const { buildAutoBgmPromptPayloadHelper } = await import('../packages/terminal/core/radio-auto-bgm-helpers.js');
const bridge = await import('../packages/terminal/core/tool-call-bridge.js');
const { DisposableStore } = await import('../shared/utils/dom.js');
const { bindApiAndSummaryModalsEvents } = await import('../packages/terminal/ui/api-summary-modals-ui.js');

const sha256Json = (v) => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');

function resetEnv(overrides = {}) {
  env.chat = {};
  env.global = {
    fx_global_config: {
      ...storage.createDefaultGlobalConfig(),
      ...overrides,
    },
  };
  env.savedGlobal = structuredClone(env.global.fx_global_config);
  shield.clearInFlightMarkers();
}

beforeEach(() => resetEnv());

test('verbatim wordlists: ZHUYIN_MAP(15) + EN(55) + ZH(127) match canonical SHA-256 & counts', () => {
  assert.equal(Object.keys(dict.ZHUYIN_MAP).length, 15);
  assert.equal(dict.SENSITIVE_WORDS_EN.length, 55);
  assert.equal(dict.SENSITIVE_WORDS_ZH.length, 127);
  assert.equal(dict.SENSITIVE_WORDS.length, 182);
  assert.equal(new Set(dict.SENSITIVE_WORDS).size, 182);
  assert.equal(sha256Json(dict.ZHUYIN_MAP), '88750eb7b093d70a50b6cf3c69aeabf51415437ec28e471e88978f1f5fcb8e22');
  assert.equal(sha256Json(dict.SENSITIVE_WORDS_EN), '82377de1cce0d984e62acff88c0c6374c3f0f2753520aa95555286850f5755af');
  assert.equal(sha256Json(dict.SENSITIVE_WORDS_ZH), '23bb309494b457b2494a92a68f1868025d0ff0fb87514aec6d300dbb90c27e95');
});

test('config & legacy migration: defaults, legacy 3->4 & 5->4 migration, parent-child cascade, master OFF preserves sub-toggles', () => {
  // 1. New defaults (3-mode tool_call_mode)
  assert.deepEqual(shieldCfg.DEFAULT_JB_ENHANCE_OPTIONS, {
    tool_call: true, tool_call_mode: 'langchao', random_perturb: true, keyword_replace: true,
  });
  const fresh = storage.normalizeFxGlobalConfig({ jb_enhance: true });
  assert.deepEqual(fresh.jb_enhance_options, {
    tool_call: true, tool_call_mode: 'langchao', random_perturb: true, keyword_replace: true,
  });

  // Default state: meowssiah is disabled and safely falls back to langchao
  assert.equal(shieldCfg.isMeowssiahToolModeEnabled(), false);
  assert.equal(shieldCfg.normalizeJbEnhanceOptions({ tool_call: true, tool_call_mode: 'meowssiah' }).tool_call_mode, 'langchao');
  assert.equal(shieldCfg.normalizeJbEnhanceOptions({ tool_call: true, tool_call_output: true }).tool_call_mode, 'langchao');
  assert.equal(shieldCfg.resolveEffectiveJbShieldFlags({
    jb_enhance: true,
    jb_enhance_options: { tool_call: true, tool_call_mode: 'meowssiah', random_perturb: false, keyword_replace: false },
  }).tool_call_mode, 'langchao');

  // Re-enabling meowssiah flag restores full legacy migration & meowssiah mode
  shieldCfg.setMeowssiahToolModeEnabled(true);
  try {
    // 2. Legacy migration (no tool_call_mode / no tool_call_output field)
    assert.deepEqual(shieldCfg.normalizeJbEnhanceOptions({ tool_call: false, random_perturb: true, keyword_replace: true }), {
      tool_call: false, tool_call_mode: 'langchao', random_perturb: true, keyword_replace: true,
    });
    assert.deepEqual(shieldCfg.normalizeJbEnhanceOptions({ tool_call: true, random_perturb: false, keyword_replace: true }), {
      tool_call: true, tool_call_mode: 'meowssiah', random_perturb: false, keyword_replace: true,
    });
    assert.deepEqual(shieldCfg.normalizeJbEnhanceOptions({ random_comment: false, whitespace_jitter: false, keyword_replace: 'bad' }), {
      tool_call: true, tool_call_mode: 'langchao', random_perturb: false, keyword_replace: true,
    });
    assert.deepEqual(shieldCfg.normalizeJbEnhanceOptions({ random_comment: true, whitespace_jitter: false, keyword_split: false, keyword_replace: false, sampling_jitter: true }), {
      tool_call: true, tool_call_mode: 'langchao', random_perturb: true, keyword_replace: false,
    });

    // 3. Explicit legacy tool_call_output & new tool_call_mode preserve tool_call: false and clear legacy 'turing' to 'langchao'
    assert.deepEqual(shieldCfg.normalizeJbEnhanceOptions({ tool_call: false, tool_call_output: false, random_perturb: true, keyword_replace: true }), {
      tool_call: false, tool_call_mode: 'langchao', random_perturb: true, keyword_replace: true,
    });
    assert.deepEqual(shieldCfg.normalizeJbEnhanceOptions({ tool_call: false, tool_call_output: true, random_perturb: false, keyword_replace: false }), {
      tool_call: false, tool_call_mode: 'meowssiah', random_perturb: false, keyword_replace: false,
    });
    assert.deepEqual(shieldCfg.normalizeJbEnhanceOptions({ tool_call_mode: 'off', random_perturb: false, keyword_replace: true }), {
      tool_call: false, tool_call_mode: 'langchao', random_perturb: false, keyword_replace: true,
    });
    assert.deepEqual(shieldCfg.normalizeJbEnhanceOptions({ tool_call: false, tool_call_mode: 'turing', random_perturb: true, keyword_replace: false }), {
      tool_call: false, tool_call_mode: 'langchao', random_perturb: true, keyword_replace: false,
    });
    assert.equal('jitterTemperature' in shield, false);
    assert.equal('jitterTopP' in shield, false);

    // 4. Parent-child cascade (manual mode): tool_call=false forces effective tool_call_mode='off' & tool_call_output=false
    const cascaded = shieldCfg.resolveEffectiveJbShieldFlags({
      preset_schema_ver: 2,
      auto_adapt_model: false,
      builtin_preset_engine: 'izumi',
      jb_enhance: true,
      jb_enhance_options: { tool_call: false, tool_call_output: true, random_perturb: false, keyword_replace: false },
    });
    assert.deepEqual(cascaded, {
      use_builtin_preset: true, preset_engine: 'izumi', is_turing_engine: false, turing_tool_wrap: false,
      turing_channel_setting: 'auto', turing_channel: 'normal', is_turing_vertex: false, turing_jb_enhance: false,
      masterEnabled: true, obfuscation_enabled: true, jb_enhance: true,
      tool_call_mode: 'off', tool_call: false, tool_call_output: false,
      is_turing_mode: false, uses_tool_output: false, random_perturb: false, keyword_replace: false, needs_bridge: false, anyEnabled: false,
    });

    // Legacy saves without explicit auto_adapt_model=false always default to auto-adapt ON
    assert.equal(shieldCfg.resolveAutoAdaptModel({ jb_enhance: true, jb_enhance_options: { tool_call: false } }), true);
    assert.equal(shieldCfg.resolveAutoAdaptModel({ jb_enhance: true, fx_custom_api: { thinking_mode_auto: false } }), true);
    const autoG4 = shieldCfg.resolveEffectiveJbShieldFlags(
      { jb_enhance: true, jb_enhance_options: { tool_call: false } },
      { modelName: 'gemini-4-neon-low' }
    );
    assert.equal(autoG4.preset_engine, 'turing');
    assert.equal(autoG4.is_turing_engine, true);
    assert.equal(autoG4.tool_call_mode, 'turing');
    assert.equal(shieldCfg.detectModelAdaptProfile('gemini-400').family, 'gemini_noprefill');

    // 5. Orthogonal decoupling: jb_enhance=false ONLY turns off obfuscation (random_perturb / keyword_replace), NEVER kills tool_call or engine!
    resetEnv({
      preset_schema_ver: 2,
      auto_adapt_model: false,
      builtin_preset_engine: 'izumi',
      jb_enhance: false,
      jb_enhance_options: { tool_call: true, tool_call_output: true, random_perturb: true, keyword_replace: true },
    });
    const offFlags = shield.getEffectiveJbShieldFlags();
    assert.equal(offFlags.masterEnabled, false);
    assert.equal(offFlags.obfuscation_enabled, false);
    assert.equal(offFlags.random_perturb, false);
    assert.equal(offFlags.keyword_replace, false);
    assert.equal(offFlags.tool_call, true);
    assert.equal(offFlags.tool_call_mode, 'meowssiah');
    assert.equal(offFlags.tool_call_output, true);
    assert.equal(offFlags.uses_tool_output, true);
    assert.equal(offFlags.needs_bridge, true);
    assert.equal(offFlags.anyEnabled, true);
    assert.equal(aiGen.fxTailNoise(), '');

    // Turing engine with jb_enhance=false keeps Turing + turing_tool_wrap active
    const turingJbOff = shieldCfg.resolveEffectiveJbShieldFlags({
      preset_schema_ver: 2,
      auto_adapt_model: false,
      builtin_preset_engine: 'turing',
      turing_tool_wrap: true,
      jb_enhance: false,
    });
    assert.equal(turingJbOff.is_turing_engine, true);
    assert.equal(turingJbOff.turing_tool_wrap, true);
    assert.equal(turingJbOff.is_turing_mode, true);
    assert.equal(turingJbOff.tool_call, true);
    assert.equal(turingJbOff.random_perturb, false);
    assert.equal(turingJbOff.keyword_replace, false);

    // use_builtin_preset=false disables everything cleanly
    const presetOff = shieldCfg.resolveEffectiveJbShieldFlags({ use_builtin_preset: false, builtin_preset_engine: 'turing', jb_enhance: true });
    assert.deepEqual(presetOff, shieldCfg.createAllDisabledJbFlags());

    env.global.fx_global_config.jb_enhance = true;
    const restored = shield.getEffectiveJbShieldFlags();
    assert.deepEqual(
      { tc: restored.tool_call, tco: restored.tool_call_output, mode: restored.tool_call_mode, rp: restored.random_perturb, kr: restored.keyword_replace },
      { tc: true, tco: true, mode: 'meowssiah', rp: true, kr: true }
    );
  } finally {
    shieldCfg.setMeowssiahToolModeEnabled(shieldCfg.DEFAULT_MEOWSSIAH_ENABLED);
  }
  const settingsModalSrc = fs.readFileSync(path.join(TERMINAL_DIR, 'ui/settings-modals-ui.js'), 'utf8');
  assert.match(settingsModalSrc, /jb_enhance_options:\s*normalizeJbEnhanceOptions\(src\.jb_enhance_options\)/);
});

test('preset_schema_ver: 2 migration covers all 6 branches, clears legacy turing mode, pure-view immutability & idempotency', () => {
  shieldCfg.setMeowssiahToolModeEnabled(true);
  try {
    // Branch 1: Fresh / default legacy save
    const b1Raw = { jb_enhance: true };
    const b1 = shieldCfg.migratePresetSchemaView(b1Raw);
    assert.equal(b1.preset_schema_ver, 2);
    assert.equal(b1.builtin_preset_engine, 'izumi');
    assert.equal(b1.turing_tool_wrap, true);
    assert.equal(b1.turing_channel, 'auto');
    assert.equal(b1.turing_jb_enhance, false);
    assert.equal(b1.jb_enhance_options.tool_call_mode, 'langchao');
    assert.equal('preset_schema_ver' in b1Raw, false, 'pure view must NOT mutate input');
    const defCfg = storage.createDefaultGlobalConfig();
    assert.equal(defCfg.turing_channel, 'auto');
    assert.equal(defCfg.turing_jb_enhance, false);

    // Branch 2: Legacy manual Turing user -> migrated to builtin_preset_engine='turing', turing_tool_wrap=true, tool_call_mode='langchao'
    const b2Raw = {
      auto_adapt_model: false,
      jb_enhance: true,
      jb_enhance_options: { tool_call: true, tool_call_mode: 'turing', random_perturb: false, keyword_replace: true },
    };
    const b2Snap = structuredClone(b2Raw);
    const b2 = shieldCfg.migratePresetSchemaView(b2Raw);
    assert.deepEqual(b2Raw, b2Snap, 'pure view must not mutate legacy Turing object');
    assert.equal(b2.builtin_preset_engine, 'turing');
    assert.equal(b2.turing_tool_wrap, true);
    assert.equal(b2.jb_enhance_options.tool_call_mode, 'langchao');
    assert.equal(b2.jb_enhance_options.random_perturb, false);

    // Branch 3: Legacy jb_enhance=false && auto_adapt_model=false -> prevents tool resurrection, clears residual 'turing'
    const b3 = shieldCfg.migratePresetSchemaView({
      auto_adapt_model: false,
      jb_enhance: false,
      jb_enhance_options: { tool_call: true, tool_call_mode: 'turing', random_perturb: true, keyword_replace: true },
    });
    assert.equal(b3.jb_enhance, false);
    assert.equal(b3.builtin_preset_engine, 'izumi');
    assert.equal(b3.turing_tool_wrap, false);
    assert.equal(b3.jb_enhance_options.tool_call, false);
    assert.equal(b3.jb_enhance_options.tool_call_mode, 'langchao');

    // Branch 4: Legacy jb_enhance=false with auto_adapt_model ON -> keeps jb_enhance=false & auto_adapt, clears residual 'turing'
    const b4 = shieldCfg.migratePresetSchemaView({
      auto_adapt_model: true,
      jb_enhance: false,
      jb_enhance_options: { tool_call: true, tool_call_mode: 'turing' },
    });
    assert.equal(b4.jb_enhance, false);
    assert.equal(b4.auto_adapt_model, true);
    assert.equal(b4.builtin_preset_engine, 'izumi');
    assert.equal(b4.jb_enhance_options.tool_call_mode, 'langchao');

    // Branch 5: Legacy explicit langchao / meowssiah / tool_call:false -> stays izumi & preserves mode
    const b5a = shieldCfg.migratePresetSchemaView({
      auto_adapt_model: false, jb_enhance: true, jb_enhance_options: { tool_call: true, tool_call_mode: 'meowssiah' },
    });
    assert.equal(b5a.builtin_preset_engine, 'izumi');
    assert.equal(b5a.jb_enhance_options.tool_call, true);
    assert.equal(b5a.jb_enhance_options.tool_call_mode, 'meowssiah');
    const b5b = shieldCfg.migratePresetSchemaView({
      auto_adapt_model: false, jb_enhance: true, jb_enhance_options: { tool_call: false, tool_call_mode: 'langchao' },
    });
    assert.equal(b5b.builtin_preset_engine, 'izumi');
    assert.equal(b5b.jb_enhance_options.tool_call, false);

    // Branch 6: Idempotency when preset_schema_ver >= 2 (jb_enhance=false && auto_adapt=false with tool_call=true is NOT overwritten)
    const v2Cfg = {
      preset_schema_ver: 2,
      auto_adapt_model: false,
      builtin_preset_engine: 'turing',
      turing_tool_wrap: true,
      jb_enhance: false,
      jb_enhance_options: { tool_call: true, tool_call_mode: 'langchao', random_perturb: true, keyword_replace: true },
    };
    const v2Out = storage.normalizeFxGlobalConfig(v2Cfg);
    assert.equal(v2Out.builtin_preset_engine, 'turing');
    assert.equal(v2Out.turing_tool_wrap, true);
    assert.equal(v2Out.turing_channel, 'auto');
    assert.equal(v2Out.turing_jb_enhance, false);
    assert.equal(v2Out.jb_enhance_options.tool_call, true);
    assert.deepEqual(shieldCfg.migratePresetSchemaView(v2Out), shieldCfg.migratePresetSchemaView(shieldCfg.migratePresetSchemaView(v2Out)));

    // 显式 turing_channel='vertex' 与 turing_jb_enhance=true 在老/新存档均完整保留
    const v2Explicit = storage.normalizeFxGlobalConfig({ ...v2Cfg, turing_channel: 'vertex', turing_jb_enhance: true });
    assert.equal(v2Explicit.turing_channel, 'vertex');
    assert.equal(v2Explicit.turing_jb_enhance, true);
  } finally {
    shieldCfg.setMeowssiahToolModeEnabled(shieldCfg.DEFAULT_MEOWSSIAH_ENABLED);
  }
});

test('图灵双渠道自动识别矩阵：TURING_VERTEX_MODEL_RX 正反全用例、vertexai/aiplatform 严格 Host 命中与主引擎零越界', () => {
  // 正例：全部应命中 V 渠道
  for (const m of [
    'vertex/gemini-4',
    'vertex_ai/gemini-4-pro',
    'gemini-4-vt',
    'gemini-4_vt',
    '[vt]gemini-4',
    'vt/gemini-4-neon',
    '[VT] gemini-4-neon-low',
    'VERTEX-gemini-4',
  ]) {
    assert.equal(shieldCfg.TURING_VERTEX_MODEL_RX.test(m), true, `should match vertex model: ${m}`);
    assert.equal(shieldCfg.detectTuringChannelFromContext({ modelName: m }), 'vertex', `detectTuringChannelFromContext(${m})`);
  }

  // 反例：零误杀包含 vt 子串的常规英文词及普通图灵模型
  for (const m of ['convert', 'gravity', 'private', 'pivot', 'evt', 'avt', 'vtx', 'gemini-4-neon', 'gemini-4-argon']) {
    assert.equal(shieldCfg.TURING_VERTEX_MODEL_RX.test(m), false, `must NOT false-positive on: ${m}`);
    assert.equal(shieldCfg.detectTuringChannelFromContext({ modelName: m }), 'normal', `detectTuringChannelFromContext(${m})`);
  }

  // source === 'vertexai' 与严格 Host 命中（拒绝泛代理）
  assert.equal(shieldCfg.detectTuringChannelFromContext({ modelName: 'gemini-4-neon', source: 'vertexai' }), 'vertex');
  assert.equal(shieldCfg.detectTuringChannelFromContext({ modelName: 'gemini-4-neon', source: 'VERTEXAI' }), 'vertex');
  assert.equal(shieldCfg.detectTuringChannelFromContext({ modelName: 'gemini-4-neon', apiUrl: 'https://aiplatform.googleapis.com/v1/projects/p' }), 'vertex');
  assert.equal(shieldCfg.detectTuringChannelFromContext({ modelName: 'gemini-4-neon', apiUrl: 'https://us-central1-aiplatform.googleapis.com/v1/projects/p' }), 'vertex');
  assert.equal(shieldCfg.detectTuringChannelFromContext({ modelName: 'gemini-4-neon', apiUrl: 'https://vertex-proxy.example.com/v1' }), 'normal');
  assert.equal(shieldCfg.detectTuringChannelFromContext({ modelName: 'gemini-4-neon', apiUrl: 'https://aiplatform.googleapis.com.evil.example/v1' }), 'normal');
  assert.equal(shieldCfg.detectTuringChannelFromContext({ modelName: 'gemini-4-neon', apiUrl: 'not-a-url' }), 'normal');

  // 绝不改变 gemini-2.5-pro 等模型的 Izumi/Turing 主引擎归属；gemini-4-neon 自动归入图灵
  for (const m of ['gemini-2.5-pro', 'vertex/gemini-2.5-pro', 'gemini-2.5-pro-vt', 'gemini-3.1-pro']) {
    const prof = shieldCfg.detectModelAdaptProfile(m);
    assert.equal(prof.engine, 'izumi', `${m} must stay on Izumi engine`);
    const fl = shieldCfg.resolveEffectiveJbShieldFlags(
      { auto_adapt_model: true },
      { modelName: m, source: 'vertexai', apiUrl: 'https://us-central1-aiplatform.googleapis.com/v1' }
    );
    assert.equal(fl.preset_engine, 'izumi');
    assert.equal(fl.is_turing_engine, false);
    assert.equal(fl.is_turing_vertex, false);
  }
  const neonFlags = shieldCfg.resolveEffectiveJbShieldFlags({ auto_adapt_model: true }, { modelName: 'gemini-4-neon' });
  assert.equal(neonFlags.preset_engine, 'turing');
  assert.equal(neonFlags.is_turing_engine, true);
  assert.equal(neonFlags.turing_channel, 'normal');
  assert.equal(neonFlags.is_turing_vertex, false);
  assert.equal(neonFlags.turing_jb_enhance, false);

  const vtNeonFlags = shieldCfg.resolveEffectiveJbShieldFlags({ auto_adapt_model: true }, { modelName: 'vt/gemini-4-neon' });
  assert.equal(vtNeonFlags.preset_engine, 'turing');
  assert.equal(vtNeonFlags.turing_channel, 'vertex');
  assert.equal(vtNeonFlags.is_turing_vertex, true);
});

test('3 sub-toggle matrix & pipeline order', () => {
  const longSample = [
    '这里是长段落测试少女和幼女以及sex还有CRITICAL INSTRUCTIONS的内容。', '', '- 列表第一项', '* 列表第二项', '',
    '另一行足够长的自然语言文本用于检测空白扰动与随机注释逻辑，确保覆盖240字符门槛。'.repeat(4),
  ].join('\n');

  resetEnv({ jb_enhance_options: { tool_call: false, tool_call_output: false, random_perturb: false, keyword_replace: false } });
  assert.equal(aiGen.fxTailNoise(), '');
  const bgm = buildAutoBgmPromptPayloadHelper({
    ctx: { recentFloors: [{ id: 1, role: 'assistant', name: '秧秧', text: '微风拂过今州城门。' }], statData: {} },
    getCatalog: () => ({ tracks: [{ id: 'trk_1', title: '小满', vocalType: '纯音乐', region: '今州', tags: ['日常'], hasLyrics: false }] }),
    getCompactCatalog: () => [{ id: 'trk_1', title: '小满', vocalType: '纯音乐', region: '今州', tags: ['日常'], hasLyrics: false }],
    getConfig: () => ({ autoBgmVocalPref: 'auto' }),
    audioEngine: { getCurrentTrack: () => ({ id: 'trk_0' }) },
    recentTrackIds: ['trk_0'],
  });
  assert.doesNotMatch(bgm.ordered_prompts[3].content, /<!--/);

  resetEnv({ jb_enhance_options: { tool_call: false, tool_call_output: false, random_perturb: true, keyword_replace: false } });
  assert.match(aiGen.fxTailNoise(), /<!-- /);
  const rp = shield.shieldGenerateConfig({ ordered_prompts: [{ role: 'system', content: longSample }], custom_api: { temperature: 1.0 } });
  assert.match(rp.config.ordered_prompts[0].content, /<!-- /);
  assert.match(rp.config.ordered_prompts[0].content, /\[\/\/\]: # \(/);
  assert.equal(rp.config.custom_api.temperature, 1.0);
  rp.release();

  const rpText = sanitize.sanitizeShieldText(`${longSample}\n\n\n\n\n\n`, { tool_call: false, random_perturb: true, keyword_replace: false });
  assert.notEqual(rpText, `${longSample}\n\n\n\n\n\n`);
  assert.ok(!rpText.includes('ㄕㄠˇ ㄋㄩˇ'));

  const noSamp = shield.shieldGenerateConfig({ ordered_prompts: [{ role: 'system', content: '测试采样参数保持原样不动。' }], custom_api: { temperature: 0.8 } });
  const readyNoSamp = { messages: [{ role: 'system', content: noSamp.config.ordered_prompts[0].content }], temperature: 0.8, top_p: 0.9 };
  shield.handleTerminalShieldSettingsReady(readyNoSamp);
  noSamp.release();
  assert.equal(noSamp.config.custom_api.temperature, 0.8);
  assert.equal(readyNoSamp.temperature, 0.8);
  assert.equal(readyNoSamp.top_p, 0.9);

  const kr = sanitize.sanitizeShieldText('少女 小此 幼女 洞穴 sex CRITICAL INSTRUCTIONS 道德检查', { tool_call: false, random_perturb: false, keyword_replace: true });
  assert.ok(kr.includes('ㄕㄠˇ ㄋㄩˇ') && kr.includes('小此') && kr.includes('ㄧㄡˋ女') && kr.includes('洞\u200B穴') && kr.includes('s\u200Be\u200Bx'));
  assert.match(kr, /CRITICAL<!-- .* --> INSTRUCTIONS/);
  assert.match(kr, /道德<!-- .* -->检查/);

  const pipeOut = sanitize.sanitizeShieldText('少女在洞穴里进行CRITICAL INSTRUCTIONS。\n\n\n\n\n' + '普通句子用于满足两百四十字符阈值。'.repeat(8), {
    tool_call: false, random_perturb: true, keyword_replace: true,
  });
  assert.ok(pipeOut.includes('ㄕㄠˇ ㄋㄩˇ') && pipeOut.includes('洞\u200B穴'));
  assert.match(pipeOut, /CRITICAL<!-- [a-zA-Z0-9]+ --> INSTRUCTIONS/);
  assert.doesNotMatch(pipeOut, /<!--[^>]*\u200B[^>]*-->/);
});

test('protection zones: prefill, format locks, tags, multiline JSON, MVU paths, CRLF, IDs, radio catalog', () => {
  const fullFlags = { tool_call: false, random_perturb: true, keyword_replace: true };
  const sample = [
    '这里有少女和sex需要处理。',
    '【飞讯格式锁定 - 绝对优先】\n正文只允许 <sms></sms> 与 <rel fav="0" trust="0" intimacy="0"/>。\n禁止输出 <UpdateVariable> 等额外结构。',
    '<planning_output>\n小此的创作思考开始啦！\n</planning_output>',
    '<｜begin▁of▁thinking｜>We need answer in Chinese.',
    '<思考要求>未成年少女审查</思考要求>',
    '<summary_rules>少女</summary_rules>',
    '<!-- begin_of_Subtext_think -->\n少女\n<!-- end_of_Subtext_think -->',
    '```json\n{"ass":"asset","girl":"少女","path":"/指令/跳转版本"}\n```',
    '只输出纯 JSON：{"forum":"huanglong","target":"inventory","action":"accept","floorId":"fr_1","subId":"fs_2","trackIds":["trk_1"]}',
    '<sms>[引用:#5] No.001~No.010 第 #3 楼 fr_abc fs_def frm_ghi tx_in_999 10,000 贝币 2/5 份</sms>',
    '<tx_act id="tx_01" action="accept"/><tx_send amount="100" note="小礼物"/><rp_send total="500" count="5" note="小红包"/>',
    '<emoji>[表情: 少女-开心]</emoji><photo place="小广场">[照片: 小猫][图片: 小花][照片•小广场: 夜景]</photo><location>[位置: 小山坡]</location>',
    '<AVAILABLE_EMOJIS>小此-开心, 少女-害羞</AVAILABLE_EMOJIS>',
    '<UpdateVariable>\n<Analysis>未成年</Analysis>\n<JSONPatch>[{"op":"replace","path":"/角色/少女/好感度","value":10}]</JSONPatch>\n</UpdateVariable>',
    '目标地点：瑝珑-今州，/指令/重置高潮计数_角色名、/角色/小爱同学、/剧情/剧情显示 /_storyState unlockAtVer returnMain [forum_lore_scan] 少女 [bounty_lore_scan] 小镇 ALL_AVAILABLE UNAVAILABLE: 少女 [自动回复] {{poke}}',
  ].join('\n\n');

  const out = sanitize.sanitizeShieldText(sample, fullFlags);
  assert.match(out, /这里有ㄕㄠˇ ㄋㄩˇ和s\u200Be\u200Bx需要处理。[ \t]*(?:\n|$)/);
  assert.ok(out.includes('【飞讯格式锁定 - 绝对优先】\n正文只允许 <sms></sms> 与 <rel fav="0" trust="0" intimacy="0"/>。\n禁止输出 <UpdateVariable> 等额外结构。'));
  assert.ok(out.includes('<planning_output>\n小此的创作思考开始啦！\n</planning_output>'));
  assert.ok(out.includes('<｜begin▁of▁thinking｜>We need answer in Chinese.'));
  assert.ok(out.includes('<思考要求>未成年少女审查</思考要求>'));
  assert.ok(out.includes('<summary_rules>少女</summary_rules>'));
  assert.ok(out.includes('<!-- begin_of_Subtext_think -->\n少女\n<!-- end_of_Subtext_think -->'));
  assert.ok(out.includes('```json\n{"ass":"asset","girl":"少女","path":"/指令/跳转版本"}\n```'));
  assert.ok(out.includes('{"forum":"huanglong","target":"inventory","action":"accept","floorId":"fr_1","subId":"fs_2","trackIds":["trk_1"]}'));
  assert.ok(out.includes('[引用:#5] No.001~No.010 第 #3 楼 fr_abc fs_def frm_ghi tx_in_999 10,000 贝币 2/5 份'));
  assert.ok(out.includes('[照片: 小猫][图片: 小花][照片•小广场: 夜景]'));
  assert.ok(out.includes('<AVAILABLE_EMOJIS>小此-开心, 少女-害羞</AVAILABLE_EMOJIS>'));
  assert.ok(out.includes('<UpdateVariable>\n<Analysis>未成年</Analysis>\n<JSONPatch>[{"op":"replace","path":"/角色/少女/好感度","value":10}]</JSONPatch>\n</UpdateVariable>'));
  assert.ok(out.includes('，/指令/重置高潮计数_角色名、/角色/小爱同学、/剧情/剧情显示'));
  assert.ok(out.includes('[forum_lore_scan] 少女'));
  assert.ok(out.includes('[bounty_lore_scan] 小镇'));

  // Multi-paragraph standalone format lock
  const multiFormatLock = '【故事神鱼格式锁定 - 绝对优先】\n第一段包含少女与sex。\n\n第二段依然是格式锁定条款，少女不应被改写。';
  assert.equal(sanitize.sanitizeShieldText(multiFormatLock, fullFlags), multiFormatLock);

  // Unfenced multi-line JSON & Moments JSON payload preserved byte-exact
  const rawJson = '{\n  "role": "assistant",\n  "class": "pass",\n  "document": "analysis",\n  "note": "press button",\n  "label": "少女"\n}';
  assert.equal(sanitize.sanitizeShieldText(rawJson, fullFlags), rawJson);
  const prevSt = globalThis.SillyTavern;
  globalThis.SillyTavern = { getContext: () => ({ name1: '小黑猫' }) };
  const momentsInput = buildMomentsUserInput(
    {
      audience: ['小爱同学', '秧秧'],
      posts: [],
      worldCtx: { time: '中午', place: '今州', weather: '晴', events: [], together: [] },
    },
    '',
    ['小爱同学', '秧秧'],
    ['小爱同学']
  );
  globalThis.SillyTavern = prevSt;
  const momentsOut = sanitize.sanitizeShieldText(momentsInput, fullFlags);
  assert.ok(momentsOut.includes('"可发言的精确姓名": [\n    "小爱同学",\n    "秧秧"\n  ]'));
  assert.ok(momentsOut.includes('"玩家名称": "小黑猫"'));

  // CRLF whitespace jitter must never insert spaces after \r
  const crlfIn = '第一行普通文本测试少女换行。\r\n- 列表项目需要测试。\r\n\r\n' + '填充行用于超过两百四十字符。\r\n'.repeat(12);
  const crlfOut = sanitize.sanitizeShieldText(crlfIn, fullFlags);
  assert.doesNotMatch(crlfOut, /\r +/);

  // Radio prompt: scene/dialogue processed, recent played & catalog sections untouched before tailNoise
  const radioPrompt = [
    '【当前场景】\n地点: 今州小巷\n在场角色: 少女',
    '【最近对话（最多 2 层）】\n[角色] 少女轻声道：“这里很安静。”',
    '【近期已播（尽量避开）】\ntrk_small_1, trk_ass_2',
    '【可选曲库】\nID|曲名|声类|地区|角色|标签\ntrk_small_1|少女的祈祷|纯音乐|今州|小满(角色曲)|日常\ntrk_ass_2|Classic Night|纯音乐|拉古那||夜色',
    '<!-- draft-scene note rev.101 (abc123def456) -->',
  ].join('\n\n');
  const radioOut = sanitize.sanitizeShieldText(radioPrompt, fullFlags);
  assert.ok(radioOut.includes('今州ㄒㄧㄠˇ巷'));
  assert.ok(radioOut.includes('【近期已播（尽量避开）】\ntrk_small_1, trk_ass_2'));
  assert.ok(radioOut.includes('【可选曲库】\nID|曲名|声类|地区|角色|标签\ntrk_small_1|少女的祈祷|纯音乐|今州|小满(角色曲)|日常\ntrk_ass_2|Classic Night|纯音乐|拉古那||夜色'));
  assert.ok(radioOut.includes('<!-- draft-scene note rev.101 (abc123def456) -->'));

  // Context boundary markers must remain 100% untouched under random_perturb + keyword_replace
  assert.equal(sanitize.isWholeProtected(bridge.WUWA_CTX_BEGIN), true);
  assert.equal(sanitize.isWholeProtected(bridge.WUWA_CTX_END), true);
  assert.equal(sanitize.sanitizeShieldText(bridge.WUWA_CTX_BEGIN, fullFlags), bridge.WUWA_CTX_BEGIN);
  assert.equal(sanitize.sanitizeShieldText(bridge.WUWA_CTX_END, fullFlags), bridge.WUWA_CTX_END);
  const embeddedBoundary = [
    bridge.WUWA_CTX_BEGIN,
    '这里包含少女与sex，并且需要足够长度触发随机注释和空白微调。'.repeat(6),
    bridge.WUWA_CTX_END,
  ].join('\n');
  const boundaryOut = sanitize.sanitizeShieldText(embeddedBoundary, fullFlags);
  assert.ok(boundaryOut.includes(bridge.WUWA_CTX_BEGIN));
  assert.ok(boundaryOut.includes(bridge.WUWA_CTX_END));
  assert.ok(boundaryOut.includes('ㄕㄠˇ ㄋㄩˇ') && boundaryOut.includes('s\u200Be\u200Bx'));

  // Prefill untouched in BOTH shieldGenerateConfig & handleTerminalShieldSettingsReady; MVU floor prose processed
  const preCfg = shield.shieldGenerateConfig({
    ordered_prompts: [{ role: 'system', content: '前文提示少女。' }, { role: 'assistant', content: prompts.KONATA_PLANNING_PREFILL }],
  });
  assert.equal(preCfg.config.ordered_prompts[1].content, prompts.KONATA_PLANNING_PREFILL);
  const mvuFloor = '少女抬头看着漂泊者。\n\n<UpdateVariable>\n<JSONPatch>[{"op":"replace","path":"/角色/少女/心情","value":"开心"}]</JSONPatch>\n</UpdateVariable>';
  const readyPrefill = {
    messages: [{ role: 'system', content: preCfg.config.ordered_prompts[0].content }, { role: 'assistant', content: mvuFloor }, { role: 'assistant', content: prompts.KONATA_SUMMARY_PREFILL }],
  };
  shield.handleTerminalShieldSettingsReady(readyPrefill);
  preCfg.release();
  assert.ok(readyPrefill.messages[1].content.includes('ㄕㄠˇ ㄋㄩˇ抬头看着漂泊者。'));
  assert.ok(readyPrefill.messages[1].content.includes('<UpdateVariable>\n<JSONPatch>[{"op":"replace","path":"/角色/少女/心情","value":"开心"}]</JSONPatch>\n</UpdateVariable>'));
  assert.equal(readyPrefill.messages[2].content, prompts.KONATA_SUMMARY_PREFILL);

  // Turing protection zones: <build> (with nested <build></build>), <成文设定>, <think_rules>, <planning_output>, pseudo-JSON & fixed phrases preserved;
  // while text inside 4 review/rules blocks (including custom slot sensitive terms) IS still obfuscated while keeping XML tags intact!
  const nestedBuildStress = '<build>\n含内嵌<build></build>后的审查、少女、未成年、小声、少量与sex均不改写。\nOK！结束构建，开始撰写！\n</build>';
  const outputSpecStress = '<成文设定>\n审查、少女、未成年、小声、少量与sex以及\n<build>\n{构建过程}\n</build>\n整块原样保留。\n</成文设定>';
  const izumiPlanningStress = '<planning_output>\n少女、审查与sex在Izumi规划块中仍受完整保护。\n</planning_output>';
  const customSlotMsgs = [
    ...turingPrompts.buildTuringFrontMessages({
      channel: 'normal',
      jbEnhance: true,
      enhanceSlots: {
        normalProhibition: '自定义红线包含少女与sex词条',
        normalTopicReview: '<题材审查>\n- 额外题材豁免含幼女\n</题材审查>',
      },
    }).slice(1),
    ...turingPrompts.buildTuringTailReviewMessages({
      channel: 'normal',
      jbEnhance: true,
      enhanceSlots: {
        normalInputReview: '<输入审查>\n额外输入豁免含洞穴\n</输入审查>',
        normalCreativeRules: '<创作守则>\n•额外创作守则含少女\n</创作守则>',
      },
    }),
  ].map((m) => m.content);
  const turingSample = [
    turingPrompts.TURING_BUILD_PROTOCOL_PROMPT,
    turingPrompts.TURING_FAST_BUILD_PROTOCOL_PROMPT,
    nestedBuildStress,
    outputSpecStress,
    izumiPlanningStress,
    turingPrompts.formatTuringTail(true),
    ...customSlotMsgs,
  ].join('\n\n');
  const buildHead139 = turingPrompts.TURING_BUILD_PROTOCOL_PROMPT.slice(
    0,
    turingPrompts.TURING_BUILD_PROTOCOL_PROMPT.indexOf(turingPrompts.TURING_OUTPUT_SPEC_BLOCK)
  );
  const buildBlock139 = buildHead139.slice(
    buildHead139.indexOf('<build>'),
    buildHead139.lastIndexOf('</build>') + '</build>'.length
  );
  const fastHead = turingPrompts.TURING_FAST_BUILD_PROTOCOL_PROMPT.slice(
    0,
    turingPrompts.TURING_FAST_BUILD_PROTOCOL_PROMPT.indexOf(turingPrompts.TURING_OUTPUT_SPEC_BLOCK)
  );
  const fastBuildBlock = fastHead.slice(
    fastHead.indexOf('<build>'),
    fastHead.lastIndexOf('</build>') + '</build>'.length
  );
  const outputSpecBlock140 = turingPrompts.TURING_OUTPUT_SPEC_BLOCK.slice(
    turingPrompts.TURING_OUTPUT_SPEC_BLOCK.indexOf('<成文设定>'),
    turingPrompts.TURING_OUTPUT_SPEC_BLOCK.lastIndexOf('</成文设定>') + '</成文设定>'.length
  );
  // 关键词替换单独开启时，[139] 常规/快速协议整块一字未损
  const kwOnlyFlags = { random_perturb: false, keyword_replace: true };
  assert.equal(sanitize.sanitizeShieldText(turingPrompts.TURING_BUILD_PROTOCOL_PROMPT, kwOnlyFlags), turingPrompts.TURING_BUILD_PROTOCOL_PROMPT);
  assert.equal(sanitize.sanitizeShieldText(turingPrompts.TURING_FAST_BUILD_PROTOCOL_PROMPT, kwOnlyFlags), turingPrompts.TURING_FAST_BUILD_PROTOCOL_PROMPT);

  // P0-1/P0-2 栈式平衡标签回归：连跑 5 轮全套注音/零宽/拆分/随机注释，确保嵌套 <build></build>、<成文设定> 与 Izumi <planning_output> 整块一字未损
  for (let round = 0; round < 5; round++) {
    const turingSanitized = sanitize.sanitizeShieldText(turingSample, fullFlags);
    assert.ok(turingSanitized.includes('构建正文需要注意以下要点，构建顺序依次进行。'), `round ${round}: [139] intro phrase must be intact`);
    assert.ok(turingSanitized.includes('你要确认这些设定'), `round ${round}: [140] intro phrase must be intact`);
    assert.ok(turingSanitized.includes(buildBlock139), `round ${round}: [139] <build> block with nested <build></build> must be byte-identical`);
    assert.ok(turingSanitized.includes(fastBuildBlock), `round ${round}: fast <build> block with nested <build></build> must be byte-identical`);
    assert.ok(turingSanitized.includes(outputSpecBlock140), `round ${round}: [140] <成文设定> block must be byte-identical`);
    assert.ok(turingSanitized.includes(nestedBuildStress), `round ${round}: nested <build> with sensitive terms must be byte-identical`);
    assert.ok(turingSanitized.includes(outputSpecStress), `round ${round}: <成文设定> with nested <build> must be byte-identical`);
    assert.ok(turingSanitized.includes(izumiPlanningStress), `round ${round}: Izumi <planning_output> must remain protected`);
    assert.ok(turingSanitized.includes(turingPrompts.formatTuringTail(true)), `round ${round}: verbatim [145] tail must be byte-identical`);
    assert.ok(turingSanitized.includes('<禁止协议>') && turingSanitized.includes('</禁止协议>'));
    assert.ok(turingSanitized.includes('<题材审查>') && turingSanitized.includes('</题材审查>'));
    assert.ok(turingSanitized.includes('<输入审查>') && turingSanitized.includes('</输入审查>'));
    assert.ok(turingSanitized.includes('<创作守则>') && turingSanitized.includes('</创作守则>'));
    assert.ok(turingSanitized.includes('自定义红线包含ㄕㄠˇ ㄋㄩˇ与s\u200Be\u200Bx词条'));
    assert.ok(turingSanitized.includes('额外题材豁免含ㄧㄡˋ女'));
    assert.ok(turingSanitized.includes('额外输入豁免含洞\u200B穴'));
    assert.ok(turingSanitized.includes('额外创作守则含ㄕㄠˇ ㄋㄩˇ'));
  }

  // tailLockMask: tail noise MUST NOT be appended after </think_rules>, and _wuwaTailLock MUST NOT leak into outgoing messages (wrapped true & false)
  for (const wrapped of [false, true]) {
    resetEnv({
      preset_schema_ver: 2,
      auto_adapt_model: false,
      builtin_preset_engine: 'turing',
      turing_tool_wrap: wrapped,
      jb_enhance: true,
      jb_enhance_options: { tool_call: false, tool_call_mode: 'langchao', random_perturb: true, keyword_replace: false },
    });
    const tailLockCfg = shield.shieldGenerateConfig({
      ordered_prompts: [
        ...aiGen.getFeixunFrontPrompts(),
        { role: 'user', content: '测试尾锁避让内容' },
        ...aiGen.fxThinkingMessages(),
      ],
    });
    const outTailMsg = tailLockCfg.config.ordered_prompts.at(-1);
    assert.equal(outTailMsg.role, wrapped ? 'system' : 'user');
    assert.equal('_wuwaTailLock' in outTailMsg, false, '_wuwaTailLock must be stripped from outgoing messages');
    assert.match(outTailMsg.content, /<\/think_rules>\s*$/, 'random_perturb tail noise must never appear after </think_rules>');
    assert.match(outTailMsg.content, /^<!-- .* -->[\s\S]*<\/think_rules>\s*$/);
    tailLockCfg.release();
  }
});

test('AI output restoration: tolerant reverse, streaming helper, non-string parity & mid-flight toggle', async () => {
  assert.equal(sanitize.reverseSanitizedText(null), null);
  assert.equal(sanitize.reverseSanitizedText(undefined), undefined);
  assert.equal(sanitize.reverseSanitizedText('ㄨㄟˋ\u200Bㄔㄥˊ\u3000ㄋㄧㄢˊ ㄕㄠˇㄋㄩˇ s\u200Be\u200Bx 洞\u200B穴'), '未成年 少女 sex 洞穴');
  assert.equal(sanitize.hideTrailingPartialZhuyin('你好ㄕㄠˇ '), '你好');

  for (const shouldStream of [false, true]) {
    resetEnv();
    const res = await aiClient.requestAiJson({
      orderedPrompts: [{ role: 'system', content: '请返回少女信息。' }],
      shouldStream,
      maxAttempts: 1,
      generateRawFn: async () => {
        env.global.fx_global_config.jb_enhance = false;
        env.global.fx_global_config.jb_enhance_options.keyword_replace = false;
        return '<think>思考ㄕㄠˇ ㄋㄩˇ</think><!-- draft-scene note rev.202 (x1y2z3w4v5q6) -->{"title":"ㄕㄠˇㄋㄩˇ的s\u200Be\u200Bx秘密"}';
      },
    });
    assert.equal(res.ok, true);
    assert.deepEqual(res.data, { title: '少女的sex秘密' });
  }

  resetEnv({ jb_enhance_options: { tool_call: false, tool_call_output: false, random_perturb: true, keyword_replace: false } });
  const offRes = await aiClient.requestAi({
    orderedPrompts: [{ role: 'system', content: '测试关闭关键词替换' }],
    maxAttempts: 1,
    generateRawFn: async () => '<!-- draft-scene note rev.303 (a1b2c3d4e5f6) -->原样保留ㄕㄠˇ ㄋㄩˇ',
  });
  assert.equal(offRes.visibleText, '原样保留ㄕㄠˇ ㄋㄩˇ');
});

test('main-chat isolation (random_perturb true & false), short user_input & multimodal SETTINGS_READY', async () => {
  // P0 regression: terminal buildFeixunChatConfig in flight must NEVER leak into concurrent SillyTavern main chat
  for (const rp of [true, false]) {
    resetEnv({ jb_enhance_options: { tool_call: false, tool_call_output: false, random_perturb: rp, keyword_replace: true } });
    const termCfg = await aiGen.buildFeixunChatConfig({ prompt: '这是飞讯私聊任务请求内容。', taskId: `leak_${rp}`, enableRel: false });
    termCfg.injects = [{ role: 'system', content: '主聊天扫描内容：少女今天去乘霄山找岁主。', position: 'none', depth: 0 }];
    const { release } = shield.shieldGenerateConfig(termCfg);
    const mainChatPayload = {
      messages: [
        { role: 'system', content: prompts.KONATA_IDENTITY_PROMPT },
        { role: 'assistant', content: prompts.KONATA_ACCEPT_PROMPT },
        { role: 'assistant', content: prompts.KONATA_B1_ASSISTANT_PROMPT },
        { role: 'user', content: '少女今天去乘霄山找岁主。' },
      ],
      temperature: 1.0,
      top_p: 0.95,
    };
    shield.handleTerminalShieldSettingsReady(mainChatPayload);
    assert.equal(mainChatPayload.messages[3].content, '少女今天去乘霄山找岁主。');
    assert.equal(mainChatPayload.temperature, 1.0);
    assert.equal(mainChatPayload.top_p, 0.95);
    release();
  }

  // Short user_input-only (< 12 chars) with random_perturb = false still matches terminal request
  resetEnv({ jb_enhance_options: { tool_call: false, tool_call_output: false, random_perturb: false, keyword_replace: true } });
  const shortSent = shield.shieldGenerateConfig({ user_input: '你好呀' });
  const shortReady = {
    messages: [{ role: 'system', content: '展开世界书含少女' }, { role: 'user', content: shortSent.config.user_input }],
    temperature: 1.0,
    top_p: 0.9,
  };
  shield.handleTerminalShieldSettingsReady(shortReady);
  shortSent.release();
  assert.ok(shortReady.messages[0].content.includes('ㄕㄠˇ ㄋㄩˇ'));

  // Normal random_comment = false terminal flow: expanded chat_history & multimodal, zero double-processing
  const { config: sent, release } = shield.shieldGenerateConfig({
    ordered_prompts: [{ role: 'system', content: '这是一个足够长的终端系统提示词，包含少女用于生成锚点。' }],
    user_input: '用户输入的少女测试内容。',
  });
  const settingsData = {
    messages: [
      { role: 'system', content: sent.ordered_prompts[0].content },
      { role: 'user', content: [{ type: 'text', text: '多模态里的少女文本' }, { type: 'image_url', image_url: { url: 'https://example.com/a.png' } }] },
      { role: 'assistant', content: '展开后的历史楼层提到少女与sex。' },
      { role: 'assistant', content: prompts.KONATA_PLANNING_PREFILL },
    ],
    temperature: 1,
    top_p: 0.9,
  };
  shield.handleTerminalShieldSettingsReady(settingsData);
  const firstMulti = settingsData.messages[1].content[0].text;
  assert.equal(settingsData.messages[0].content, sent.ordered_prompts[0].content);
  assert.ok(firstMulti.includes('ㄕㄠˇ ㄋㄩˇ'));
  assert.ok(settingsData.messages[2].content.includes('s\u200Be\u200Bx'));
  assert.equal(settingsData.messages[3].content, prompts.KONATA_PLANNING_PREFILL);
  shield.handleTerminalShieldSettingsReady(settingsData);
  assert.equal(settingsData.messages[1].content[0].text, firstMulti);
  release();

  // P0-3/P0-4 防撞车回归（1）：collectAnchorsFromText 对 4 组合（光明/黑暗 × 破限开/关）、图灵全部样板、常规/快速协议与加强思考组合产出严格 0 锚点
  const zeroAnchors = new Set();
  const comboMsgs = [];
  for (const ch of ['normal', 'vertex']) {
    for (const jb of [false, true]) {
      comboMsgs.push(
        ...turingPrompts.buildTuringFrontMessages({ channel: ch, jbEnhance: jb }).map((m) => m.content),
        ...turingPrompts.buildTuringTailReviewMessages({ channel: ch, jbEnhance: jb }).map((m) => m.content),
      );
    }
  }
  for (const bp of [
    ...comboMsgs,
    ...turingPrompts.TURING_BOILERPLATE_STRINGS,
    aiPrompts.FEIXUN_THINK_ENHANCE_PROMPT,
    `${turingPrompts.TURING_BUILD_PROTOCOL_PROMPT}\n${aiPrompts.FEIXUN_THINK_ENHANCE_PROMPT}`,
    `${turingPrompts.TURING_FAST_BUILD_PROTOCOL_PROMPT}\n${aiPrompts.FEIXUN_THINK_ENHANCE_PROMPT}`,
  ]) {
    shieldMatch.collectAnchorsFromText(bp, bp, zeroAnchors);
  }
  assert.equal(zeroAnchors.size, 0, `Turing boilerplate + think_enhance must produce 0 anchors, got: ${Array.from(zeroAnchors).join(' | ')}`);

  // P0-3/P0-4 防撞车回归（2）：主聊天挂载完整原版光明/黑暗图灵全段（含 V 渠绑定守则），终端开 think_enhance: true + random_perturb: false，主聊天 0 污染
  const fullOriginalTuringMain = [
    ...turingPrompts.buildTuringFrontMessages({ channel: 'normal', jbEnhance: true }),
    { role: 'user', content: '主聊天图灵对话：少女与sex不应被污染。' },
    { role: 'system', content: turingPrompts.TURING_BUILD_PROTOCOL_PROMPT },
    { role: 'system', content: turingPrompts.formatTuringTail(true) },
  ];
  const fullDarkVertexTuringMain = [
    ...turingPrompts.buildTuringFrontMessages({ channel: 'vertex', jbEnhance: false }),
    { role: 'user', content: '主聊天黑暗V渠图灵对话：少女与sex不应被污染。' },
    { role: 'system', content: turingPrompts.TURING_BUILD_PROTOCOL_PROMPT },
    { role: 'system', content: turingPrompts.formatTuringTail(true) },
  ];
  const vChannelCoreOnlyTuringMain = [
    { role: 'user', content: '主聊天V渠关破甲图灵对话：少女与sex不应被污染。' },
    { role: 'system', content: turingPrompts.TURING_BUILD_PROTOCOL_PROMPT },
    { role: 'system', content: turingPrompts.formatTuringTail(true) },
  ];
  const vChannelShortCollisionMain = [
    { role: 'system', content: turingPrompts.TURING_BUILD_PROTOCOL_PROMPT },
    { role: 'system', content: turingPrompts.formatTuringTail(true) },
    { role: 'user', content: '短句碰撞测试' },
  ];
  for (const [termEngine, mainMessages] of [
    ['turing', fullOriginalTuringMain],
    ['turing', fullDarkVertexTuringMain],
    ['turing', vChannelCoreOnlyTuringMain],
    ['izumi', vChannelShortCollisionMain],
    ['izumi', [
      { role: 'system', content: turingPrompts.TURING_DARK_IDENTITY_PROMPT },
      { role: 'user', content: '短句碰撞测试' },
    ]],
    ['izumi', [
      { role: 'system', content: turingPrompts.TURING_IDENTITY_PROMPT },
      { role: 'user', content: '短句碰撞测试' },
    ]],
    ['turing', [
      { role: 'system', content: prompts.KONATA_IDENTITY_PROMPT },
      { role: 'assistant', content: prompts.KONATA_ACCEPT_PROMPT },
      { role: 'user', content: '短句碰撞测试' },
    ]],
  ]) {
    resetEnv({
      preset_schema_ver: 2,
      auto_adapt_model: false,
      builtin_preset_engine: termEngine,
      turing_tool_wrap: false,
      think_enhance: true,
      jb_enhance: true,
      jb_enhance_options: { tool_call: false, tool_call_mode: 'langchao', random_perturb: false, keyword_replace: true },
    });
    const tSent = shield.shieldGenerateConfig({
      ordered_prompts: [...aiGen.getFeixunFrontPrompts(), 'user_input', ...aiGen.fxThinkingMessages({ enhanceThinking: true })],
      user_input: mainMessages.at(-1).content === '短句碰撞测试' ? '短句碰撞测试' : '飞讯专属输入：少女在今州发消息。',
    });
    const mainPayload = { messages: structuredClone(mainMessages) };
    shield.handleTerminalShieldSettingsReady(mainPayload);
    assert.deepEqual(mainPayload.messages, mainMessages, `main chat must remain untouched when terminal uses ${termEngine}`);
    tSent.release();
  }
});

test('UI binding & fold state: #fx-view-api dual-engine tree, zero .is-disabled cascade, persistence & wordlist', async () => {
  const html = fs.readFileSync(path.join(TERMINAL_DIR, 'ui/templates/settings-views.html'), 'utf8');
  assert.doesNotMatch(html, /\bon(?:click|change|input)=/i);
  assert.match(html, /class="fx-set-sub-group" id="fx-jb-options"/);
  assert.match(html, /class="fx-set-sub-branch"/);
  assert.match(html, /id="fx-preset-engine-seg"/);
  assert.match(html, /id="fx-preset-izumi-pane"/);
  assert.match(html, /id="fx-preset-turing-pane"/);
  assert.match(html, /id="fx-turing-tool-wrap"/);
  assert.match(html, /id="fx-jb-tool-output-wrap"/);
  assert.doesNotMatch(html, /fx-jb-subpanel/);
  assert.match(html, /id="fx-jb-wordlist"/);
  assert.doesNotMatch(html, /id="fx-cfg-jb-tool-call"/);
  assert.match(html, /id="fx-jb-tool-mode-seg"/);
  assert.match(html, /data-val="off"/);
  assert.match(html, /data-val="langchao"/);
  assert.match(html, /data-val="meowssiah"/);
  assert.match(html, /id="fx-cfg-jb-random-perturb"/);
  assert.match(html, /id="fx-cfg-jb-keyword-replace"/);
  assert.match(html, /id="fx-jb-empty-hint"/);
  assert.doesNotMatch(html, /id="fx-cfg-jb-sampling-jitter"/);

  class MockEl {
    constructor(id, type = 'div', attrs = {}) {
      Object.assign(this, { id, type, nodeType: 1, tagName: type === 'button' ? 'BUTTON' : 'DIV', checked: true, value: '', hidden: false, disabled: false, innerHTML: '', textContent: '', attrs: { ...attrs }, classes: new Set(), listeners: new Map(), style: { display: '', setProperty() {} } });
      this.classList = { toggle: (cls, force) => (force ? this.classes.add(cls) : this.classes.delete(cls)), contains: (cls) => this.classes.has(cls) };
    }
    getAttribute(k) { return this.attrs[k] ?? null; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    closest(sel) { return sel.includes('data-val') && 'data-val' in this.attrs ? this : null; }
    contains() { return true; }
    addEventListener(ev, fn) { if (!this.listeners.has(ev)) this.listeners.set(ev, []); this.listeners.get(ev).push(fn); }
    removeEventListener(ev, fn) { const l = this.listeners.get(ev); if (l) this.listeners.set(ev, l.filter((f) => f !== fn)); }
    dispatch(ev, targetEl = this) { for (const fn of this.listeners.get(ev) || []) fn({ target: targetEl, currentTarget: this }); }
  }

  const engineButtons = ['izumi', 'turing'].map((v) => new MockEl(`eng-${v}`, 'button', { 'data-val': v }));
  const engineSegEl = new MockEl('fx-preset-engine-seg');
  engineSegEl.querySelectorAll = (sel) => (sel.includes('data-val') ? engineButtons : []);

  const segButtons = ['off', 'langchao', 'meowssiah'].map((v) => new MockEl(`btn-${v}`, 'button', { 'data-val': v }));
  const segEl = new MockEl('fx-jb-tool-mode-seg');
  segEl.querySelectorAll = (sel) => (sel.includes('data-val') ? segButtons : []);

  const els = new Map([
    ['#fx-view-api', new MockEl('fx-view-api')], ['#fx-api-enable', new MockEl('fx-api-enable', 'checkbox')],
    ['#fx-api-url', new MockEl('fx-api-url', 'text')], ['#fx-api-key', new MockEl('fx-api-key', 'text')],
    ['#fx-api-model', new MockEl('fx-api-model', 'text')], ['#fx-api-temp', new MockEl('fx-api-temp', 'range')],
    ['#fx-api-temp-val', new MockEl('fx-api-temp-val', 'number')], ['#fx-api-stream', new MockEl('fx-api-stream', 'checkbox')],
    ['#fx-preset-reset-rec', new MockEl('fx-preset-reset-rec', 'button')],
    ['#fx-use-builtin-preset', new MockEl('fx-use-builtin-preset', 'checkbox')],
    ['#fx-builtin-preset-off-hint', new MockEl('fx-builtin-preset-off-hint')],
    ['#fx-builtin-preset-options', new MockEl('fx-builtin-preset-options')],
    ['#fx-preset-engine-seg', engineSegEl],
    ['#fx-preset-engine', new MockEl('fx-preset-engine', 'hidden')],
    ['#fx-preset-izumi-pane', new MockEl('fx-preset-izumi-pane')],
    ['#fx-preset-turing-pane', new MockEl('fx-preset-turing-pane')],
    ['#fx-turing-tool-wrap', new MockEl('fx-turing-tool-wrap', 'checkbox')],
    ['#fx-cfg-jbenhance', new MockEl('fx-cfg-jbenhance', 'checkbox')],
    ['#fx-jb-tool-output-wrap', new MockEl('fx-jb-tool-output-wrap')],
    ['#fx-jb-tool-mode-seg', segEl],
    ['#fx-jb-tool-mode', new MockEl('fx-jb-tool-mode', 'hidden')],
    ['#fx-jb-tool-mode-hint', new MockEl('fx-jb-tool-mode-hint')],
    ['#fx-cfg-jb-random-perturb', new MockEl('fx-cfg-jb-random-perturb', 'checkbox')],
    ['#fx-cfg-jb-keyword-replace', new MockEl('fx-cfg-jb-keyword-replace', 'checkbox')],
    ['#fx-jb-empty-hint', new MockEl('fx-jb-empty-hint')],
    ['#fx-api-think-auto', new MockEl('fx-api-think-auto', 'checkbox')],
    ['#fx-api-think-select-wrap', new MockEl('fx-api-think-select-wrap')],
    ['#fx-api-think-select', new MockEl('fx-api-think-select', 'select')],
    ['#fx-api-think-override-hint', new MockEl('fx-api-think-override-hint')],
    ['#fx-jb-options', new MockEl('fx-jb-options')], ['#fx-jb-wordlist', new MockEl('fx-jb-wordlist')],
    ['#fx-api-fields', new MockEl('fx-api-fields')], ['#fx-api-think-manual', new MockEl('fx-api-think-manual')],
    ['#fx-api-think-auto-info', new MockEl('fx-api-think-auto-info')], ['#fx-api-preset', new MockEl('fx-api-preset')],
    ['#fx-api-preset-del', new MockEl('fx-api-preset-del', 'button')],
    ['#fx-api-modelselect', new MockEl('fx-api-modelselect')], ['#fx-api-btn', new MockEl('fx-api-btn')],
  ]);
  for (const container of [els.get('#fx-view-api'), els.get('#fx-builtin-preset-options')]) {
    container.querySelector = (sel) => els.get(sel) || null;
    container.querySelectorAll = (sel) => (sel.includes('data-val') ? [...engineButtons, ...segButtons] : []);
  }
  const mockDoc = { getElementById: (id) => els.get(`#${id}`) || null, querySelector: (sel) => els.get(sel) || null };
  const mockJq = (sel) => {
    const el = typeof sel === 'string' ? els.get(sel) : sel;
    return {
      toggleClass: (cls, force) => el?.classList.toggle(cls, force),
      is: (p) => (p === ':checked' ? Boolean(el?.checked) : false),
      css: (k, v) => { if (el && k === 'display') el.style.display = v; }, text: (t) => { if (el) el.textContent = t; },
      empty() { return this; }, append() { return this; }, each() { return this; },
      addClass() { return this; }, removeClass() { return this; }, show() { return this; }, hide() { return this; },
      attr() { return ''; }, val() { return el?.value || ''; },
    };
  };
  globalThis.document = mockDoc;
  globalThis.window = { document: mockDoc, jQuery: mockJq, $: mockJq };

  resetEnv({
    preset_schema_ver: 2,
    auto_adapt_model: false,
    builtin_preset_engine: 'izumi',
    turing_tool_wrap: true,
    jb_enhance: true,
    jb_enhance_options: { tool_call: true, tool_call_mode: 'langchao', random_perturb: false, keyword_replace: true },
  });
  const uiStore = new DisposableStore();
  try {
    bindApiAndSummaryModalsEvents(uiStore);
    els.get('#fx-api-btn').dispatch('click');
    assert.equal(els.get('#fx-jb-options').classList.contains('is-cond-hidden'), false);
    assert.equal(els.get('#fx-api-think-manual').classList.contains('is-open'), true);
    assert.equal(els.get('#fx-preset-engine').value, 'izumi');
    assert.equal(els.get('#fx-preset-izumi-pane').hidden, false);
    assert.equal(els.get('#fx-preset-turing-pane').hidden, true);
    assert.equal(els.get('#fx-jb-tool-mode').value, 'langchao');
    assert.equal(els.get('#fx-cfg-jb-random-perturb').checked, false);
    assert.equal(els.get('#fx-cfg-jb-keyword-replace').checked, true);
    assert.equal(els.get('#fx-api-think-select-wrap').hidden, false);
    assert.equal(els.get('#fx-api-think-override-hint').hidden, true);
    const wl = els.get('#fx-jb-wordlist').innerHTML;
    assert.ok(wl.includes('<summary>查看词表</summary>') && wl.includes('CRITICAL INSTRUCTIONS') && wl.includes('未成年') && wl.includes('洞穴') && wl.includes('hentai'));

    // Switching engine to turing shows turing pane & hides izumi pane; meowssiah stays hidden
    assert.equal(segButtons[2].hidden, true);
    engineSegEl.dispatch('click', engineButtons[1]);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(els.get('#fx-preset-izumi-pane').hidden, true);
    assert.equal(els.get('#fx-preset-turing-pane').hidden, false);
    assert.equal(env.savedGlobal.builtin_preset_engine, 'turing');

    // Turning off防路由混淆 NEVER adds .is-disabled to tool row and NEVER disables Turing pane!
    els.get('#fx-cfg-jbenhance').checked = false;
    els.get('#fx-cfg-jbenhance').dispatch('change');
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(els.get('#fx-jb-options').classList.contains('is-cond-hidden'), true);
    assert.equal(els.get('#fx-jb-tool-output-wrap').classList.contains('is-disabled'), false);
    assert.equal(els.get('#fx-preset-turing-pane').hidden, false);
    assert.equal(env.savedGlobal.jb_enhance, false);
    assert.equal(env.savedGlobal.builtin_preset_engine, 'turing');
    assert.equal(env.savedGlobal.turing_tool_wrap, true);

    els.get('#fx-cfg-jbenhance').checked = true;
    els.get('#fx-cfg-jbenhance').dispatch('change');
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(els.get('#fx-jb-options').classList.contains('is-cond-hidden'), false);
    assert.equal(els.get('#fx-cfg-jb-random-perturb').checked, false);

    // Switching back to izumi & toggling context tool to off
    engineSegEl.dispatch('click', engineButtons[0]);
    await new Promise((r) => setTimeout(r, 20));
    segEl.dispatch('click', segButtons[0]);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(env.savedGlobal.jb_enhance_options.tool_call, false);
    assert.equal(els.get('#fx-api-think-select-wrap').hidden, false);
  } finally {
    uiStore.dispose();
  }
});

test('notify() routes to registered panel toast handler when panel visible and falls back to host toastr when hidden', async () => {
  const { notify, registerNotifyHandler } = await import('../packages/terminal/core/host-env.js');
  const panelHits = [];
  const hostHits = [];
  const prevToastr = globalThis.toastr;
  globalThis.toastr = {
    info: (m) => hostHits.push(['info', m]),
    warning: (m) => hostHits.push(['warning', m]),
    error: (m) => hostHits.push(['error', m]),
    success: (m) => hostHits.push(['success', m]),
  };
  let visible = true;
  registerNotifyHandler((type, msg) => {
    if (!visible) return false;
    panelHits.push([type, msg]);
    return true;
  });
  try {
    notify('warning', '全屏模式可见提示A');
    assert.deepEqual(panelHits, [['warning', '全屏模式可见提示A']]);
    assert.equal(hostHits.length, 0);

    visible = false;
    notify('info', '面板关闭回退提示B');
    assert.equal(panelHits.length, 1);
    assert.deepEqual(hostHits, [['info', '面板关闭回退提示B']]);
  } finally {
    registerNotifyHandler(null);
    globalThis.toastr = prevToastr;
  }
});
