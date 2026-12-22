/**
 * @file tab-records.js
 * @description 记录页（page-records）渲染与活跃记录计数
 */

import { escHtml } from '../../../shared/utils/dom.js';
import { byId } from '../core/dom-scope.js';
import { icon } from './icons.js';

const ACTIVE_TRIGGER_STATES = new Set(['进行中', '正常计时', '待触发', '即将触发']);

const isPlainRecord = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const parseEventStatus = (raw) => String(raw || '').match(/事件状态\[([^\]]+)\]/)?.[1]?.trim() || '进行中';
const isEventDone = (raw) => parseEventStatus(raw) === '已完结';
const parseApptStatus = (raw) => String(raw || '').match(/约定状态\[([^\]]+)\]/)?.[1]?.trim() || '待履行';
const isTriggerActive = (t) => Boolean(t && typeof t === 'object' && ACTIVE_TRIGGER_STATES.has(String(t.状态 || '').trim()));

function buildStatusCardsHtml(keys, map, opts) {
  if (!keys.length) {
    return `<div class="story-empty">${escHtml(opts.emptyText)}</div>`;
  }
  return keys
    .map((k) => {
      const raw = String(map[k] || '');
      const st = opts.parseStatus ? opts.parseStatus(raw) : '';
      const cls = st && opts.statusClass ? opts.statusClass(st) : '';
      const cleanBody = opts.stripPrefix ? raw.replace(opts.stripPrefix, '') : raw;
      const badgeHtml = opts.toggleAction
        ? `<span class="appt-badge" data-action="${opts.toggleAction}" data-key="${escHtml(k)}" title="${escHtml(opts.toggleTitle)}">${escHtml(st)}</span>`
        : '';
      return `
        <div class="appt-item ${cls}">
          <div style="flex:1;line-height:1.4">
            <div style="font-weight:bold;color:var(--text-hl);margin-bottom:2px">${escHtml(k)}</div>
            <div style="color:var(--text-main);opacity:0.9">${escHtml(cleanBody)}</div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex:0 0 auto">
            ${badgeHtml}
            <div>
              <span class="log-btn edit" data-action="${opts.editAction}" data-key="${escHtml(k)}" title="修改">${icon('edit')}</span>
              <span class="small-x-btn" data-action="${opts.delAction}" data-key="${escHtml(k)}" title="删除">${icon('x')}</span>
            </div>
          </div>
        </div>`;
    })
    .join('');
}

function buildTriggersHtml(trigs) {
  const sorted = trigs
    .map((t, idx) => ({ t, idx, active: isTriggerActive(t) }))
    .filter(({ t }) => t && typeof t === 'object')
    .sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || a.idx - b.idx);
  const activeCount = sorted.filter((i) => i.active).length;
  if (!sorted.length) {
    return { count: 0, activeCount: 0, html: '<div class="story-empty">暂无触发器</div>' };
  }
  const html = sorted
    .map(({ t, idx, active }) => {
      const stateCls = active ? 'is-active' : 'is-inactive';
      const timerBlock = t.事件计时 ? `<div class="trigger-timer">${escHtml(t.事件计时)}</div>` : '';
      return `
        <div class="trigger-item ${stateCls}">
          <div style="display:flex;flex-direction:column;gap:4px;flex:1;min-width:0;">
            <span class="trigger-badge">${escHtml(t.事件类别 || '事件')}</span>
            <div class="trigger-desc">${escHtml(t.事件简述 || '暂无描述')}</div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;flex:0 0 auto;gap:2px;">
            <span class="trigger-status">${escHtml(t.状态 || '')}</span>
            ${timerBlock}
            <div style="margin-top:4px;">
              <span class="log-btn edit" data-action="edit-trigger" data-idx="${idx}" title="修改">${icon('edit')}</span>
              <span class="small-x-btn" data-action="delete-trigger" data-idx="${idx}" title="删除">${icon('x')}</span>
            </div>
          </div>
        </div>`;
    })
    .join('');
  return { count: sorted.length, activeCount, html };
}

