/**
 * @file dialogue-stream-cache.js
 * @description 正文美化流式零闪烁活体卡片复用池、.TH-streaming 双容器路由、MO 精准过滤、已加载头像 URL 表与悬空视频回收
 */

import { asElement } from '../../../shared/utils/dom.js';

const MAX_RECENT_FLOORS = 8;
const MAX_LOADED_IMAGE_URLS = 200;
export const CONTENT_CONTAINER_SEL = '.mes_text,.TH-streaming';
const MO_IGNORE_SEL =
  '[data-wuwa-dlg-generated="1"],.wuwa-live-statusbar-host,#wuwa-live-statusbar,' +
  '.cg-card,.fx-inline-sms,.fx-inline-econ,details.loading-details,details.thinking-description,.mes_reasoning';

let floorCache = new WeakMap();
const recentByMesId = new Map();
const loadedImageUrls = new Set();

const HIDDEN_CLASSES = ['displayNone', 'hidden', 'd-none', 'u-hidden'];
const isVisibleElement = (el) => Boolean(el && !el.hidden && el.style?.display !== 'none' && el.style?.visibility !== 'hidden' && !HIDDEN_CLASSES.some((c) => el.classList?.contains?.(c)));

function findDirectChildByClass(parent, cls) {
  if (!parent) return null;
  for (const child of Array.from(parent.childNodes || [])) {
    if (child?.nodeType === 1 && child.classList?.contains?.(cls)) return child;
  }
  return null;
}

function appendUniqueCards(target, cards) {
  if (!Array.isArray(cards) || !cards.length) return;
  const seen = new Set(target);
  for (const c of cards) if (c && !seen.has(c)) { seen.add(c); target.push(c); }
}

/** 精准过滤 #chat MutationObserver 变更记录，仅收集 .mes_text / .TH-streaming 非排除区所属楼层（连接楼层优先于已脱离楼层） */
export function collectDirtyFloorsFromRecords(records, dirtyFloors) {
  const detached = [];
  const addFloor = (m) => { if (!m) return; if (m.isConnected === false) detached.push(m); else dirtyFloors.add(m); };
  for (const rec of records || []) {
    const tEl = asElement(rec.target) || asElement(rec.target?.parentElement);
    if (tEl && !tEl.closest?.(MO_IGNORE_SEL) && tEl.closest?.(CONTENT_CONTAINER_SEL)) addFloor(tEl.closest?.('.mes'));
    for (const n of [...(rec.addedNodes || []), ...(rec.removedNodes || [])]) {
      const el = asElement(n);
      if (!el || el.getAttribute?.('data-wuwa-dlg-generated') === '1' || el.closest?.(MO_IGNORE_SEL)) continue;
      if (el.matches?.('.mes,.mes_text,.TH-streaming') || el.closest?.(CONTENT_CONTAINER_SEL) || el.querySelector?.(CONTENT_CONTAINER_SEL)) {
        addFloor(el.matches?.('.mes') ? el : (el.closest?.('.mes') || tEl?.closest?.('.mes')));
      }
    }
  }
  for (const m of detached) dirtyFloors.add(m);
}

/** 释放单张卡片内悬空动态视频的观察与解码播放 */
export function releaseCardMedia(card, videoIo) {
  if (!card || card.nodeType !== 1) return;
  for (const v of card.querySelectorAll?.('video.wuwa-dlg-avatar-video') || []) {
    try { videoIo?.unobserve?.(v); } catch { /* ignore */ }
    try { v.pause?.(); } catch { /* ignore */ }
  }
}

export function markDialogueImageUrlLoaded(url) {
  const clean = String(url || '').trim(); if (!clean) return;
  if (loadedImageUrls.has(clean)) loadedImageUrls.delete(clean);
  loadedImageUrls.add(clean);
  if (loadedImageUrls.size > MAX_LOADED_IMAGE_URLS) { const oldest = loadedImageUrls.values().next().value; if (oldest !== undefined) loadedImageUrls.delete(oldest); }
}
export const isDialogueImageUrlLoaded = (url) => { const clean = String(url || '').trim(); return Boolean(clean && loadedImageUrls.has(clean)); };
export const unmarkDialogueImageUrlLoaded = (url) => { const clean = String(url || '').trim(); if (clean) loadedImageUrls.delete(clean); };
export const clearLoadedImageUrls = () => { loadedImageUrls.clear(); };
export const hasFloorHandoffCards = (mesEl) => Boolean(floorCache.get(mesEl)?.handoffCards?.length);

