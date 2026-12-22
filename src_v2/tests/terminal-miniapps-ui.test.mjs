import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

import { WUWA_EVENTS } from '../shared/contracts/events.js';
import { IOS_APPS, iosLayout } from '../packages/terminal/ui/shell/ios-layout.js';
import { CLASSIC_ROOT_ROUTES, shouldShowHeaderBack } from '../packages/terminal/ui/shell/nav-topology.js';
import { ensureTerminalRoutesRegistered } from '../packages/terminal/ui/kit/view-routes.js';
import { getRouteDef } from '../packages/terminal/ui/shell/shell-router.js';
import { resolveActiveRailKey } from '../packages/terminal/ui/shell/pc-classic-rail.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const readSrc = (rel) => readFile(path.join(rootDir, rel), 'utf8');

test('三套导航拓扑均接入「小程序」入口，且发现页入口干净无状态胶囊', async () => {
  assert.equal(WUWA_EVENTS.DIALOGUE_BEAUTIFY_CHANGED, 'wuwa:dialogue-beautify-changed');

  // 1. iOS 主屏（默认仅保留小程序在主屏，漂泊行迹/世界书/正文美化归入应用库）
  assert.deepEqual(IOS_APPS.miniapps, ['14_miniapps', '小程序']);
  assert.deepEqual(IOS_APPS['dialogue-beautify'], ['15_dialogue_beautify', '正文美化']);
  const defIos = iosLayout();
  assert.ok(defIos.grid.includes('miniapps'));
  for (const libApp of ['plot', 'book', 'dialogue-beautify']) {
    assert.equal(defIos.grid.includes(libApp), false, `${libApp} 不应出现在默认主屏`);
    assert.equal(defIos.dock.includes(libApp), false, `${libApp} 不应出现在默认底栏`);
  }
  const mobileHomeSrc = await readSrc('packages/terminal/ui/shell/mobile-home.js');
  assert.match(mobileHomeSrc, /if \(app === 'miniapps'\)/);
  assert.match(mobileHomeSrc, /if \(app === 'dialogue-beautify'\)[\s\S]*direct:\s*true/);

  // 2. PC 经典左侧栏
  const panelHtml = await readSrc('packages/terminal/ui/templates/panel.html');
  assert.match(panelHtml, /data-rail-action="miniapps"/);
  assert.equal(
    resolveActiveRailKey({ activeRootTab: 'discover', activeDiscoverSubView: 'miniapps', activeOverlayView: null }),
    'miniapps'
  );

  // 3. 经典发现页与懒挂载（无「未开启」胶囊）
  const tplIndexSrc = await readSrc('packages/terminal/ui/templates/index.js');
  assert.ok(tplIndexSrc.split(/\r?\n/).length <= 200, 'templates/index.js 不得超过 200L');
  assert.match(tplIndexSrc, /fx-discover-miniapps-group/);
  assert.match(tplIndexSrc, /fx-discover-open-miniapps/);
  assert.doesNotMatch(tplIndexSrc, /fx-discover-miniapps-pill/);
  assert.doesNotMatch(tplIndexSrc, /未开启/);

  // 4. 路由表与根路由集合
  assert.ok(CLASSIC_ROOT_ROUTES.has('discover:miniapps'));
  ensureTerminalRoutesRegistered();
  const route = getRouteDef('discover:miniapps');
  assert.ok(route, 'discover:miniapps 路由应已注册');
  assert.equal(route.domId, 'fx-view-miniapps');
  assert.equal(route.discoverSubView, 'miniapps');
  assert.equal(typeof route.onExit, 'function', 'discover:miniapps 路由必须声明 onExit 清理视口视频');
});

