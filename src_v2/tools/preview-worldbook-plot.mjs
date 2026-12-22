/**
 * @file src_v2/tools/preview-worldbook-plot.mjs
 * @description 离线预览世界书仿真条目、漂泊行迹交接弹窗与 URL 查询参数确定性路由脚本
 */

export function createRichPreviewWorldbookEntries() {
  const wb = (uid, name, enabled, content, keys = []) => ({
    uid, name, enabled, content,
    strategy: keys.length ? { type: 'selective', keys } : { type: 'constant', keys: [] },
  });
  const charPairs = [
    [1, '今汐', true, '今汐是处女，今州令尹，温润端方。', '今汐是处女，今州令尹简版。'],
    [3, '守岸人', true, '守岸人，黑海岸守望者，星海归宿。', '守岸人简版。'],
    [5, '长离', false, '长离是处女，令尹参事。', '长离是处女，简版。'],
    [7, '椿', true, '椿，黑海岸执花。', '椿简版。'],
    [9, '珂莱塔', false, '珂莱塔，莫塔里家族千金。', '珂莱塔简版。'],
    [11, '秧秧', false, '秧秧，夜归军成员。', '秧秧简版。'],
    [13, '卡提希娅', false, '卡提希娅，黎那汐塔同行者。', '卡提希娅简版。'],
  ].flatMap(([uid, n, proOn, proTxt, liteTxt]) => [wb(uid, `♀️${n}[Pro]`, proOn, proTxt, [n]), wb(uid + 1, `♀️${n}[Lite]`, !proOn, liteTxt, [n])]);
  return [
    ...charPairs,
    wb(20, '✍️v1.0 P1：瑝珑序幕', true, '今州城主线第一幕剧情。', ['v1.0']),
    wb(21, '✍️v1.1 P1：乘霄雪影', false, '乘霄山雪原篇章。', ['v1.1']),
    wb(22, '✍️v1.3 P1：黑海岸星海', true, '泰缇斯枢纽与海岸守望。'),
    wb(23, '✍️v2.0 P1：黎那汐塔狂欢', false, '拉古那城狂欢节序幕。', ['v2.0']),
    wb(25, '🎬️v1.0 瑝珑梗概', true, 'v1.0 瑝珑主线梗概回顾。', ['v1.0']),
    wb(26, '🎬️v1.3 黑海岸梗概', true, 'v1.3 黑海岸剧情梗概。'),
    wb(27, '🎬️v2.0 黎那汐塔梗概', false, 'v2.0 黎那汐塔剧情梗概。', ['v2.0']),
    wb(30, '🗺️🐉今州城', true, '瑝珑边陲重镇今州城地理设定。', ['今州']),
    wb(31, '🗺️🌊黑海岸', true, '泰缇斯系统与黑海岸群岛设定。', ['黑海岸']),
    wb(34, '👥🗽柯林奇联合广播公司', true, '垄断新联邦新闻、影视、广告与媒体飞瀑的传媒巨头，口号「以想象筑梦，为真实赋形」。', ['柯林奇联合广播公司', '柯林奇', '媒体飞瀑', '27号台']),
    wb(35, '📍🗽普罗维亚', true, '新联邦核心大都会与金融商业中枢，高耸霓虹与全息天幕交错。', ['普罗维亚', '普罗维亚时报', '旧伊甸']),
    wb(36, '📍🗽水牛岩', true, '布法罗山脉矿业与淘金客聚集的边境聚落，治安混杂但情报流通极快。', ['水牛岩', '布法罗山脉', '淘金客']),
    wb(37, '🍔🗽布法罗山脉特色饮食', true, '水牛岩铁板热狗、烟熏烤肋排、盐泉特调汽水与边境公路汽车影院夜宵。', ['铁板热狗', '盐泉特调', '汽车影院']),
    wb(38, '📚🗽共鸣限擎与黑石网络', true, '新联邦推行的共鸣限擎订阅与接入黑石信息网络的公共信标系统。', ['共鸣限擎', '黑石信息网络', '灰岭能源', '哈默韦医疗']),
    wb(32, '📚🌍声骸机制', false, '声骸吸收与共鸣频率基础设定。', ['声骸']),
    wb(33, '📚⚙️索拉里斯基础', true, '悲鸣、共鸣者与终端通讯基础规则。'),
    wb(90, '00_📌[默认]状态栏', true, '<status_current_variable>\n当前处于离线预览仿真环境。\n</status_current_variable>'),
    wb(91, '11_📌正文美化（可关）[mvu_plot]', true, '正文美化对话格式提示词（离线预览仿真条目）。'),
    wb(99, '世界观秘密设定', false, '[WORLDBOOK_SENTINEL_SECRET] 严禁透传至电台自动配乐 Prompt 的世界书机密正文。', ['秘密']),
  ];
}

