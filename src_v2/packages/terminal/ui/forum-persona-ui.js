/**
 * @file forum-persona-ui.js
 * @description 索拉论坛「我的马甲」（昵称 + IP 属地自动识别/手动设置，基于 dialog / toast / avatar-media）
 */

import { escHtml, DisposableStore, asElement } from '../../../shared/utils/dom.js';
import { FORUM_IP_PRESETS, FORUM_RANDOM_NICKS } from '../data/forum-config.js';
import { inferRegionFromPlace, getRegionParent } from '../data/char-regions.js';
import { getHostDoc, getJQ } from '../core/host-env.js';
import { getCurrentWorldPlace } from '../core/time-quote.js';
import { getForumPersonaStored, saveForumPersonaStored } from '../core/forum-store.js';
import { openSheet, closeSheet } from './kit/dialog.js';
import { showToast } from './kit/toast.js';
import { hashAvatarColor } from './kit/avatar-media.js';

const DIRECT_IPS = new Set([
  '今州', '玄方地界', '明庭', '梦州', '越州', '重州', '华胥研究院',
  '拉古那', '七丘', '拉海洛', '黑海岸',
  '普罗维亚', '水牛岩', '无法地带', '旧伊甸', '布法罗山脉',
  '阿尔戈港', '大盐瑚泉', '荒弃平原', '沉落海', '穹顶城',
]);

let personaStore = null;
let draftAutoIp = true;

/** 读取玩家当前所在地变量并自动推断论坛 IP 属地 */
export function detectAutoForumIp() {
  const worldPlace = String(getCurrentWorldPlace() || '').trim();
  if (!worldPlace) return { ip: '未知', worldPlace: '' };
  if (/乘霄山|虹镇|落泉居/.test(worldPlace)) return { ip: '乘霄山', worldPlace };
  if (/黎乔利/.test(worldPlace)) return { ip: '黎乔利群岛', worldPlace };
  if (/莉莉兰德/.test(worldPlace)) return { ip: '莉莉兰德', worldPlace };
  if (/星炬/.test(worldPlace)) return { ip: '星炬学院', worldPlace };
  if (/罗伊冰原|冰原/.test(worldPlace)) return { ip: '罗伊冰原', worldPlace };
  if (/浮光林/.test(worldPlace)) return { ip: '浮光林', worldPlace };
  if (/重州/.test(worldPlace)) return { ip: '重州', worldPlace };
  if (/水牛岩|水牛酒吧|极饿餐厅|长滩汽车影院|西岸墓穴/.test(worldPlace)) return { ip: '水牛岩', worldPlace };
  if (/无法地带|翎鹰聚落|普罗米厄峰/.test(worldPlace)) return { ip: '无法地带', worldPlace };
  if (/旧伊甸|浮士德|卡文迪什|穹泉水道/.test(worldPlace)) return { ip: '旧伊甸', worldPlace };
  if (/沉落海/.test(worldPlace)) return { ip: '沉落海', worldPlace };
  if (/大盐瑚泉|沙中海渊|原爆点|南汀格/.test(worldPlace)) return { ip: '大盐瑚泉', worldPlace };
  if (/荒弃平原|铁鲸落|康耐特|捕梦者聚落|哀悼墓园/.test(worldPlace)) return { ip: '荒弃平原', worldPlace };
  if (/阿尔戈港|阿尔戈/.test(worldPlace)) return { ip: '阿尔戈港', worldPlace };
  if (/穹顶城/.test(worldPlace)) return { ip: '穹顶城', worldPlace };
  if (/普罗维亚/.test(worldPlace)) return { ip: '普罗维亚', worldPlace };
  if (/布法罗山脉|布法罗|穹泉山底|潮汐之心/.test(worldPlace)) return { ip: '布法罗山脉', worldPlace };

  const inferred = inferRegionFromPlace(worldPlace);
  if (DIRECT_IPS.has(inferred)) return { ip: inferred, worldPlace };
  const parent = getRegionParent(inferred);
  if (parent === '瑝珑' || /瑝珑/.test(worldPlace)) return { ip: '瑝珑', worldPlace };
  if (parent === '黎那汐塔' || /黎那汐塔/.test(worldPlace)) return { ip: '黎那汐塔', worldPlace };
  if (parent === '新联邦' || /新联邦|联邦城/.test(worldPlace)) return { ip: '普罗维亚', worldPlace };
  return { ip: '未知', worldPlace };
}

export function getForumPersona() {
  const stored = getForumPersonaStored();
  const { ip: autoIp, worldPlace } = detectAutoForumIp();
  const isManual = stored.ipMode === 'manual' && Boolean(stored.manualIp.trim());
  const ip = isManual ? stored.manualIp.trim() : autoIp;
  const nickname = stored.nickname.trim() || '匿名共鸣者';
  return { nickname, ip, ipMode: isManual ? 'manual' : 'auto', autoIp, worldPlace };
}

export function renderPersonaBars() {
  const p$ = getJQ();
  if (!p$) return;
  const info = getForumPersona();
  const initial = info.nickname.slice(0, 1) || '匿';
  const color = hashAvatarColor(info.nickname);
  const modeTag = info.ipMode === 'auto' ? '自动' : '自选';

  const $composeBar = p$('#fx-frm-compose-persona');
  if ($composeBar.length) {
    $composeBar.html(
      `<span class="fx-frm-persona-av" style="background:${color}">${escHtml(initial)}</span>` +
      `<div class="fx-frm-persona-meta">` +
        `<div class="fx-frm-persona-name">${escHtml(info.nickname)}</div>` +
        `<div class="fx-frm-persona-sub">属地：${escHtml(info.ip)} · ${modeTag}</div>` +
      `</div>` +
      `<span class="fx-frm-persona-edit">换马甲</span>`
    );
  }

  const $replyBtn = p$('#fx-frm-reply-persona-btn');
  if ($replyBtn.length) {
    $replyBtn
      .attr('title', `当前马甲：${info.nickname}（属地：${info.ip}），点击修改`)
      .html(
        `<span class="fx-frm-reply-av" style="background:${color}">${escHtml(initial)}</span>` +
        `<span class="fx-frm-reply-ip">${escHtml(info.ip)}</span>`
      );
  }
}