/** 解析楼层当前活跃内容容器（兼容 `.mes_text` 与 TavernHelper `:scope > .TH-streaming` 并无损交接活体卡片） */
export function resolveFloorContentContainers(mesEl) {
  if (!mesEl) return [];
  const mesText = mesEl.querySelector?.('.mes_text') || null;
  const thStreaming = findDirectChildByClass(mesText?.parentElement, 'TH-streaming') || findDirectChildByClass(mesEl, 'TH-streaming');
  if (!mesText && !thStreaming) return [];
  const entry = floorCache.get(mesEl);
  if (thStreaming && isVisibleElement(thStreaming) && (!isVisibleElement(mesText) || String(thStreaming.textContent || '').trim().length > 0)) {
    if (entry && mesText) {
      const prev = entry.containers.get(mesText);
      if (prev?.length) { appendUniqueCards(entry.handoffCards, prev); entry.containers.delete(mesText); }
    }
    return [thStreaming];
  }
  if (entry) {
    for (const src of [entry.activeContainer !== mesText ? entry.activeContainer : null, thStreaming]) {
      const prev = src ? entry.containers.get(src) : null;
      if (prev?.length) { appendUniqueCards(entry.handoffCards, prev); entry.containers.delete(src); }
    }
  }
  return mesText ? [mesText] : [];
}

/** 开启单次楼层容器的活体卡片复用会话 */
export function openCardReuseSession(mesEl, containerEl, epoch, mesId = '') {
  let entry = floorCache.get(mesEl);
  if (!entry) { entry = { epoch, containers: new WeakMap(), handoffCards: [], activeContainer: containerEl }; floorCache.set(mesEl, entry); }
  const staleCards = [];
  if (entry.epoch !== epoch) {
    appendUniqueCards(staleCards, entry.containers.get(containerEl));
    if (entry.activeContainer && entry.activeContainer !== containerEl) appendUniqueCards(staleCards, entry.containers.get(entry.activeContainer));
    appendUniqueCards(staleCards, entry.handoffCards);
    if (mesId && recentByMesId.has(mesId)) { appendUniqueCards(staleCards, recentByMesId.get(mesId)?.cards); recentByMesId.delete(mesId); }
    entry.epoch = epoch; entry.containers = new WeakMap(); entry.handoffCards = []; entry.activeContainer = containerEl;
  }
  const candidates = [];
  appendUniqueCards(candidates, entry.containers.get(containerEl));
  appendUniqueCards(candidates, entry.handoffCards);
  entry.handoffCards = [];
  if (!candidates.length && mesId && recentByMesId.has(mesId)) {
    const fb = recentByMesId.get(mesId);
    if (fb && fb.epoch === epoch) appendUniqueCards(candidates, fb.cards);
    else if (fb) { appendUniqueCards(staleCards, fb.cards); recentByMesId.delete(mesId); }
  }
  const poolBySig = new Map();
  for (const card of candidates) {
    const sig = card?.getAttribute?.('data-wuwa-dlg-sig');
    if (!sig) continue;
    let list = poolBySig.get(sig);
    if (!list) { list = []; poolBySig.set(sig, list); }
    list.push(card);
  }
  const usedSet = new Set(), activeCards = [], activeSet = new Set(), reattachedSet = new Set();

  return {
    acquire(visualSig, nextTextSig = '', domCandidateCard = null) {
      if (domCandidateCard && !usedSet.has(domCandidateCard) && domCandidateCard.getAttribute?.('data-wuwa-dlg-sig') === visualSig) {
        usedSet.add(domCandidateCard);
        return { card: domCandidateCard, reused: true, inDom: true };
      }
      const list = poolBySig.get(visualSig);
      if (!list?.length) return null;
      const matched = (nextTextSig && list.find((c) => !usedSet.has(c) && c.getAttribute?.('data-wuwa-dlg-text-sig') === nextTextSig))
        || list.find((c) => !usedSet.has(c)) || null;
      if (!matched) return null;
      usedSet.add(matched);
      const inDom = matched.parentNode === containerEl;
      if (!inDom) reattachedSet.add(matched);
      return { card: matched, reused: true, inDom };
    },
    trackActive(card) {
      if (!card || activeSet.has(card)) return;
      usedSet.add(card); activeSet.add(card); activeCards.push(card);
    },
    commit(videoIo) {
      for (const c of staleCards) if (!usedSet.has(c)) releaseCardMedia(c, videoIo);
      for (const list of poolBySig.values()) for (const c of list) if (!usedSet.has(c)) releaseCardMedia(c, videoIo);
      for (const card of activeCards) {
        const wasReattached = reattachedSet.has(card);
        for (const v of card.querySelectorAll?.('video.wuwa-dlg-avatar-video') || []) {
          try { videoIo?.observe?.(v); } catch { /* ignore */ }
          if (wasReattached && v.paused && Number(v.readyState) >= 2 && v.isConnected) try { v.play?.()?.catch?.(() => {}); } catch { /* ignore */ }
        }
      }
      entry.activeContainer = containerEl;
      entry.containers.set(containerEl, activeCards);
      if (mesId) {
        const prevRec = recentByMesId.get(mesId);
        if (prevRec) {
          for (const c of prevRec.cards || []) if (!usedSet.has(c) && !activeSet.has(c)) releaseCardMedia(c, videoIo);
          recentByMesId.delete(mesId);
        }
        recentByMesId.set(mesId, { epoch, cards: activeCards });
        while (recentByMesId.size > MAX_RECENT_FLOORS) {
          const oldestKey = recentByMesId.keys().next().value;
          const evicted = recentByMesId.get(oldestKey);
          recentByMesId.delete(oldestKey);
          for (const c of evicted?.cards || []) if (c && !c.isConnected) releaseCardMedia(c, videoIo);
        }
      }
    },
  };
}