function buildForeshadowsHtml(fores) {
  const entries = fores
    .map((f, idx) => ({ f, idx }))
    .filter(({ f }) => f && typeof f === 'object');
  if (!entries.length) {
    return { count: 0, html: '<div class="story-empty">暂无伏笔</div>' };
  }
  const html = entries
    .map(
      ({ f, idx }) => `
      <div class="foreshadow-item">
        <div style="flex:1;min-width:0;">
          <div class="foreshadow-content">${escHtml(f.伏笔内容 || '')}</div>
          <div class="foreshadow-expect">→ ${escHtml(f.指向的预期结果 || '')}</div>
        </div>
        <div style="flex:0 0 auto;margin-left:6px">
          <span class="log-btn edit" data-action="edit-foreshadow" data-idx="${idx}" title="修改">${icon('edit')}</span>
          <span class="small-x-btn" data-action="delete-foreshadow" data-idx="${idx}" title="删除">${icon('x')}</span>
        </div>
      </div>`
    )
    .join('');
  return { count: entries.length, html };
}

/**
 * 统计记录页当前未完结/活跃条目总数；简洁模式下仅统计待履行约定
 * @param {Record<string, any>} sd
 * @param {boolean} [minimal=false]
 * @returns {number}
 */
export function countActiveRecords(sd, minimal = false) {
  const plot = sd?.剧情 || {};
  const appts = isPlainRecord(plot.约定) ? plot.约定 : {};
  const activeApptCount = Object.keys(appts).filter((k) => parseApptStatus(appts[k]) === '待履行').length;
  if (minimal) return activeApptCount;

  const eventsObj = isPlainRecord(plot.事件) ? plot.事件 : {};
  const activeEventCount = Object.keys(eventsObj).filter((k) => !isEventDone(eventsObj[k])).length;
  const divCount = isPlainRecord(plot.分歧) ? Object.keys(plot.分歧).length : 0;
  const trigs = Array.isArray(plot.剧情触发器) ? plot.剧情触发器 : [];
  const activeTrigCount = trigs.filter(isTriggerActive).length;
  const fores = Array.isArray(plot.伏笔) ? plot.伏笔 : [];
  const foresCount = fores.filter((f) => f && typeof f === 'object').length;

  return activeEventCount + divCount + activeApptCount + activeTrigCount + foresCount;
}

/**
 * 渲染记录页（#page-records）
 * @param {Record<string, any>} sd
 */
