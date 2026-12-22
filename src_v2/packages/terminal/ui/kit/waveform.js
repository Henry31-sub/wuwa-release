/**
 * @file ui/kit/waveform.js
 * @description 灵动岛与桌面播放小组件共用的声波波形状态控制与标记构造器
 */

import { getHostWin } from '../../core/host-env.js';

export const WAVEFORM_BAR_CLASS = 'waveform-bar';

/** 生成与灵动岛一致的声波波形 HTML 标记 */
export function buildWaveformMarkup({ count = 3, size = 'sm', className = '', id = '', paused = true } = {}) {
  const cls = ['waveform', size === 'lg' ? 'waveform-lg' : '', paused ? 'paused' : '', className].filter(Boolean).join(' ');
  const idAttr = id ? ` id="${id}"` : '';
  const bars = `<span class="${WAVEFORM_BAR_CLASS}"></span>`.repeat(Math.max(1, Math.min(5, Number(count) || 3)));
  return `<span class="${cls}"${idAttr} aria-hidden="true">${bars}</span>`;
}

/** 切换声波波形暂停态（可见态从播放切暂停时捕获瞬时高度并弹性收束，与灵动岛一致） */
export function syncWaveformPaused(waveEl, nextPaused, { animate = false, win = null } = {}) {
  if (!waveEl) return;
  const paused = Boolean(nextPaused);
  const wasPaused = waveEl.classList.contains('paused');
  if (wasPaused === paused) return;
  const bars = waveEl.querySelectorAll?.(`.${WAVEFORM_BAR_CLASS}`);
  if (!paused) {
    bars?.forEach?.((b) => {
      try { b.getAnimations?.().forEach((a) => a.cancel()); } catch { /* ignore */ }
    });
    waveEl.classList.remove('paused');
    return;
  }
  if (animate) {
    const hw = win || getHostWin() || globalThis;
    const snaps = bars ? Array.from(bars, (b) => [b, hw.getComputedStyle?.(b)?.transform || '']) : [];
    waveEl.classList.add('paused');
    snaps.forEach(([b, tf]) => {
      if (tf && tf !== 'none' && typeof b.animate === 'function') {
        try {
          b.animate(
            [{ transform: tf, opacity: 1 }, { transform: 'scaleY(0.18)', opacity: 0.52 }],
            { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
          );
        } catch { /* ignore */ }
      }
    });
    return;
  }
  waveEl.classList.add('paused');
}
