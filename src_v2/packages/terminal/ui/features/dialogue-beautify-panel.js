/**
 * @file ui/features/dialogue-beautify-panel.js
 * @description 「正文美化」设置面板（复用原生 .fx-set-* 控件、方案 2A 风格适配与 WYSIWYG 视口动态网格）
 */

import { escHtml, asElement } from '../../../../shared/utils/dom.js';
import { ACTOR_ALIAS_GROUPS, resolveCanonicalActorName } from '../../../../shared/contracts/actor-identity.js';
import * as avatarData from '../../data/dialogue-avatars-data.js';
import * as hostEnv from '../../core/host-env.js';
import { uiHooks } from '../../core/state.js';
import { getFxUserProfile } from '../../core/storage-config.js';
import { getStoryWeight, readMvuSnapshot } from '../../core/services/mvu-bridge.js';
import * as avatarResolver from '../../core/dialogue-avatar-resolver.js';
import { resolveEffectiveAvatarMedia } from '../../core/dialogue-media-decision.js';
import { getDialogueBeautifyConfig, updateDialogueBeautifyConfig, setDialogueBeautifyEnabled, resetAllCustomDialogueAvatars, resolveCustomAvatarBlobUrl } from '../../core/miniapps-store.js';
import { getVideoCacheStats, clearVideoCache, getLiveVideoPosterUrl } from '../../core/dialogue-media-cache.js';
import { renderDialogueCardElement } from '../../core/dialogue-beautify.js';
import { injectDialogueBeautifyStyles } from '../styles-bundle.js';
import { openDialogueAvatarModal } from './dialogue-avatar-editor.js';
import { mountActorThumbViewport } from './dialogue-thumb-viewport.js';
import { setConditionalVisible } from '../kit/conditional-fold.js';
import { confirmDialog, promptDialog } from '../kit/dialog.js';
import { showToast } from '../kit/toast.js';

const STYLE_OPTIONS = [{ id: 'theater', label: '剧场光脊', src: '来源：《约会大作战》@Pigeon(家妻顾清寒)' }, { id: 'folio', label: '笺页典藏', src: '来源：《创世回廊》@灰鸠' }, { id: 'bubble', label: '轻盈气泡', src: '来源：《鸣潮大世界》@我是混子' }];
const STATIC_SOURCE_OPTIONS = [{ id: 'alt1', label: '插图1' }, { id: 'alt2', label: '插图2' }, { id: 'standing', label: '立绘' }, { id: 'avatar', label: '头像' }];
const FONT_OPTIONS = [90, 100, 115, 130];
const THEME_OPTIONS = [{ id: 'auto', label: '跟随酒馆' }, { id: 'dark', label: '夜间' }, { id: 'light', label: '日间' }];
const PLAYER_SEARCH_TERMS = ['我', '主角', '玩家', '漂泊者', 'rover'];
const MIDDLE_DOT_RE = /[·・•∙‧]/g;

const panelState = { search: '', showAllActors: false, cacheText: '正在统计缓存...', togglingEnabled: false };
let disposeActiveViewport = null;

const getPlayerKey = () => avatarResolver.PLAYER_DIALOGUE_KEY || avatarData.PLAYER_DIALOGUE_KEY || '__PLAYER__';
const normSearch = (s) => String(s || '').trim().replace(MIDDLE_DOT_RE, '·').toLowerCase();

