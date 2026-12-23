/**
 * @file src_v2/tools/preview-host-runtime.mjs
 * @description 离线预览轻量 jQuery 兼容层导出、本地资源路径重写（零外部网络错误）与离线音视频/LRC 兜底
 */

export { buildMiniJqScript } from './preview-mini-jq.mjs';

export function buildOfflineMediaAndFetchScript(safeCgMapJson = '{}') {
  return String.raw`
      const MOCK_CG_MAP = ${safeCgMapJson};
      // 强制所有 GitHub/jsDelivr 静态资源（TerminalIcons/ios/{dark,light}/*.svg、Avatars 等）映射至本地相对路径 ../
      window.__WUWA_ASSET_BASE_OVERRIDE__ = '..';

      function rewriteGithubOrCdnUrl(rawUrl) {
        const s = String(rawUrl || '').trim();
        if (!s || s.startsWith('data:') || s.startsWith('blob:') || s.startsWith('../') || s.startsWith('./')) return s;
        const ghMatch = s.match(/(?:jsdelivr\.net\/gh|jsdmirror\.(?:cn|com)\/gh|raw\.githubusercontent\.com|ghfast\.top\/https:\/\/raw\.githubusercontent\.com|gh-proxy\.(?:com|org)\/https:\/\/raw\.githubusercontent\.com|api\.gitproxy\.dev\/https:\/\/raw\.githubusercontent\.com)\/daisenpodiesimple-dot\/wuwa-release(?:@[^/]+|\/[^/]+)\/(.+)$/i);
        if (ghMatch) return '../' + ghMatch[1].replace(/^\/+/, '');
        const r2Radio = s.match(/wuwaimages\.dpdns\.org\/radio\/(.+)$/i);
        if (r2Radio && LOCAL_ASSETS_READY && LOCAL_RADIO_BASE) return LOCAL_RADIO_BASE + r2Radio[1].replace(/^\/+/, '');
        return s;
      }

      // 拦截 Image.prototype.src 与 setAttribute('src', ...)，将本仓库 GitHub/jsDelivr 静态图重写至本地 ../，保留真实 R2/外链直连
      const imgSrcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
      const applyImgRewrite = (_el, val) => rewriteGithubOrCdnUrl(val);
      if (imgSrcDesc?.set && imgSrcDesc?.get) {
        Object.defineProperty(HTMLImageElement.prototype, 'src', {
          configurable: true,
          get() { return imgSrcDesc.get.call(this); },
          set(val) { imgSrcDesc.set.call(this, applyImgRewrite(this, val)); },
        });
      }
      const origImgSetAttr = HTMLImageElement.prototype.setAttribute;
      HTMLImageElement.prototype.setAttribute = function (name, val) {
        if (String(name || '').toLowerCase() === 'src') return origImgSetAttr.call(this, name, applyImgRewrite(this, val));
        return origImgSetAttr.call(this, name, val);
      };
      function rewriteImgElement(img) {
        const raw = img?.getAttribute?.('src');
        if (!raw) return;
        const next = applyImgRewrite(img, raw);
        if (next && next !== raw) origImgSetAttr.call(img, 'src', next);
      }
      if (typeof MutationObserver === 'function') {
        const imgObs = new MutationObserver((muts) => {
          for (const m of muts) {
            for (const n of m.addedNodes || []) {
              if (n.nodeType !== 1) continue;
              if (n.tagName === 'IMG') rewriteImgElement(n);
              else n.querySelectorAll?.('img[src]')?.forEach(rewriteImgElement);
            }
          }
        });
        const attachImgObs = () => { if (document.body) imgObs.observe(document.body, { childList: true, subtree: true }); };
        if (document.body) attachImgObs();
        else document.addEventListener('DOMContentLoaded', attachImgObs, { once: true });
      }

      const SAMPLE_SYNCED_LRC = [
        '[00:00.00]予以明日的花束', '[00:00.00]A Bouquet for Tomorrow',
        '[00:02.00]夜风轻轻掠过今州的屋檐', '[00:02.00]The evening breeze brushes softly past Jinzhou eaves',
        '[00:06.00]星海的余光在潮声里慢慢铺开', '[00:06.00]Starlight ripples gently across the rising tide',
        '[00:11.00]将未曾说出口的约定系成花束', '[00:11.00]Tying unspoken promises into a quiet bouquet',
        '[00:16.00]在黎明抵达之前守候每一次重逢', '[00:16.00]Waiting for every reunion before dawn arrives',
        '[00:22.00]听见风穿过长廊与灯火一同亮起', '[00:22.00]Hearing the wind illuminate lanterns down the corridor',
        '[00:28.00]把此刻的温柔留给明日苏醒的你', '[00:28.00]Leaving tonight’s warmth for you when morning wakes',
      ].join('\n');

      const toneUriCache = new Map();
      function createSynthesizedWavDataUri(seedText) {
        let h = 2166136261;
        const s = String(seedText || 'wuwa');
        for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
        const notes = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
        const baseFreq = notes[(h >>> 0) % notes.length];
        if (toneUriCache.has(baseFreq)) return toneUriCache.get(baseFreq);
        const sampleRate = 8000, seconds = 28, numSamples = sampleRate * seconds;
        const buffer = new ArrayBuffer(44 + numSamples * 2);
        const view = new DataView(buffer);
        const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };
        writeStr(0, 'RIFF'); view.setUint32(4, 36 + numSamples * 2, true);
        writeStr(8, 'WAVE'); writeStr(12, 'fmt ');
        view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
        view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
        view.setUint16(32, 2, true); view.setUint16(34, 16, true);
        writeStr(36, 'data'); view.setUint32(40, numSamples * 2, true);
        for (let i = 0; i < numSamples; i++) {
          const t = i / sampleRate;
          const env = Math.min(1, t / 0.15) * Math.min(1, (seconds - t) / 0.25);
          const wave = 0.45 * Math.sin(2 * Math.PI * baseFreq * t) + 0.25 * Math.sin(2 * Math.PI * baseFreq * 1.5 * t);
          view.setInt16(44 + i * 2, Math.round(wave * env * 1800), true);
        }
        const bytes = new Uint8Array(buffer);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        const uri = 'data:audio/wav;base64,' + btoa(bin);
        toneUriCache.set(baseFreq, uri);
        return uri;
      }

      const NativeAudio = window.Audio;
      function wrapAudioElement(el) {
        if (!el || el.__pvWrapped) return el;
        el.__pvWrapped = true;
        const desc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
        el.addEventListener('error', (ev) => {
          const curSrc = el.getAttribute('src') || '';
          if (curSrc && !curSrc.startsWith('data:audio/')) {
            ev.stopImmediatePropagation();
            const fallbackUri = createSynthesizedWavDataUri(curSrc);
            if (desc?.set) desc.set.call(el, fallbackUri);
            else el.setAttribute('src', fallbackUri);
            el.load();
          }
        }, true);
        if (desc?.set && desc?.get) {
          Object.defineProperty(el, 'src', {
            configurable: true,
            get() { return desc.get.call(this); },
            set(val) {
              const s = String(val || '');
              const target = (previewSourceMode === 'offline' && s && !s.startsWith('data:'))
                ? createSynthesizedWavDataUri(s)
                : rewriteGithubOrCdnUrl(s);
              desc.set.call(this, target);
            },
          });
        }
        return el;
      }
      window.Audio = function (src) {
        const el = wrapAudioElement(new NativeAudio());
        if (src) el.src = src;
        return el;
      };
      const origCreateElement = document.createElement.bind(document);
      document.createElement = function (tag, opts) {
        const el = origCreateElement(tag, opts);
        if (String(tag || '').toLowerCase() === 'audio') wrapAudioElement(el);
        return el;
      };

      const nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
      const previewForceOffline = new URLSearchParams(window.location.search || '').get('offline') === '1';
      function makeJsonResp(obj) {
        return new Response(JSON.stringify(obj), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      window.fetch = async function (input, init) {
        const rawUrl = typeof input === 'string' ? input : String(input?.url || '');
        const url = rewriteGithubOrCdnUrl(rawUrl);
        if (url.includes('cg_map.json')) {
          return makeJsonResp(mvuData?.stat_data?.插图系统 || MOCK_CG_MAP);
        }
        if (url.includes('emoji_map.json')) {
          return makeJsonResp({ version: 'embedded_v1', baseUrl: '../', groups: [] });
        }
        if (url.includes('r2_manifest.json')) {
          return makeJsonResp({ schemaVersion: 2, version: '2.0-curated', catalogHash: '' });
        }
        if (url.includes('.lrc')) {
          if (window.location.protocol !== 'file:' && nativeFetch && url.startsWith('../')) {
            try { const r = await nativeFetch(url, init); if (r.ok) return r; } catch {}
          }
          return new Response(SAMPLE_SYNCED_LRC, { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } });
        }
        // 仅拦截本地酒馆后端 API 路由；外部 https://（GitHub/jsDelivr/gh-proxy/R2 动态 MP4 与真实立绘）直接透传给原生 fetch
        if (/^\/api\//i.test(url)) {
          return makeJsonResp({ ok: true, mock: true });
        }
        if (!previewForceOffline && nativeFetch) {
          if (/^https?:\/\//i.test(url)) {
            return nativeFetch(url, init);
          }
          if (window.location.protocol !== 'file:') {
            try { const r = await nativeFetch(url, init); if (r.ok) return r; } catch {}
          }
          if (/^https?:\/\//i.test(rawUrl)) {
            return nativeFetch(rawUrl, init);
          }
        }
        return new Response('', { status: 404 });
      };
  `;
}
