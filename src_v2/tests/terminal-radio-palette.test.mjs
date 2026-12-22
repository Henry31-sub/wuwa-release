import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  IDLE_SEED,
  deriveRadioPalette,
  applyRadioPaletteTokens,
  extractAccentFromRgba,
} from '../packages/terminal/core/radio-palette.js';
import { RADIO_ALBUM_ACCENTS } from '../packages/terminal/data/radio-curated-catalog.js';
import { applyTrackAccent } from '../packages/terminal/ui/radio-controller-helpers.js';
import { syncWaveformPaused } from '../packages/terminal/ui/kit/waveform.js';

const TERMINAL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../packages/terminal');
const readStyle = (name) => fs.readFileSync(path.join(TERMINAL_DIR, 'ui/styles', name), 'utf8');

const ISLAND_BG = [12, 14, 20];
const DARK_GLASS_BG = [28, 32, 42];
const LIGHT_GLASS_BG = [236, 241, 248];
const WHITE_BG = [255, 255, 255];
const DARK_INK = [20, 22, 28];

function wcagContrast(a, b) {
  const lin = (v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const lum = ([r, g, bl]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(bl);
  const [la, lb] = [lum(a), lum(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function alphaOver(fg, bg, alpha) {
  return fg.map((v, i) => Math.round(v * alpha + bg[i] * (1 - alpha)));
}

function assertPaletteContrast(label, palette) {
  const islandCr = wcagContrast(palette.dark.rgb, ISLAND_BG);
  const darkGlassCr = wcagContrast(palette.dark.rgb, DARK_GLASS_BG);
  const darkBtnCr = wcagContrast(palette.dark.rgb, alphaOver(palette.dark.rgb, DARK_GLASS_BG, 0.2));
  const lightGlassCr = wcagContrast(palette.light.rgb, LIGHT_GLASS_BG);
  const lightBtnCr = wcagContrast(palette.light.rgb, alphaOver(palette.light.rgb, LIGHT_GLASS_BG, 0.14));

  assert.ok(islandCr >= 7.5, `${label} 灵动岛对比度不足: ${islandCr.toFixed(2)}`);
  assert.ok(darkGlassCr >= 6.4, `${label} 黑夜毛玻璃对比度不足: ${darkGlassCr.toFixed(2)}`);
  assert.ok(darkBtnCr >= 4.5, `${label} 黑夜染色圆钮图标对比度不足: ${darkBtnCr.toFixed(2)}`);
  assert.ok(lightGlassCr >= 5.5, `${label} 白天毛玻璃对比度不足: ${lightGlassCr.toFixed(2)}`);
  assert.ok(lightBtnCr >= 4.5, `${label} 白天染色圆钮图标对比度不足: ${lightBtnCr.toFixed(2)}`);

  const onDarkRgb = palette.onDarkSolid === '#ffffff' ? WHITE_BG : DARK_INK;
  const onLightRgb = palette.onLightSolid === '#ffffff' ? WHITE_BG : DARK_INK;
  assert.ok(wcagContrast(palette.dark.rgb, onDarkRgb) >= 4.5, `${label} onDarkSolid 对比度不足`);
  assert.ok(wcagContrast(palette.light.rgb, onLightRgb) >= 4.5, `${label} onLightSolid 对比度不足`);
}

test('全量 106 条真实 RADIO_ALBUM_ACCENTS 全部通过双模式 WCAG 对比度底线', () => {
  const entries = Object.entries(RADIO_ALBUM_ACCENTS);
  assert.ok(entries.length >= 106, `应覆盖至少 106 张专辑/歌单，当前 ${entries.length}`);

  for (const [albumId, rgb] of entries) {
    const palette = deriveRadioPalette(rgb);
    assert.equal(palette.isIdle, false, `${albumId} 不应判为空态`);
    assert.match(palette.dark.hex, /^#[0-9a-f]{6}$/);
    assert.match(palette.darkHi.hex, /^#[0-9a-f]{6}$/);
    assert.match(palette.light.hex, /^#[0-9a-f]{6}$/);
    assert.match(palette.lightHi.hex, /^#[0-9a-f]{6}$/);
    assert.match(palette.tint.hex, /^#[0-9a-f]{6}$/);
    assertPaletteContrast(albumId, palette);
  }
});

test('16 种极端封面场景（纯黑/灰阶/纯白/浅黄琥珀偏移/低对比粉冰蓝/深暗色/荧光绿/无曲空态）全绿达标', () => {
  const extremes = [
    { name: '纯黑极简', rgb: [14, 14, 16], neutral: true },
    { name: '暗灰单色 oa_004', rgb: [88, 88, 86], neutral: true },
    { name: '纯白雪景', rgb: [248, 249, 252], neutral: true },
    { name: '暖灰中性', rgb: [132, 128, 124], neutral: true },
    { name: '浅黄暖光 oa_072', rgb: [206, 185, 118], neutral: false },
    { name: '高明浅黄', rgb: [255, 242, 160], neutral: false },
    { name: '粉白低对比 chisa', rgb: [196, 176, 194], neutral: false },
    { name: '冰蓝白 oa_084', rgb: [171, 198, 208], neutral: false },
    { name: '冷蓝紫 oa_059', rgb: [150, 129, 212], neutral: false },
    { name: '深海藏蓝 oa_009', rgb: [61, 76, 116], neutral: false },
    { name: '深暗紫红 oa_035', rgb: [119, 54, 89], neutral: false },
    { name: '鲜红高饱和 oa_034', rgb: [189, 59, 74], neutral: false },
    { name: '暖橙琥珀 oa_037', rgb: [167, 95, 39], neutral: false },
    { name: '翠绿青色 oa_027', rgb: [59, 171, 190], neutral: false },
    { name: '鲜艳荧光绿', rgb: [32, 230, 118], neutral: false },
    { name: '无曲空态 Idle', rgb: null, neutral: false, idle: true },
  ];

  assert.equal(extremes.length, 16);
  for (const c of extremes) {
    const p = deriveRadioPalette(c.rgb);
    assert.equal(p.isNeutral, c.neutral, `${c.name} 无彩判定不符`);
    assert.equal(p.isIdle, Boolean(c.idle), `${c.name} 空态判定不符`);
    assertPaletteContrast(c.name, p);
  }

  // 灰阶无彩落点：珍珠银 / 深石墨 / 中性氛围
  const pureBlack = deriveRadioPalette([14, 14, 16]);
  assert.equal(pureBlack.dark.hex, '#ced5dc');
  assert.equal(pureBlack.light.hex, '#394148');
  assert.equal(pureBlack.tint.hex, '#7f878e');

  // 黄区浅底偏暖琥珀（R 显著高于 G 且 B 为低值，绝不发绿泥）
  const warmYellow = deriveRadioPalette([206, 185, 118]);
  assert.ok(warmYellow.light.rgb[0] > warmYellow.light.rgb[1], '黄区浅底应偏暖金琥珀而非发绿橄榄泥');

  // 空态使用索拉里斯清蓝灰 IDLE_SEED
  const idle = deriveRadioPalette(null);
  assert.deepEqual(idle.seed, [...IDLE_SEED]);
  assert.equal(idle.dark.hex, '#96bdff');
  assert.equal(idle.light.hex, '#1c53b1');
});

test('applyRadioPaletteTokens 与 applyTrackAccent(track | null) 完整写回且空曲复位不残留', () => {
  const props = new Map();
  const hostEl = { style: { setProperty: (k, v) => props.set(k, v) } };
  const fakeUtils = { getAlbumAccent: (id) => RADIO_ALBUM_ACCENTS[id] || [250, 45, 72] };

  const p1 = applyTrackAccent({ albumId: 'oa_034' }, { hostPanelEl: hostEl, utils: fakeUtils });
  for (const key of [
    '--radio-accent-dark', '--radio-accent-dark-rgb', '--radio-accent-dark-hi',
    '--radio-accent-light', '--radio-accent-light-rgb', '--radio-accent-light-hi',
    '--radio-accent-tint-rgb', '--radio-accent-on-solid-dark', '--radio-accent-on-solid-light',
    '--album-accent', '--album-accent-rgb',
  ]) {
    assert.ok(props.has(key), `应写入冻结 Token: ${key}`);
  }
  assert.equal(props.get('--radio-accent-dark'), p1.dark.hex);
  assert.equal(props.get('--radio-accent-light'), p1.light.hex);
  assert.equal(props.get('--album-accent-rgb'), p1.tint.rgbStr);

  // 切到 null 空态应复位为索拉里斯清蓝灰，不残留 oa_034 红
  const pIdle = applyTrackAccent(null, { hostPanelEl: hostEl, utils: fakeUtils });
  assert.equal(pIdle.isIdle, true);
  assert.equal(props.get('--radio-accent-dark'), '#96bdff');
  assert.equal(props.get('--radio-accent-light'), '#1c53b1');
  assert.notEqual(props.get('--radio-accent-dark'), p1.dark.hex);

  // 直接调用 applyRadioPaletteTokens 幂等，且对轻量 stub（无 setProperty）安全容错
  applyRadioPaletteTokens(hostEl, p1);
  assert.equal(props.get('--radio-accent-dark'), p1.dark.hex);
  assert.equal(applyRadioPaletteTokens({ style: {} }, p1), p1);
  assert.equal(applyRadioPaletteTokens(null, p1), p1);
});

test('extractAccentFromRgba 提取鲜活主色并在纯灰/透明时安全兜底', () => {
  // 8 个鲜蓝像素 + 2 个透明像素
  const blueRgba = new Uint8ClampedArray([
    40, 120, 230, 255, 42, 122, 228, 255, 38, 118, 232, 255, 44, 124, 226, 255,
    40, 120, 230, 255, 42, 122, 228, 255, 38, 118, 232, 255, 44, 124, 226, 255,
    255, 0, 0, 0, 0, 255, 0, 10,
  ]);
  const blue = extractAccentFromRgba(blueRgba);
  assert.ok(blue[2] > 200 && blue[0] < 60, `应提取蓝色主调，实际 ${blue}`);

  const empty = extractAccentFromRgba(new Uint8ClampedArray([0, 0, 0, 0, 255, 255, 255, 0]));
  assert.deepEqual(empty, [...IDLE_SEED]);
});

test('syncWaveformPaused 从 paused 切回 play 时清理残留 WAAPI 动画防止柱子卡死', () => {
  let cancelled = 0;
  const fakeAnim = { cancel() { cancelled++; } };
  const bars = [
    { getAnimations: () => [fakeAnim] },
    { getAnimations: () => [fakeAnim] },
    { getAnimations: () => [] },
  ];
  const cls = new Set(['waveform', 'paused']);
  const waveEl = {
    classList: {
      contains: (c) => cls.has(c),
      add: (c) => cls.add(c),
      remove: (c) => cls.delete(c),
      toggle: (c, f) => (f ? cls.add(c) : cls.delete(c)),
    },
    querySelectorAll: () => bars,
  };

  syncWaveformPaused(waveEl, false);
  assert.equal(cancelled, 2, '切回播放时应取消所有残留 WAAPI 动画');
  assert.equal(cls.has('paused'), false);
});

test('CSS 作用域防遮蔽、灵动岛无硬红、柔和呼吸声波与 NP 退场瞬隐静态防线', () => {
  const tokensCss = readStyle('tokens.css');
  const radioTokCss = readStyle('radio-tokens.css');
  const islandCss = readStyle('radio-island.css');
  const kitCss = readStyle('kit-shared.css');
  const ccCss = readStyle('ios-control-center.css');

  // 1. tokens.css 根节点声明完整双模式令牌与表面解析别名
  assert.match(tokensCss, /#fx-main-panel\s*\{[\s\S]*?--radio-accent-dark:\s*#96bdff;[\s\S]*?--radio-accent:\s*var\(--radio-accent-light\);/);
  assert.match(tokensCss, /#fx-main-panel\[data-theme="dark"\]\s*\{[\s\S]*?--radio-accent:\s*var\(--radio-accent-dark\);/);

  // 2. radio-tokens.css 绝不再重声明 --album-accent / --album-accent-rgb 遮蔽祖先继承
  assert.doesNotMatch(radioTokCss, /--album-accent(?:-rgb)?\s*:/, 'radio-tokens.css 禁止重声明 --album-accent* 遮蔽 #fx-main-panel 继承');
  assert.match(radioTokCss, /#fx-main-panel\s+#dynamicIsland\s*\{[^}]*--radio-accent:\s*var\(--radio-accent-dark\)/);
  assert.match(radioTokCss, /#fx-main-panel\s+#fx-view-radio\.is-exiting\.fx-radio-np-open\s*\{[^}]*top:\s*0;[^}]*z-index:\s*var\(--fx-z-radio-np,\s*56\)/);
  assert.match(radioTokCss, /#fx-main-panel\.fx-pc-classic\s+#fx-view-radio\.is-exiting\.fx-radio-np-open\s*\{[^}]*left:\s*0;/);

  // 3. radio-island.css 全面接入动态配色、去硬红、补齐瞬隐双保险
  assert.doesNotMatch(islandCss, /\.island-ctrl-btn\.favorited\s*\{[^}]*var\(--am-accent\)/, '灵动岛收藏态不得残留硬红 --am-accent');
  assert.doesNotMatch(islandCss, /\.island-progress-fill\s*\{[^}]*background:\s*#ffffff;/, '灵动岛进度条不得残留硬白');
  assert.match(islandCss, /\.island-ctrl-btn\.favorited\s*\{[^}]*color:\s*var\(--radio-accent-dark\)/);
  assert.match(islandCss, /\.island-progress-fill\s*\{[^}]*linear-gradient\(90deg,\s*rgba\(var\(--radio-accent-dark-rgb\),\s*0\.92\),\s*var\(--radio-accent-dark-hi\)\)/);
  assert.match(islandCss, /\.island-ctrl-btn\.primary\s*\{[^}]*rgba\(var\(--radio-accent-dark-rgb\),\s*0\.16\)/);
  assert.match(islandCss, /\.island-backdrop\.is-instant\s*\{\s*transition:\s*none\s*!important;\s*\}/);
  assert.match(islandCss, /#fx-main-panel\[data-radio-np-open="true"\]:not\(:has\(#fx-view-radio\.is-exiting\)\)\s*:is\(#dynamicIsland,\s*\.island-compact-view\)/);
  assert.match(islandCss, /#fx-main-panel\[data-radio-np-open="true"\]\s*:is\(#islandBackdrop,\s*\.island-expanded-view\)/);

  // 4. kit-shared.css 声波恢复柔和双停点呼吸动画 + 双模式纯色 --radio-accent（无双色渐变）
  assert.match(kitCss, /@keyframes\s+islandWaveBar\s*\{\s*0%,\s*100%\s*\{\s*transform:\s*scaleY\(0\.24\);\s*\}\s*50%\s*\{\s*transform:\s*scaleY\(1\);\s*\}\s*\}/);
  assert.doesNotMatch(kitCss, /--wave-peak2/, 'islandWaveBar 不应使用高频四停点双弹包络');
  assert.match(kitCss, /\.waveform-bar\s*\{[^}]*background:\s*var\(--radio-accent,\s*rgb\(var\(--album-accent-rgb,\s*250,\s*45,\s*72\)\)\);/);
  assert.doesNotMatch(kitCss, /\.waveform-bar\s*\{[^}]*linear-gradient/, '.waveform-bar 应保持纯色填充以支持平滑换曲色过渡');

  // 5. ios-control-center.css 迷你电台条对齐动态主色
  assert.match(ccCss, /\[data-cc="radio-toggle"\]\s*\{[^}]*color:\s*var\(--radio-accent\)/);
  assert.doesNotMatch(ccCss, /\[data-cc="radio-toggle"\]\s*\{[^}]*rgba\(254,\s*49,\s*89/);
});