function renderPersonaSheetChips(selectedIp, isAuto) {
  const p$ = getJQ();
  if (!p$) return;
  const cur = String(selectedIp || '').trim();
  p$('#fx-frm-persona-ip-presets').html(
    FORUM_IP_PRESETS.map(
      (ip) => `<button type="button" class="fx-frm-ip-chip${!isAuto && cur === ip ? ' is-active' : ''}" data-persona-ip="${escHtml(ip)}">${escHtml(ip)}</button>`
    ).join('')
  );
  p$('#fx-frm-persona-auto-btn').toggleClass('is-active', Boolean(isAuto));
}

export function openForumPersonaSheet() {
  const p$ = getJQ();
  if (!p$) return;
  const info = getForumPersona();
  draftAutoIp = info.ipMode === 'auto';
  p$('#fx-frm-persona-nick').val(info.nickname);
  p$('#fx-frm-persona-ip').val(draftAutoIp ? info.autoIp : info.ip);
  p$('#fx-frm-persona-auto-sub').text(
    info.worldPlace ? `当前地点：${info.worldPlace} → ${info.autoIp}` : `当前未检测到地点变量 → ${info.autoIp}`
  );
  openSheet('#fx-frm-persona-sheet', { nested: true, disposables: personaStore });
  renderPersonaSheetChips(draftAutoIp ? '' : info.ip, draftAutoIp);
}

export function closeForumPersonaSheet() {
  closeSheet('#fx-frm-persona-sheet');
}

export function isForumPersonaSheetOpen() {
  return Boolean(getHostDoc()?.getElementById('fx-frm-persona-sheet')?.classList?.contains('is-open'));
}

export function bindForumPersonaEvents(disposables = null) {
  const p$ = getJQ();
  const doc = getHostDoc();
  if (!p$ || !doc) return;

  personaStore?.dispose?.();
  const store = new DisposableStore();
  personaStore = store;
  if (disposables?.add) disposables.add(() => store.dispose());
  store.add(() => { if (personaStore === store) personaStore = null; });

  const onIdClick = (id, fn) => {
    const el = doc.getElementById(id);
    if (el) store.listen(el, 'click', fn);
  };

  onIdClick('fx-frm-persona-rand-nick', () => {
    const nickEl = doc.getElementById('fx-frm-persona-nick');
    const cur = String(nickEl?.value || '').trim();
    const pool = FORUM_RANDOM_NICKS.filter((n) => n !== cur);
    const next = pool[Math.floor(Math.random() * pool.length)] || FORUM_RANDOM_NICKS[0];
    if (nickEl) nickEl.value = next;
  });

  onIdClick('fx-frm-persona-auto-btn', () => {
    const { ip: autoIp, worldPlace } = detectAutoForumIp();
    draftAutoIp = true;
    const ipEl = doc.getElementById('fx-frm-persona-ip');
    if (ipEl) ipEl.value = autoIp;
    p$('#fx-frm-persona-auto-sub').text(
      worldPlace ? `当前地点：${worldPlace} → ${autoIp}` : `当前未检测到地点变量 → ${autoIp}`
    );
    renderPersonaSheetChips('', true);
  });

  const presetsEl = doc.getElementById('fx-frm-persona-ip-presets');
  if (presetsEl) {
    store.listen(presetsEl, 'click', (ev) => {
      const btn = asElement(ev.target)?.closest?.('[data-persona-ip]');
      if (!btn) return;
      const ip = String(btn.getAttribute('data-persona-ip') || '').trim();
      draftAutoIp = false;
      const ipEl = doc.getElementById('fx-frm-persona-ip');
      if (ipEl) ipEl.value = ip;
      renderPersonaSheetChips(ip, false);
    });
  }

  const ipInputEl = doc.getElementById('fx-frm-persona-ip');
  if (ipInputEl) {
    store.listen(ipInputEl, 'input', () => {
      draftAutoIp = false;
      renderPersonaSheetChips(String(ipInputEl.value || '').trim(), false);
    });
  }

  onIdClick('fx-frm-persona-save', async () => {
    const nickEl = doc.getElementById('fx-frm-persona-nick');
    const nick = String(nickEl?.value || '').trim();
    const ipVal = String(ipInputEl?.value || '').trim();
    if (!nick) {
      showToast('请填写匿名昵称', { type: 'warning' });
      try { nickEl?.focus?.(); } catch { /* ignore */ }
      return;
    }
    if (!draftAutoIp && !ipVal) {
      showToast('请填写或选择 IP 属地', { type: 'warning' });
      try { ipInputEl?.focus?.(); } catch { /* ignore */ }
      return;
    }
    await saveForumPersonaStored({
      nickname: nick,
      ipMode: draftAutoIp ? 'auto' : 'manual',
      manualIp: draftAutoIp ? '' : ipVal,
    });
    renderPersonaBars();
    closeForumPersonaSheet();
    showToast('马甲已保存', { type: 'success' });
  });

  onIdClick('fx-frm-compose-persona', (e) => { e.stopPropagation(); openForumPersonaSheet(); });
  onIdClick('fx-frm-reply-persona-btn', (e) => { e.stopPropagation(); openForumPersonaSheet(); });

  renderPersonaBars();
}