function releaseRecentEntry(mesId, videoIo) {
  if (!mesId || !recentByMesId.has(mesId)) return;
  for (const c of recentByMesId.get(mesId)?.cards || []) releaseCardMedia(c, videoIo);
  recentByMesId.delete(mesId);
}

/** 释放指定容器与关联待交接/近期楼层的旧缓存卡片（用于无对话快速短路路径） */
export function releaseContainerCache(mesEl, containerEl, videoIo, mesId = '') {
  const entry = floorCache.get(mesEl);
  if (entry) {
    for (const c of entry.containers.get(containerEl) || []) releaseCardMedia(c, videoIo);
    entry.containers.delete(containerEl);
    for (const c of entry.handoffCards || []) releaseCardMedia(c, videoIo);
    entry.handoffCards = [];
  }
  releaseRecentEntry(mesId, videoIo);
}

/** 释放已脱离 DOM 的整层卡片缓存与悬空视频观察（跳过已迁入新楼层的活体卡片） */
export function releaseFloorCache(mesEl, videoIo, mesId = '') {
  const entry = floorCache.get(mesEl);
  if (entry) {
    if (entry.activeContainer) for (const c of entry.containers.get(entry.activeContainer) || []) if (c && !c.isConnected) releaseCardMedia(c, videoIo);
    for (const c of entry.handoffCards || []) if (c && !c.isConnected) releaseCardMedia(c, videoIo);
    floorCache.delete(mesEl);
  }
  if (mesId && !(recentByMesId.get(mesId)?.cards || []).some((c) => c?.isConnected)) releaseRecentEntry(mesId, videoIo);
}

/** 释放全部楼层卡片缓存与悬空视频观察 */
export function clearAllFloorCardCaches(videoIo) {
  for (const rec of recentByMesId.values()) for (const c of rec?.cards || []) releaseCardMedia(c, videoIo);
  recentByMesId.clear();
  floorCache = new WeakMap();
}
