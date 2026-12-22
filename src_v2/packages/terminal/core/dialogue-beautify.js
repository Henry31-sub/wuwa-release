/**
 * @file dialogue-beautify.js
 * @description 酒馆正文对话 DOM 增强引擎（微任务绘前直刷、活体卡片池零闪烁复用、.TH-streaming 感知与热路径零回流）
 */

import * as avatarResolver from './dialogue-avatar-resolver.js';
import * as miniappsStore from './miniapps-store.js';
import { teardownDialogueMediaCache } from './dialogue-media-cache.js';
import { groupConsecutiveDialogues } from './dialogue-parser.js';
import { mkEl, isOpeningOrCoverFloor, restoreSingleFloor, restoreHiddenNode, hideOriginalNode, analyzeDirectBlock, appendSafeInlineNodes } from './dialogue-dom-nodes.js';
import { buildDialogueVideoElement, handleDialogueMediaError, extractCardSpec, computeUtterancesTextSig, syncCardUtterancesInPlace, createDialogueCardNode } from './dialogue-card-renderer.js';
import {
  CONTENT_CONTAINER_SEL, collectDirtyFloorsFromRecords, resolveFloorContentContainers, hasFloorHandoffCards, openCardReuseSession,
  releaseContainerCache, releaseFloorCache, markDialogueImageUrlLoaded, unmarkDialogueImageUrlLoaded, clearAllFloorCardCaches, clearLoadedImageUrls,
} from './dialogue-stream-cache.js';
import { injectDialogueBeautifyStyles, removeDialogueBeautifyStyles, ensureDialogueBeautifyFonts } from '../ui/styles-bundle.js';
import * as hostEnv from './host-env.js';
import { WUWA_EVENTS, listenHostEvent } from '../../../shared/contracts/events.js';
import { DisposableStore, asElement } from '../../../shared/utils/dom.js';
import { resolveTavernFn } from '../../../shared/bridge/tavern-api.js';
import { fnv1aHex } from './services/text-id-kit.js';

export { buildDialogueVideoElement };

const TAVERN_EVENTS = [
  ['CHAT_CHANGED', 'chat_id_changed'], ['MESSAGE_RENDERED', 'message_rendered'], ['CHARACTER_MESSAGE_RENDERED', 'character_message_rendered'],
  ['MESSAGE_SWIPED', 'message_swiped'], ['MESSAGE_EDITED', 'message_edited'], ['MESSAGE_UPDATED', 'message_updated'],
  ['MESSAGE_RECEIVED', 'message_received'], ['GENERATION_ENDED', 'generation_ended'], ['GENERATION_STOPPED', 'generation_stopped'],
];
const RESOLVER_CTX_TTL_MS = 1500;
const floorSigCache = new WeakMap(), dirtyFloors = new Set();
let runtimeDisposables = null, runtimeHooks = {}, activeChatObserver = null, activeVideoIo = null;
let isApplyingDom = false, configEpoch = 0, lastRoverSig = '', mvuUpdateBound = false;
let refreshQueued = false, refreshQueuedForce = false, refreshGen = 0, dirtyFlushQueued = false;
let cachedAutoTheme = null, cachedResolverCtx = null, cachedResolverCtxAt = 0, stylesInjectedDoc = null;

const getDialogueConfig = () => (typeof miniappsStore.peekDialogueBeautifyConfig === 'function' ? miniappsStore.peekDialogueBeautifyConfig()
  : typeof miniappsStore.getDialogueBeautifyConfig === 'function' ? miniappsStore.getDialogueBeautifyConfig() : miniappsStore.loadMiniappsConfig?.()?.dialogueBeautify) || {};
const invalidateHotCaches = (includeTheme = false) => { cachedResolverCtx = null; cachedResolverCtxAt = 0; if (includeTheme) cachedAutoTheme = null; };