/** 立即释放角色网格视口视频解码器与 IntersectionObserver */
export function cleanupDialoguePanelPage() { if (disposeActiveViewport) { disposeActiveViewport(); disposeActiveViewport = null; } }
export function resetDialoguePanelState() {
  cleanupDialoguePanelPage();
  Object.assign(panelState, { search: '', showAllActors: false, cacheText: '正在统计缓存...', togglingEnabled: false });
}
const resolvePreviewTheme = (cfg) => (typeof hostEnv.resolveDialogueTheme === 'function' ? hostEnv.resolveDialogueTheme(cfg) : (cfg?.themeMode === 'light' ? 'light' : 'dark'));
const formatBytes = (bytes) => { const n = Number(bytes) || 0; return n <= 0 ? '0 MB' : n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`; };
function buildRuntimeOptions(cfg) {
  return {
    customAvatars: cfg.customAvatars || {}, dynamicEnabled: cfg.dynamicEnabled !== false,
    defaultStaticSource: cfg.defaultStaticSource || 'alt1', forceSquare: Boolean(cfg.forceSquare),
    mvuSnapshot: readMvuSnapshot()?.statData || null, chatProfile: hostEnv.getChatProtagonistProfile?.() || null,
    userName: hostEnv.getPlayerName?.() || '', fxUserAvatar: getFxUserProfile()?.avatar || '',
    personaAvatarUrl: hostEnv.getTavernUserPersonaAvatar?.() || '', plotWeight: getStoryWeight(),
  };
}

function releaseStageVideos(stageEl) {
  stageEl?.querySelectorAll?.('video')?.forEach((v) => {
    try { v.pause?.(); v.removeAttribute?.('src'); v.querySelectorAll?.('source')?.forEach((s) => s.remove?.()); v.load?.(); } catch { /* ignore */ }
  });
}

function renderPreviewStage(stageEl, doc, cfg) {
  if (!stageEl || !doc) return;
  injectDialogueBeautifyStyles(doc);
  const theme = resolvePreviewTheme(cfg);
  stageEl.setAttribute('data-wuwa-dlg-theme', theme);
  releaseStageVideos(stageEl);
  stageEl.textContent = '';
  const previewCfg = { ...cfg, enabled: true };
  const opts = { ...buildRuntimeOptions(previewCfg), theme, themeMode: theme, preview: true, observeVideo: false };
  const playerKey = getPlayerKey();
  const rawName = String(hostEnv.getPlayerName?.() || '').trim();
  const playerLabel = rawName && rawName !== '{{user}}' ? rawName : '漂泊者';
  const line1 = { preAction: '', speech: '风停了，先坐下歇息片刻吧。', translation: '', postAction: '' };
  const line2 = { preAction: '', speech: '茶已经温好了。', translation: '', postAction: '' };
  const playerGrp = {
    speaker: playerLabel, rawSpeaker: playerKey, canonicalKey: playerKey, isPlayer: true,
    utterances: [{ preAction: '', speech: '好，正好我也有些话想说。', translation: '', postAction: '' }],
  };
  const groups = cfg.mergeConsecutive !== false
    ? [{ speaker: '今汐', rawSpeaker: '今汐', canonicalKey: '今汐', isPlayer: false, utterances: [line1, line2] }, playerGrp]
    : [{ speaker: '今汐', rawSpeaker: '今汐', canonicalKey: '今汐', isPlayer: false, utterances: [line1] }, { speaker: '今汐', rawSpeaker: '今汐', canonicalKey: '今汐', isPlayer: false, utterances: [line2] }, playerGrp];
  for (const grp of groups) {
    const card = renderDialogueCardElement(doc, grp, previewCfg, opts);
    if (card) stageEl.appendChild(card);
  }
}

const SEARCH_ALIAS_MAP = (() => {
  const map = new Map();
  const add = (key, alias) => {
    const [k, a] = [normSearch(key), normSearch(alias)];
    if (!k || !a) return;
    if (!map.has(k)) map.set(k, new Set());
    map.get(k).add(a);
  };
  for (const [canon, aliases] of Object.entries(ACTOR_ALIAS_GROUPS)) {
    const k = resolveCanonicalActorName(canon) || canon;
    add(k, canon);
    for (const a of aliases || []) add(k, a);
  }
  for (const [alias, target] of Object.entries(avatarData.WUWA_DYNAMIC_ROLE_ALIASES || {})) {
    const canon = resolveCanonicalActorName(alias) || resolveCanonicalActorName(target) || alias;
    add(canon, alias); add(canon, target);
  }
  return map;
})();

function filterActors(allActors) {
  const q = normSearch(panelState.search);
  const playerKey = getPlayerKey();
  if (!q) {
    if (panelState.showAllActors) return allActors;
    return allActors.filter((it) => it.canonicalKey === playerKey || it.isPinned || it.hasCustom || it.isCustomized || it.isOnScene);
  }
  const qCanon = normSearch(resolveCanonicalActorName(panelState.search));
  return allActors.filter((it) => {
    if ((it.canonicalKey === playerKey || it.isPinned) && PLAYER_SEARCH_TERMS.some((t) => t.includes(q) || q.includes(t))) return true;
    if (it.searchText && normSearch(it.searchText).includes(q)) return true;
    const canon = normSearch(resolveCanonicalActorName(it.canonicalKey) || it.canonicalKey);
    if (qCanon && (canon === qCanon || normSearch(it.canonicalKey) === qCanon)) return true;
    if ([it.displayName, it.canonicalKey].some((v) => normSearch(v).includes(q))) return true;
    const aliases = SEARCH_ALIAS_MAP.get(canon) || SEARCH_ALIAS_MAP.get(normSearch(it.canonicalKey));
    if (aliases) for (const a of aliases) if (a.includes(q)) return true;
    return false;
  });
}

function renderActorGridHtml(actors, cfg) {
  if (!actors.length) return '<div class="fx-ma-empty">未找到匹配角色，可点击“添加”新建自定义头像</div>';
  const playerKey = getPlayerKey();
  const mediaOpts = { stylePreset: cfg.stylePreset || 'theater', dynamicEnabled: cfg.dynamicEnabled !== false, defaultStaticSource: cfg.defaultStaticSource || 'alt1', forceSquare: Boolean(cfg.forceSquare) };

  return actors.map((item) => {
    const p = item.profile || {};
    const isPlayer = item.canonicalKey === playerKey || Boolean(item.isPinned || p.isPlayer);
    const isCustom = Boolean(item.hasCustom || item.isCustomized);
    const media = resolveEffectiveAvatarMedia(p, mediaOpts);
    const rgb = p.accentRgb || '74, 158, 255';
    const fx = Number.isFinite(media.focalX) ? media.focalX : 50;
    const fy = Number.isFinite(media.focalY) ? media.focalY : (Number.isFinite(p.focalY) ? p.focalY : 12);
    const imgStyle = `object-position:${fx}% ${fy}%;${Number.isFinite(media.zoom) && media.zoom !== 1 ? `transform:scale(${media.zoom});transform-origin:${media.transformOrigin || `50% ${fy}%`};` : ''}`;
    const rawDisp = String(item.displayName || '').trim();
    const cleanPlayerDisp = rawDisp && !/^我（.+）$/.test(rawDisp) ? rawDisp : '主角';
    const labelName = isPlayer ? `我（${cleanPlayerDisp}）` : (rawDisp || item.canonicalKey);
    const mono = escHtml(p.monogram || String(rawDisp || item.canonicalKey || '角').slice(0, 1));

    let thumbInner = `<span class="fx-ma-actor-mono" style="background:rgb(${escHtml(rgb)});">${mono}</span>`;
    let thumbAttrs = `class="fx-ma-actor-thumb${media.avatarRatio === 'portrait' || media.useBustCutout ? ' is-portrait' : ''}"`;
    if (media.renderKind === 'video' && media.videoUrls.length) {
      const role = media.videoRole || p.videoRole || p.dynamicRole || '';
      const livePoster = role ? getLiveVideoPosterUrl(role) : '';
      thumbAttrs = `class="fx-ma-actor-thumb is-video-slot${media.avatarRatio === 'portrait' ? ' is-portrait' : ''}" data-video-role="${escHtml(role)}" data-video-urls="${escHtml(JSON.stringify(media.videoUrls))}" data-fallback-urls="${escHtml(JSON.stringify(media.staticUrls))}" data-focal-y="${fy}" data-label="${escHtml(labelName)}"`;
      thumbInner += '<span class="fx-ma-thumb-shimmer" aria-hidden="true"></span>';
      if (livePoster) thumbInner += `<img class="fx-ma-actor-poster is-loaded" src="${escHtml(livePoster)}" alt="" style="object-position:${fx}% ${fy}%;">`;
    } else if (media.renderKind === 'idb-image' && media.customIdbKey) {
      thumbInner += `<img alt="${escHtml(labelName)}" data-idb-key="${escHtml(media.customIdbKey)}" data-idb-pending="1" data-fallback-urls="${escHtml(JSON.stringify(media.staticUrls))}" style="${imgStyle}" loading="lazy" decoding="async">`;
    } else if (media.renderKind === 'image' && media.topUrl) {
      thumbInner += `<img src="${escHtml(media.topUrl)}" alt="${escHtml(labelName)}" data-fallback-urls="${escHtml(JSON.stringify(media.staticUrls.slice(1)))}" style="${imgStyle}" loading="lazy" decoding="async">`;
    }

    const tags = [
      isPlayer ? '<span class="fx-ma-badge is-custom">主角</span>' : '',
      isCustom ? '<span class="fx-ma-badge is-custom">已自定义</span>' : '',
      media.renderKind === 'video' ? '<span class="fx-ma-badge is-dynamic">动态</span>' : '',
      item.isOnScene && !isPlayer ? '<span class="fx-ma-badge">在场</span>' : '',
    ].filter(Boolean);
    return (
      `<button type="button" class="fx-ma-actor-card" data-action="db-edit-actor" data-actor-key="${escHtml(item.canonicalKey)}" data-actor-name="${escHtml(rawDisp)}">` +
      `<span ${thumbAttrs}>${thumbInner}</span><span class="fx-ma-actor-info">` +
      `<span class="fx-ma-actor-name-row"><span class="fx-ma-actor-name">${escHtml(labelName)}</span><span class="fx-ma-accent-dot" style="background:rgb(${escHtml(rgb)});" aria-hidden="true"></span></span>` +
      `${tags.length ? `<span class="fx-ma-actor-tags">${tags.join('')}</span>` : ''}</span></button>`
    );
  }).join('');
}

function hydrateIdbThumbnails(rootEl) {
  rootEl?.querySelectorAll?.('img[data-idb-key]')?.forEach((img) => {
    const key = img.getAttribute('data-idb-key');
    if (!key) return;
    const fail = () => { if (img.isConnected) { img.removeAttribute?.('data-idb-pending'); img.removeAttribute?.('data-idb-key'); img.dispatchEvent(new Event('error')); } };
    resolveCustomAvatarBlobUrl(key).then((u) => { if (!img.isConnected) return; img.removeAttribute?.('data-idb-pending'); if (u) img.src = u; else fail(); }).catch(fail);
  });
}

function refreshCacheStatsLabel(containerEl) {
  getVideoCacheStats().then((stats) => {
    const cnt = Number(stats?.count) || 0;
    panelState.cacheText = cnt > 0 ? `已缓存 ${cnt} 项 · ${formatBytes(stats?.totalBytes)}` : '暂无缓存';
    const el = containerEl?.querySelector?.('#fx-ma-cache-stat');
    if (el?.isConnected) el.textContent = panelState.cacheText;
  }).catch(() => { panelState.cacheText = '暂无缓存'; });
}

function mountGridViewport(containerEl, doc) {
  cleanupDialoguePanelPage();
  const gridEl = containerEl?.querySelector?.('#fx-ma-actor-grid');
  if (!gridEl) return;
  hydrateIdbThumbnails(gridEl);
  disposeActiveViewport = mountActorThumbViewport(gridEl, containerEl?.querySelector?.('.fx-set-sub-scroll') || containerEl, { doc: doc || containerEl.ownerDocument });
}

/** 仅刷新角色列表区域（搜索输入时保持焦点不丢） */
export function refreshDialogueActorsList(containerEl) {
  if (!containerEl) return;
  const cfg = getDialogueBeautifyConfig();
  const allActors = avatarResolver.listManageableDialogueActors(buildRuntimeOptions(cfg));
  const visible = filterActors(allActors);
  const gridEl = containerEl.querySelector('#fx-ma-actor-grid');
  if (gridEl) {
    cleanupDialoguePanelPage();
    gridEl.innerHTML = renderActorGridHtml(visible, cfg);
    mountGridViewport(containerEl, containerEl.ownerDocument);
  }
  const toggleBtn = containerEl.querySelector('[data-action="db-toggle-all-actors"]');
  if (toggleBtn) {
    const hideBtn = Boolean(normSearch(panelState.search)) || (allActors.length <= visible.length && !panelState.showAllActors);
    toggleBtn.style.display = hideBtn ? 'none' : '';
    toggleBtn.textContent = panelState.showAllActors ? '收起全部角色' : `查看全部角色（${allActors.length}）`;
  }
}

const segBtnsHtml = (list, active, action) => list.map((o) => {
  const [id, label] = typeof o === 'object' ? [o.id, o.label] : [o, `${o}%`];
  const isOn = String(active) === String(id);
  return `<button type="button" class="${isOn ? 'on' : ''}" aria-pressed="${isOn ? 'true' : 'false'}" data-action="${action}" data-val="${escHtml(String(id))}">${escHtml(label)}</button>`;
}).join('');
const styleOptsHtml = (active) => STYLE_OPTIONS.map((o) => `<button type="button" class="fx-ma-style-opt${active === o.id ? ' on' : ''}" aria-pressed="${active === o.id ? 'true' : 'false'}" data-action="db-set-style" data-val="${escHtml(o.id)}"><span class="fx-ma-style-name">${escHtml(o.label)}</span><span class="fx-ma-style-src">${escHtml(o.src)}</span></button>`).join('');

/** 渲染「正文美化」设置页 */
export function renderDialogueBeautifyPanel(containerEl, { doc = hostEnv.getHostDoc() } = {}) {
  if (!containerEl || !doc) return;
  cleanupDialoguePanelPage();
  const cfg = getDialogueBeautifyConfig();
  const allActors = avatarResolver.listManageableDialogueActors(buildRuntimeOptions(cfg));
  const visible = filterActors(allActors);
  const customCount = Object.values(cfg.customAvatars || {}).filter(
    (e) => e && ((e.mode && e.mode !== 'default') || e.accentHex || e.accentRgb || (Array.isArray(e.favorites) && e.favorites.length > 0)),
  ).length;
  const activeStyle = cfg.stylePreset || 'theater';
  const dynamicOn = cfg.dynamicEnabled !== false;
  const activeStaticSource = cfg.defaultStaticSource || 'alt1';
  const curFont = Math.max(80, Math.min(150, Number(cfg.fontScale || 100)));
  const showExpand = !normSearch(panelState.search) && (panelState.showAllActors || allActors.length > visible.length);

  containerEl.innerHTML =
    '<div class="fx-set-sub-scroll fx-set-body">' +
    '  <div class="fx-set-sec"><div class="fx-set-card"><div class="fx-set-row"><div class="lbl"><b>启用正文美化</b><small>正文对话显示角色头像与样式</small></div><div class="ctl">' +
    `    <label class="fx-toggle" aria-label="启用正文美化"><input type="checkbox" data-action="db-toggle-enabled"${cfg.enabled ? ' checked' : ''}${panelState.togglingEnabled ? ' disabled' : ''}><span class="fx-slider"></span></label></div></div></div></div>` +
    '  <div class="fx-set-sec"><div class="fx-set-group-hdr"><span>预览</span><span class="fx-ma-preview-tip">点击头像可直接更换</span></div><div class="fx-set-card fx-ma-preview-card"><div class="fx-ma-preview-stage" id="fx-ma-live-preview" data-wuwa-dlg-preview="1"></div></div></div>' +
    '  <div class="fx-set-sec"><div class="fx-set-group-hdr"><span>外观</span></div><div class="fx-set-card">' +
    `    <div class="fx-set-row fx-ma-style-row"><div class="lbl"><b>对白风格</b></div><div class="fx-ma-style-list" role="group" aria-label="对白风格">${styleOptsHtml(activeStyle)}</div></div>` +
    `    <div class="fx-set-row"><div class="lbl"><b>使用动态头像</b><small>关闭后可选默认静态类型，无动态时自动顺延</small></div><div class="ctl"><label class="fx-toggle" aria-label="使用动态头像"><input type="checkbox" data-action="db-toggle-dynamic"${dynamicOn ? ' checked' : ''}><span class="fx-slider"></span></label></div></div>` +
    `    <div class="fx-set-sub-group fx-ma-static-source-group${dynamicOn ? ' is-cond-hidden' : ''}" id="fx-ma-static-source-group" data-sub-label="默认类型" style="${dynamicOn ? 'display:none;' : ''}"><div class="fx-set-row"><div class="lbl"><b>默认类型</b><small>缺少所选类型时按顺序顺延</small></div><div class="ctl"><div class="fx-seg">${segBtnsHtml(STATIC_SOURCE_OPTIONS, activeStaticSource, 'db-set-static-source')}</div></div></div></div>` +
    `    <div class="fx-set-row fx-set-row-top-line"><div class="lbl"><b>强制 1:1</b><small>将插图、立绘与动态头像统一裁为 1:1</small></div><div class="ctl"><label class="fx-toggle" aria-label="强制 1:1"><input type="checkbox" data-action="db-toggle-force-square"${cfg.forceSquare ? ' checked' : ''}><span class="fx-slider"></span></label></div></div>` +
    `    <div class="fx-set-row"><div class="lbl"><b>合并连续发言</b></div><div class="ctl"><label class="fx-toggle" aria-label="合并连续发言"><input type="checkbox" data-action="db-toggle-merge"${cfg.mergeConsecutive !== false ? ' checked' : ''}><span class="fx-slider"></span></label></div></div>` +
    `    <div class="fx-set-row"><div class="lbl"><b>字号<span class="fx-ma-sec-sub" id="fx-ma-font-val">${curFont}%</span></b></div><div class="ctl"><div class="fx-ma-font-row"><button type="button" class="fx-set-btn fx-ma-step-btn" data-action="db-font-step" data-val="-5" aria-label="减小字号">−</button><div class="fx-seg">${segBtnsHtml(FONT_OPTIONS, curFont, 'db-set-font')}</div><button type="button" class="fx-set-btn fx-ma-step-btn" data-action="db-font-step" data-val="5" aria-label="增大字号">+</button></div></div></div>` +
    `    <div class="fx-set-row"><div class="lbl"><b>配色</b></div><div class="ctl"><div class="fx-seg">${segBtnsHtml(THEME_OPTIONS, cfg.themeMode || 'auto', 'db-set-theme')}</div></div></div>` +
    `    <div class="fx-set-row"><div class="lbl"><b>动态头像缓存</b><small id="fx-ma-cache-stat">${escHtml(panelState.cacheText)}</small></div><div class="ctl"><button type="button" class="fx-set-btn" data-action="db-clear-cache">清理缓存</button></div></div></div></div>` +
    `  <div class="fx-set-sec"><div class="fx-set-group-hdr"><span>角色头像</span>${customCount > 0 ? '<button type="button" class="fx-set-btn danger" data-action="db-reset-all-avatars">全部恢复默认</button>' : ''}</div>` +
    '    <div class="fx-set-card fx-ma-actors-card">' +
    `      <div class="fx-ma-search-row"><input type="search" class="fx-set-input" data-action="db-actor-search" placeholder="搜索角色或输入新角色名" value="${escHtml(panelState.search)}"><button type="button" class="fx-set-btn" data-action="db-add-actor">添加</button></div>` +
    `      <div class="fx-ma-actor-grid" id="fx-ma-actor-grid">${renderActorGridHtml(visible, cfg)}</div>` +
    `${showExpand ? `<button type="button" class="fx-set-btn fx-ma-expand-btn" data-action="db-toggle-all-actors">${panelState.showAllActors ? '收起全部角色' : `查看全部角色（${allActors.length}）`}</button>` : ''}</div></div></div>`;

  const subEl = containerEl.querySelector('#fx-ma-static-source-group');
  if (subEl) setConditionalVisible(subEl, !dynamicOn, { display: 'block', immediate: true });
  renderPreviewStage(containerEl.querySelector('#fx-ma-live-preview'), doc, cfg);
  mountGridViewport(containerEl, doc);
  refreshCacheStatsLabel(containerEl);
}

function resolvePanelActorKey(rawKey) {
  const clean = String(rawKey || '').trim();
  if (!clean) return '';
  const ctx = buildRuntimeOptions(getDialogueBeautifyConfig());
  if (typeof avatarResolver.resolveEditableActorKey === 'function') return avatarResolver.resolveEditableActorKey(clean, ctx) || clean;
  const playerKey = getPlayerKey();
  if (clean === playerKey || clean === '我' || clean === '主角' || clean === '玩家' || clean === '{{user}}' || (ctx.userName && clean === ctx.userName)) return playerKey;
  return resolveCanonicalActorName(clean) || clean;
}
function openActorModalFromPanel(charKey, displayName, { doc, rerender } = {}) {
  const resolvedKey = resolvePanelActorKey(charKey);
  if (resolvedKey) openDialogueAvatarModal(resolvedKey, { displayName: resolvedKey === getPlayerKey() ? '' : (displayName || ''), doc, hostMode: 'panel', onChanged: () => { if (!uiHooks.cleanupMiniappsView) rerender?.(true); } });
}
function refreshAppearanceInPlace(containerEl, doc, { immediateFold = false } = {}) {
  if (!containerEl) return;
  const cfg = getDialogueBeautifyConfig();
  const curFont = Math.max(80, Math.min(150, Number(cfg.fontScale || 100)));
  const syncSeg = (act, cur) => containerEl.querySelectorAll?.(`[data-action="${act}"]`)?.forEach((btn) => {
    const on = String(btn.getAttribute?.('data-val') || '') === String(cur);
    btn.classList?.toggle?.('on', on); btn.setAttribute?.('aria-pressed', on ? 'true' : 'false');
  });
  const syncChk = (act, val) => { const el = containerEl.querySelector?.(`input[data-action="${act}"]`); if (el) el.checked = Boolean(val); };
  syncSeg('db-set-style', cfg.stylePreset || 'theater'); syncSeg('db-set-static-source', cfg.defaultStaticSource || 'alt1');
  syncSeg('db-set-font', curFont); syncSeg('db-set-theme', cfg.themeMode || 'auto');
  syncChk('db-toggle-dynamic', cfg.dynamicEnabled !== false); syncChk('db-toggle-force-square', Boolean(cfg.forceSquare)); syncChk('db-toggle-merge', cfg.mergeConsecutive !== false);
  const subEl = containerEl.querySelector?.('#fx-ma-static-source-group');
  if (subEl) setConditionalVisible(subEl, cfg.dynamicEnabled === false, { display: 'block', immediate: immediateFold });
  const fontValEl = containerEl.querySelector?.('#fx-ma-font-val');
  if (fontValEl) fontValEl.textContent = `${curFont}%`;
  renderPreviewStage(containerEl.querySelector?.('#fx-ma-live-preview'), doc || containerEl.ownerDocument, cfg);
}

/** 处理面板按钮与预览头像点击 */
export async function handleDialoguePanelAction(action, targetEl, { containerEl, doc, rerender, event } = {}) {
  if (!action && targetEl) {
    const previewBtn = targetEl.closest?.('.wuwa-dlg-avatar-btn[data-wuwa-dlg-actor]');
    if (previewBtn && containerEl?.contains?.(previewBtn)) {
      const actorKey = previewBtn.getAttribute('data-wuwa-dlg-actor') || '';
      if (actorKey) { event?.preventDefault?.(); event?.stopPropagation?.(); openActorModalFromPanel(actorKey, '', { doc, rerender }); return true; }
    }
    return false;
  }
  const val = targetEl?.getAttribute?.('data-val') || targetEl?.getAttribute?.('data-value') || '';
  if (action === 'db-set-style' || action === 'db-set-static-source' || action === 'db-set-font' || action === 'db-set-theme') {
    const patch = action === 'db-set-style' ? { stylePreset: val || 'theater' }
      : action === 'db-set-static-source' ? { defaultStaticSource: val || 'alt1' }
      : action === 'db-set-font' ? { fontScale: Number(val) || 100 }
      : { themeMode: val || 'auto' };
    await updateDialogueBeautifyConfig(patch, { skipPanelRerender: true });
    refreshAppearanceInPlace(containerEl, doc);
    if (action === 'db-set-style' || action === 'db-set-static-source') refreshDialogueActorsList(containerEl);
    return true;
  }
  if (action === 'db-font-step') {
    const next = Math.max(80, Math.min(150, Number(getDialogueBeautifyConfig()?.fontScale || 100) + (Number(val) || 0)));
    await updateDialogueBeautifyConfig({ fontScale: next }, { skipPanelRerender: true });
    refreshAppearanceInPlace(containerEl, doc); return true;
  }
  if (action === 'db-clear-cache') {
    await clearVideoCache(); panelState.cacheText = '暂无缓存';
    showToast('已清理动态头像缓存', { type: 'success' }); rerender?.(true); return true;
  }
  if (action === 'db-toggle-all-actors') { panelState.showAllActors = !panelState.showAllActors; rerender?.(true); return true; }
  if (action === 'db-edit-actor') { openActorModalFromPanel(targetEl?.getAttribute?.('data-actor-key') || '', targetEl?.getAttribute?.('data-actor-name') || '', { doc, rerender }); return true; }
  if (action === 'db-add-actor') {
    const clean = String(panelState.search || '').trim() || String(await promptDialog({ title: '添加角色', message: '输入角色名称：', placeholder: '例如：巡尉、原创角色名', confirmText: '确定' }) || '').trim();
    if (clean) openActorModalFromPanel(clean, '', { doc, rerender });
    return true;
  }
  if (action === 'db-reset-all-avatars') {
    if (await confirmDialog({ title: '全部恢复默认', message: '确定清除所有已自定义的角色头像与主题色吗？', confirmText: '确定', danger: true })) {
      await resetAllCustomDialogueAvatars({ skipPanelRerender: true });
      showToast('已恢复全部默认形象', { type: 'success' }); rerender?.(true);
    }
    return true;
  }
  return false;
}

/** 处理面板开关与搜索输入 */
export async function handleDialoguePanelInput(action, targetEl, { containerEl, doc, rerender, eventType } = {}) {
  if (action === 'db-actor-search') {
    if (eventType === 'change') return false;
    panelState.search = String(targetEl?.value || ''); refreshDialogueActorsList(containerEl); return true;
  }
  if (eventType === 'input') return false;
  if (action === 'db-toggle-enabled') {
    if (panelState.togglingEnabled) return true;
    const next = Boolean(targetEl?.checked);
    panelState.togglingEnabled = true;
    try {
      await setDialogueBeautifyEnabled(next);
      showToast(next ? '已开启正文美化' : '已关闭正文美化', { type: next ? 'success' : 'info' });
    } finally { panelState.togglingEnabled = false; rerender?.(true); }
    return true;
  }
  if (action === 'db-toggle-dynamic' || action === 'db-toggle-force-square' || action === 'db-toggle-merge') {
    const checked = Boolean(targetEl?.checked);
    const key = action === 'db-toggle-dynamic' ? 'dynamicEnabled' : action === 'db-toggle-force-square' ? 'forceSquare' : 'mergeConsecutive';
    await updateDialogueBeautifyConfig({ [key]: checked }, { skipPanelRerender: true });
    refreshAppearanceInPlace(containerEl, doc);
    if (action !== 'db-toggle-merge') refreshDialogueActorsList(containerEl);
    return true;
  }
  return false;
}

/** 搜索框回车直达唯一匹配角色（或新建输入的角色名） */
export function handleDialoguePanelKeydown(ev, { containerEl, doc, rerender } = {}) {
  if (ev?.key !== 'Enter') return false;
  const searchEl = asElement(ev.target)?.closest?.('[data-action="db-actor-search"]');
  if (!searchEl || !containerEl?.contains?.(searchEl)) return false;
  const cards = containerEl.querySelectorAll('#fx-ma-actor-grid [data-action="db-edit-actor"]');
  if (cards.length === 1) {
    const key = cards[0].getAttribute('data-actor-key') || '';
    if (key) { ev.preventDefault?.(); openActorModalFromPanel(key, cards[0].getAttribute('data-actor-name') || '', { doc, rerender }); return true; }
  } else if (cards.length === 0) {
    const typed = String(searchEl.value || '').trim();
    if (typed) { ev.preventDefault?.(); openActorModalFromPanel(typed, typed, { doc, rerender }); return true; }
  }
  return false;
}