test('所有权文件满足行数上限、零内联事件、完全解耦与文案黑名单 0 命中', async () => {
  const ownedFiles = [
    'packages/terminal/data/miniapps-registry.js',
    'packages/terminal/core/dialogue-media-decision.js',
    'packages/terminal/core/dialogue-stream-cache.js',
    'packages/terminal/ui/features/miniapps-hub.js',
    'packages/terminal/ui/features/dialogue-beautify-panel.js',
    'packages/terminal/ui/features/dialogue-thumb-viewport.js',
    'packages/terminal/ui/features/dialogue-avatar-editor.js',
    'packages/terminal/ui/features/dialogue-avatar-cropper.js',
    'packages/terminal/core/miniapps-wiring.js',
    'packages/terminal/ui/styles/miniapps.css',
    'packages/terminal/ui/styles/dialogue-avatar-modal.css',
    'packages/terminal/ui/styles/dialogue-beautify-base.css',
    'packages/terminal/ui/styles/dialogue-beautify-folio.css',
    'packages/terminal/ui/styles/dialogue-beautify-theater.css',
    'packages/terminal/ui/styles/dialogue-beautify-bubble.css',
    'packages/terminal/ui/templates/index.js',
    'packages/terminal/ui/shell-layout.js',
    'packages/terminal/ui/styles-bundle.js',
  ];
  assert.equal(existsSync(path.join(rootDir, 'packages/terminal/ui/styles/dialogue-beautify.css')), false, '旧单文件 dialogue-beautify.css 必须已删除');

  const bannedUiCopy = ['通用2', '立绘通用2', '首字', '纵移', '回退', '格式提示', '陆续补充', '不改变原有对话', '阅读增强'];

  for (const rel of ownedFiles) {
    const text = await readSrc(rel);
    const lines = text.split(/\r?\n/).length;
    const cap = rel.endsWith('templates/index.js') ? 200 : rel.endsWith('shell-layout.js') ? 390 : 395;
    assert.ok(lines <= cap, `${rel} 行数 ${lines} 超出 ${cap}L 上限`);
    assert.doesNotMatch(text, /\bon(?:click|change|input|error|load)\s*=/i, `${rel} 不得包含内联事件属性`);
    if (!rel.endsWith('shell-layout.js') && !rel.endsWith('styles-bundle.js') && !rel.endsWith('templates/index.js')) {
      const scanText = rel.endsWith('.css') ? text.replace(/\/\*[\s\S]*?\*\//g, '') : text;
      for (const word of bannedUiCopy) {
        assert.ok(!scanText.includes(word), `${rel} 不得包含禁词/黑话: ${word}`);
      }
    }
  }

  // miniapps-hub 严格零耦合：不得 import dialogue-beautify / panel / editor
  const hubSrc = await readSrc('packages/terminal/ui/features/miniapps-hub.js');
  assert.doesNotMatch(hubSrc, /dialogue-beautify|dialogue-avatar-editor/);
  assert.doesNotMatch(hubSrc, /fx-discover-miniapps-pill|fx-ma-status-pill|fx-ma-cat-tag|未开启/);

  // registry 具备完整插件描述符契约（含世界书控制与漂泊行迹直达入口）
  const regSrc = await readSrc('packages/terminal/data/miniapps-registry.js');
  assert.match(regSrc, /id:\s*'dialogue-beautify'/);
  assert.match(regSrc, /title:\s*'正文美化'/);
  assert.match(regSrc, /subtitle:\s*'角色对话头像与样式'/);
  assert.match(regSrc, /iconTone:\s*'violet'/);
  assert.match(regSrc, /defaultEnabled:\s*true/);
  assert.match(regSrc, /id:\s*'worldbook-ctrl'/);
  assert.match(regSrc, /title:\s*'世界书控制'/);
  assert.match(regSrc, /id:\s*'plot-trail'/);
  assert.match(regSrc, /title:\s*'漂泊行迹'/);
  assert.match(regSrc, /dispatchTerminalHandoff\('worldbook'/);
  assert.match(regSrc, /dispatchTerminalHandoff\('plot'/);
  assert.match(regSrc, /renderPage:/);
  assert.match(regSrc, /cleanupPage:/);
  assert.match(regSrc, /handleAction:/);
  assert.match(regSrc, /handleInput:/);

  // 动态头像视频表行数上限 + 世界书新旧条目兼容
  const dynVideoSrc = await readSrc('packages/terminal/data/dialogue-dynamic-videos.js');
  assert.ok(dynVideoSrc.split(/\r?\n/).length <= 395, 'dialogue-dynamic-videos.js 必须 <= 395L');
  const storeSrc = await readSrc('packages/terminal/core/miniapps-store.js');
  assert.match(storeSrc, /DIALOGUE_WORLDBOOK_ENTRY_NAME\s*=\s*'11_📌正文美化（可关）\[mvu_plot\]'/);
  assert.match(storeSrc, /11_📌正文美化（默认关）\[mvu_plot\]/);
  assert.match(storeSrc, /enabled:\s*src\.enabled\s*!==\s*false/);

  // shell-layout Escape 优先关闭头像弹窗
  const shellLayoutSrc = await readSrc('packages/terminal/ui/shell-layout.js');
  assert.match(shellLayoutSrc, /if \(uiHooks\.closeDialogueAvatarModal\?\.\(\)\) return true;/);

  // styles-bundle 独立导入 dialogue-avatar-modal.css 与 4 份新正文美化 CSS + 外链字体管理
  const stylesBundleSrc = await readSrc('packages/terminal/ui/styles-bundle.js');
  assert.match(stylesBundleSrc, /import dialogueAvatarModalCss from '\.\/styles\/dialogue-avatar-modal\.css'/);
  assert.match(stylesBundleSrc, /import dialogueBaseCss from '\.\/styles\/dialogue-beautify-base\.css'/);
  assert.match(stylesBundleSrc, /import dialogueFolioCss from '\.\/styles\/dialogue-beautify-folio\.css'/);
  assert.match(stylesBundleSrc, /import dialogueTheaterCss from '\.\/styles\/dialogue-beautify-theater\.css'/);
  assert.match(stylesBundleSrc, /import dialogueBubbleCss from '\.\/styles\/dialogue-beautify-bubble\.css'/);
  assert.match(stylesBundleSrc, /export function ensureDialogueBeautifyFonts\b/);
  assert.match(stylesBundleSrc, /export function injectDialogueAvatarModalStyles\b/);
  assert.match(stylesBundleSrc, /wuwa-dialogue-modal-style/);
  assert.match(stylesBundleSrc, /#wuwa-dlg-avatar-modal/);
  assert.doesNotMatch(stylesBundleSrc, /DIALOGUE_AVATAR_MODAL_STYLES/);

  // 独立弹窗样式（双模式 .is-in-panel / .is-host-body + 阴影清零 + 零 scrollbar-width + 4px 滚条 + 字体/字号令牌继承）
  const modalCssSrc = await readSrc('packages/terminal/ui/styles/dialogue-avatar-modal.css');
  assert.match(modalCssSrc, /\.is-in-panel\s*\{[\s\S]*position:\s*absolute;[\s\S]*border-radius:\s*inherit;[\s\S]*var\(--fx-z-modal,\s*112\)/);
  assert.match(modalCssSrc, /\.is-host-body\s*\{[\s\S]*position:\s*fixed;[\s\S]*var\(--fx-z-host-viewer,\s*10200\)/);
  assert.match(modalCssSrc, /--shadowWidth:\s*0/);
  assert.match(modalCssSrc, /--SmartThemeShadowColor:\s*transparent/);
  assert.match(modalCssSrc, /text-shadow:\s*none\s*!important/);
  assert.match(modalCssSrc, /--fx-ui-font/);
  assert.match(modalCssSrc, /--fx-font-scale/);
  assert.match(modalCssSrc, /color-scheme:\s*dark;/);
  assert.match(modalCssSrc, /color-scheme:\s*light;/);
  assert.doesNotMatch(modalCssSrc, /scrollbar-width\s*:/, '严禁出现 Windows 箭头滚条 scrollbar-width');
  assert.doesNotMatch(modalCssSrc, /scrollbar-color\s*:/, '严禁出现 scrollbar-color');
  assert.match(modalCssSrc, /\.wuwa-avm-body::-webkit-scrollbar\s*\{\s*width:\s*4px;/);
  assert.match(modalCssSrc, /\.wuwa-avm-body::-webkit-scrollbar-thumb\s*\{[\s\S]*border-radius:\s*999px;/);
  assert.match(modalCssSrc, /@media\s*\(max-width:\s*560px\)[\s\S]*max-height:\s*min\(88dvh,\s*720px\)[\s\S]*padding:\s*10px 13px 20px;/);
  assert.match(modalCssSrc, /\.wuwa-avm-thumb-box:has\(> img, > video\)/);
  assert.match(modalCssSrc, /@keyframes\s+wuwaAvmShimmer\b/, '弹窗独立样式表必须本地自带独立前缀 @keyframes wuwaAvmShimmer');
  assert.match(modalCssSrc, /#fx-main-panel:has\(#wuwa-dlg-avatar-modal\.is-in-panel\.is-open\)\s*>\s*\.fx-toast-pill/, 'R2 P1-3: Toast 避让必须匹配真实 .fx-toast-pill');
  assert.doesNotMatch(modalCssSrc, /#fx-toast\b/, 'R2 P1-3: 不得残留死选择器 #fx-toast');
  assert.match(modalCssSrc, /button:not\(\.wuwa-dlg-avatar-btn\)/, 'P1-2: modal filter:none reset must spare .wuwa-dlg-avatar-btn cutout drop-shadow');
  assert.match(modalCssSrc, /repeat\(auto-fill,\s*minmax\(92px,\s*1fr\)\)/);
  assert.match(modalCssSrc, /\.wuwa-avm-preset-tile\.is-active::after/);
  assert.match(modalCssSrc, /\.wuwa-avm-color-input[\s\S]*border-radius:\s*50%/);

  // miniapps.css 全面回归原生 .fx-set-*（零违章 subbar / back-btn / switch，容器查询走 settings-view）
  const miniappsCssSrc = await readSrc('packages/terminal/ui/styles/miniapps.css');
  assert.match(miniappsCssSrc, /grid-auto-rows:\s*1fr;/);
  assert.match(miniappsCssSrc, /\.fx-ma-app-icon\.is-violet/);
  assert.match(miniappsCssSrc, /\.fx-ma-actor-thumb:has\(> \.is-loaded\)/);
  assert.match(miniappsCssSrc, /@container settings-view \(min-width:\s*480px\)/);
  assert.match(miniappsCssSrc, /@container settings-view \(max-width:\s*479px\)/);
  assert.match(miniappsCssSrc, /\.fx-ma-static-source-group[\s\S]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(miniappsCssSrc, /\.fx-ma-card-chevron/);
  assert.doesNotMatch(miniappsCssSrc, /#fx-ma-theater-shape-slot/);
  assert.doesNotMatch(miniappsCssSrc, /#wuwa-dlg-avatar-modal/);
  assert.doesNotMatch(miniappsCssSrc, /\.fx-ma-subbar|\.fx-ma-back-btn|\.fx-ma-switch/);

  // 设置面板风格序 theater -> folio -> bubble + 风格来源标注 + 跟随酒馆 + 新头像设置项（无静态立绘形态）
  const panelSrc = await readSrc('packages/terminal/ui/features/dialogue-beautify-panel.js');
  const styleIdxTheater = panelSrc.indexOf("id: 'theater'");
  const styleIdxFolio = panelSrc.indexOf("id: 'folio'");
  const styleIdxBubble = panelSrc.indexOf("id: 'bubble'");
  assert.ok(styleIdxTheater > 0 && styleIdxTheater < styleIdxFolio && styleIdxFolio < styleIdxBubble, '风格顺序必须为 theater -> folio -> bubble');
  assert.match(panelSrc, /@Pigeon\(家妻顾清寒\)/, '剧场光脊必须标注来源 @Pigeon(家妻顾清寒)');
  assert.match(panelSrc, /@灰鸠/, '笺页典藏必须标注来源 @灰鸠');
  assert.match(panelSrc, /@我是混子/, '轻盈气泡必须标注来源 @我是混子');
  assert.match(panelSrc, /label:\s*'跟随酒馆'/);
  assert.doesNotMatch(panelSrc, /fx-ma-theater-shape-slot|db-set-shape/, '已移除旧静态立绘形态槽位与动作');
  assert.match(panelSrc, /db-toggle-dynamic/);
  assert.match(panelSrc, /fx-ma-static-source-group/);
  assert.match(panelSrc, /db-set-static-source/);
  assert.match(panelSrc, /db-toggle-force-square/);
  assert.match(panelSrc, /fx-set-row-top-line/);

  // 3:4 竖版立绘自然构图契约（全部 5 个渲染面 + 默认 focalY 12% + p34: 缓存隔离）
  const baseCssSrc = await readSrc('packages/terminal/ui/styles/dialogue-beautify-base.css');
  assert.match(baseCssSrc, /--wuwa-dlg-focal-y:\s*12%;/);
  assert.match(baseCssSrc, /var\(--wuwa-dlg-focal-y,\s*12%\)/);

  const theaterCssSrc = await readSrc('packages/terminal/ui/styles/dialogue-beautify-theater.css');
  assert.match(theaterCssSrc, /\[data-avatar-ratio="portrait"\]:not\(\[data-bust-cutout="1"\]\):not\(\.is-player\)\s*\{[\s\S]*grid-template-columns:\s*84px minmax\(0,\s*1fr\);[\s\S]*min-height:\s*111px;/);
  assert.match(theaterCssSrc, /\.is-player\[data-avatar-ratio="portrait"\]:not\(\[data-bust-cutout="1"\]\)\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s*84px;[\s\S]*min-height:\s*111px;/);
  assert.match(theaterCssSrc, /\[data-avatar-ratio="portrait"\]:not\(\[data-bust-cutout="1"\]\)\s+\.wuwa-dlg-avatar-btn\s*\{[\s\S]*width:\s*80px;\s*height:\s*107px;/);
  assert.match(theaterCssSrc, /@media\s*\(max-width:\s*560px\)[\s\S]*\[data-avatar-ratio="portrait"\]:not\(\[data-bust-cutout="1"\]\)\s+\.wuwa-dlg-avatar-btn\s*\{\s*width:\s*60px;\s*height:\s*80px;/);
  assert.match(theaterCssSrc, /@media\s*\(max-width:\s*560px\)[\s\S]*\.wuwa-dlg-act\.is-post\s*\{\s*margin-top:\s*6px;\s*padding-top:\s*5px;\s*\}/);
  assert.doesNotMatch(theaterCssSrc, /\.wuwa-dlg-crest-act\s*\{[^}]*margin-top:\s*6px/);
  assert.match(theaterCssSrc, /@container\s*\(max-width:\s*520px\)[\s\S]*\[data-avatar-ratio="portrait"\]:not\(\[data-bust-cutout="1"\]\)\s+\.wuwa-dlg-avatar-btn\s*\{\s*width:\s*60px;\s*height:\s*80px;/);
  assert.match(theaterCssSrc, /\[data-transparent-cutout="1"\][\s\S]*border:\s*0;[\s\S]*background:\s*none;[\s\S]*box-shadow:\s*none;/);
  assert.match(theaterCssSrc, /\[data-transparent-cutout="1"\][\s\S]*drop-shadow\(/);
  assert.match(theaterCssSrc, /width:\s*92px;[\s\S]*height:\s*128px;[\s\S]*margin-inline:\s*-4px;/);
  assert.match(theaterCssSrc, /\[data-avatar-mode="bust"\]\[data-bust-cutout="1"\]\s+\.wuwa-dlg-avatar-img\s*\{[\s\S]*var\(--wuwa-dlg-focal-y,\s*12%\)[\s\S]*transform:\s*scale\(1\);/);
  assert.match(theaterCssSrc, /\[data-wuwa-dlg-theme="light"\]\s+\.wuwa-dlg-monogram\s*\{[^}]*color:\s*#8c6a32;/);
  assert.match(theaterCssSrc, /@media\s*\(max-width:\s*560px\)[\s\S]*width:\s*68px;[\s\S]*height:\s*96px;/);
  assert.match(theaterCssSrc, /@container\s*\(max-width:\s*520px\)[\s\S]*width:\s*68px;[\s\S]*height:\s*96px;/);
  assert.doesNotMatch(theaterCssSrc, /\[data-cutout-box="1"\]/, 'theater.css must not paint forced radial box rules for [data-cutout-box="1"]');
  assert.doesNotMatch(theaterCssSrc, /grid-template-columns:\s*92px\b/, 'tall bust must align to standard 84px desktop spine');

  const folioCssSrc = await readSrc('packages/terminal/ui/styles/dialogue-beautify-folio.css');
  assert.match(folioCssSrc, /--f-name-font:\s*"Noto Serif SC"/, 'folio 必须定义 --f-name-font 优先使用 Noto Serif SC');
  assert.match(folioCssSrc, /--f-font:\s*"LXGW ZhenKai GB"/, 'folio 必须定义 --f-font 使用 LXGW ZhenKai GB');
  assert.match(folioCssSrc, /\.wuwa-dlg-card\[data-style="folio"\]\s+\.wuwa-dlg-name\s*\{[\s\S]*?font-family:\s*var\(--f-name-font\);/, 'folio .wuwa-dlg-name 必须显式使用 var(--f-name-font)');
  assert.match(folioCssSrc, /\.wuwa-dlg-card\[data-style="folio"\]\s+\.wuwa-dlg-name-rest\s*\{[\s\S]*?font-weight:\s*500;/, 'folio .wuwa-dlg-name-rest 必须使用 font-weight: 500');
  assert.match(folioCssSrc, /box-shadow:\s*inset 0 0 0 1px rgba\(171,\s*154,\s*128,\s*0\.14\),\s*0 2px 5px var\(--f-shadow\);/);
  assert.match(folioCssSrc, /\[data-style="folio"\]\[data-wuwa-dlg-theme="light"\]\s+\.wuwa-dlg-avatar-frame\s*\{\s*box-shadow:\s*0 2px 5px var\(--f-shadow\);/);
  assert.match(folioCssSrc, /\[data-style="folio"\]\[data-avatar-ratio="portrait"\]\s+\.wuwa-dlg-avatar-btn\s*\{\s*width:\s*90px;\s*height:\s*120px;\s*min-width:\s*90px;\s*min-height:\s*120px;/);
  assert.match(folioCssSrc, /@media\s*\(max-width:\s*768px\)[\s\S]*\[data-style="folio"\]\[data-avatar-ratio="portrait"\]\s+\.wuwa-dlg-avatar-btn\s*\{\s*width:\s*60px;\s*height:\s*80px;\s*min-width:\s*60px;\s*min-height:\s*80px;/);
  assert.match(folioCssSrc, /@media\s*\(max-width:\s*480px\)[\s\S]*\[data-style="folio"\]\[data-avatar-ratio="portrait"\]\s+\.wuwa-dlg-avatar-btn\s*\{\s*width:\s*51px;\s*height:\s*68px;\s*min-width:\s*51px;\s*min-height:\s*68px;/);
  assert.match(folioCssSrc, /@container\s*\(max-width:\s*520px\)[\s\S]*\[data-style="folio"\]\[data-avatar-ratio="portrait"\]\s+\.wuwa-dlg-avatar-btn\s*\{\s*width:\s*60px;\s*height:\s*80px;/);

  const bubbleCssSrc = await readSrc('packages/terminal/ui/styles/dialogue-beautify-bubble.css');
  assert.match(bubbleCssSrc, /var\(--wuwa-dlg-focal-y,\s*12%\)/);
  assert.match(bubbleCssSrc, /\[data-style="bubble"\]\[data-wuwa-dlg-theme="light"\]\s+\.wuwa-dlg-avatar-frame\s*\{[\s\S]*linear-gradient\(145deg,\s*var\(--role\),\s*color-mix\(in srgb,\s*var\(--role\) 32%,\s*#fff\)\)/);
  assert.match(bubbleCssSrc, /\[data-style="bubble"\]\[data-avatar-ratio="portrait"\]\s+\.wuwa-dlg-avatar-btn\s*\{\s*flex:\s*0 0 76px;\s*width:\s*76px;\s*height:\s*102px;/);
  assert.match(bubbleCssSrc, /\[data-style="bubble"\]\s+\.wuwa-dlg-avatar-frame\s*\{[\s\S]*border:\s*3px solid transparent;[\s\S]*overflow:\s*hidden;/);
  assert.match(bubbleCssSrc, /\[data-style="bubble"\]\[data-avatar-ratio="portrait"\]\s+\.wuwa-dlg-avatar-frame\s*\{\s*border-radius:\s*14px;/);
  assert.match(bubbleCssSrc, /\.wuwa-dlg-card\[data-style="bubble"\]\s+\.wuwa-dlg-avatar-img\s*\{[\s\S]*inset:\s*0;[\s\S]*border-radius:\s*0;/);
  assert.match(bubbleCssSrc, /@media\s*\(max-width:\s*600px\)[\s\S]*\[data-style="bubble"\]\[data-avatar-ratio="portrait"\]\s+\.wuwa-dlg-avatar-btn\s*\{\s*flex-basis:\s*58px;\s*width:\s*58px;\s*height:\s*78px;/);
  assert.match(bubbleCssSrc, /@container\s*\(max-width:\s*520px\)[\s\S]*\[data-style="bubble"\]\[data-avatar-ratio="portrait"\]\s+\.wuwa-dlg-avatar-frame\s*\{\s*border-radius:\s*11px;/);

  assert.match(miniappsCssSrc, /\.fx-ma-actor-card[\s\S]*min-height:\s*76px;/);
  assert.match(miniappsCssSrc, /\.fx-ma-actor-thumb\s*\{[\s\S]*width:\s*45px;\s*height:\s*45px;\s*border-radius:\s*9px;/);
  assert.match(miniappsCssSrc, /\.fx-ma-actor-thumb\.is-portrait\s*\{\s*width:\s*45px;\s*height:\s*60px;\s*\}/);

  assert.match(modalCssSrc, /\.wuwa-avm-preset-tile\.is-active::after\s*\{[\s\S]*top:\s*4px;\s*right:\s*4px;\s*z-index:\s*4;[\s\S]*box-shadow:\s*0 0 0 2px var\(--s-card,\s*var\(--avm-surface\)\);/);
  assert.match(modalCssSrc, /\.wuwa-avm-thumb-img\.is-cutout-thumb\s*\{\s*object-position:\s*50% 6%;\s*transform:\s*scale\(1\.24\);\s*transform-origin:\s*50% 8%;\s*\}/);
  assert.match(modalCssSrc, /@media\s*\(hover:\s*hover\)[\s\S]*scale\(1\.03\)[\s\S]*scale\(1\.28\)/);
  assert.match(modalCssSrc, /\.wuwa-avm-preset-tile\s+\.wuwa-avm-thumb-box\.is-portrait\s*\{\s*width:\s*54px;\s*height:\s*72px;\s*border-radius:\s*9px;/);
  assert.match(modalCssSrc, /\.wuwa-avm-preset-tile\s+\.wuwa-avm-thumb-box:not\(\.is-portrait\)\s*\{\s*width:\s*54px;\s*height:\s*54px;\s*margin:\s*9px 0;/);
  assert.match(modalCssSrc, /@media\s*\(max-width:\s*560px\)[\s\S]*\.wuwa-avm-preset-tile\s+\.wuwa-avm-thumb-box\.is-portrait\s*\{\s*width:\s*48px;\s*height:\s*64px;\s*border-radius:\s*8px;/);
  assert.match(modalCssSrc, /@media\s*\(max-width:\s*560px\)[\s\S]*\.wuwa-avm-preset-tile\s+\.wuwa-avm-thumb-box:not\(\.is-portrait\)\s*\{\s*width:\s*48px;\s*height:\s*48px;\s*margin:\s*8px 0;/);
  assert.match(panelSrc, /media\.avatarRatio === 'portrait' \|\| media\.useBustCutout/);

  const mediaCacheSrc = await readSrc('packages/terminal/core/dialogue-media-cache.js');
  assert.match(mediaCacheSrc, /`p34:\$\{/, 'dialogue-media-cache.js 必须使用 p34: 命名空间隔离 3:4 首帧 poster 缓存');

  // 发现页排序回归：DISCOVER_ORDER 末尾为小程序，且 mobile-home.css 不得对地区委托设置 order 覆写
  const lazyMountSrc = await readSrc('packages/terminal/ui/shell/lazy-mount.js');
  assert.match(lazyMountSrc, /DISCOVER_ORDER\s*=\s*\[[^\]]*'\.fx-discover-miniapps-group',?\s*\]/, 'DISCOVER_ORDER 必须以 .fx-discover-miniapps-group 结尾');
  const mobileHomeCssSrc = await readSrc('packages/terminal/ui/styles/mobile-home.css');
  assert.doesNotMatch(mobileHomeCssSrc, /\.fx-discover-bounty-group\s*\{[^}]*\border\s*:/, 'mobile-home.css 不得对 .fx-discover-bounty-group 设置 order 覆写');

  // 终端原生导航/动效/毛玻璃/阴影屏蔽契约
  assert.equal(shouldShowHeaderBack({ id: 'discover:miniapps' }, { desktop: true, classic: true, compact: false, miniappsInDetail: false }), false);
  assert.equal(shouldShowHeaderBack({ id: 'discover:miniapps' }, { desktop: true, classic: true, compact: false, miniappsInDetail: true }), true);
  const pcWiringSrc = await readSrc('packages/terminal/ui/shell/pc-shell-wiring.js');
  assert.match(pcWiringSrc, /PC_PEER_ROUTES\s*=\s*new Set\(\[[\s\S]*'discover:miniapps'/);
  const desktopChatCss = await readSrc('packages/terminal/ui/styles/desktop-chat.css');
  assert.match(desktopChatCss, /\[data-morph-contract-home="1"\][\s\S]*#fx-view-miniapps/);
  assert.match(desktopChatCss, /\[data-pc-companion\][\s\S]*#fx-view-miniapps/);
  const translucentCss = await readSrc('packages/terminal/ui/styles/translucent-glass.css');
  assert.match(translucentCss, /#fx-view-miniapps/);
  const shellChatCss = await readSrc('packages/terminal/ui/styles/shell-chat.css');
  assert.match(shellChatCss, /#wuwa-dlg-avatar-modal,\s*\.wuwa-dlg-card\s*\{\s*--shadowWidth:\s*0;/);
  assert.match(shellChatCss, /#wuwa-dlg-avatar-modal,\s*\.wuwa-dlg-card\)\s*:is\(/);

  // wiring 原地弹窗不劫持终端 + R2 P1-1 skipPanelRerender + R2 P1-2 shell-router onTerminalClose 清理
  const wiringSrc = await readSrc('packages/terminal/core/miniapps-wiring.js');
  assert.match(wiringSrc, /openDialogueAvatarModal\(/);
  assert.match(wiringSrc, /onOpenActorEditor:\s*openAvatarEditorInPlace/);
  assert.match(wiringSrc, /onAvatarClick:\s*openAvatarEditorInPlace/);
  assert.match(wiringSrc, /loaded\?\.dialogueBeautify\?\.enabled/);
  assert.match(wiringSrc, /!detail\?\.skipPanelRerender\s*&&\s*!inPanelModalOpen\s*&&\s*isMiniappsViewVisible\(\)/, 'R2 P1-1: miniapps-wiring 必须尊重 skipPanelRerender 与 inPanelModalOpen 避免后台重复整页重绘');
  const routerSrc = await readSrc('packages/terminal/ui/shell/shell-router.js');
  assert.match(routerSrc, /export function onTerminalClose\b[\s\S]*uiHooks\.cleanupMiniappsView\?\.\(\)/, 'R2 P1-2: onTerminalClose 必须调用 uiHooks.cleanupMiniappsView?.()');
});

test('14_miniapps 与 15_dialogue_beautify 浅色与深色 SVG 图标符合 128x128 尺寸与安全规范', async () => {
  for (const icon of ['14_miniapps', '15_dialogue_beautify']) {
    for (const theme of ['light', 'dark']) {
      const svgPath = path.resolve(rootDir, `../TerminalIcons/ios/${theme}/${icon}.svg`);
      const svg = await readFile(svgPath, 'utf8');
      assert.match(svg, /<svg\b[^>]*width="128" height="128"[^>]*viewBox="0 0 128 128"/);
      assert.doesNotMatch(svg, /<script|<foreignObject|\son\w+=|href=["'](?!#)/i);
      if (theme === 'dark') assert.doesNotMatch(svg, /v2d-[^"]*-rim/);
    }
  }
});

test('运行时集成：原地弹窗单步保存、收藏切换与删除、设置页风格/字号/别名搜索与世界书对账', async (t) => {
  const listeners = new Map();
  const storageMap = new Map();
  let wbEntryEnabled = false;
  let globalVars = { wuwa_miniapps_config: { dialogueBeautify: { enabled: true } } };

  const makeEl = (tag) => {
    const attrs = new Map();
    const elListeners = new Map();
    const classes = new Set();
    let clsStr = '';
    const syncClasses = (v) => { clsStr = String(v || ''); classes.clear(); for (const c of clsStr.split(/\s+/).filter(Boolean)) classes.add(c); };
    const node = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      id: '',
      get className() { return clsStr; },
      set className(v) { syncClasses(v); },
      innerHTML: '',
      textContent: '',
      children: [],
      parentNode: null,
      get parentElement() { return this.parentNode; },
      isConnected: false,
      style: { setProperty: () => {} },
      classList: {
        add: (...cs) => { for (const c of cs) classes.add(c); clsStr = [...classes].join(' '); },
        remove: (...cs) => { for (const c of cs) classes.delete(c); clsStr = [...classes].join(' '); },
        toggle: (c, f) => { const on = f === undefined ? !classes.has(c) : Boolean(f); if (on) classes.add(c); else classes.delete(c); clsStr = [...classes].join(' '); return on; },
        contains: (c) => classes.has(c),
      },
      setAttribute: (k, v) => { attrs.set(k, String(v)); if (k === 'id') node.id = String(v); if (k === 'class') syncClasses(v); },
      getAttribute: (k) => attrs.get(k) ?? '',
      hasAttribute: (k) => attrs.has(k),
      removeAttribute: (k) => { attrs.delete(k); },
      appendChild: (c) => {
        c.parentNode = node;
        const mark = (n, v) => { n.isConnected = v; for (const ch of n.children || []) mark(ch, v); };
        mark(c, node.isConnected);
        node.children.push(c);
        return c;
      },
      remove: () => {
        node.isConnected = false;
        if (node.parentNode?.children) {
          const i = node.parentNode.children.indexOf(node);
          if (i >= 0) node.parentNode.children.splice(i, 1);
        }
      },
      addEventListener: (type, fn) => {
        if (!elListeners.has(type)) elListeners.set(type, new Set());
        elListeners.get(type).add(fn);
      },
      removeEventListener: (type, fn) => elListeners.get(type)?.delete(fn),
      dispatch: (type, ev) => { for (const fn of [...(elListeners.get(type) || [])]) fn(ev); },
      dispatchEvent: (ev) => {
        const chain = [];
        for (let cur = node; cur; cur = cur.parentNode) chain.unshift(cur);
        const wrapped = { type: ev.type, target: node, stopPropagation: () => {} };
        for (const n of chain) n.dispatch(ev.type, wrapped);
        return true;
      },
      contains: (other) => other === node || node.children.includes(other),
      closest: () => null,
      querySelector: (sel) => {
        if (sel === '.wuwa-avm-dialog') return node.dialogChild || (node.dialogChild = makeEl('div'));
        if (sel === '#wuwa-avm-preview') return node.previewChild || (node.previewChild = makeEl('div'));
        return null;
      },
      querySelectorAll: () => [],
    };
    return node;
  };

  const head = makeEl('head'); head.isConnected = true;
  const body = makeEl('body'); body.isConnected = true;
  const findById = (root, id) => {
    for (const c of root.children) {
      if (c.id === id) return c;
      const hit = findById(c, id);
      if (hit) return hit;
    }
    return null;
  };

  const docListeners = new Map();
  const fakeDoc = {
    head, body,
    documentElement: makeEl('html'),
    getElementById: (id) => findById(head, id) || findById(body, id),
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: (tag) => makeEl(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: String(text ?? '') }),
    addEventListener: (type, fn) => { if (!docListeners.has(type)) docListeners.set(type, new Set()); docListeners.get(type).add(fn); },
    removeEventListener: (type, fn) => docListeners.get(type)?.delete(fn),
  };

  const fakeWin = {
    addEventListener: (name, fn) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); },
    removeEventListener: (name, fn) => listeners.get(name)?.delete(fn),
    dispatchEvent: (ev) => { for (const fn of [...(listeners.get(ev.type) || [])]) fn(ev); return true; },
    CustomEvent: class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
    localStorage: {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => storageMap.set(k, String(v)),
      removeItem: (k) => storageMap.delete(k),
    },
    getVariables: () => JSON.parse(JSON.stringify(globalVars)),
    updateVariablesWith: async (updater) => { await Promise.resolve(); globalVars = updater(JSON.parse(JSON.stringify(globalVars))); },
    getCharWorldbookNames: () => ({ primary: 'WuWa_Test_WB' }),
    updateWorldbookWith: async (_wb, updater) => {
      const entries = [
        { name: '11_📌正文美化（可关）[mvu_plot]', enabled: wbEntryEnabled },
        { name: '11_📌正文美化（默认关）[mvu_plot]', enabled: wbEntryEnabled },
      ];
      const next = updater(entries);
      wbEntryEnabled = Boolean(next[0].enabled && next[1].enabled);
    },
    toastr: { success: () => {}, info: () => {}, warning: () => {}, error: () => {} },
    document: fakeDoc,
  };

  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  let mod = null;
  let store = null;
  t.after(() => {
    try { mod?.closeDialogueAvatarModal?.(); } catch { /* ignore */ }
    try { mod?.teardownMiniappsWiring?.(); } catch { /* ignore */ }
    try { store?.dispose?.(); } catch { /* ignore */ }
    if (prevWindow === undefined) delete globalThis.window; else globalThis.window = prevWindow;
    if (prevDocument === undefined) delete globalThis.document; else globalThis.document = prevDocument;
  });

  globalThis.window = fakeWin;
  globalThis.document = fakeDoc;

  const bundleRes = await esbuild.build({
    stdin: {
      contents: `
        export { DisposableStore } from './shared/utils/dom.js';
        export { initMiniappsWiring, teardownMiniappsWiring } from './packages/terminal/core/miniapps-wiring.js';
        export { getDialogueBeautifyConfig, updateDialogueBeautifyConfig, setCustomDialogueAvatar } from './packages/terminal/core/miniapps-store.js';
        export { injectDialogueAvatarModalStyles } from './packages/terminal/ui/styles-bundle.js';
        export { openDialogueAvatarModal, closeDialogueAvatarModal, isDialogueAvatarModalOpen } from './packages/terminal/ui/features/dialogue-avatar-editor.js';
        export { handleAvatarTileMediaError } from './packages/terminal/ui/features/dialogue-avatar-cropper.js';
        export { mountAndBindMiniappsUI, cleanupMiniappsView, handleMiniappsBack, openMiniappsSubView, resetMiniappsHubState } from './packages/terminal/ui/features/miniapps-hub.js';
        export { ensureTerminalRoutesRegistered } from './packages/terminal/ui/kit/view-routes.js';
        export { navigateTo, resetRouter } from './packages/terminal/ui/shell/shell-router.js';
        export { uiState } from './packages/terminal/core/state.js';
        export { mountActorThumbViewport, captureVideoFramePoster } from './packages/terminal/ui/features/dialogue-thumb-viewport.js';
        export { renderDialogueBeautifyPanel, refreshDialogueActorsList, handleDialoguePanelAction, handleDialoguePanelInput, resetDialoguePanelState } from './packages/terminal/ui/features/dialogue-beautify-panel.js';
      `,
      resolveDir: rootDir,
      loader: 'js',
    },
    bundle: true,
    write: false,
    format: 'esm',
    loader: { '.css': 'text', '.html': 'text' },
  });
  const modUrl = `data:text/javascript;base64,${Buffer.from(bundleRes.outputFiles[0].text).toString('base64')}`;
  mod = await import(modUrl);
  store = new mod.DisposableStore();

  // 1. 启动世界书对账保留开启态 + 事件不回滚配置
  mod.initMiniappsWiring({ disposables: store });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(mod.getDialogueBeautifyConfig().enabled, true);
  assert.equal(wbEntryEnabled, true);
  globalVars = { wuwa_miniapps_config: { dialogueBeautify: { enabled: true, fontScale: 100 } } };
  mod.updateDialogueBeautifyConfig({ fontScale: 115 });
  assert.equal(mod.getDialogueBeautifyConfig().fontScale, 115);

  // 1b. P1-2: 外部事件（无 .config，如预览栏切 folio/avatar/forceSquare）不得回滚为旧 cachedConfig
  fakeWin.dispatchEvent(new fakeWin.CustomEvent(WUWA_EVENTS.DIALOGUE_BEAUTIFY_CHANGED, {
    detail: { enabled: true, stylePreset: 'folio', defaultStaticSource: 'avatar', forceSquare: true },
  }));
  assert.equal(mod.getDialogueBeautifyConfig().stylePreset, 'folio');
  assert.equal(mod.getDialogueBeautifyConfig().defaultStaticSource, 'avatar');
  assert.equal(mod.getDialogueBeautifyConfig().forceSquare, true);
  mod.updateDialogueBeautifyConfig({ stylePreset: 'theater', defaultStaticSource: 'alt1', forceSquare: false }, { skipPanelRerender: true });

  // 1c. R2 P1-1: updateDialogueBeautifyConfig(patch, { skipPanelRerender: true }) 透传 detail.skipPanelRerender === true
  let lastChangedDetail = null;
  const onChangedSpy = (ev) => { lastChangedDetail = ev?.detail || null; };
  fakeWin.addEventListener(WUWA_EVENTS.DIALOGUE_BEAUTIFY_CHANGED, onChangedSpy);
  mod.updateDialogueBeautifyConfig({ fontScale: 110 }, { skipPanelRerender: true });
  fakeWin.removeEventListener(WUWA_EVENTS.DIALOGUE_BEAUTIFY_CHANGED, onChangedSpy);
  assert.equal(lastChangedDetail?.skipPanelRerender, true, 'skipPanelRerender 必须透传到 DIALOGUE_BEAUTIFY_CHANGED detail');
  mod.updateDialogueBeautifyConfig({ fontScale: 115 }, { skipPanelRerender: true });

  // 2. 设置页：风格/动态头像原位折叠/默认类型/强制 1:1/字号步进/别名搜索/展开全量不挂载大量视频/monogram 模式不渲染静态 img
  const mkValBtn = (v) => ({ getAttribute: (k) => (k === 'data-val' ? v : '') });
  await mod.handleDialoguePanelAction('db-set-style', mkValBtn('folio'), {});
  assert.equal(mod.getDialogueBeautifyConfig().stylePreset, 'folio');
  await mod.handleDialoguePanelAction('db-font-step', mkValBtn('5'), {});
  assert.equal(mod.getDialogueBeautifyConfig().fontScale, 120);

  // 2b. 设置页 DOM 渲染 + 原位折叠/展开 #fx-ma-static-source-group（零整页重绘）+ db-set-static-source + db-toggle-force-square
  mod.updateDialogueBeautifyConfig({ stylePreset: 'theater', dynamicEnabled: true, defaultStaticSource: 'alt1', forceSquare: false }, { skipPanelRerender: true });
  const settingsHost = makeEl('div');
  mod.renderDialogueBeautifyPanel(settingsHost, { doc: fakeDoc });
  assert.doesNotMatch(settingsHost.innerHTML, /fx-ma-theater-shape-slot|db-set-shape/, '设置页不得渲染旧静态立绘形态');
  assert.match(settingsHost.innerHTML, /使用动态头像/);
  assert.match(settingsHost.innerHTML, /id="fx-ma-static-source-group"/);
  assert.match(settingsHost.innerHTML, /默认类型/);
  assert.match(settingsHost.innerHTML, /data-action="db-set-static-source"/);
  assert.match(settingsHost.innerHTML, /data-val="alt1"[^>]*>插图1</);
  assert.match(settingsHost.innerHTML, /data-val="alt2"[^>]*>插图2</);
  assert.match(settingsHost.innerHTML, /强制 1:1/);
  assert.match(settingsHost.innerHTML, /data-action="db-toggle-force-square"/);
  assert.match(settingsHost.innerHTML, /fx-set-row-top-line/);

  const staticGroupEl = makeEl('div');
  staticGroupEl.id = 'fx-ma-static-source-group';
  staticGroupEl.style.display = 'none';
  const livePreviewHost = makeEl('div');
  livePreviewHost.id = 'fx-ma-live-preview';
  const actorGridHost = makeEl('div');
  actorGridHost.id = 'fx-ma-actor-grid';
  const staticSegBtns = ['alt1', 'alt2', 'standing', 'avatar'].map((v) => {
    const b = makeEl('button');
    b.setAttribute('data-action', 'db-set-static-source');
    b.setAttribute('data-val', v);
    if (v === 'alt1') b.classList.add('on');
    return b;
  });
  const livePanelContainer = {
    querySelector: (sel) => {
      if (sel === '#fx-ma-static-source-group') return staticGroupEl;
      if (sel === '#fx-ma-live-preview') return livePreviewHost;
      if (sel === '#fx-ma-actor-grid') return actorGridHost;
      return null;
    },
    querySelectorAll: (sel) => (sel.includes('db-set-static-source') ? staticSegBtns : []),
  };
  let panelWiped = false;
  const noWipeRerender = () => { panelWiped = true; };

  await mod.handleDialoguePanelInput('db-toggle-dynamic', { checked: false }, { containerEl: livePanelContainer, doc: fakeDoc, rerender: noWipeRerender });
  assert.equal(panelWiped, false, '切换使用动态头像必须原位更新，不得整页重绘破坏折叠动画');
  assert.equal(mod.getDialogueBeautifyConfig().dynamicEnabled, false);
  assert.notEqual(staticGroupEl.style.display, 'none', '关闭动态头像后 #fx-ma-static-source-group 应展开可见');

  await mod.handleDialoguePanelAction('db-set-static-source', mkValBtn('alt2'), { containerEl: livePanelContainer, doc: fakeDoc, rerender: noWipeRerender });
  assert.equal(panelWiped, false, '切换默认类型必须原位更新');
  assert.equal(mod.getDialogueBeautifyConfig().defaultStaticSource, 'alt2');
  assert.equal(staticSegBtns[1].classList.contains('on'), true);

  await mod.handleDialoguePanelAction('db-set-static-source', mkValBtn('standing'), { containerEl: livePanelContainer, doc: fakeDoc, rerender: noWipeRerender });
  assert.equal(panelWiped, false, '切换默认类型必须原位更新');
  assert.equal(mod.getDialogueBeautifyConfig().defaultStaticSource, 'standing');
  assert.equal(staticSegBtns[2].classList.contains('on'), true);
  assert.ok(livePreviewHost.children.length > 0, '切换默认类型后应原位刷新实时预览');

  await mod.handleDialoguePanelInput('db-toggle-dynamic', { checked: true }, { containerEl: livePanelContainer, doc: fakeDoc, rerender: noWipeRerender });
  assert.equal(panelWiped, false);
  assert.equal(mod.getDialogueBeautifyConfig().dynamicEnabled, true);
  assert.equal(staticGroupEl.style.display, 'none', '开启动态头像后 #fx-ma-static-source-group 应折叠隐藏');

  await mod.handleDialoguePanelInput('db-actor-search', { value: '今汐' }, { containerEl: livePanelContainer });
  livePreviewHost.children.length = 0;
  await mod.handleDialoguePanelInput('db-toggle-force-square', { checked: true }, { containerEl: livePanelContainer, doc: fakeDoc, rerender: noWipeRerender });
  assert.equal(panelWiped, false, '切换强制 1:1 必须原位更新');
  assert.equal(mod.getDialogueBeautifyConfig().forceSquare, true);
  assert.equal(livePreviewHost.children.at(-1)?.getAttribute?.('data-force-square'), '1');
  assert.equal(livePreviewHost.children.at(-1)?.getAttribute?.('data-avatar-ratio'), 'square');
  assert.match(actorGridHost.innerHTML, /class="fx-ma-actor-thumb is-video-slot"/, '强制 1:1 开启时角色网格视频缩略图应切为 1:1');
  assert.doesNotMatch(actorGridHost.innerHTML, /is-video-slot is-portrait/);

  await mod.handleDialoguePanelInput('db-toggle-force-square', { checked: false }, { containerEl: livePanelContainer, doc: fakeDoc, rerender: noWipeRerender });
  assert.equal(mod.getDialogueBeautifyConfig().forceSquare, false);
  assert.match(actorGridHost.innerHTML, /is-video-slot is-portrait/, '关闭强制 1:1 后角色网格视频缩略图应恢复 3:4 is-portrait');
  await mod.handleDialoguePanelInput('db-actor-search', { value: '' }, { containerEl: livePanelContainer });

  // 2c. Phase 4 #19-2: checkbox 仅响应 change（忽略 input），搜索框仅响应 input（忽略 change），防止真实浏览器双次触发
  await mod.handleDialoguePanelInput('db-toggle-dynamic', { checked: false }, { containerEl: livePanelContainer, doc: fakeDoc, eventType: 'input' });
  assert.equal(mod.getDialogueBeautifyConfig().dynamicEnabled, true, 'checkbox 的 input 事件必须被忽略');
  await mod.handleDialoguePanelInput('db-toggle-dynamic', { checked: false }, { containerEl: livePanelContainer, doc: fakeDoc, eventType: 'change' });
  assert.equal(mod.getDialogueBeautifyConfig().dynamicEnabled, false, 'checkbox 的 change 事件应正常生效');
  await mod.handleDialoguePanelInput('db-toggle-dynamic', { checked: true }, { containerEl: livePanelContainer, doc: fakeDoc, eventType: 'change' });

  await mod.handleDialoguePanelInput('db-toggle-force-square', { checked: true }, { containerEl: livePanelContainer, doc: fakeDoc, eventType: 'input' });
  assert.equal(mod.getDialogueBeautifyConfig().forceSquare, false, '强制 1:1 checkbox 的 input 事件必须被忽略');
  await mod.handleDialoguePanelInput('db-toggle-force-square', { checked: true }, { containerEl: livePanelContainer, doc: fakeDoc, eventType: 'change' });
  assert.equal(mod.getDialogueBeautifyConfig().forceSquare, true);
  await mod.handleDialoguePanelInput('db-toggle-force-square', { checked: false }, { containerEl: livePanelContainer, doc: fakeDoc, eventType: 'change' });

  actorGridHost.innerHTML = '__UNTOUCHED__';
  await mod.handleDialoguePanelInput('db-actor-search', { value: '今汐' }, { containerEl: livePanelContainer, eventType: 'change' });
  assert.equal(actorGridHost.innerHTML, '__UNTOUCHED__', '搜索框的 change 事件必须被忽略');
  await mod.handleDialoguePanelInput('db-actor-search', { value: '' }, { containerEl: livePanelContainer, eventType: 'input' });

  mod.resetDialoguePanelState();
  const gridBox = { innerHTML: '', querySelectorAll: () => [] };
  const toggleBtn = { style: {}, textContent: '' };
  const searchPanel = { querySelector: (sel) => (sel === '#fx-ma-actor-grid' ? gridBox : sel === '[data-action="db-toggle-all-actors"]' ? toggleBtn : null) };
  for (const [alias, expectedCanon] of [['朽叶千咲', '千咲'], ['马小芳', '炽霞'], ['景然', '景燃'], ['芙露德莉斯', '卡提希娅']]) {
    await mod.handleDialoguePanelInput('db-actor-search', { value: alias }, { containerEl: searchPanel });
    assert.match(gridBox.innerHTML, new RegExp(`data-actor-key="${expectedCanon}"`), `搜索别名 ${alias} 应命中 ${expectedCanon}`);
  }

  // P1-4: 展开查看全部角色（85+）不批量挂载 <video>
  await mod.handleDialoguePanelInput('db-actor-search', { value: '' }, { containerEl: searchPanel });
  await mod.handleDialoguePanelAction('db-toggle-all-actors', null, { rerender: () => {
    const fullPanel = makeEl('div');
    mod.renderDialogueBeautifyPanel(fullPanel, { doc: fakeDoc });
    assert.doesNotMatch(fullPanel.innerHTML, /<video class="fx-ma-actor-video"/, '展开全量角色列表不得批量挂载 video 解码器');
  } });

  // P1-10: monogram 模式在角色列表中不渲染静态 <img>；standing+forceSquare=false 渲染 .is-portrait，forceSquare=true 或 avatar 切 1:1
  mod.resetDialoguePanelState();
  mod.updateDialogueBeautifyConfig({ stylePreset: 'theater', dynamicEnabled: false, defaultStaticSource: 'standing', forceSquare: false }, { skipPanelRerender: true });
  await mod.handleDialoguePanelInput('db-actor-search', { value: '今汐' }, { containerEl: searchPanel });
  assert.match(gridBox.innerHTML, /class="fx-ma-actor-thumb is-portrait"/, '静态立绘在非强制 1:1 时角色网格应使用 3:4 .is-portrait');
  mod.updateDialogueBeautifyConfig({ defaultStaticSource: 'avatar' }, { skipPanelRerender: true });
  await mod.handleDialoguePanelInput('db-actor-search', { value: '今汐' }, { containerEl: searchPanel });
  assert.doesNotMatch(gridBox.innerHTML, /class="fx-ma-actor-thumb is-portrait"/, '1:1 头像在角色网格不应附带 .is-portrait');
  mod.updateDialogueBeautifyConfig({ dynamicEnabled: true, defaultStaticSource: 'alt1', forceSquare: false }, { skipPanelRerender: true });

  mod.setCustomDialogueAvatar('今汐', { mode: 'monogram' }, { replace: true });
  await mod.handleDialoguePanelInput('db-actor-search', { value: '今汐' }, { containerEl: searchPanel });
  assert.doesNotMatch(gridBox.innerHTML, /<img\b/, 'monogram 模式不应在角色列表缩略图渲染静态 img');
  mod.setCustomDialogueAvatar('今汐', null, { replace: true });

  // P0-5 + P1-3: handleAvatarTileMediaError 忽略 pending IDB 图片与 .wuwa-dlg-card 内图片
  let pendingRemoved = false;
  const pendingImg = {
    nodeType: 1, tagName: 'IMG',
    getAttribute: (k) => (k === 'data-idb-pending' ? '1' : k === 'data-idb-key' ? 'idb_1' : ''),
    hasAttribute: (k) => k === 'data-idb-key',
    closest: () => null,
    remove: () => { pendingRemoved = true; },
  };
  mod.handleAvatarTileMediaError({ target: pendingImg });
  assert.equal(pendingRemoved, false, '待异步水合的 IDB 缩略图不得在 error 回调中被销毁');

  let cardImgRemoved = false;
  const cardImg = {
    nodeType: 1, tagName: 'IMG',
    getAttribute: () => '',
    hasAttribute: () => false,
    closest: (sel) => (sel === '.wuwa-dlg-card' ? {} : null),
    remove: () => { cardImgRemoved = true; },
  };
  mod.handleAvatarTileMediaError({ target: cardImg });
  assert.equal(cardImgRemoved, false, '不得重复拦截 .wuwa-dlg-card 预览卡内图片错误');

  // 3. 原地头像弹窗：无需打开终端即可直接挂载到宿主 document.body 并注入样式
  assert.equal(mod.openDialogueAvatarModal('今汐', { doc: fakeDoc }), true);
  assert.equal(mod.isDialogueAvatarModalOpen(), true);
  const modalEl = fakeDoc.getElementById('wuwa-dlg-avatar-modal');
  assert.ok(modalEl, '弹窗应挂载至宿主文档');
  assert.ok(fakeDoc.getElementById('wuwa-dialogue-modal-style'), '应自动注入弹窗独立样式');
  assert.match(modalEl.dialogChild.innerHTML, /可选形象/);
  assert.match(modalEl.dialogChild.innerHTML, /主题色/);
  assert.match(modalEl.dialogChild.innerHTML, /恢复默认/);
  assert.match(modalEl.dialogChild.innerHTML, /class="wuwa-avm-thumb-img is-cutout-thumb"/, '透明全身立绘预设格应附加 .is-cutout-thumb');
  assert.doesNotMatch(modalEl.dialogChild.innerHTML, /保存并应用|立绘通用2|裁切纵移焦点/);

  // fallbackTileVideo 复制 objectPosition 并按首张备选图同步父盒 .is-portrait
  const fbBox = makeEl('span');
  fbBox.className = 'wuwa-avm-thumb-box is-portrait';
  const fbVid = makeEl('video');
  fbVid.ownerDocument = fakeDoc;
  fbVid.style.objectPosition = '50% 12%';
  fbVid.setAttribute('data-fallback-urls', JSON.stringify(['https://cdn.example/Avatars/rovermale.webp']));
  let replacedNode = null;
  fbVid.replaceWith = (n) => { replacedNode = n; };
  fbBox.appendChild(fbVid);
  mod.handleAvatarTileMediaError({ target: fbVid });
  assert.equal(replacedNode?.tagName, 'IMG');
  assert.equal(replacedNode?.style?.objectPosition, '50% 12%', 'fallbackTileVideo 应保留 objectPosition');
  assert.equal(fbBox.classList.contains('is-portrait'), false, '降级为 1:1 头像时应移除父盒 .is-portrait');

  // 3a-2. Phase 4 #19-8b: forceSquare=true 下弹窗与 fallbackTileVideo 保持 1:1（不附带 .is-portrait）
  mod.updateDialogueBeautifyConfig({ forceSquare: true }, { skipPanelRerender: true });
  assert.equal(mod.openDialogueAvatarModal('今汐', { doc: fakeDoc }), true);
  const sqModalEl = fakeDoc.getElementById('wuwa-dlg-avatar-modal');
  assert.match(sqModalEl.dialogChild.innerHTML, /data-force-square="1"/, 'forceSquare=true 时弹窗应标记 data-force-square="1"');
  assert.doesNotMatch(sqModalEl.dialogChild.innerHTML, /wuwa-avm-thumb-box is-portrait/, 'forceSquare=true 时弹窗预设格不应附带 .is-portrait');
  const sqFbBox = makeEl('span');
  sqFbBox.className = 'wuwa-avm-thumb-box';
  sqFbBox.setAttribute('data-force-square', '1');
  const sqFbVid = makeEl('video');
  sqFbVid.ownerDocument = fakeDoc;
  sqFbVid.setAttribute('data-fallback-urls', JSON.stringify([
    'https://wuwaimages.dpdns.org/SFW/通用/1.webp',
    'https://wuwaimages.dpdns.org/SFW/通用/2.webp',
  ]));
  sqFbVid.replaceWith = () => {};
  sqFbBox.appendChild(sqFbVid);
  mod.handleAvatarTileMediaError({ target: sqFbVid });
  assert.equal(sqFbBox.classList.contains('is-portrait'), false, 'forceSquare=true 下 fallbackTileVideo 降级到 1.webp/2.webp 竖版图也不得添加 .is-portrait');

  const pFbBox = makeEl('span');
  pFbBox.className = 'wuwa-avm-thumb-box';
  const pFbVid = makeEl('video');
  pFbVid.ownerDocument = fakeDoc;
  pFbVid.setAttribute('data-fallback-urls', JSON.stringify([
    'https://wuwaimages.dpdns.org/SFW/通用/1.webp',
    'https://wuwaimages.dpdns.org/SFW/通用/2.webp',
  ]));
  pFbVid.replaceWith = () => {};
  pFbBox.appendChild(pFbVid);
  mod.handleAvatarTileMediaError({ target: pFbVid });
  assert.equal(pFbBox.classList.contains('is-portrait'), true, 'forceSquare=false 下 fallbackTileVideo 降级到 1.webp 应附带 .is-portrait');
  mod.updateDialogueBeautifyConfig({ forceSquare: false }, { skipPanelRerender: true });
  assert.equal(mod.openDialogueAvatarModal('今汐', { doc: fakeDoc }), true);
  const modalEl2 = fakeDoc.getElementById('wuwa-dlg-avatar-modal');

  // 3b. 单步点击预设立即保存（无需二次确认保存）+ Phase 4 #19-3 不写入硬编码 focalY + 主题色立即生效 + 恢复默认
  const fakeTile = makeEl('button');
  fakeTile.setAttribute('data-action', 'avm-pick-preset');
  fakeTile.setAttribute('data-preset-id', 'standing-default');
  fakeTile.closest = (sel) => (sel === '[data-action]' ? fakeTile : null);
  modalEl2.appendChild(fakeTile);
  modalEl2.dispatch('click', { target: fakeTile, stopPropagation: () => {} });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(mod.getDialogueBeautifyConfig().customAvatars?.['今汐']?.mode, 'standing', '点击缩略图预设应单步立即保存');
  assert.equal(mod.getDialogueBeautifyConfig().customAvatars?.['今汐']?.focalY, undefined, '点击官方立绘预设不应硬编码写入 focalY，交由单一真源按容器构图');

  const colorBtn = makeEl('button');
  colorBtn.setAttribute('data-action', 'avm-set-color');
  colorBtn.setAttribute('data-val', '#EC4899');
  colorBtn.closest = (sel) => (sel === '[data-action]' ? colorBtn : null);
  modalEl2.appendChild(colorBtn);
  modalEl2.dispatch('click', { target: colorBtn, stopPropagation: () => {} });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(mod.getDialogueBeautifyConfig().customAvatars?.['今汐']?.accentHex, '#ec4899', '点击主题色块应单步立即保存');
  assert.equal(mod.getDialogueBeautifyConfig().customAvatars?.['今汐']?.mode, 'standing', '修改主题色不应丢弃当前头像模式');

  const resetBtn = makeEl('button');
  resetBtn.setAttribute('data-action', 'avm-reset-all');
  resetBtn.closest = (sel) => (sel === '[data-action]' ? resetBtn : null);
  modalEl2.appendChild(resetBtn);
  modalEl2.dispatch('click', { target: resetBtn, stopPropagation: () => {} });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(mod.getDialogueBeautifyConfig().customAvatars?.['今汐'], undefined, '点击恢复默认应清除自定义配置');

  // 3c. 打开玩家专属 __PLAYER__ 弹窗标题正确，且传入别名自动规范化（P1-5）
  assert.equal(mod.openDialogueAvatarModal('__PLAYER__', { displayName: 'Nueve', doc: fakeDoc }), true);
  const playerModal = fakeDoc.getElementById('wuwa-dlg-avatar-modal');
  assert.match(playerModal.dialogChild.innerHTML, /更换头像 · 我（Nueve）/);

  assert.equal(mod.openDialogueAvatarModal('朽叶千咲', { doc: fakeDoc }), true);
  assert.match(fakeDoc.getElementById('wuwa-dlg-avatar-modal').dialogChild.innerHTML, /更换头像 · 千咲/);

  // 3d. P0-4: 手机全屏层 #fx-backdrop.fx-screen 激活时，弹窗挂载进 #fx-backdrop 免受 sibling inert 屏蔽
  const fxBackdrop = makeEl('div');
  fxBackdrop.id = 'fx-backdrop';
  fxBackdrop.classList = { add: () => {}, remove: () => {}, toggle: () => {}, contains: (c) => c === 'fx-screen' };
  body.appendChild(fxBackdrop);
  assert.equal(mod.openDialogueAvatarModal('今汐', { doc: fakeDoc }), true);
  assert.equal(fakeDoc.getElementById('wuwa-dlg-avatar-modal')?.parentNode, fxBackdrop, '手机全屏态应挂载至 #fx-backdrop 内');
  fxBackdrop.remove();

  // 3d-2. hostMode: 'panel' 挂载进 #fx-main-panel，带 .fx-modal / .fx-set-scope / .is-in-panel / .is-open
  const mainPanel = makeEl('div');
  mainPanel.id = 'fx-main-panel';
  mainPanel.setAttribute('data-theme', 'dark');
  body.appendChild(mainPanel);
  assert.equal(mod.openDialogueAvatarModal('今汐', { doc: fakeDoc, hostMode: 'panel' }), true);
  const inPanelModal = fakeDoc.getElementById('wuwa-dlg-avatar-modal');
  assert.equal(inPanelModal?.parentNode, mainPanel, 'hostMode=panel 应挂载进 #fx-main-panel');
  assert.equal(inPanelModal?.classList.contains('fx-modal'), true);
  assert.equal(inPanelModal?.classList.contains('fx-set-scope'), true);
  assert.equal(inPanelModal?.classList.contains('is-in-panel'), true);
  assert.equal(inPanelModal?.classList.contains('is-open'), true);
  mod.closeDialogueAvatarModal({ immediate: true });
  mainPanel.remove();

  // 3e. R2 P1-1: 编辑单漂存档中的「漂泊者（男）」时，弹窗预览卡必须走左侧 NPC 槽位而非 __PLAYER__
  mod.setCustomDialogueAvatar('__PLAYER__', { mode: 'monogram' }, { replace: true });
  mod.setCustomDialogueAvatar('漂泊者（男）', { mode: 'standing' }, { replace: true });
  assert.equal(mod.openDialogueAvatarModal('漂泊者（男）', { doc: fakeDoc }), true);
  const npcRoverModal = fakeDoc.getElementById('wuwa-dlg-avatar-modal');
  const previewCard = npcRoverModal?.previewChild?.children?.[0];
  assert.ok(previewCard, '弹窗应渲染预览卡片至 #wuwa-avm-preview');
  assert.equal(previewCard.classList.contains('is-player'), false, '编辑漂泊者（男）预览卡应左对齐（非 is-player）');
  assert.equal(previewCard.getAttribute('data-wuwa-dlg-actor'), '漂泊者（男）', '预览卡应绑定漂泊者（男）槽位而非 __PLAYER__');
  mod.setCustomDialogueAvatar('__PLAYER__', null, { replace: true });
  mod.setCustomDialogueAvatar('漂泊者（男）', null, { replace: true });

  // 3f. R2 P2-2: 点击默认（auto）预设不得写入 focalY 锁定半身构图
  assert.equal(mod.openDialogueAvatarModal('今汐', { doc: fakeDoc }), true);
  const autoModal = fakeDoc.getElementById('wuwa-dlg-avatar-modal');
  const autoTile = makeEl('button');
  autoTile.setAttribute('data-action', 'avm-pick-preset');
  autoTile.setAttribute('data-preset-id', 'auto');
  autoTile.closest = (sel) => (sel === '[data-action]' ? autoTile : null);
  autoModal.appendChild(autoTile);
  autoModal.dispatch('click', { target: autoTile, stopPropagation: () => {} });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(mod.getDialogueBeautifyConfig().customAvatars?.['今汐']?.mode, 'default');
  assert.equal(mod.getDialogueBeautifyConfig().customAvatars?.['今汐']?.focalY, undefined, '默认预设不应写入 focalY');

  // 3f-2. P2-4: isPresetActive 多形态 alt1 (r2Form: 桃夭灼灼服饰) 与无 r2Form 的旧版 alt2 精准高亮对应预设格
  mod.setCustomDialogueAvatar('今汐', { mode: 'alt1', r2Form: '桃夭灼灼服饰' }, { replace: true });
  assert.equal(mod.openDialogueAvatarModal('今汐', { doc: fakeDoc }), true);
  const alt1FormHtml = fakeDoc.getElementById('wuwa-dlg-avatar-modal').dialogChild.innerHTML;
  assert.match(alt1FormHtml, /wuwa-avm-preset-tile is-active"[^>]*data-preset-id="alt1-桃夭灼灼服饰"/, 'alt1 多形态应精准高亮 alt1-桃夭灼灼服饰');
  assert.doesNotMatch(alt1FormHtml, /wuwa-avm-preset-tile is-active"[^>]*data-preset-id="alt1-默认"/, 'alt1 多形态不得误高亮 alt1-默认');

  mod.setCustomDialogueAvatar('今汐', { mode: 'alt2' }, { replace: true });
  assert.equal(mod.openDialogueAvatarModal('今汐', { doc: fakeDoc }), true);
  const legacyAlt2Html = fakeDoc.getElementById('wuwa-dlg-avatar-modal').dialogChild.innerHTML;
  assert.match(legacyAlt2Html, /wuwa-avm-preset-tile is-active"[^>]*data-preset-id="alt2-默认"/, '缺省 r2Form 的旧版 alt2 应回落高亮 alt2-默认');
  assert.doesNotMatch(legacyAlt2Html, /wuwa-avm-preset-tile is-active"[^>]*data-preset-id="alt2-桃夭灼灼服饰"/);
  mod.setCustomDialogueAvatar('今汐', null, { replace: true });

  // 3g. R2 P1-4: 角色网格 IDB 缺失时同时清除 data-idb-pending 与 data-idb-key，移除破损 img 露出首字徽章
  const maView = makeEl('div');
  maView.id = 'fx-view-miniapps';
  body.appendChild(maView);
  mod.mountAndBindMiniappsUI(store);
  const thumbWrap = makeEl('span');
  thumbWrap.className = 'fx-ma-actor-thumb';
  const monoSpan = makeEl('span');
  monoSpan.className = 'fx-ma-actor-mono';
  const missingImg = makeEl('img');
  missingImg.setAttribute('data-idb-key', 'idb_missing_test');
  missingImg.setAttribute('data-idb-pending', '1');
  missingImg.setAttribute('data-fallback-urls', '[]');
  thumbWrap.appendChild(monoSpan);
  thumbWrap.appendChild(missingImg);
  maView.appendChild(thumbWrap);
  const idbGrid = { innerHTML: '', querySelectorAll: (s) => (s === 'img[data-idb-key]' ? [missingImg] : []) };
  const idbContainer = { querySelector: (s) => (s === '#fx-ma-actor-grid' ? idbGrid : null) };
  mod.refreshDialogueActorsList(idbContainer);
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(missingImg.hasAttribute('data-idb-pending'), false, '缺失 IDB 应清除 data-idb-pending');
  assert.equal(missingImg.hasAttribute('data-idb-key'), false, '缺失 IDB 应清除 data-idb-key 避免错误回调死锁');
  assert.equal(thumbWrap.children.includes(missingImg), false, '缺失 IDB 且无回退图时应移除破损 img');
  assert.equal(thumbWrap.children.includes(monoSpan), true, '移除破损 img 后应保留并露出文字徽章');
  maView.remove();

  // 4. mountActorThumbViewport Mock IntersectionObserver：进入视口挂载 <video>，滚出视口释放解码器
  let ioCb = null;
  fakeWin.IntersectionObserver = class MockIO {
    constructor(cb) { ioCb = cb; }
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  fakeDoc.defaultView = fakeWin;
  const vpGrid = makeEl('div');
  const vpSlot = makeEl('span');
  vpSlot.className = 'fx-ma-actor-thumb is-video-slot';
  vpSlot.setAttribute('data-video-role', '今汐');
  vpSlot.setAttribute('data-video-urls', JSON.stringify(['https://m1.example/a.mp4']));
  vpSlot.setAttribute('data-focal-y', '30');
  vpSlot.querySelector = (sel) => vpSlot.children.find((c) => (sel.includes('video') ? c.tagName === 'VIDEO' : c.tagName === 'IMG')) || null;
  vpSlot.querySelectorAll = (sel) => vpSlot.children.filter((c) => (sel === 'source' ? c.tagName === 'SOURCE' : false));
  vpGrid.appendChild(vpSlot);
  vpGrid.querySelectorAll = () => [vpSlot];
  body.appendChild(vpGrid);

  const disposeVp = mod.mountActorThumbViewport(vpGrid, null, { doc: fakeDoc });
  assert.equal(typeof ioCb, 'function');
  ioCb([{ target: vpSlot, isIntersecting: true }]);
  await new Promise((r) => setTimeout(r, 90));
  const mountedVid = vpSlot.children.find((c) => c.tagName === 'VIDEO');
  assert.ok(mountedVid, '进入视口防抖后应动态挂载 <video>');

  ioCb([{ target: vpSlot, isIntersecting: false }]);
  assert.equal(vpSlot.children.some((c) => c.tagName === 'VIDEO'), false, '滚出视口应立即卸载 <video> 释放解码器');
  disposeVp();
  vpGrid.remove();

  // 4a. 3:4 首帧 poster 截帧器使用 120×160 画布（0 顶部裁切）
  let capturedCanvas = null;
  let capturedDrawArgs = null;
  const posterDoc = {
    createElement: (tag) => {
      if (tag !== 'canvas') return makeEl(tag);
      capturedCanvas = {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: (...args) => { capturedDrawArgs = args; } }),
        toBlob: (cb) => cb({ size: 0 }),
      };
      return capturedCanvas;
    },
  };
  const mockVidEl = {
    videoWidth: 768,
    videoHeight: 1024,
    readyState: 4,
    getAttribute: (k) => (k === 'data-video-source' ? 'blob' : ''),
    ownerDocument: posterDoc,
  };
  await mod.captureVideoFramePoster('__test_p34_role__', mockVidEl, { doc: posterDoc });
  assert.equal(capturedCanvas?.width, 120, 'poster 画布宽度应为 120px');
  assert.equal(capturedCanvas?.height, 160, 'poster 画布高度应为 160px（3:4）');
  assert.deepEqual(capturedDrawArgs?.slice(1), [0, 0, 768, 1024, 0, 0, 120, 160], '768×1024 视频应以 0 裁切绘制到 120×160 画布');

  // 4b. P0-1: cleanupMiniappsView 主动释放 #fx-view-miniapps 内残留的 <video> 解码器
  const maCleanupView = makeEl('div');
  maCleanupView.id = 'fx-view-miniapps';
  const orphanVid = makeEl('video');
  let vidPaused = false;
  let vidLoaded = false;
  orphanVid.pause = () => { vidPaused = true; };
  orphanVid.load = () => { vidLoaded = true; };
  orphanVid.setAttribute('src', 'blob:mock/orphan');
  maCleanupView.appendChild(orphanVid);
  maCleanupView.querySelectorAll = (sel) => (sel === 'video' ? [orphanVid] : []);
  body.appendChild(maCleanupView);
  mod.cleanupMiniappsView();
  assert.equal(vidPaused, true, 'cleanupMiniappsView 必须 pause 残留视频');
  assert.equal(vidLoaded, true, 'cleanupMiniappsView 必须调用 load() 释放解码器');
  assert.equal(orphanVid.hasAttribute('src'), false, 'cleanupMiniappsView 必须移除 src');
  maCleanupView.remove();

  // 5. 关闭弹窗干净卸载
  assert.equal(mod.closeDialogueAvatarModal({ immediate: true }), true);
  assert.equal(mod.isDialogueAvatarModalOpen(), false);
  assert.equal(fakeDoc.getElementById('wuwa-dlg-avatar-modal'), null);

  // 6. Code P2-5(a): Hub 直达入口（worldbook-ctrl / plot-trail）点击 ma-open-app 派发交接事件且不切入详情页
  const hubView = makeEl('div');
  hubView.id = 'fx-view-miniapps';
  body.appendChild(hubView);
  mod.resetMiniappsHubState();
  mod.mountAndBindMiniappsUI(store);
  const handoffEvents = [];
  const onWbOpen = (ev) => { handoffEvents.push({ type: ev.type, detail: ev.detail }); ev.defaultPrevented = true; };
  const onPlotOpen = (ev) => { handoffEvents.push({ type: ev.type, detail: ev.detail }); ev.defaultPrevented = true; };
  fakeWin.addEventListener('wuwa:worldbook-open', onWbOpen);
  fakeWin.addEventListener('wuwa:plot-open', onPlotOpen);
  for (const appId of ['worldbook-ctrl', 'plot-trail']) {
    const btn = makeEl('button');
    btn.setAttribute('data-action', 'ma-open-app');
    btn.setAttribute('data-app-id', appId);
    btn.closest = (sel) => (sel === '[data-action]' ? btn : null);
    hubView.appendChild(btn);
    hubView.dispatch('click', { target: btn, stopPropagation: () => {} });
  }
  fakeWin.removeEventListener('wuwa:worldbook-open', onWbOpen);
  fakeWin.removeEventListener('wuwa:plot-open', onPlotOpen);
  assert.equal(handoffEvents.length, 2, 'Hub 两个直达卡片点击应分别派发交接事件');
  assert.equal(handoffEvents[0].type, 'wuwa:worldbook-open');
  assert.equal(handoffEvents[0].detail.returnToTerminal, true);
  assert.equal(handoffEvents[1].type, 'wuwa:plot-open');
  assert.equal(handoffEvents[1].detail.returnToTerminal, true);
  assert.equal(hubView.classList.contains('fx-ma-in-detail'), false, '直达卡片不应进入小程序详情态');

  // 7. Code P2-5(b): directEntry 返回策略 —— 有可退栈帧直出（return false），PC 宽屏单栈帧回落到 Hub（return true）
  mod.ensureTerminalRoutesRegistered();
  mod.resetRouter('test');
  mod.navigateTo('mobile:home', { root: true, immediate: true });
  mod.navigateTo('discover:miniapps', { push: true, immediate: true });
  mod.openMiniappsSubView({ appId: 'dialogue-beautify', fromHome: true, direct: true });
  assert.equal(mod.handleMiniappsBack(), false, 'iOS 主屏直入正文美化（navStack.length > 1）返回应直出交还路由');

  mod.resetRouter('test');
  mod.navigateTo('discover:miniapps', { root: true, immediate: true });
  mod.uiState.activeRootTab = 'discover';
  mod.openMiniappsSubView({ appId: 'dialogue-beautify', fromHome: true, direct: true });
  assert.equal(mod.handleMiniappsBack(), true, 'PC 宽屏单栈帧（navStack.length <= 1）直入返回应平滑回落到小程序 Hub 而不卡死');
  assert.equal(hubView.classList.contains('fx-ma-in-detail'), false, '回落 Hub 后应退出详情态');

  // 8. Code P2-5(c): 面板内弹窗打开时暂停 #fx-view-miniapps 内全部 video（含 #fx-ma-live-preview），关闭后恢复；弹窗开启期间跳过后台重绘
  const bgPanel = makeEl('div');
  bgPanel.id = 'fx-main-panel';
  bgPanel.setAttribute('data-theme', 'dark');
  const livePrevBox = makeEl('div');
  livePrevBox.id = 'fx-ma-live-preview';
  const liveVid = makeEl('video');
  liveVid.paused = false;
  let livePauseCalls = 0, livePlayCalls = 0;
  liveVid.pause = () => { liveVid.paused = true; livePauseCalls += 1; };
  liveVid.play = () => { liveVid.paused = false; livePlayCalls += 1; return Promise.resolve(); };
  livePrevBox.appendChild(liveVid);
  hubView.appendChild(livePrevBox);
  hubView.classList.add('active');
  hubView.querySelectorAll = (sel) => (sel.includes('video') ? [liveVid] : []);
  bgPanel.querySelectorAll = (sel) => (sel.includes('#fx-view-miniapps') && sel.includes('video') ? [liveVid] : []);
  bgPanel.appendChild(hubView);
  body.appendChild(bgPanel);
  const prevDocQS = fakeDoc.querySelector;
  const prevDocQSA = fakeDoc.querySelectorAll;
  fakeDoc.querySelector = (sel) => (sel === '#wuwa-dlg-avatar-modal.is-in-panel.is-open'
    ? (fakeDoc.getElementById('wuwa-dlg-avatar-modal')?.classList?.contains?.('is-open') ? fakeDoc.getElementById('wuwa-dlg-avatar-modal') : null)
    : prevDocQS(sel));
  fakeDoc.querySelectorAll = (sel) => (sel.includes('#fx-view-miniapps') && sel.includes('video') ? [liveVid] : prevDocQSA(sel));
  assert.equal(mod.openDialogueAvatarModal('今汐', { doc: fakeDoc, hostMode: 'panel' }), true);
  assert.equal(livePauseCalls, 1, '打开面板内弹窗时应暂停 #fx-view-miniapps 内正在播放的 preview video');
  const htmlBeforeBgEvent = hubView.innerHTML;
  fakeWin.dispatchEvent(new fakeWin.CustomEvent(WUWA_EVENTS.DIALOGUE_BEAUTIFY_CHANGED, { detail: { config: mod.getDialogueBeautifyConfig() } }));
  assert.equal(hubView.innerHTML, htmlBeforeBgEvent, '面板内弹窗打开期间不得触发后台 miniapps 整页重绘');
  assert.equal(mod.closeDialogueAvatarModal({ immediate: true }), true);
  assert.equal(livePlayCalls, 1, '关闭面板内弹窗后应恢复原先播放中的后台 video');
  fakeDoc.querySelector = prevDocQS;
  fakeDoc.querySelectorAll = prevDocQSA;
  bgPanel.remove();
});

test('P0-3: esbuild 剥离所有注释压缩 CSS 后，injectDialogueAvatarModalStyles 仍完整注入弹窗样式', async () => {
  const rawCss = await readSrc('packages/terminal/ui/styles/dialogue-avatar-modal.css');
  const minified = await esbuild.transform(rawCss, { loader: 'css', minify: true, legalComments: 'none' });
  assert.ok(minified.code.includes('#wuwa-dlg-avatar-modal'), '压缩后独立弹窗样式仍应包含 #wuwa-dlg-avatar-modal');
  assert.match(minified.code, /--shadowWidth:\s*0/, '压缩后仍应保留顶层阴影清零');
  assert.match(minified.code, /var\(--fx-z-host-viewer,\s*10200\)/, '压缩后仍应保留宿主浮层层级');
});
