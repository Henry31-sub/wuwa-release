/**
 * @file tab-story.js
 * @description 剧情页（page-story）渲染
 */

import { getCurrentSideQuest } from '../../../shared/contracts/companion.js';
import { escHtml } from '../../../shared/utils/dom.js';
import { byId } from '../core/dom-scope.js';
import { getPlotTrailEntrySummary } from '../core/plot-entry.js';
import { icon } from './icons.js';

const safeVal = (v, def = '--') => (v !== undefined && v !== null && v !== '' ? v : def);

function buildPlotTrailEntryHtml(sd) {
  const summary = getPlotTrailEntrySummary(sd);
  const pendingHintHtml = summary.pendingAiAdvance ? '<span class="story-trail-alert">待确认推进</span>' : '';
  const companionBadgeHtml = summary.unlockedPendingCount > 0 ? `<span class="story-trail-badge">${summary.unlockedPendingCount}</span>` : '';
  return `
    <div class="story-trail-entry">
      <div class="story-trail-summary">
        <div class="story-trail-badges">
          <span class="story-trail-phase">${escHtml(summary.phaseLabel)}</span>
          <span class="story-trail-stat">${escHtml(summary.companionStatLabel)}</span>
        </div>
        ${pendingHintHtml}
      </div>
      <div class="story-trail-actions">
        <button type="button" class="story-trail-primary" id="btn-open-plot-trail" data-action="open-plot-trail" data-view="current" title="打开漂泊行迹">${icon('compass')}<span>打开漂泊行迹</span></button>
        <div class="story-trail-pills">
          <button type="button" class="story-trail-pill" id="btn-open-plot-atlas" data-action="open-plot-trail" data-view="atlas" title="查看地域总览">${icon('layers')}<span>地域总览</span></button>
          <button type="button" class="story-trail-pill" id="btn-open-plot-companions" data-action="open-plot-trail" data-view="companions" title="查看支线">${icon('sparkles')}<span>支线</span>${companionBadgeHtml}</button>
        </div>
      </div>
    </div>`;
}

/**
 * 渲染剧情页（#page-story）
 * @param {Record<string, any>} sd
 */
export function renderStoryTab(sd) {
  const data = sd || {};
  const plot = data.剧情 || {};
  const prog = plot.主线进度 || {};

  const curSide = getCurrentSideQuest(data);
  const compRow = curSide ? `<div class="row"><span class="label">当前支线</span><span class="val hl">${escHtml(curSide)}</span></div>` : '';
  const page = byId('page-story');
  if (!page) return;
  page.innerHTML = `
    <div class="data-block">
      <div class="block-header"><span>命途航标</span></div>
      ${buildPlotTrailEntryHtml(data)}
      <div class="row"><span class="label">剧情版本</span><span class="val hl">${escHtml(safeVal(plot.剧情显示))}</span></div>
      <div class="row"><span class="label">后日谈</span><span class="val">${String(plot.是否为后日谈) === 'true' ? '是' : '否'}</span></div>
      ${compRow}
      <div class="row"><span class="label">长期目标</span><span class="val editable-text" title="点击修改目标" data-action="edit-goal">${escHtml(safeVal(plot.当前长期目标))}</span></div>
    </div>
    <div class="data-block">
      <div class="block-header"><span>当前推进</span></div>
      <div class="row"><span class="label">当前事件</span><span class="val editable-text" title="点击修改当前事件" data-action="edit-story-var" data-key="当前事件" data-label="当前事件">${escHtml(safeVal(prog.当前事件))}</span></div>
      <div class="row"><span class="label">当前节点</span><span class="val editable-text" title="点击修改当前节点" data-action="edit-story-var" data-key="当前节点" data-label="当前节点">${escHtml(safeVal(prog.当前节点))}</span></div>
      <div class="row"><span class="label">下一节点</span><span class="val editable-text" title="点击修改下一节点" data-action="edit-story-var" data-key="下一节点" data-label="下一节点">${escHtml(safeVal(prog.下一节点))}</span></div>
    </div>
    <div class="data-block">
      <div class="block-header"><span>阶段记录</span></div>
      <div class="row"><span class="label">上一事件</span><span class="val editable-text" title="点击修改上一事件" data-action="edit-story-var" data-key="已完成事件" data-label="上一事件">${escHtml(safeVal(prog.已完成事件))}</span></div>
      <div class="row"><span class="label">上一节点</span><span class="val editable-text" title="点击修改上一节点" data-action="edit-story-var" data-key="已完成节点" data-label="上一节点">${escHtml(safeVal(prog.已完成节点))}</span></div>
      <div class="row"><span class="label">终止条件</span><span class="val editable-text" title="点击修改终止条件" data-action="edit-story-var" data-key="章节终止条件" data-label="章节终止条件">${escHtml(safeVal(plot.章节终止条件))}</span></div>
    </div>`;
}