function buildResolverContext(overrides = {}) {
  return {
    mvuSnapshot: overrides.mvuSnapshot ?? runtimeHooks.getMvuSnapshot?.(),
    userName: overrides.userName ?? runtimeHooks.getUserName?.() ?? hostEnv.getPlayerName?.() ?? '',
    plotWeight: overrides.plotWeight ?? runtimeHooks.getPlotWeight?.() ?? 0,
    fxUserAvatar: overrides.fxUserAvatar ?? runtimeHooks.getFxUserAvatar?.() ?? '',
    personaAvatarUrl: overrides.personaAvatarUrl ?? runtimeHooks.getPersonaAvatar?.() ?? runtimeHooks.getPersonaAvatarUrl?.() ?? hostEnv.getTavernUserPersonaAvatar?.() ?? '',
    chatProfile: overrides.chatProfile ?? runtimeHooks.getChatProfile?.() ?? runtimeHooks.getChatProtagonistProfile?.() ?? hostEnv.getChatProtagonistProfile?.() ?? null,
    customAvatars: overrides.customAvatars ?? getDialogueConfig().customAvatars ?? {},
    ...(overrides.forceActorSlot ? { forceActorSlot: true } : {}),
  };
}
function getCachedResolverContext(force = false) {
  const now = Date.now();
  if (!force && cachedResolverCtx && (now - cachedResolverCtxAt) < RESOLVER_CTX_TTL_MS) return cachedResolverCtx;
  cachedResolverCtxAt = now; return (cachedResolverCtx = buildResolverContext());
}
function readCurrentRoverSig(ctx) {
  if (typeof avatarResolver.getRoverContextSignature === 'function') {
    try { return String(avatarResolver.getRoverContextSignature(ctx) || ''); } catch { /* fallback */ }
  }
  const s = ctx?.mvuSnapshot || {}, p = s['玩家'] || {}, npc = s['世界']?.['NPC漂泊者'] || {};
  return `${p['姓名'] || ''}|${p['性别'] || ''}|${p['是否是漂泊者'] !== false ? 1 : 0}|${npc['是否存在'] === true ? 1 : 0}|${npc['性别'] || ''}|${ctx?.userName || ''}|${ctx?.plotWeight || 0}`;
}
function resolveTheme(cfg, explicit, force = false) {
  if (explicit === 'dark' || explicit === 'light') return explicit;
  if (cfg?.themeMode === 'dark' || cfg?.themeMode === 'light') return cfg.themeMode;
  if (!force && cachedAutoTheme) return cachedAutoTheme;
  let resolved = 'dark';
  try {
    const h = runtimeHooks.getThemeMode?.(force);
    if (h === 'dark' || h === 'light') resolved = h;
    else if (typeof hostEnv.resolveDialogueTheme === 'function') resolved = hostEnv.resolveDialogueTheme(cfg, { doc: hostEnv.getHostDoc(), explicit });
  } catch { /* ignore */ }
  return (cachedAutoTheme = resolved);
}
/** 构建单张正文对话美化卡片 DOM（支持 3 套忠实参考风格，零 innerHTML / 内联事件） */
export function renderDialogueCardElement(doc, groupItem, cfgInput, options = {}) {
  const cfg = cfgInput || getDialogueConfig();
  if (doc?.getElementById) try { (!doc.getElementById('wuwa-dialogue-beautify-style') ? injectDialogueBeautifyStyles : ensureDialogueBeautifyFonts)?.(doc); } catch { /* ignore */ }
  const rawSpeaker = String(groupItem?.rawSpeaker || groupItem?.speaker || groupItem?.canonicalKey || '').trim();
  const resolveFn = typeof options.resolveProfile === 'function' ? options.resolveProfile : avatarResolver.resolveDialogueSpeakerProfile;
  const profile = options.profile || groupItem?.profile || resolveFn(rawSpeaker, {
    ...buildResolverContext(options), customAvatars: options.customAvatars ?? cfg.customAvatars ?? {},
    dynamicEnabled: cfg.dynamicEnabled !== false, defaultStaticSource: cfg.defaultStaticSource || 'alt1',
  });
  const theme = resolveTheme(cfg, options.theme || options.themeMode, false);
  const utterances = Array.isArray(groupItem?.utterances) ? groupItem.utterances : [];
  return createDialogueCardNode(doc, extractCardSpec(groupItem, profile, cfg, theme), profile, cfg, utterances, { ...options, videoIo: options.videoIo ?? activeVideoIo });
}
function collectPrecedingGeneratedCards(anchorNode) {
  const cards = [], siblings = Array.from(anchorNode?.parentNode?.childNodes || []);
  for (let i = siblings.indexOf(anchorNode) - 1; i >= 0; i--) {
    const n = siblings[i];
    if (n?.nodeType === 1 && n.getAttribute?.('data-wuwa-dlg-card') === '1') cards.unshift(n); else break;
  }
  return cards;
}
function findPrecedingGeneratedBlock(anchorNode) {
  const siblings = Array.from(anchorNode?.parentNode?.childNodes || []), idx = siblings.indexOf(anchorNode), prev = idx > 0 ? siblings[idx - 1] : null;
  return prev?.nodeType === 1 && prev.classList?.contains('wuwa-dlg-block') && prev.getAttribute?.('data-wuwa-dlg-generated') === '1' ? prev : null;
}