export function createExtraScrollableFloors() {
  return [
    { message_id: 5, is_user: true, name: '漂泊者', mes: '推开茶馆二楼的雕花木窗，城南晚风混着桂花香扑面而来。“刚收到终端提醒，今晚今州城的频率读数比往常平稳得多。”' },
    { message_id: 6, is_user: false, name: '长离', mes: '长离落下一枚白子，唇角微扬：“风起之前往往最静，趁着茶汤尚温，不妨顺手核对一下今州附近的委托。”' },
    { message_id: 7, is_user: false, name: '秧秧', mes: '夜归军的巡逻灯在街角一闪而过，秧秧顺着风声望向茶馆檐下：“云陵谷南坡的余波已经减弱，明天一早就可以继续前行了。”' },
    { message_id: 8, is_user: true, name: '漂泊者', mes: '点开终端确认了几条未读飞讯，顺手把先约电台切到柔和的夜间曲目。' },
    { message_id: 9, is_user: false, name: '爱弥斯', mes: '通讯器里传来轻快的哼唱声：“我刚把新编的旋律上传进曲库啦，记得打开歌词页一起听哦！”' },
    { message_id: 10, is_user: false, name: '珂莱塔', mes: '从拉古那跨海发来的加密简讯在屏角轻闪：“莫塔里这边备好了晚宴，下一次航线经过黎那汐塔时别忘了赴约。”' },
    { message_id: 11, is_user: false, name: '今汐', mes: [
      '城南茶室的雕花窗半掩着，晚风卷着淡淡桂香落在案几上。今汐微微颔首，拂袖示意身侧的空位。',
      '今汐「风停了，先坐下歇息片刻吧。」',
      '今汐「城南茶室新到了云雾茶，趁热尝尝看。」',
      '长离放下茶杯，眼尾带着几分淡笑，指尖轻轻点过棋盘一角。',
      '长离「棋局未终，不必急着起身。不妨先听听今州城南的回响。」',
      '守岸人“星海的潮汐今夜格外平静，有我在你身侧，不必担忧。”',
      '[[PV_Q_QUOTE_DEMO]]',
      '{景燃}「消息我已经送到，剩下的看你。」',
    ].join('\n') },
    { message_id: 12, is_user: false, name: '卡提希娅', mes: [
      '[[PV_NESTED_DIV_DEMO]]',
      '{{user}}「好，正好有几处细节想当面汇报。」',
      '漂泊者「我们这就动身，顺路去边庭一趟。」',
      '巡尉抬手敬礼，目光扫过前方警戒线。',
      '巡尉「前方路段正在清点残象波纹，请稍候通行。」',
      '阿布「哼哼，别光顾着聊天，城南那家点心铺快收摊啦！」',
      '蒂娜「今州城南的物资清点已经完毕，随时可以启程。」',
      'IRIS「数据流已同步完毕，当前频道状态正常。」',
      '[[PV_PROTECTED_EXCLUSION_DEMO]]',
    ].join('\n') },
  ];
}

