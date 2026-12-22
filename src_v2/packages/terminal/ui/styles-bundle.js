/**
 * @file ui/styles-bundle.js
 * @description 终端核心样式注入与子应用按需样式加载（降低首屏 CSSOM 解析负担）
 */

import { getHostDoc } from '../core/host-env.js';
import { uiState } from '../core/state.js';
import tokensCss from './styles/tokens.css';
import kitSharedCss from './styles/kit-shared.css';
import shellChatCss from './styles/shell-chat.css';
import chatAppearanceCss from './styles/chat-appearance.css';
import contactListCss from './styles/contact-list.css';
import contactProfileCss from './styles/contact-profile.css';
import wechatNavCss from './styles/wechat-nav.css';
import mobileHomeCss from './styles/mobile-home.css';
import quickButtonsCss from './styles/quick-buttons.css';
import appHomeCss from './styles/app-home.css';
import iosHomeCss from './styles/ios-home.css';
import iosControlCenterCss from './styles/ios-control-center.css';
import desktopChatCss from './styles/desktop-chat.css';
import pcChatInspectorCss from './styles/pc-chat-inspector.css';
import pcModalsDialogsCss from './styles/pc-modals-dialogs.css';
import meTabCss from './styles/me-tab.css';
import modalsSettingsCss from './styles/modals-settings.css';
import settingsTabsExtraCss from './styles/settings-tabs-extra.css';
import settingsGeneralCss from './styles/settings-general.css';
import cgGalleryCss from './styles/cg-gallery.css';
import mainlineSmsCss from './styles/mainline-sms.css';
import momentsCss from './styles/moments.css';
import forumCss from './styles/forum.css';
import regionImmersiveCss from './styles/region-immersive.css';
import forumDetailCss from './styles/forum-detail.css';
import forumOfficialCss from './styles/forum-official.css';
import chatComposerCss from './styles/chat-composer.css';
import chatMediaCardsCss from './styles/chat-media-cards.css';
import paymentCss from './styles/payment.css';
import paymentDetailCss from './styles/payment-detail.css';
import bountyCss from './styles/bounty.css';
import oracleCss from './styles/oracle.css';
import miniappsCss from './styles/miniapps.css';
import dialogueAvatarModalCss from './styles/dialogue-avatar-modal.css';
import dialogueBaseCss from './styles/dialogue-beautify-base.css';
import dialogueFolioCss from './styles/dialogue-beautify-folio.css';
import dialogueTheaterCss from './styles/dialogue-beautify-theater.css';
import dialogueBubbleCss from './styles/dialogue-beautify-bubble.css';
import motionCss from './styles/motion.css';
import radioTokensCss from './styles/radio-tokens.css';
import radioLibraryCss from './styles/radio-library.css';
import radioDiscoveryCss from './styles/radio-discovery.css';
import radioNowPlayingCss from './styles/radio-now-playing.css';
import radioIslandCss from './styles/radio-island.css';
import translucentGlassCss from './styles/translucent-glass.css';

const CORE_CSS_CHUNKS = [
  tokensCss,
  kitSharedCss,
  shellChatCss,
  chatAppearanceCss,
  contactListCss,
  contactProfileCss,
  wechatNavCss,
  mobileHomeCss,
  appHomeCss,
  iosHomeCss,
  iosControlCenterCss,
  meTabCss,
  modalsSettingsCss,
  quickButtonsCss,
  settingsTabsExtraCss,
  settingsGeneralCss,
  mainlineSmsCss,
  chatComposerCss,
  desktopChatCss,
  pcChatInspectorCss,
  chatMediaCardsCss,
  paymentCss,
  paymentDetailCss,
  pcModalsDialogsCss,
  motionCss,
  translucentGlassCss,
];

const CORE_INCLUDED_SUB_APPS = new Set(['modals', 'settings']);

const SUB_APP_CSS_MAP = {
  moments: [momentsCss],
  forum: [regionImmersiveCss, forumCss, forumDetailCss, forumOfficialCss],
  bounty: [regionImmersiveCss, bountyCss],
  oracle: [oracleCss],
  miniapps: [miniappsCss],
  cg: [cgGalleryCss],
  radio: [radioTokensCss, radioLibraryCss, radioDiscoveryCss, radioNowPlayingCss, radioIslandCss],
};

const SUB_STYLE_ID_PREFIX = 'fx-style-sub-';

const TERMINATE_DOM_SELECTOR =
  '#fx-main-panel, #fx-backdrop, .fx-modal, #fx-style, #fx-floating-ball, ' +
  '#cg-phone, .cg-shell, #cg-fx-style, .cg-fx-entry, #fx-view-radio, #dynamicIsland, #islandBackdrop, #wuwa-dlg-avatar-modal';