function reconcileMixedBlock(doc, info, enrich, cfg, theme, ctx, usedGenerated, keepHidden, session) {
  const anchor = hideOriginalNode(doc, info.node);
  if (anchor) keepHidden.add(anchor);
  const planParts = [];
  let segRun = [];
  const flushSeg = () => {
    if (!segRun.length) return;
    for (const grp of groupConsecutiveDialogues(segRun, cfg.mergeConsecutive !== false)) {
      planParts.push({ kind: 'card', grp, spec: extractCardSpec(grp, grp.profile, cfg, theme) });
    }
    segRun = [];
  };
  for (const seg of info.segments) { if (seg.parsed) segRun.push(enrich(seg.parsed)); else { flushSeg(); planParts.push({ kind: 'narr', seg }); } }
  flushSeg();

  const existingBlock = findPrecedingGeneratedBlock(anchor);
  if (existingBlock) {
    const oldKids = Array.from(existingBlock.childNodes || []).filter((n) => n.nodeType === 1);
    const sameShape = oldKids.length === planParts.length && planParts.every((p, i) => (p.kind === 'card'
      ? oldKids[i].getAttribute?.('data-wuwa-dlg-card') === '1' && oldKids[i].getAttribute?.('data-wuwa-dlg-sig') === p.spec.visualSig
      : oldKids[i].classList?.contains('wuwa-dlg-narr')));
    if (sameShape) {
      planParts.forEach((p, i) => {
        if (p.kind === 'card') { syncCardUtterancesInPlace(doc, oldKids[i], p.spec, p.grp.utterances); session?.trackActive(oldKids[i]); }
        else if (oldKids[i].textContent !== p.seg.text) {
          oldKids[i].textContent = '';
          if (p.seg.nodes?.length) appendSafeInlineNodes(doc, p.seg.nodes, oldKids[i]); else oldKids[i].textContent = p.seg.text;
        }
      });
      usedGenerated.add(existingBlock); return;
    }
  }
  const block = mkEl(doc, 'div', 'wuwa-dlg-block', null, { 'data-wuwa-dlg-generated': '1' });
  for (const p of planParts) {
    if (p.kind === 'card') {
      const hit = session?.acquire(p.spec.visualSig, computeUtterancesTextSig(p.grp.utterances));
      const card = hit?.card || createDialogueCardNode(doc, p.spec, p.grp.profile, cfg, p.grp.utterances, { theme, ...ctx, videoIo: activeVideoIo });
      if (hit) syncCardUtterancesInPlace(doc, card, p.spec, p.grp.utterances);
      block.appendChild(card); session?.trackActive(card);
    } else {
      const narrP = mkEl(doc, 'p', 'wuwa-dlg-narr');
      if (p.seg.nodes?.length) appendSafeInlineNodes(doc, p.seg.nodes, narrP); else narrP.textContent = p.seg.text;
      block.appendChild(narrP);
    }
  }
  anchor?.parentNode?.insertBefore(block, anchor); usedGenerated.add(block);
}

