/**
 * @file ios-drag-cache.js
 * @description iOS 主屏增量 tile 节点池复用与拖拽会话级几何缓存（消除删图标重建闪烁与拖拽每帧同步回流）。
 */

export function syncTilePool(pool, ids, doc, zone, makeTile) {
  const nextSet = new Set(ids);
  let changed = false;
  for (const [id, el] of pool) {
    if (!nextSet.has(id)) {
      el.remove();
      pool.delete(id);
      changed = true;
    }
  }
  const items = [];
  for (const id of ids) {
    let el = pool.get(id);
    if (!el) {
      el = makeTile(doc, id, zone);
      pool.set(id, el);
      changed = true;
    }
    items.push(el);
  }
  return { changed, items };
}

export function parseTranslateXY(value) {
  if (!value) return { tx: 0, ty: 0 };
  const m = String(value).match(/(-?[\d.]+)px(?:\s+(-?[\d.]+)px)?/);
  return m ? { tx: Number(m[1]) || 0, ty: Number(m[2]) || 0 } : { tx: 0, ty: 0 };
}

export function createDragGeometryCache({ pager, dock, track, win, dockKids }) {
  let pagerRect = null;
  let dockSnap = null;
  let gridSnap = null;

  function measurePager() {
    pagerRect = pager?.getBoundingClientRect?.() || null;
    return pagerRect;
  }

  function measureDock() {
    const kids = dockKids();
    const dockRect = dock?.getBoundingClientRect?.() || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    const dockOffsetWidth = Number(dock?.offsetWidth) || 0;
    const useOffsets = dockOffsetWidth > 0 && dockRect.width > 0 && kids.every(el => el.offsetWidth > 0);
    const dockSlots = kids.map(el => {
      if (useOffsets) return { el, left: el.offsetLeft, width: el.offsetWidth, right: 0 };
      const { tx } = parseTranslateXY(el.style?.translate);
      const rect = el.getBoundingClientRect?.() || { right: 0 };
      return { el, left: 0, width: 0, right: rect.right - tx };
    });
    dockSnap = { dockRect, dockOffsetWidth, useOffsets, dockSlots };
    return dockSnap;
  }

  function measureGrid(pageIndex) {
    const grid = track.children[pageIndex]?.querySelector?.('.ios-grid') || null;
    if (!grid) {
      gridSnap = { pageIndex, grid: null, rect: null, offsetWidth: 0, pitch: 0 };
      return gridSnap;
    }
    const rect = grid.getBoundingClientRect?.() || null;
    const style = win?.getComputedStyle?.(grid) || {};
    const pitch = (parseFloat(style.gridAutoRows) || 0) + (parseFloat(style.rowGap) || 0);
    const offsetWidth = Number(grid.offsetWidth) || (rect?.width || 0);
    gridSnap = { pageIndex, grid, rect, offsetWidth, pitch };
    return gridSnap;
  }

  return {
    capture(pageIndex) {
      measurePager();
      measureDock();
      measureGrid(pageIndex);
    },
    getPagerRect() {
      return pagerRect || measurePager();
    },
    getDock() {
      return dockSnap || measureDock();
    },
    getGrid(pageIndex) {
      if (gridSnap && gridSnap.pageIndex === pageIndex && gridSnap.grid?.isConnected !== false) return gridSnap;
      return measureGrid(pageIndex);
    },
    invalidateDock() { dockSnap = null; },
    invalidateGrid() { gridSnap = null; },
    clear() { pagerRect = null; dockSnap = null; gridSnap = null; },
  };
}

export function resolveDockSlotFromCache(dockSnap, x, item) {
  const { dockRect, dockOffsetWidth, useOffsets, dockSlots } = dockSnap;
  if (!dockSlots.length) return 0;
  if (useOffsets && dockOffsetWidth > 0 && dockRect.width > 0) {
    const localX = (x - dockRect.left) * dockOffsetWidth / dockRect.width;
    const inDock = dockSlots.some(s => s.el === item);
    if (!inDock && dockSlots.length < 4) {
      for (let i = 0; i < dockSlots.length; i++) if (localX < dockSlots[i].left + dockSlots[i].width / 2) return i;
      return dockSlots.length;
    }
    for (let i = 0; i < dockSlots.length - 1; i++) {
      if (localX < (dockSlots[i].left + dockSlots[i].width + dockSlots[i + 1].left) / 2) return i;
    }
    return dockSlots.length - 1;
  }
  for (let i = 0; i < dockSlots.length; i++) {
    if (x < dockSlots[i].right) return i;
  }
  return Math.min(3, dockSlots.length);
}