export function buildPlotAndRoutingScript(defaultView = 'home') {
  return String.raw`
      // ---------- 仿真 SillyTavern 对话框与世界书按钮注册 ----------
      window.confirm = () => true;
      window.prompt = (_msg, defVal) => String(defVal ?? '3');
      window.alert = (msg) => pushToast('info', String(msg || '').slice(0, 120));
      window.replaceScriptButtons = () => {};
      window.appendInexistentScriptButtons = () => {};
      window.getButtonEvent = (name) => 'preview_btn_' + String(name || '');
      window.getWorldInfoPrompt = async () => ({
        activated: [
          { uid: 30, world: 'WuWa_Mock_World', token_count: 145 },
          { uid: 31, world: 'WuWa_Mock_World', token_count: 132 },
          { uid: 33, world: 'WuWa_Mock_World', token_count: 118 },
        ],
      });

      // ---------- 仿真漂泊行迹 <dialog> ----------
      let plotDialogEl = null, plotReturnMeta = null;
      function closePreviewPlotDialog() {
        const ret = plotReturnMeta; plotReturnMeta = null;
        if (plotDialogEl) { try { if (plotDialogEl.open) plotDialogEl.close(); } catch {} plotDialogEl.remove(); plotDialogEl = null; }
        if (ret) window.dispatchEvent(new CustomEvent('wuwa:terminal-return', { detail: { from: 'plot', returnTab: ret.returnTab } }));
      }
      window.addEventListener('wuwa:plot-open', (ev) => {
        ev.preventDefault(); closePreviewPlotDialog();
        const detail = ev?.detail || {};
        plotReturnMeta = detail.returnToTerminal ? { returnTab: detail.returnTab || 'home' } : null;
        const dlg = document.createElement('dialog');
        dlg.className = 'wuwa-plot-trail-dialog';
        dlg.setAttribute('aria-label', '漂泊行迹');
        dlg.innerHTML =
          '<div class="pv-plot-sheet" data-theme="' + (detail.theme === 'light' ? 'light' : 'dark') + '">' +
            '<div class="pv-plot-head"><h3>漂泊行迹</h3><button type="button" class="pv-plot-close" id="pv-plot-close-btn">返回终端</button></div>' +
            '<p style="margin:0 0 10px;opacity:0.78;font-size:13.5px;line-height:1.6;">当前章节：' + (SCENES[curSceneKey]?.chapterTitle || 'v1.0 P1：城南阳光与茶香') + '</p>' +
            '<p style="margin:0;opacity:0.62;font-size:12.5px;">按 ESC 或点击右上角按钮返回终端，验证跨包挂起与恢复往返。</p></div>';
        dlg.addEventListener('cancel', (e) => { e.preventDefault(); closePreviewPlotDialog(); });
        dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('#pv-plot-close-btn')) closePreviewPlotDialog(); });
        document.body.appendChild(dlg); dlg.showModal(); plotDialogEl = dlg;
      });

      // ---------- URL 参数解析（支持正文美化风格/头像/日夜/漂泊者拓扑验证） ----------
      const params = new URLSearchParams(window.location.search || '');
      const qMode = params.get('mode'), qTheme = params.get('theme'), qCompanion = params.get('companion');
      const qView = params.get('view') || ${JSON.stringify(defaultView)}, qChat = params.get('chat') || '', qDrawer = params.get('drawer');
      const qPost = params.get('post') || '', qDock = params.get('dock'), qWbTab = params.get('wbtab'), qFloat = params.get('float');
      const qDlgBeautify = params.get('dialogueBeautify'), qStylePreset = params.get('stylePreset'), qRoverMode = params.get('roverMode');
      const qDynamic = params.get('dynamicEnabled'), qStaticSource = params.get('defaultStaticSource'), qForceSquare = params.get('forceSquare');

      let previewPlayerName = '漂泊者';
      const origGetContext = window.getContext;
      window.getContext = () => ({ ...origGetContext(), name1: previewPlayerName });
      window.SillyTavern = { getContext: window.getContext };

      function applyPreviewHostTheme(theme) {
        const next = theme === 'light' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-preview-theme', next);
        document.getElementById('sheld')?.setAttribute('data-theme', next);
      }
      function bindHostThemeSync() {
        const panel = document.getElementById('fx-main-panel');
        if (!panel || panel.dataset.pvThemeSync) return;
        panel.dataset.pvThemeSync = '1';
        applyPreviewHostTheme(panel.getAttribute('data-theme') || globalVars.fx_theme_mode);
        new MutationObserver(() => applyPreviewHostTheme(panel.getAttribute('data-theme'))).observe(panel, { attributes: true, attributeFilter: ['data-theme'] });
      }
      function hydratePreviewDialogueFloors() {
        const mk = (tag, text) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; return el; };
        for (const id of [11, 12]) {
          const box = document.querySelector('#chat .mes[mesid="' + id + '"] .mes_text');
          if (!box || box.dataset.pvHydrated) continue;
          box.dataset.pvHydrated = '1';
          const lines = String(box.textContent || '').split('\n').filter(Boolean);
          box.textContent = '';
          for (const line of lines) {
            if (line === '[[PV_Q_QUOTE_DEMO]]') {
              const p = mk('p'); p.append(document.createTextNode('朽叶千咲'), mk('q', '这一带的残象已经清理干净了。')); box.appendChild(p);
            } else if (line === '[[PV_NESTED_DIV_DEMO]]') {
              const wrap = mk('div'); wrap.className = 'pv-story-wrap';
              wrap.appendChild(mk('p', '卡提希娅回眸望来，裙摆在微风里轻轻一荡。'));
              wrap.appendChild(mk('p', '卡提希娅「风穿过高廊时，总像在轻声应和。」')); box.appendChild(wrap);
            } else if (line === '[[PV_PROTECTED_EXCLUSION_DEMO]]') {
              const pre = mk('pre'); pre.appendChild(mk('code', '今汐「代码块里不应被替换」'));
              const det = mk('details'); det.append(mk('summary', '思考'), mk('p', '今汐「思考区里不应被替换」'));
              box.append(pre, det);
            } else box.appendChild(mk('p', line));
          }
        }
      }
      hydratePreviewDialogueFloors();

      if (qMode === 'ios' || qMode === 'classic') try { ['phoneHome', 'desktopHome', 'homeMode'].forEach((k) => localStorage.setItem('wuwa.fx.' + k, qMode)); } catch {}
      if (['off', 'left', 'right', 'float'].includes(qCompanion)) try { localStorage.setItem('wuwa.fx.pcCompanion', qCompanion); } catch {}
      if (qDrawer === '1' || qDrawer === '0') try { localStorage.setItem('wuwa.fx.pcDrawer.group', qDrawer); localStorage.setItem('wuwa.fx.pcDrawer.dm', qDrawer); } catch {}
      applyPreviewHostTheme(qTheme === 'light' ? 'light' : 'dark');
      try {
        const wbRaw = JSON.parse(localStorage.getItem('wuwa_wb_v4_0_settings') || '{}') || {};
        if (qTheme === 'dark' || qTheme === 'light') {
          globalVars.fx_theme_mode = qTheme; localStorage.setItem('cg_gallery_theme', qTheme);
          wbRaw.uiDarkMode = qTheme === 'dark'; wbRaw.floatVisible = qFloat === '1' || qView === 'worldbook-float';
        } else if (qFloat === '1' || qView === 'worldbook-float') wbRaw.floatVisible = true;
        else if (wbRaw.floatVisible === undefined) wbRaw.floatVisible = false;
        localStorage.setItem('wuwa_wb_v4_0_settings', JSON.stringify(wbRaw));
      } catch {}

      const ROVER_TOPOLOGIES = {
        'canon-m': { name: 'Nueve', isRover: true, gender: '男', npcExists: false, npcGender: '女', mode: '原著漂泊者' },
        'canon-f': { name: '漂泊者', isRover: true, gender: '女', npcExists: false, npcGender: '男', mode: '原著漂泊者' },
        oc: { name: '林澈', isRover: false, gender: '男', npcExists: false, npcGender: '女', mode: '完全自定义' },
        dual: { name: '林澈', isRover: true, gender: '男', npcExists: true, npcGender: '女', mode: '原著漂泊者' },
      };
      function applyRoverMode(mode, notify = false) {
        const sd = mvuData?.stat_data, spec = ROVER_TOPOLOGIES[String(mode || '').toLowerCase()];
        if (!sd || !spec) return;
        if (chatVars.fx_user_profile) chatVars.fx_user_profile.avatar = '';
        previewPlayerName = spec.name;
        sd.玩家.是否是漂泊者 = spec.isRover; sd.玩家.性别 = spec.gender;
        sd.世界.NPC漂泊者 = { 是否存在: spec.npcExists, 性别: spec.npcGender };
        chatVars.主角档案 = { 模式: spec.mode, 基础信息: { 姓名: spec.name, 性别: spec.gender } };
        if (spec.npcExists) sd.角色['漂泊者'] = { 是否在场: true, 联系方式: true, 性别: spec.npcGender, 心情: '平静', 好感度: 85, 归属: '同行' };
        else delete sd.角色['漂泊者'];
        renderMvuInspector();
        if (notify) {
          window.eventEmit(window.Mvu.events.VARIABLE_UPDATE_ENDED);
          window.dispatchEvent(new CustomEvent('wuwa:dialogue-beautify-changed', { detail: { roverMode: mode } }));
        }
      }
      if (qRoverMode) applyRoverMode(qRoverMode, false);

      function readSeededDlgConfig() {
        const cur = globalVars.wuwa_miniapps_config?.dialogueBeautify || {};
        return {
          enabled: cur.enabled !== false, stylePreset: cur.stylePreset || 'theater',
          dynamicEnabled: cur.dynamicEnabled !== false, defaultStaticSource: cur.defaultStaticSource || 'alt1',
          forceSquare: Boolean(cur.forceSquare), mergeConsecutive: cur.mergeConsecutive !== false,
          fontScale: cur.fontScale || 100, themeMode: cur.themeMode || 'auto', customAvatars: cur.customAvatars || {},
        };
      }
      function seedDialogueBeautifyConfig(patch = {}) {
        const next = { ...readSeededDlgConfig(), ...(typeof patch === 'boolean' ? { enabled: patch } : patch) };
        if (!['theater', 'folio', 'bubble'].includes(next.stylePreset)) next.stylePreset = 'theater';
        if (!['alt1', 'alt2', 'standing', 'avatar'].includes(next.defaultStaticSource)) next.defaultStaticSource = 'alt1';
        next.dynamicEnabled = next.dynamicEnabled !== false;
        next.forceSquare = Boolean(next.forceSquare);
        globalVars.wuwa_miniapps_config = { dialogueBeautify: { ...next } };
        try { localStorage.setItem('wuwa_miniapps_config_v1', JSON.stringify(globalVars.wuwa_miniapps_config)); } catch {}
        const wbItem = MOCK_WORLDBOOK.find((e) => e.uid === 91);
        if (wbItem) wbItem.enabled = Boolean(next.enabled);
        return next;
      }
      if (qDlgBeautify !== null || qStylePreset || qDynamic !== null || qStaticSource || qForceSquare !== null) {
        const patch = {};
        if (qDlgBeautify === '1' || qDlgBeautify === 'true') patch.enabled = true;
        else if (qDlgBeautify === '0' || qDlgBeautify === 'false') patch.enabled = false;
        if (['theater', 'folio', 'bubble'].includes(qStylePreset)) patch.stylePreset = qStylePreset;
        if (qDynamic === '1' || qDynamic === 'true') patch.dynamicEnabled = true;
        else if (qDynamic === '0' || qDynamic === 'false') patch.dynamicEnabled = false;
        if (['alt1', 'alt2', 'standing', 'avatar'].includes(qStaticSource)) patch.defaultStaticSource = qStaticSource;
        if (qForceSquare === '1' || qForceSquare === 'true') patch.forceSquare = true;
        else if (qForceSquare === '0' || qForceSquare === 'false') patch.forceSquare = false;
        seedDialogueBeautifyConfig(patch);
      }
      try { localStorage.setItem('wuwa_wb_v4_tutorial_seen', '1'); localStorage.setItem('wuwa_wb_v4_0_tutorial_seen', '1'); } catch {}

      function applyDockOpen(open) {
        const dock = document.getElementById('pv-inspector-dock');
        if (dock) dock.hidden = !open;
        document.getElementById('pv-dev-toggle')?.setAttribute('aria-expanded', String(Boolean(open)));
      }
      if (qDock === '1') applyDockOpen(true);

      const waitMs = (ms) => new Promise((r) => nativeSetTimeout(r, ms));
      async function waitForCond(pred, timeoutMs = 2400, stepMs = 25) {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) { if (pred()) return true; await waitMs(stepMs); }
        return Boolean(pred());
      }

      async function openRadioLyricsDeterministic() {
        window.dispatchEvent(new CustomEvent('wuwa:terminal', { detail: { tab: 'home' } })); await waitMs(60);
        const radioBtn = document.getElementById('fx-main-panel')?.querySelector('[data-home-app="radio"], [data-rail-action="radio"], #fx-discover-open-radio');
        if (radioBtn) radioBtn.click();
        else { window.dispatchEvent(new CustomEvent('wuwa:terminal', { detail: { tab: 'discover' } })); await waitMs(80); document.getElementById('fx-discover-open-radio')?.click(); }
        await waitForCond(() => document.getElementById('fx-view-radio')?.classList.contains('active'), 1800);
        await waitMs(120);
        document.querySelector('#fx-view-radio .am-tab-btn[data-tab="library"]')?.click(); await waitMs(80);
        document.querySelector('#fx-view-radio [data-cat="all-songs"]')?.click();
        await waitForCond(() => Boolean(document.querySelector('#detailTrackList [data-track-id]')), 1600);
        (document.querySelector('#detailTrackList [data-track-id="28_001"]') || document.querySelector('#detailTrackList [data-track-id]'))?.click();
        await waitMs(160);
        if (!document.getElementById('nowPlayingSheet')?.classList.contains('open')) document.querySelector('#fx-view-radio #miniPlayer, #fx-view-radio .mini-player')?.click();
        await waitForCond(() => document.getElementById('nowPlayingSheet')?.classList.contains('open'), 1500);
        await waitMs(100);
        const lyrBtn = document.getElementById('npLyricsToggleBtn');
        if (lyrBtn && !document.getElementById('nowPlayingSheet')?.classList.contains('mode-lyrics')) { lyrBtn.disabled = false; lyrBtn.classList.remove('is-disabled'); lyrBtn.click(); }
        await waitMs(220);
        const audio = document.querySelector('#fx-view-radio audio') || document.querySelector('audio');
        if (audio) try { audio.currentTime = 7; audio.dispatchEvent(new Event('timeupdate')); } catch {}
      }

      async function openChat(charOrGroupKey, opts = {}) {
        const key = String(charOrGroupKey || '').trim();
        window.dispatchEvent(new CustomEvent('wuwa:terminal', { detail: { tab: 'feixun' } }));
        await waitForCond(() => Boolean(document.querySelector('#fx-contact-container .fx-contact-item')), 1600);
        const items = Array.from(document.querySelectorAll('#fx-contact-container .fx-contact-item'));
        const matched = key ? items.find((el) => el.getAttribute('data-char') === key || el.getAttribute('data-key') === key || el.textContent?.includes(key)) : items[0];
        (matched || items[0])?.click();
        await waitForCond(() => document.getElementById('fx-view-chat')?.classList.contains('active'), 1200);
        await waitMs(90);
        if (typeof opts.drawer === 'boolean') {
          const isOpen = Boolean(document.querySelector('.fx-thread-pages')?.classList.contains('fx-info-drawer-open'));
          if (isOpen !== opts.drawer) { document.getElementById('fx-chat-drawer-toggle')?.click(); await waitMs(80); }
        }
      }

      async function openForumPost(postId) {
        window.dispatchEvent(new CustomEvent('wuwa:terminal', { detail: { tab: 'discover' } })); await waitMs(80);
        document.getElementById('fx-discover-open-forum')?.click();
        await waitForCond(() => document.getElementById('fx-view-forum')?.classList.contains('active'), 1400); await waitMs(100);
        const cards = Array.from(document.querySelectorAll('#fx-frm-feed .fx-frm-card'));
        const card = postId ? cards.find((el) => el.getAttribute('data-id') === postId || el.getAttribute('data-post-id') === postId) : cards[0];
        (card || cards[0])?.click(); await waitMs(100);
      }

      function setTheme(theme) {
        if (theme !== 'dark' && theme !== 'light') return;
        applyPreviewHostTheme(theme);
        if ((document.getElementById('fx-main-panel')?.getAttribute('data-theme') || 'dark') !== theme) document.getElementById('fx-theme-switch')?.click();
      }
      async function openMiniapps(subAppId = '') {
        await waitForCond(() => Boolean(document.getElementById('fx-main-panel')), 2000);
        window.dispatchEvent(new CustomEvent('wuwa:terminal', { detail: { tab: 'home' } })); await waitMs(60);
        const panel = document.getElementById('fx-main-panel'), isIos = panel?.getAttribute('data-home-mode') === 'ios';
        const btn = (isIos && panel?.querySelector('[data-home-app="miniapps"]'))
          || panel?.querySelector('#fx-pc-rail [data-rail-action="miniapps"]') || panel?.querySelector('[data-home-app="miniapps"]');
        if (btn) btn.click();
        else { window.dispatchEvent(new CustomEvent('wuwa:terminal', { detail: { tab: 'discover' } })); await waitMs(80); document.querySelector('#fx-discover-open-miniapps, [data-rail-action="miniapps"]')?.click(); }
        await waitForCond(() => document.getElementById('fx-view-miniapps')?.classList.contains('active'), 1800);
        if (subAppId) {
          const sel = ['data-app-id', 'data-miniapp-id', 'data-app', 'data-miniapp', 'data-id'].map((a) => '#fx-view-miniapps [' + a + '="' + subAppId + '"]').join(', ');
          await waitForCond(() => Boolean(document.querySelector(sel)), 1200);
          document.querySelector(sel)?.click(); await waitMs(80);
        }
      }
      function setDialogueBeautify(patchOrBool) {
        const next = seedDialogueBeautifyConfig(patchOrBool);
        window.dispatchEvent(new CustomEvent('wuwa:dialogue-beautify-changed', { detail: next }));
      }
      document.getElementById('pv-toggle-dlg-beautify')?.addEventListener('click', () => setDialogueBeautify({ enabled: !readSeededDlgConfig().enabled }));
      document.querySelectorAll('[data-pv-dlg-style]').forEach((b) => b.addEventListener('click', () => setDialogueBeautify({ enabled: true, stylePreset: b.getAttribute('data-pv-dlg-style') })));
      document.getElementById('pv-toggle-dlg-dynamic')?.addEventListener('click', () => setDialogueBeautify({ enabled: true, dynamicEnabled: !readSeededDlgConfig().dynamicEnabled }));
      document.getElementById('pv-toggle-dlg-square')?.addEventListener('click', () => setDialogueBeautify({ enabled: true, forceSquare: !readSeededDlgConfig().forceSquare }));
      document.querySelectorAll('[data-pv-dlg-static]').forEach((b) => b.addEventListener('click', () => setDialogueBeautify({ enabled: true, dynamicEnabled: false, defaultStaticSource: b.getAttribute('data-pv-dlg-static') })));
      document.querySelectorAll('[data-pv-rover]').forEach((b) => b.addEventListener('click', () => applyRoverMode(b.getAttribute('data-pv-rover'), true)));

      function setMode(mode) {
        if (mode !== 'ios' && mode !== 'classic') return;
        const input = document.querySelector(window.innerWidth <= 680 ? 'input[name="fx-phone-home"][value="' + mode + '"]' : 'input[name="fx-desktop-home"][value="' + mode + '"]');
        if (input) { input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true })); }
      }
      function setCompanion(mode) {
        if (['off', 'left', 'right', 'float'].includes(mode)) document.querySelector('#fx-pc-companion-seg button[data-val="' + mode + '"]')?.click();
      }
      async function openWorldbook(tab = 'chars', opts = {}) {
        const theme = document.getElementById('fx-main-panel')?.getAttribute('data-theme') || globalVars.fx_theme_mode || 'dark';
        if (opts.floatMonitor) toggleWorldbookFloat(true);
        window.dispatchEvent(new CustomEvent('wuwa:worldbook-open', { cancelable: true, detail: { source: 'preview', tab: tab || 'chars', theme, returnToTerminal: false } }));
        await waitMs(100);
      }
      function toggleWorldbookFloat(show) {
        const mon = document.getElementById('wb-float-monitor');
        if (mon) mon.style.display = show ? 'block' : 'none';
      }
      function getDiagnostics() {
        const panel = document.getElementById('fx-main-panel');
        return {
          runtimeErrors: [...runtimeErrors], panelCount: document.querySelectorAll('#fx-main-panel').length,
          wbCount: document.querySelectorAll('#wb-switcher-panel').length, theme: panel?.getAttribute('data-theme') || '',
          mode: panel?.getAttribute('data-home-mode') || '', companion: panel?.getAttribute('data-pc-companion') || 'off',
        };
      }

      async function jumpToPreviewView(target, opts = {}) {
        bindHostThemeSync(); hydratePreviewDialogueFloors();
        if (qDlgBeautify === '1' || qDlgBeautify === 'true') { const chatEl = document.getElementById('chat'); if (chatEl) chatEl.scrollTop = chatEl.scrollHeight; }
        if (target === 'closed' || target === 'none') { document.getElementById('fx-close-btn')?.click(); return; }
        if (target === 'miniapps' || target === 'dialogue-beautify') { await openMiniapps(target === 'dialogue-beautify' ? 'dialogue-beautify' : (opts.appId || '')); return; }
        if (target === 'worldbook' || target === 'worldbook-float') { await openWorldbook(opts.tab || qWbTab || 'chars', { floatMonitor: target === 'worldbook-float' || qFloat === '1' }); return; }
        if (target === 'plot') {
          const theme = document.getElementById('fx-main-panel')?.getAttribute('data-theme') || globalVars.fx_theme_mode || 'dark';
          window.dispatchEvent(new CustomEvent('wuwa:plot-open', { cancelable: true, detail: { source: 'terminal', theme, returnToTerminal: true, returnTab: 'home' } }));
          return;
        }
        if (target === 'radio-lyrics') { await openRadioLyricsDeterministic(); return; }
        if (['home', 'feixun', 'cg', 'discover', 'me'].includes(target)) { window.dispatchEvent(new CustomEvent('wuwa:terminal', { detail: { tab: target } })); return; }
        if (['settings', 'set-general', 'set-feixun', 'api', 'about', 'wallet'].includes(target)) {
          window.dispatchEvent(new CustomEvent('wuwa:terminal', { detail: { tab: 'me' } })); await waitMs(80);
          const btnMap = { settings: '#fx-me-open-general', 'set-general': '#fx-me-open-general', 'set-feixun': '#fx-me-open-feixun', api: '#fx-api-btn', about: '#fx-me-open-about', wallet: '#fx-me-open-wallet' };
          document.querySelector(btnMap[target] || '#fx-me-open-general')?.click(); return;
        }
        if (['chat', 'chat-group', 'chat-dm', 'chat-info', 'chat-dm-info'].includes(target)) {
          const key = opts.chat || qChat || (target === 'chat-dm' || target === 'chat-dm-info' ? '今汐' : (target === 'chat-group' || target === 'chat-info' ? 'group_jinzhou' : ''));
          const drawer = typeof opts.drawer === 'boolean' ? opts.drawer : (qDrawer === '1' ? true : qDrawer === '0' ? false : (target === 'chat-info' || target === 'chat-dm-info' ? true : undefined));
          await openChat(key, { drawer }); return;
        }
        if (target === 'forum-detail') { await openForumPost(opts.post || qPost || 'frm_pv_1'); return; }
        if (['moments', 'forum', 'bounty', 'oracle', 'radio'].includes(target)) {
          window.dispatchEvent(new CustomEvent('wuwa:terminal', { detail: { tab: 'discover' } })); await waitMs(80);
          document.getElementById('fx-discover-open-' + target)?.click();
          if (target === 'forum' && (opts.post || qPost)) { await waitMs(120); await openForumPost(opts.post || qPost); }
        }
      }
      window.__PREVIEW_API__ = {
        jumpToPreviewView, openChat, openForumPost, openMiniapps, setTheme, setMode, setCompanion,
        setDialogueBeautify, setRoverMode: (m) => applyRoverMode(m, true), hydratePreviewDialogueFloors,
        openRadioLyricsDeterministic, openWorldbook, toggleWorldbookFloat, getDiagnostics,
      };
  `;
}