function reconcileContainer(containerEl, stopRoot, doc, cfg, theme, ctx, enrich, session) {
  const usedGenerated = new Set(), keepHidden = new Set();
  const logicalChildren = Array.from(containerEl.childNodes || []).filter((n) => !(n.nodeType === 1 && n.getAttribute?.('data-wuwa-dlg-generated') === '1'));
  let runItems = [], runNodes = [], pendingWs = [], prevWasBeautified = false;
  const hidePendingWs = () => { for (const ws of pendingWs) { const w = hideOriginalNode(doc, ws); if (w) keepHidden.add(w); } pendingWs = []; };
  const flushRun = () => {
    if (!runItems.length) return;
    const anchor = hideOriginalNode(doc, runNodes[0]);
    if (anchor) keepHidden.add(anchor);
    for (let i = 1; i < runNodes.length; i++) { const h = hideOriginalNode(doc, runNodes[i]); if (h) keepHidden.add(h); }
    const groups = groupConsecutiveDialogues(runItems, cfg.mergeConsecutive !== false), existingCards = collectPrecedingGeneratedCards(anchor);
    groups.forEach((grp, idx) => {
      const spec = extractCardSpec(grp, grp.profile, cfg, theme), oldCard = existingCards[idx];
      const hit = session?.acquire(spec.visualSig, computeUtterancesTextSig(grp.utterances), oldCard);
      const card = hit?.card || createDialogueCardNode(doc, spec, grp.profile, cfg, grp.utterances, { theme, ...ctx, videoIo: activeVideoIo });
      if (hit) syncCardUtterancesInPlace(doc, card, spec, grp.utterances);
      if (!hit || !hit.inDom || card !== oldCard) {
        if (oldCard && oldCard.parentNode === containerEl && !usedGenerated.has(oldCard)) containerEl.insertBefore(card, oldCard);
        else anchor?.parentNode?.insertBefore(card, anchor);
      }
      usedGenerated.add(card); session?.trackActive(card);
    });
    runItems = []; runNodes = []; prevWasBeautified = true;
  };
  for (const child of logicalChildren) {
    const info = analyzeDirectBlock(child, stopRoot);
    if (info.kind === 'generated') continue;
    if (info.kind === 'ws') { pendingWs.push(info.node || child); continue; }
    if (info.kind === 'p-dlg' || info.kind === 'text-dlg') {
      if (runItems.length || prevWasBeautified) hidePendingWs(); else pendingWs = [];
      runItems.push(enrich(info.parsed)); runNodes.push(info.node); continue;
    }
    if (info.kind === 'p-multi-dlg') {
      if (runItems.length || prevWasBeautified) hidePendingWs(); else pendingWs = [];
      info.items.forEach((p) => runItems.push(enrich(p))); runNodes.push(info.node); continue;
    }
    flushRun();
    if (info.kind === 'wrapper') { pendingWs = []; prevWasBeautified = false; reconcileContainer(info.node, stopRoot, doc, cfg, theme, ctx, enrich, session); }
    else if (info.kind === 'p-mixed') {
      if (prevWasBeautified) hidePendingWs(); else pendingWs = [];
      reconcileMixedBlock(doc, info, enrich, cfg, theme, ctx, usedGenerated, keepHidden, session); prevWasBeautified = true;
    } else { pendingWs = []; prevWasBeautified = false; }
  }
  flushRun();
  for (const child of Array.from(containerEl.childNodes || [])) {
    if (child.nodeType !== 1) continue;
    if (child.getAttribute?.('data-wuwa-dlg-generated') === '1' && !usedGenerated.has(child)) {
      child.querySelectorAll?.('video.wuwa-dlg-avatar-video')?.forEach((v) => activeVideoIo?.unobserve?.(v));
      child.remove();
    } else if (child.getAttribute?.('data-wuwa-dlg-hidden') === '1' && !keepHidden.has(child)) restoreHiddenNode(child);
  }
}

