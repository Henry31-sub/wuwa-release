/**
 * @file core/radio-palette.js
 * @description 零 DOM 依赖 OKLCH + WCAG 2.1 双模式动态专辑配色引擎
 */

export const IDLE_SEED = Object.freeze([104, 144, 212]);

const DARK_REF = [28, 32, 42];
const LIGHT_REF = [236, 241, 248];
const WHITE_RGB = [255, 255, 255];
const DARK_INK_RGB = [20, 22, 28];

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const srgbToLin = (v) => { const c = clamp(v, 0, 255) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const linToSrgb = (u) => { const c = clamp(u, 0, 1); return c <= 0.0031308 ? c * 12.92 : 1.055 * (c ** (1 / 2.4)) - 0.055; };
const relLum = ([r, g, b]) => 0.2126 * srgbToLin(r) + 0.7152 * srgbToLin(g) + 0.0722 * srgbToLin(b);

export function contrastRatio(rgbA, rgbB) {
  const [la, lb] = [relLum(rgbA), relLum(rgbB)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function rgbToOklch([r8, g8, b8]) {
  const [r, g, b] = [srgbToLin(r8), srgbToLin(g8), srgbToLin(b8)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const bOk = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  const C = Math.hypot(a, bOk);
  const H = ((Math.atan2(bOk, a) * 180) / Math.PI + 360) % 360;
  return [L, C, H];
}

function oklchToLinRgb(L, C, cosH, sinH) {
  const [a, bOk] = [C * cosH, C * sinH];
  const l = (L + 0.3963377774 * a + 0.2158037573 * bOk) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * bOk) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * bOk) ** 3;
  return [
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}

const inGamut = (r, g, b) => r >= -1e-6 && r <= 1 + 1e-6 && g >= -1e-6 && g <= 1 + 1e-6 && b >= -1e-6 && b <= 1 + 1e-6;

function oklchToRgb(L, C, H) {
  const rad = (H * Math.PI) / 180;
  const [cosH, sinH] = [Math.cos(rad), Math.sin(rad)];
  let [r, g, b] = oklchToLinRgb(L, C, cosH, sinH);
  if (!inGamut(r, g, b) && C > 0) {
    let [lo, hi] = [0, C];
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) * 0.5;
      const [mr, mg, mb] = oklchToLinRgb(L, mid, cosH, sinH);
      if (inGamut(mr, mg, mb)) lo = mid;
      else hi = mid;
    }
    [r, g, b] = oklchToLinRgb(L, lo, cosH, sinH);
  }
  return [Math.round(linToSrgb(r) * 255), Math.round(linToSrgb(g) * 255), Math.round(linToSrgb(b) * 255)];
}

function clampContrastL(initL, minL, maxL, C, H, refRgb, minCr, lighten) {
  let rgb = oklchToRgb(initL, C, H);
  if (contrastRatio(rgb, refRgb) >= minCr) return [initL, rgb];
  let [lo, hi] = lighten ? [initL, maxL] : [minL, initL];
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) * 0.5;
    const ok = contrastRatio(oklchToRgb(mid, C, H), refRgb) >= minCr;
    if (lighten) { if (ok) hi = mid; else lo = mid; }
    else { if (ok) lo = mid; else hi = mid; }
  }
  const bestL = lighten ? hi : lo;
  return [bestL, oklchToRgb(bestL, C, H)];
}

