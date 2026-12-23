import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SHELL_CREDITS, OPENING_CREDITS_PRESETS } from '../shared/contracts/economy-constants.js';
import { BUILTIN_OPENING_PRESETS } from '../packages/regex-opening/data/presets-catalog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const template = fs.readFileSync(path.resolve(__dirname, '../packages/regex-opening/ui/template.html'), 'utf8');

test('opening default shell credits use 50,000 in shared config and active chip', () => {
  assert.equal(DEFAULT_SHELL_CREDITS, 50000);
  assert.equal(OPENING_CREDITS_PRESETS[0], 50000);
  assert.match(template, /默认 50,000/);
  assert.match(template, /class="credits-chip active"[^>]*data-amount="50000"/);
  assert.doesNotMatch(template, /class="credits-chip active"[^>]*data-amount="200000"/);
});

test('每篇预设开场白的玩家初始贝币与自定义开局一致', () => {
  const dir = path.resolve(__dirname, '../packages/regex-opening/presets');
  const files = BUILTIN_OPENING_PRESETS.map(({ file }) => file);
  assert.deepEqual(files.sort(), fs.readdirSync(dir).filter(file => file.endsWith('.txt')).sort());
  for (const file of files) {
    const body = fs.readFileSync(path.join(dir, file), 'utf8');
    assert.deepEqual(body.match(/^  贝币: .*$/gm), [`  贝币: ${DEFAULT_SHELL_CREDITS}`], file);
  }
});