const computeFloorSig = (mesId, theme, enabled, el, txt) => `${mesId}|${configEpoch}|${theme}|${enabled ? 1 : 0}|${el.childElementCount}|${txt.length}|${fnv1aHex(txt)}`;
function beautifySingleFloor(mesEl, doc, cfg, theme, ctx, force) {
  if (!mesEl) return;
  const mesId = String(mesEl.getAttribute?.('mesid') || '');
  if (mesEl.isConnected === false) { releaseFloorCache(mesEl, activeVideoIo, mesId); return; }
  if (isOpeningOrCoverFloor(mesEl) || mesEl.querySelector?.('.mes_edit_textarea')) return;
  const containers = resolveFloorContentContainers(mesEl); if (!containers.length) return;
  const enrich = (parsed) => {
    const profile = avatarResolver.resolveDialogueSpeakerProfile(parsed.rawSpeaker, {
      ...ctx, customAvatars: cfg.customAvatars || {},
      dynamicEnabled: cfg.dynamicEnabled !== false, defaultStaticSource: cfg.defaultStaticSource || 'alt1',
    });
    return { ...parsed, canonicalKey: profile.actorKey || profile.canonicalKey, isPlayer: profile.isPlayer, profile };
  };
  for (const containerEl of containers) {
    const rawText = String(containerEl.textContent || ''), sig = computeFloorSig(mesId, theme, cfg.enabled, containerEl, rawText);
    if (!force && !hasFloorHandoffCards(mesEl) && floorSigCache.get(containerEl) === sig) continue;
    if (!rawText.includes('「') && !rawText.includes('“') && !containerEl.querySelector?.('[data-wuwa-dlg-generated="1"],[data-wuwa-dlg-hidden="1"],q')) {
      releaseContainerCache(mesEl, containerEl, activeVideoIo, mesId); floorSigCache.set(containerEl, sig); continue;
    }
    const session = openCardReuseSession(mesEl, containerEl, configEpoch, mesId);
    reconcileContainer(containerEl, containerEl, doc, cfg, theme, ctx, enrich, session);
    session.commit(activeVideoIo);
    floorSigCache.set(containerEl, computeFloorSig(mesId, theme, cfg.enabled, containerEl, String(containerEl.textContent || '')));
  }
}
function processFloors(floors, force = false) {
  const doc = hostEnv.getHostDoc(); if (!doc || !doc.body) return;
  const cfg = getDialogueConfig(); if (!cfg.enabled) { restoreAllDialogueFloors(); return; }
  if (stylesInjectedDoc !== doc) try { injectDialogueBeautifyStyles?.(doc); ensureDialogueBeautifyFonts?.(doc); stylesInjectedDoc = doc; } catch { /* ignore */ }
  const theme = resolveTheme(cfg, null, force), ctx = getCachedResolverContext(force), batch = new Set(floors);
  const pending = activeChatObserver?.takeRecords?.(); if (pending?.length) collectDirtyFloorsFromRecords(pending, batch);
  isApplyingDom = true;
  try { for (const mesEl of batch) beautifySingleFloor(mesEl, doc, cfg, theme, ctx, force); }
  finally { activeChatObserver?.takeRecords?.(); isApplyingDom = false; }
}
/** 彻底还原全部楼层为原始正文（若预览舞台仍在页面则保留样式表） */
export function restoreAllDialogueFloors() {
  const doc = hostEnv.getHostDoc(); if (!doc) return;
  isApplyingDom = true;
  try {
    doc.getElementById('chat')?.querySelectorAll('.mes').forEach((m) => {
      for (const el of m.querySelectorAll?.(CONTENT_CONTAINER_SEL) || []) { restoreSingleFloor(el, activeVideoIo); floorSigCache.delete(el); }
    });
    clearAllFloorCardCaches(activeVideoIo); dirtyFloors.clear();
  } finally { activeChatObserver?.takeRecords?.(); isApplyingDom = false; }
  if (!doc.querySelector?.('[data-wuwa-dlg-preview="1"]')) { stylesInjectedDoc = null; try { removeDialogueBeautifyStyles?.(doc); } catch { /* ignore */ } }
}
/** 全量刷新聊天楼层正文美化状态 */
export function refreshDialogueBeautify(force = false) {
  if (force || !refreshQueuedForce) { refreshGen += 1; refreshQueued = false; refreshQueuedForce = false; }
  if (force) { configEpoch += 1; invalidateHotCaches(true); }
  const doc = hostEnv.getHostDoc(); if (!doc) return;
  if (!getDialogueConfig().enabled) { restoreAllDialogueFloors(); return; }
  const chatEl = doc.getElementById('chat'); if (!chatEl) return;
  dirtyFloors.clear();
  processFloors(Array.from(chatEl.querySelectorAll('.mes')), force);
}
function scheduleCoalescedRefresh(force = false) {
  if (force) refreshQueuedForce = true;
  if (refreshQueued) return;
  refreshQueued = true; const gen = refreshGen;
  queueMicrotask(() => { const runForce = refreshQueuedForce; refreshQueued = false; refreshQueuedForce = false; if (runtimeDisposables && gen === refreshGen) refreshDialogueBeautify(runForce); });
}
function flushDirtyFloorsNow() { if (!dirtyFloors.size) return; const list = Array.from(dirtyFloors); dirtyFloors.clear(); processFloors(list, false); }
function scheduleMicrotaskDirtyFlush() {
  if (dirtyFlushQueued) return;
  dirtyFlushQueued = true; queueMicrotask(() => { dirtyFlushQueued = false; if (runtimeDisposables) flushDirtyFloorsNow(); });
}