function packColor(rgb) {
  const tuple = rgb.map((n) => clamp(Math.round(n), 0, 255));
  const hex = `#${tuple.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
  return { rgb: tuple, hex, rgbStr: tuple.join(', ') };
}

function pickOnSolid(bgRgb) {
  return contrastRatio(bgRgb, WHITE_RGB) >= contrastRatio(bgRgb, DARK_INK_RGB) ? '#ffffff' : '#14161c';
}

export function extractAccentFromRgba(rgba) {
  if (!rgba || rgba.length < 4) return IDLE_SEED.slice();
  const buckets = Array.from({ length: 18 }, () => ({ w: 0, cnt: 0, r: 0, g: 0, b: 0 }));
  const neutral = { w: 0, r: 0, g: 0, b: 0 };
  let opaque = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    opaque++;
    const [r, g, b] = [rgba[i], rgba[i + 1], rgba[i + 2]];
    const [L, C, H] = rgbToOklch([r, g, b]);
    if (C < 0.024) { neutral.w += 1; neutral.r += r; neutral.g += g; neutral.b += b; continue; }
    const w = (0.35 + 1.8 * Math.min(C, 0.22)) * Math.max(0.05, 1 - 1.4 * Math.abs(L - 0.56));
    const bk = buckets[Math.floor(H / 20) % 18];
    bk.w += w; bk.cnt += 1; bk.r += r * w; bk.g += g * w; bk.b += b * w;
  }
  if (!opaque) return IDLE_SEED.slice();
  let best = null;
  for (const bk of buckets) if (!best || bk.w > best.w) best = bk;
  if (best && best.w > 0 && best.cnt / opaque >= 0.04) {
    return [Math.round(best.r / best.w), Math.round(best.g / best.w), Math.round(best.b / best.w)];
  }
  if (neutral.w > 0) return [Math.round(neutral.r / neutral.w), Math.round(neutral.g / neutral.w), Math.round(neutral.b / neutral.w)];
  return IDLE_SEED.slice();
}

export function deriveRadioPalette(seedRgb, opts = {}) {
  const hasSeed = Array.isArray(seedRgb) && seedRgb.length >= 3 && seedRgb.every((n) => Number.isFinite(Number(n)));
  const isIdle = Boolean(opts.isIdle) || !hasSeed;
  const seed = isIdle ? IDLE_SEED.slice() : seedRgb.slice(0, 3).map((n) => clamp(Math.round(Number(n)), 0, 255));
  const [L0, C0, H0] = rgbToOklch(seed);
  const isNeutral = !isIdle && C0 < 0.024;

  let darkL, darkRgb, darkHiRgb, lightL, lightRgb, lightHiRgb, tintRgb;
  if (isNeutral) {
    const H = C0 >= 0.008 ? H0 : 245;
    [darkL, darkRgb] = clampContrastL(0.87, 0.70, 0.91, 0.012, H, DARK_REF, 6.4, true);
    darkHiRgb = oklchToRgb(clamp(darkL + 0.07, 0.78, 0.95), 0.012 * 0.88, (H + 10) % 360);
    [lightL, lightRgb] = clampContrastL(0.37, 0.26, 0.54, 0.016, H, LIGHT_REF, 5.6, false);
    lightHiRgb = oklchToRgb(clamp(lightL + 0.08, 0.35, 0.60), 0.016 * 0.92, (H + 10) % 360);
    tintRgb = oklchToRgb(0.62, 0.014, H);
  } else {
    const H = H0;
    const isYellowBand = H >= 65 && H <= 115;
    const isCoolBrightBand = H >= 65 && H <= 215;
    const HLight = isYellowBand ? (H - 10 + 360) % 360 : H;
    const cDark = clamp(0.055 + C0 * 0.72, 0.092, isCoolBrightBand ? 0.142 : 0.165);
    const cLight = clamp(0.068 + C0 * 0.84, 0.105, isYellowBand ? 0.150 : 0.185);
    const cTint = clamp(0.045 + C0 * 0.62, 0.075, 0.140);
    const initDarkL = clamp(L0 * 0.30 + 0.60, 0.74, 0.83);
    const initLightL = clamp(L0 * 0.22 + 0.32, 0.40, 0.50);
    [darkL, darkRgb] = clampContrastL(initDarkL, 0.70, 0.91, cDark, H, DARK_REF, 6.4, true);
    darkHiRgb = oklchToRgb(clamp(darkL + 0.07, 0.78, 0.95), cDark * 0.88, (H + 10) % 360);
    [lightL, lightRgb] = clampContrastL(initLightL, 0.26, 0.54, cLight, HLight, LIGHT_REF, 5.6, false);
    lightHiRgb = oklchToRgb(clamp(lightL + 0.08, 0.35, 0.60), cLight * 0.92, (HLight + 10) % 360);
    tintRgb = oklchToRgb(0.56, cTint, H);
  }

  return {
    isIdle,
    isNeutral,
    seed,
    dark: packColor(darkRgb),
    darkHi: packColor(darkHiRgb),
    light: packColor(lightRgb),
    lightHi: packColor(lightHiRgb),
    tint: packColor(tintRgb),
    onDarkSolid: pickOnSolid(darkRgb),
    onLightSolid: pickOnSolid(lightRgb),
  };
}

export function applyRadioPaletteTokens(hostEl, palette) {
  const st = hostEl?.style;
  if (!st || typeof st.setProperty !== 'function' || !palette) return palette;
  st.setProperty('--radio-accent-dark', palette.dark.hex);
  st.setProperty('--radio-accent-dark-rgb', palette.dark.rgbStr);
  st.setProperty('--radio-accent-dark-hi', palette.darkHi.hex);
  st.setProperty('--radio-accent-light', palette.light.hex);
  st.setProperty('--radio-accent-light-rgb', palette.light.rgbStr);
  st.setProperty('--radio-accent-light-hi', palette.lightHi.hex);
  st.setProperty('--radio-accent-tint-rgb', palette.tint.rgbStr);
  st.setProperty('--radio-accent-on-solid-dark', palette.onDarkSolid);
  st.setProperty('--radio-accent-on-solid-light', palette.onLightSolid);
  st.setProperty('--album-accent', palette.tint.hex);
  st.setProperty('--album-accent-rgb', palette.tint.rgbStr);
  return palette;
}
