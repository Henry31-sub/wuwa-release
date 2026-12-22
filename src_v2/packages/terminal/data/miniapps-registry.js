/**
 * @file data/miniapps-registry.js
 * @description 终端「小程序」插件注册表（每个小程序以独立插件描述符接入，外壳与路由完全解耦）
 */

import { getDialogueBeautifyConfig, setDialogueBeautifyEnabled } from '../core/miniapps-store.js';
import { refreshDialogueBeautify } from '../core/dialogue-beautify.js';
import { dispatchTerminalHandoff } from '../ui/shell/pc-companion.js';
import {
  renderDialogueBeautifyPanel,
  handleDialoguePanelAction,
  handleDialoguePanelInput,
  handleDialoguePanelKeydown,
  cleanupDialoguePanelPage,
  resetDialoguePanelState,
} from '../ui/features/dialogue-beautify-panel.js';

const DIALOGUE_BEAUTIFY_ICON_SVG =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/>' +
  '<circle cx="8.5" cy="10.2" r="2.1"/>' +
  '<path d="M6.2 15.5c.65-1.35 1.45-2 2.3-2s1.65.65 2.3 2"/>' +
  '<path d="M13 9.5h4.8M13 13.5h3.6"/>' +
  '</svg>';

const WORLDBOOK_CTRL_ICON_SVG =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M4.5 5.5A2.5 2.5 0 0 1 7 3h11.5v16.5H7a2.5 2.5 0 0 0-2.5 2"/>' +
  '<path d="M4.5 5.5v16a2.5 2.5 0 0 1 2.5-2h11.5"/>' +
  '<path d="M9 7.5h6M9 11h4.5"/>' +
  '</svg>';

const PLOT_TRAIL_ICON_SVG =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="12" cy="12" r="8.5"/>' +
  '<polygon points="15.2 8.8 13.3 13.3 8.8 15.2 10.7 10.7 15.2 8.8"/>' +
  '</svg>';

/**
 * 小程序注册清单（顺序即中心页展示顺序）
 */
export const MINI_APPS = Object.freeze([
  Object.freeze({
    id: 'dialogue-beautify',
    title: '正文美化',
    subtitle: '角色对话头像与样式',
    iconSvg: DIALOGUE_BEAUTIFY_ICON_SVG,
    iconTone: 'violet',
    defaultEnabled: true,
    getToggleState: () => Boolean(getDialogueBeautifyConfig()?.enabled),
    onToggle: async (enabled) => {
      const res = await setDialogueBeautifyEnabled(Boolean(enabled));
      refreshDialogueBeautify(true);
      return res;
    },
    renderPage: (containerEl, ctx) => renderDialogueBeautifyPanel(containerEl, ctx),
    handleAction: (action, targetEl, ctx) => handleDialoguePanelAction(action, targetEl, ctx),
    handleInput: (action, targetEl, ctx) => handleDialoguePanelInput(action, targetEl, ctx),
    handleKeydown: (ev, ctx) => handleDialoguePanelKeydown(ev, ctx),
    cleanupPage: () => cleanupDialoguePanelPage(),
    resetState: () => resetDialoguePanelState(),
  }),
  Object.freeze({
    id: 'worldbook-ctrl',
    title: '世界书控制',
    summary: '管理角色与剧情世界书条目开关',
    iconSvg: WORLDBOOK_CTRL_ICON_SVG,
    iconTone: 'emerald',
    onLaunch: ({ triggerEl }) => dispatchTerminalHandoff('worldbook', triggerEl, { returnTab: 'discover' }),
  }),
  Object.freeze({
    id: 'plot-trail',
    title: '漂泊行迹',
    summary: '查看与推进主线、伴星及支线剧情',
    iconSvg: PLOT_TRAIL_ICON_SVG,
    iconTone: 'amber',
    onLaunch: ({ triggerEl }) => dispatchTerminalHandoff('plot', triggerEl, { returnTab: 'discover' }),
  }),
]);

/** 按 ID 获取小程序定义 */
export function getMiniAppById(appId) {
  const key = String(appId || '').trim();
  if (!key) return null;
  return MINI_APPS.find((item) => item.id === key) || null;
}

/** 获取当前已开启的可切换小程序数量 */
export function getEnabledMiniAppsCount() {
  let count = 0;
  for (const app of MINI_APPS) {
    try {
      if (typeof app.getToggleState === 'function' && app.getToggleState()) count += 1;
    } catch {
      // ignore
    }
  }
  return count;
}