export function renderRecordsTab(sd) {
  const data = sd || {};
  const plot = data.剧情 || {};

  const eventsObj = isPlainRecord(plot.事件) ? plot.事件 : {};
  const eventKeys = Object.keys(eventsObj).sort((a, b) => (isEventDone(eventsObj[a]) ? 1 : 0) - (isEventDone(eventsObj[b]) ? 1 : 0));
  const activeEventCount = eventKeys.filter((k) => !isEventDone(eventsObj[k])).length;
  const eventsHtml = buildStatusCardsHtml(eventKeys, eventsObj, {
    emptyText: '暂无重要事件',
    parseStatus: parseEventStatus,
    statusClass: (st) => (st === '已完结' ? 'done' : ''),
    stripPrefix: /事件状态\[[^\]]+\]\s*\|\s*/,
    toggleAction: 'toggle-plot-event',
    toggleTitle: '点击切换事件状态',
    editAction: 'edit-plot-event',
    delAction: 'delete-plot-event',
  });

  const divObj = isPlainRecord(plot.分歧) ? plot.分歧 : {};
  const divKeys = Object.keys(divObj);
  const divsHtml = buildStatusCardsHtml(divKeys, divObj, {
    emptyText: '暂无剧情分歧',
    editAction: 'edit-plot-divergence',
    delAction: 'delete-plot-divergence',
  });

  const appts = isPlainRecord(plot.约定) ? plot.约定 : {};
  const apptKeys = Object.keys(appts).sort((a, b) => (parseApptStatus(appts[a]) === '待履行' ? 0 : 1) - (parseApptStatus(appts[b]) === '待履行' ? 0 : 1));
  const activeApptCount = apptKeys.filter((k) => parseApptStatus(appts[k]) === '待履行').length;
  const apptsHtml = buildStatusCardsHtml(apptKeys, appts, {
    emptyText: '暂无约定',
    parseStatus: parseApptStatus,
    statusClass: (st) => (st === '已履行' ? 'done' : st === '已失约' ? 'missed' : ''),
    stripPrefix: /约定状态\[[^\]]+\]\s*\|\s*/,
    toggleAction: 'toggle-appointment',
    toggleTitle: '点击切换约定状态',
    editAction: 'edit-appointment',
    delAction: 'delete-appointment',
  });

  const trigs = Array.isArray(plot.剧情触发器) ? plot.剧情触发器 : [];
  const trigBuilt = buildTriggersHtml(trigs);
  const fores = Array.isArray(plot.伏笔) ? plot.伏笔 : [];
  const foresBuilt = buildForeshadowsHtml(fores);

  const recordSections = [
    { order: 0, title: '重要事件', count: eventKeys.length, activeCount: activeEventCount, minimalHide: true, addAction: 'add-plot-event', clearAction: 'delete-all-plot-events', bodyHtml: eventsHtml },
    { order: 1, title: '剧情分歧', count: divKeys.length, activeCount: divKeys.length, minimalHide: true, addAction: 'add-plot-divergence', clearAction: 'delete-all-plot-divergences', bodyHtml: divsHtml },
    { order: 2, title: '约定', count: apptKeys.length, activeCount: activeApptCount, minimalHide: false, addAction: 'add-appointment', clearAction: 'delete-all-appointments', bodyHtml: apptsHtml },
    { order: 3, title: '剧情触发器', count: trigBuilt.count, activeCount: trigBuilt.activeCount, minimalHide: true, addAction: 'add-trigger', clearAction: 'delete-all-triggers', bodyHtml: trigBuilt.html },
    { order: 4, title: '暗线伏笔', count: foresBuilt.count, activeCount: foresBuilt.count, minimalHide: true, addAction: 'add-foreshadow', clearAction: 'delete-all-foreshadows', bodyHtml: foresBuilt.html },
  ].sort((a, b) => (b.count !== a.count ? b.count - a.count : b.activeCount !== a.activeCount ? b.activeCount - a.activeCount : a.order - b.order));

  const sectionsHtml = recordSections
    .map((sec) => {
      const cls = sec.minimalHide ? 'data-block mvu-minimal-hide' : 'data-block';
      const countPillHtml = sec.count > 0
        ? (sec.activeCount !== sec.count
          ? `<span class="block-count-pill" title="进行中 ${sec.activeCount} / 共 ${sec.count}">${sec.activeCount}/${sec.count}</span>`
          : `<span class="block-count-pill">${sec.count}</span>`)
        : '';
      const clearBtn = sec.count > 0
        ? `<button type="button" class="block-action-btn is-danger" data-action="${sec.clearAction}">${icon('trash')} 一键清空</button>`
        : '';
      return `
        <div class="${cls}">
          <div class="block-header">
            <span class="block-header-title">${sec.title}${countPillHtml}</span>
            <div class="block-header-actions">
              <button type="button" class="block-action-btn" data-action="${sec.addAction}">${icon('plus')} 添加</button>
              ${clearBtn}
            </div>
          </div>
          <div>${sec.bodyHtml}</div>
        </div>`;
    })
    .join('');

  const page = byId('page-records');
  if (!page) return;
  page.innerHTML = sectionsHtml;
}
