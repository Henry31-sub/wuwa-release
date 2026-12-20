/**
 * @file preset-prompts.js
 * @description 飞讯模型来源检测、思维链模式识别与内置预设头尾提示词装配
 */

import {
  FEIXUN_THINK_ENHANCE_PROMPT,
  FEIXUN_OUTPUT_DEEPSEEK_TEMPLATE,
  FEIXUN_OUTPUT_DEEPSEEK_REASONING,
} from '../data/ai-prompts-data.js';
import * as KP from '../data/konata-prompts-data.js';
import * as TP from '../data/turing-prompts-data.js';
import {
  buildShieldCommentBlock, getEffectiveJbShieldFlags, isJbSubFeatureEnabled, resolveFallbackChannelInfo,
} from './prompt-shield.js';
import { detectModelAdaptProfile, isTuringEngineFlags, resolveAutoAdaptModel } from './prompt-shield-config.js';
import { isBuiltinPresetEnabled } from './preset-dispatch.js';
import { getFxGlobalConfig } from './storage-config.js';

export function fxCurrentTavernModel() {
  return resolveFallbackChannelInfo({ ignoreCustomApi: true }).model;
}

export function fxAutoDetectModelSource() {
  const ch = resolveFallbackChannelInfo();
  return {
    model: ch.model,
    via: ch.isCustomApi ? '自定义API' : '酒馆当前API',
    source: ch.source,
    apiUrl: ch.apiUrl,
  };
}

export function fxDetectThinkingMode(modelName) {
  return detectModelAdaptProfile(modelName).thinkingMode;
}

export function fxThinkingMode() {
  try {
    const cfg = getFxGlobalConfig();
    if (resolveAutoAdaptModel(cfg)) return fxDetectThinkingMode(fxAutoDetectModelSource().model);
    const m = (cfg?.fx_custom_api && cfg.fx_custom_api.thinking_mode) || 'gemini';
    return m === 'glm' || m === 'deepseek' || m === 'gflash' ? m : 'gemini';
  } catch {
    return 'gemini';
  }
}

export function fxTailNoise() {
  return isBuiltinPresetEnabled() && isJbSubFeatureEnabled('random_perturb') ? buildShieldCommentBlock(3, 6, false) : '';
}

export function fxThinkingMessages({ deepseekTemplate = FEIXUN_OUTPUT_DEEPSEEK_TEMPLATE, enhanceThinking = false } = {}) {
  const mode = fxThinkingMode();
  const flags = getEffectiveJbShieldFlags();
  const turingEngineOn = isTuringEngineFlags(flags);
  const turingWrapped = Boolean(flags.turing_tool_wrap);
  const toolCallOutputOn = !turingEngineOn && Boolean(flags.tool_call_output);
  let enhanced = enhanceThinking;
  try { enhanced = enhanced && getFxGlobalConfig().think_enhance !== false; } catch { /* use default */ }
  const withLength = (text) => (enhanced ? `${text}\n${FEIXUN_THINK_ENHANCE_PROMPT}` : text);
  if (turingEngineOn) {
    return [
      ...TP.buildTuringTailReviewMessages({ channel: flags.turing_channel, jbEnhance: flags.turing_jb_enhance }),
      { role: 'system', content: withLength(TP.TURING_BUILD_PROTOCOL_PROMPT) },
      {
        role: turingWrapped ? 'system' : 'user',
        content: TP.formatTuringTail(turingWrapped),
        _wuwaTailLock: true,
      },
    ];
  }
  const b1 = buildKonataB1Messages();
  if (toolCallOutputOn) {
    return [
      ...b1,
      { role: 'system', content: withLength(KP.KONATA_TOOL_CALL_FORMAT) },
      { role: 'user', content: KP.KONATA_TOOL_CALL_T5_PROMPT },
    ];
  }
  if (mode === 'glm') {
    return [
      ...b1,
      { role: 'system', content: withLength(KP.KONATA_GLM_FORMAT) },
      { role: 'user', content: KP.KONATA_NATIVE_T5_PROMPT },
    ];
  }
  if (mode === 'deepseek') {
    return [
      ...b1,
      { role: 'user', content: withLength(deepseekTemplate) },
      { role: 'user', content: FEIXUN_OUTPUT_DEEPSEEK_REASONING },
      { role: 'user', content: KP.KONATA_NATIVE_T5_PROMPT },
    ];
  }
  const messages = [
    ...b1,
    { role: 'system', content: withLength(KP.KONATA_PLANNING_FORMAT) },
    { role: 'user', content: mode === 'gflash' ? KP.KONATA_GFLASH_T5_PROMPT : KP.KONATA_T5_PROMPT },
  ];
  if (mode === 'gemini') {
    messages.push({ role: 'assistant', content: KP.KONATA_PLANNING_PREFILL });
  }
  return messages;
}

export function fxDirectOutputMessages({ kind = 'json' } = {}) {
  const flags = getEffectiveJbShieldFlags();
  if (isTuringEngineFlags(flags)) {
    const wrapped = Boolean(flags.turing_tool_wrap);
    return [
      ...TP.buildTuringTailReviewMessages({ channel: flags.turing_channel, jbEnhance: flags.turing_jb_enhance }),
      { role: 'system', content: TP.TURING_FAST_BUILD_PROTOCOL_PROMPT },
      {
        role: wrapped ? 'system' : 'user',
        content: TP.formatTuringTail(wrapped),
        _wuwaTailLock: true,
      },
    ];
  }
  const b1 = buildKonataB1Messages();
  const toolCallOutputOn = Boolean(flags.tool_call_output);
  if (kind === 'summary') {
    const tail = toolCallOutputOn
      ? { role: 'user', content: KP.KONATA_SUMMARY_TOOL_CALL_TAIL }
      : fxThinkingMode() === 'gemini'
        ? { role: 'assistant', content: KP.KONATA_SUMMARY_PREFILL }
        : { role: 'user', content: KP.KONATA_SUMMARY_GFLASH_TAIL };
    return [...b1, tail];
  }
  const tail = toolCallOutputOn
    ? { role: 'user', content: KP.KONATA_DIRECT_JSON_TOOL_CALL_TAIL }
    : { role: 'user', content: KP.KONATA_DIRECT_JSON_TAIL };
  return [...b1, tail];
}

export function getFeixunFrontPrompts() {
  const flags = getEffectiveJbShieldFlags();
  if (isTuringEngineFlags(flags)) {
    return TP.buildTuringFrontMessages({ channel: flags.turing_channel, jbEnhance: flags.turing_jb_enhance });
  }
  return [
    { role: 'system', content: KP.KONATA_IDENTITY_PROMPT },
    { role: 'assistant', content: KP.KONATA_ACCEPT_PROMPT },
  ];
}

export function buildKonataB1Messages() {
  return [
    { role: 'user', content: KP.KONATA_B1_USER_PROMPT },
    { role: 'assistant', content: KP.KONATA_B1_ASSISTANT_PROMPT },
  ];
}
