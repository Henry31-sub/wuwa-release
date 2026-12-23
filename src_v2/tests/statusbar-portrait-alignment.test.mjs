import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../packages/status-bar/ui/styles/03-portrait-stage.css', import.meta.url), 'utf8');

test('手机普通与专注模式共用立绘顶部锚点，切图层也无需再给常驻页签让位', () => {
  const layers = css.match(/\.char-portrait-layer,\s*\.char-portrait-layer-prev,\s*\.char-portrait-slot\s*\{([^}]+)\}/)?.[1];
  assert.match(layers, /top:\s*0;/);
  assert.match(layers, /background-position:\s*center top;/);
  assert.match(layers, /pointer-events:\s*none;/);

  const mobile = css.match(/@container sb \(max-width: 719px\)\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.ok(mobile);
  for (const [, declarations] of mobile.matchAll(/\.char-portrait-(?:layer|slot)[^{}]*\{([^}]+)\}/g)) {
    assert.doesNotMatch(declarations, /background-position(?:-y)?:\s*(?!\s*center top;)\S/);
    assert.doesNotMatch(declarations, /mask-image:[^;]*linear-gradient\(to bottom/);
  }
});
