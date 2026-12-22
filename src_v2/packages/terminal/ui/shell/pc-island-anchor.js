/**
 * @file ui/shell/pc-island-anchor.js
 * @description PC 宽屏灵动岛左侧锚点计算（scaleX/clientLeft 归一化、+12px/+8px 舒适间距与签名隐藏防跳变）
 */

import { isPanelMorphing } from './pc-window-morph.js';

const ISLAND_GAP = 12;
const MIN_TIGHT_GAP = 8;
const COMPACT_W = 92;
const PROFILE_PAD_R = 7;

/**
 * 计算并写入 PC 宽屏灵动岛左侧锚点（--fx-island-left）
 * @param {HTMLElement | null} panel
 * @param {{ force?: boolean }} [opts]
 * @returns {number}
 */
export function computePcWideIslandAnchor(panel, { force = false } = {}) {
  if (!panel?.style || (!force && isPanelMorphing(panel))) return 0;
  if (!panel.classList?.contains?.('fx-pc-wide')) {
    panel.style.removeProperty?.('--fx-island-left');
    return 0;
  }
  const classic = panel.classList.contains('fx-pc-classic');
  const [minLeft, fallback] = [classic ? 72 : 12, classic ? 168 : 136];
  const pRect = panel.getBoundingClientRect?.();
  const pProf = panel.querySelector?.('#fx-pc-win-profile')?.getBoundingClientRect?.();
  const aRect = pProf && pProf.width > 0 ? pProf : panel.querySelector?.('#fx-pc-win-left')?.getBoundingClientRect?.();
  if (!pRect || !aRect || pRect.width <= 0 || aRect.width <= 0) {
    panel.style.setProperty('--fx-island-left', `${fallback}px`);
    return fallback;
  }
  const rawScale = panel.offsetWidth > 0 && pRect.width > 0 ? pRect.width / panel.offsetWidth : 1;
  const scaleX = Number.isFinite(rawScale) && rawScale > 0.1 && rawScale < 10 ? rawScale : 1;
  const borderL = Number.isFinite(panel.clientLeft) ? panel.clientLeft : 0;
  const panelW = panel.clientWidth > 0 ? panel.clientWidth : Math.round(pRect.width / scaleX);

  let rawRight = aRect.right;
  if (pProf && pProf.width > 0) {
    const sigRect = panel.querySelector?.('#fx-pc-win-sig')?.getBoundingClientRect?.();
    if (sigRect && sigRect.width > 0) {
      const nameRect = panel.querySelector?.('#fx-pc-win-name')?.getBoundingClientRect?.();
      if (nameRect && nameRect.width > 0) rawRight = nameRect.right + PROFILE_PAD_R * scaleX;
      else rawRight = Math.max(pProf.left, aRect.right - sigRect.width);
    }
  }

  const anchorRight = (rawRight - pRect.left) / scaleX - borderL;
  const idealLeft = Math.max(minLeft, Math.ceil(anchorRight + ISLAND_GAP));
  const safeMinLeft = Math.max(minLeft, Math.ceil(anchorRight + MIN_TIGHT_GAP));
  let left = idealLeft;

  const cRect = panel.querySelector?.('#fx-pc-titlebar .fx-header-center')?.getBoundingClientRect?.();
  if (cRect && cRect.width > 0) {
    const centerLeft = (cRect.left - pRect.left) / scaleX - borderL;
    const maxBeforeTitle = Math.floor(centerLeft - COMPACT_W - 10);
    const tightBeforeTitle = Math.floor(centerLeft - COMPACT_W - 6);
    if (maxBeforeTitle >= idealLeft) left = Math.min(left, maxBeforeTitle);
    else if (maxBeforeTitle >= safeMinLeft) left = maxBeforeTitle;
    else if (tightBeforeTitle >= safeMinLeft) left = tightBeforeTitle;
    else left = safeMinLeft;
  }

  const expW = Math.min(340, Math.max(240, Math.round(panelW - 20)));
  left = Math.max(minLeft, Math.min(left, Math.max(minLeft, Math.floor(panelW - expW - 12))));
  panel.style.setProperty('--fx-island-left', `${left}px`);
  return left;
}