function bindTavernListener(disposables, evName, handler, eventOn, eventRemove, src) {
  if (eventOn) { try { const sub = eventOn(evName, handler); disposables.add(() => { try { sub?.stop ? sub.stop() : eventRemove?.(evName, handler); } catch { /* ignore */ } }); return; } catch { /* fallback */ } }
  if (src?.on) { src.on(evName, handler); disposables.add(() => { try { src.removeListener?.(evName, handler) ?? src.off?.(evName, handler); } catch { /* ignore */ } }); }
}
function handleMvuChanged() {
  invalidateHotCaches(false);
  if (!getDialogueConfig().enabled) return;
  const nextSig = readCurrentRoverSig(getCachedResolverContext(true));
  if (nextSig !== lastRoverSig) { lastRoverSig = nextSig; scheduleCoalescedRefresh(true); }
}
/** 幂等挂载 MVU 变量更新监听（兼容飞讯早于 MVU 完成初始化的时序） */
export function attachDialogueMvuListener(mvu) {
  if (!runtimeDisposables) return false;
  const hw = hostEnv.getHostWin(), mvuEv = (mvu || hw?.Mvu || globalThis.Mvu)?.events?.VARIABLE_UPDATE_ENDED;
  if (!mvuEv) return false;
  if (!mvuUpdateBound) {
    const stCtx = hw?.SillyTavern?.getContext?.() || globalThis.SillyTavern?.getContext?.();
    bindTavernListener(runtimeDisposables, mvuEv, handleMvuChanged, resolveTavernFn('eventOn'), resolveTavernFn('eventRemoveListener'), stCtx?.eventSource);
    mvuUpdateBound = true; runtimeDisposables.add(() => { mvuUpdateBound = false; });
  }
  handleMvuChanged(); return true;
}
function subscribeTavernEvents(disposables, hw) {
  const stCtx = hw?.SillyTavern?.getContext?.() || globalThis.SillyTavern?.getContext?.(), types = stCtx?.event_types || stCtx?.eventTypes || {};
  const eventOn = resolveTavernFn('eventOn'), eventRemove = resolveTavernFn('eventRemoveListener'), src = stCtx?.eventSource;
  for (const [key, fallback] of TAVERN_EVENTS) {
    const handler = (arg) => {
      if (!getDialogueConfig().enabled) return;
      if (key === 'CHAT_CHANGED') {
        invalidateHotCaches(true); clearAllFloorCardCaches(activeVideoIo);
        lastRoverSig = readCurrentRoverSig(getCachedResolverContext(true)); refreshDialogueBeautify(true); return;
      }
      if (key === 'GENERATION_ENDED' || key === 'GENERATION_STOPPED' || key === 'CHARACTER_MESSAGE_RENDERED') invalidateHotCaches(false);
      const chatEl = hostEnv.getHostDoc()?.getElementById('chat'); if (!chatEl) return;
      const rawId = (arg && typeof arg === 'object') ? (arg.messageId ?? arg.message_id) : arg;
      const mesId = (rawId !== '' && rawId !== null && rawId !== undefined && Number.isInteger(Number(rawId)) && Number(rawId) >= 0) ? String(Number(rawId)) : '';
      const targetMes = mesId ? chatEl.querySelector(`.mes[mesid="${mesId}"]`) : null;
      if (targetMes) dirtyFloors.add(targetMes); else for (const m of Array.from(chatEl.querySelectorAll('.mes')).slice(-2)) dirtyFloors.add(m);
      if (dirtyFloors.size) scheduleMicrotaskDirtyFlush();
    };
    bindTavernListener(disposables, types[key] || fallback, handler, eventOn, eventRemove, src);
  }
}