/**
 * 向宿主文档注入正文 CG 图卡公共样式表
 */
export function injectCgCardStyles(doc = getHostDoc()) {
  if (!doc) return null;
  const hostContainer = doc.head || doc.body;
  if (!hostContainer) return null;

  const existing = doc.getElementById('cg-card-style');
  if (existing) return existing;

  const cardStyle = doc.createElement('style');
  cardStyle.id = 'cg-card-style';
  const cardIdx = cgGalleryCss.indexOf('.cg-card');
  cardStyle.textContent = cardIdx >= 0 ? cgGalleryCss.slice(cardIdx) : cgGalleryCss;
  hostContainer.appendChild(cardStyle);
  return cardStyle;
}

/**
 * 幂等按需注入指定子应用样式表（moments/forum/bounty/oracle/radio/cg；settings/modals 已并入首屏核心样式，安全幂等返回）
 */
export function ensureSubAppStyle(appKey, doc = getHostDoc()) {
  if (!appKey || !doc) return false;
  const hostContainer = doc.head || doc.body;
  if (!hostContainer) return false;

  if (CORE_INCLUDED_SUB_APPS.has(appKey)) return true;

  const chunks = SUB_APP_CSS_MAP[appKey];
  if (!chunks || !chunks.length) return false;

  const styleId = `${SUB_STYLE_ID_PREFIX}${appKey}`;
  if (doc.getElementById(styleId)) return true;

  const styleEl = doc.createElement('style');
  styleEl.id = styleId;
  styleEl.textContent = chunks.filter(Boolean).join('\n');
  hostContainer.appendChild(styleEl);
  return true;
}

/**
 * 清理所有按需注入的子应用样式节点（供卸载/热重载调用）
 */
export function resetSubAppStyles(doc = getHostDoc()) {
  const docs = new Set([doc, typeof document !== 'undefined' ? document : null].filter(Boolean));
  for (const targetDoc of docs) {
    try {
      targetDoc.querySelectorAll(`style[id^="${SUB_STYLE_ID_PREFIX}"]`).forEach((el) => el.remove());
    } catch { /* ignore */ }
  }
}

/**
 * 向宿主文档注入终端外壳与聊天核心样式表，并确保正文 CG 图卡样式存在
 */
export function injectTerminalStyles(doc = getHostDoc(), extraCssChunks = []) {
  if (!doc) return;
  const hostContainer = doc.head || doc.body;
  if (!hostContainer) return;

  const existing = doc.getElementById('fx-style');
  if (existing) existing.remove();

  const styleEl = doc.createElement('style');
  styleEl.id = 'fx-style';
  styleEl.textContent = [...CORE_CSS_CHUNKS, ...extraCssChunks].filter(Boolean).join('\n');
  hostContainer.appendChild(styleEl);

  injectCgCardStyles(doc);
}

const DIALOGUE_STYLE_ID = 'wuwa-dialogue-beautify-style';
const DIALOGUE_MODAL_STYLE_ID = 'wuwa-dialogue-modal-style';
const DIALOGUE_CSS_CHUNKS = [
  dialogueBaseCss,
  dialogueFolioCss,
  dialogueTheaterCss,
  dialogueBubbleCss,
];

const DIALOGUE_FONT_SPECS = Object.freeze([
  Object.freeze({
    id: 'wuwa-dlg-font-zhenkai',
    urls: Object.freeze([
      'https://fontsapi.zeoseven.com/2/main/result.css',
      'https://testingcf.jsdelivr.net/npm/lxgw-wenkai-screen-webfont@1.7.0/lxgwwenkaigbscreen.css',
      'https://cdn.jsdelivr.net/npm/lxgw-wenkai-screen-webfont@1.7.0/lxgwwenkaigbscreen.css',
    ]),
  }),
  Object.freeze({
    id: 'wuwa-dlg-font-noto-serif',
    urls: Object.freeze([
      'https://fonts.loli.net/css2?family=Noto+Serif+SC:wght@200..900&display=swap',
      'https://fontsapi.zeoseven.com/285/main/result.css',
      'https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@200..900&display=swap',
    ]),
  }),
]);

function attachFontLinkWithFallback(doc, hostContainer, spec, idx = 0) {
  const url = spec.urls[idx];
  if (!url) return null;
  const link = doc.createElement('link');
  link.id = spec.id;
  link.rel = 'stylesheet';
  link.referrerPolicy = 'no-referrer';
  link.crossOrigin = 'anonymous';
  link.setAttribute('data-wuwa-dlg-font', spec.id);
  link.setAttribute('data-wuwa-dlg-font-idx', String(idx));
  if (idx + 1 < spec.urls.length) {
    link.addEventListener('error', () => {
      if (!link.isConnected) return;
      link.remove();
      attachFontLinkWithFallback(doc, hostContainer, spec, idx + 1);
    }, { once: true });
  }
  link.href = url;
  hostContainer.appendChild(link);
  return link;
}