/** 初始化正文美化运行时 */
export function initDialogueBeautifyRuntime(hooks = {}) {
  teardownDialogueBeautifyRuntime();
  runtimeHooks = hooks && typeof hooks === 'object' ? { ...hooks } : {};
  try { miniappsStore.loadMiniappsConfig?.(); } catch { /* ignore */ }
  const doc = hostEnv.getHostDoc(), hw = hostEnv.getHostWin();
  if (!doc || !doc.body) return () => {};
  const disposables = new DisposableStore(); runtimeDisposables = disposables;
  const IoCtor = hw?.IntersectionObserver || globalThis.IntersectionObserver;
  if (typeof IoCtor === 'function') {
    activeVideoIo = new IoCtor((entries) => {
      for (const e of entries) {
        if (e.target?.tagName !== 'VIDEO') continue;
        try { if (e.isIntersecting) e.target.play?.()?.catch?.(() => {}); else e.target.pause?.(); } catch { /* ignore */ }
      }
    }, { root: null, rootMargin: '120px 0px' });
    disposables.add(() => { activeVideoIo?.disconnect(); activeVideoIo = null; });
  }
  disposables.listen(doc, 'click', (e) => {
    const btn = asElement(e.target)?.closest?.('.wuwa-dlg-avatar-btn');
    if (!btn || btn.closest?.('[data-wuwa-dlg-preview-readonly="1"]')) return;
    const actorKey = btn.getAttribute('data-wuwa-dlg-actor') || ''; if (!actorKey) return;
    e.preventDefault(); e.stopPropagation();
    (runtimeHooks.onOpenActorEditor || runtimeHooks.onAvatarClick)?.(actorKey, btn.getAttribute('data-wuwa-dlg-name') || actorKey, btn);
  });
  const markLoaded = (e) => {
    const el = asElement(e.target); if (!el?.closest?.('.wuwa-dlg-card')) return;
    if (el.classList?.contains('wuwa-dlg-avatar-img')) {
      el.classList.add('is-loaded');
      if (Number(el.naturalWidth) > 0) { markDialogueImageUrlLoaded(el.getAttribute?.('src')); markDialogueImageUrlLoaded(el.currentSrc); }
    } else if (el.classList?.contains('wuwa-dlg-avatar-video')) el.classList.add('is-loaded');
  };
  disposables.listen(doc, 'load', markLoaded, true); disposables.listen(doc, 'loadeddata', markLoaded, true);
  disposables.listen(doc, 'error', (e) => {
    const el = asElement(e.target);
    if (!el || (el.tagName !== 'SOURCE' && el.tagName !== 'VIDEO' && el.tagName !== 'IMG')) return;
    if (el.tagName === 'IMG' && el.closest?.('.wuwa-dlg-card')) { unmarkDialogueImageUrlLoaded(el.getAttribute?.('src')); unmarkDialogueImageUrlLoaded(el.currentSrc); }
    if (handleDialogueMediaError(el, doc, activeVideoIo)) e.stopPropagation?.();
  }, true);

  const MO = hw?.MutationObserver || globalThis.MutationObserver;
  const attachObs = (chatEl) => {
    if (!MO || !chatEl || activeChatObserver) return;
    const obs = new MO((records) => {
      if (isApplyingDom || !getDialogueConfig().enabled) return;
      collectDirtyFloorsFromRecords(records, dirtyFloors);
      if (dirtyFloors.size) flushDirtyFloorsNow();
    });
    obs.observe(chatEl, { childList: true, subtree: true, characterData: true });
    activeChatObserver = obs;
    disposables.add(() => { if (activeChatObserver === obs) activeChatObserver = null; obs.disconnect(); });
  };
  const chatEl = doc.getElementById('chat');
  if (chatEl) attachObs(chatEl);
  else if (MO) {
    const waitObs = new MO(() => { const found = doc.getElementById('chat'); if (!found) return; waitObs.disconnect(); attachObs(found); if (getDialogueConfig().enabled) refreshDialogueBeautify(false); });
    waitObs.observe(doc.body, { childList: true, subtree: true }); disposables.add(() => waitObs.disconnect());
  }
  lastRoverSig = readCurrentRoverSig(getCachedResolverContext(true));
  subscribeTavernEvents(disposables, hw);
  attachDialogueMvuListener(hw?.Mvu || globalThis.Mvu);
  listenHostEvent(disposables, WUWA_EVENTS.DIALOGUE_BEAUTIFY_CHANGED || 'wuwa:dialogue-beautify-changed', () => { invalidateHotCaches(true); scheduleCoalescedRefresh(true); });
  listenHostEvent(disposables, WUWA_EVENTS.MVU_UPDATED, handleMvuChanged);
  if (getDialogueConfig().enabled) refreshDialogueBeautify(false);
  return () => teardownDialogueBeautifyRuntime();
}

/** 卸载正文美化运行时并清理全部监听与样式 */
export function teardownDialogueBeautifyRuntime() {
  refreshQueued = false; refreshQueuedForce = false; dirtyFlushQueued = false; refreshGen += 1; mvuUpdateBound = false;
  invalidateHotCaches(true); stylesInjectedDoc = null; restoreAllDialogueFloors(); clearLoadedImageUrls();
  if (runtimeDisposables) { runtimeDisposables.dispose(); runtimeDisposables = null; }
  activeChatObserver = null; activeVideoIo = null; runtimeHooks = {}; dirtyFloors.clear(); lastRoverSig = '';
  try { teardownDialogueMediaCache?.(); } catch { /* ignore */ }
  try { removeDialogueBeautifyStyles?.(hostEnv.getHostDoc()); } catch { /* ignore */ }
}

export const initDialogueBeautify = initDialogueBeautifyRuntime;
export const teardownDialogueBeautify = teardownDialogueBeautifyRuntime;