/** 幂等挂载正文美化外链字体（unicode-range 按需分片，零阻塞且 100% 兼容 127.0.0.1 / LAN） */
export function ensureDialogueBeautifyFonts(doc = getHostDoc()) {
  if (!doc || typeof doc.createElement !== 'function') return;
  const hostContainer = doc.head || doc.body;
  if (!hostContainer) return;
  for (const spec of DIALOGUE_FONT_SPECS) {
    if (doc.getElementById?.(spec.id)) continue;
    try { attachFontLinkWithFallback(doc, hostContainer, spec, 0); } catch { /* ignore */ }
  }
}

/** 移除正文美化挂载的外链字体节点 */
export function removeDialogueBeautifyFonts(doc = getHostDoc()) {
  const docs = new Set([doc, typeof document !== 'undefined' ? document : null].filter(Boolean));
  for (const targetDoc of docs) {
    for (const spec of DIALOGUE_FONT_SPECS) {
      try { targetDoc.getElementById?.(spec.id)?.remove?.(); } catch { /* ignore */ }
    }
  }
}

/** 向宿主文档幂等注入正文头像弹窗独立样式表（独立 CSS 模块，终端关闭与压缩构建均完整生效） */
export function injectDialogueAvatarModalStyles(doc = getHostDoc()) {
  if (!doc) return null;
  const hostContainer = doc.head || doc.body;
  if (!hostContainer) return null;
  const existing = doc.getElementById(DIALOGUE_MODAL_STYLE_ID);
  if (existing) return existing;
  const modalCss = dialogueAvatarModalCss || '';
  if (!modalCss) return null;
  const styleEl = doc.createElement('style');
  styleEl.id = DIALOGUE_MODAL_STYLE_ID;
  styleEl.textContent = modalCss;
  hostContainer.appendChild(styleEl);
  return styleEl;
}

/** 向宿主文档幂等注入正文美化样式表（同步挂载外链字体并确保弹窗样式可用） */
export function injectDialogueBeautifyStyles(doc = getHostDoc()) {
  if (!doc) return null;
  const hostContainer = doc.head || doc.body;
  if (!hostContainer) return null;
  ensureDialogueBeautifyFonts(doc);
  injectDialogueAvatarModalStyles(doc);
  const existing = doc.getElementById(DIALOGUE_STYLE_ID);
  if (existing) return existing;
  const styleEl = doc.createElement('style');
  styleEl.id = DIALOGUE_STYLE_ID;
  styleEl.textContent = DIALOGUE_CSS_CHUNKS.filter(Boolean).join('\n');
  hostContainer.appendChild(styleEl);
  return styleEl;
}

/** 从宿主文档移除正文美化样式表、外链字体与头像弹窗样式表 */
export function removeDialogueBeautifyStyles(doc = getHostDoc()) {
  removeDialogueBeautifyFonts(doc);
  const docs = new Set([doc, typeof document !== 'undefined' ? document : null].filter(Boolean));
  for (const targetDoc of docs) {
    try {
      targetDoc.getElementById?.(DIALOGUE_STYLE_ID)?.remove?.();
      targetDoc.getElementById?.(DIALOGUE_MODAL_STYLE_ID)?.remove?.();
    } catch { /* ignore */ }
  }
}

/**
 * 清理宿主文档上的残留终端 DOM、样式与悬浮球实例
 */
export function purgeTerminalHostDom(doc, p$, beforeDone) {
  if (p$ && uiState.floatingBall) {
    try {
      uiState.floatingBall.off();
      if (uiState.floatingBall.data('ui-draggable')) uiState.floatingBall.draggable('destroy');
    } catch { /* ignore */ }
    uiState.floatingBall.remove();
    uiState.floatingBall = null;
  }
  resetSubAppStyles(doc);
  removeDialogueBeautifyStyles(doc);
  if (p$) { try { p$(TERMINATE_DOM_SELECTOR).remove(); } catch { /* ignore */ } }
  if (doc) { try { doc.querySelectorAll(TERMINATE_DOM_SELECTOR).forEach((el) => el.remove()); } catch { /* ignore */ } }
  if (typeof document !== 'undefined' && document && document !== doc) {
    try { document.querySelectorAll(TERMINATE_DOM_SELECTOR).forEach((el) => el.remove()); } catch { /* ignore */ }
  }
  if (typeof beforeDone === 'function') beforeDone();
}
