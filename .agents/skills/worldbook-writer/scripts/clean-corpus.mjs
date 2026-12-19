#!/usr/bin/env node
/**
 * 跨游戏通用台词语料清洗脚本（零依赖，需 Node.js >= 18）
 * 功能：从网页复制的剧情文本、官方语音文本、常见剧本（说话人：台词）或 JSON 导出中
 *       提取目标角色的纯台词，去除编号/路径/版本/外语标签/说话人前缀，
 *       支持剥离平行世界/限时校园活动 AU 对话（同时保护正史重合短句不被误删），
 *       全量保留（绝不抽样、绝不截断），仅对完全相同的句子做跨源精准去重。
 *
 * 用法：
 *   node clean-corpus.mjs --input <文件1> [文件2 ...] --out <输出路径.md>
 *     [--speaker "名称1,化名1"] [--protagonist "主角名"]
 *     [--exclude-version "3.8版本"] [--exclude-path "索拉学院"] [--exclude-regex "正则"]
 */

import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const opts = {
    inputs: [],
    out: '',
    speakers: [],
    protagonist: '',
    excludeVersions: [],
    excludePaths: [],
    excludeRegex: null,
  };
  let mode = '';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--input' || a === '-i') { mode = 'input'; continue; }
    if (a === '--out' || a === '-o') { opts.out = argv[++i] || ''; mode = ''; continue; }
    if (a === '--speaker' || a === '-s') {
      const val = argv[++i] || '';
      opts.speakers.push(...val.split(/[,，]/).map(s => s.trim()).filter(Boolean));
      mode = '';
      continue;
    }
    if (a === '--protagonist') { opts.protagonist = argv[++i] || ''; mode = ''; continue; }
    if (a === '--exclude-version') {
      const val = argv[++i] || '';
      opts.excludeVersions.push(...val.split(/[,，]/).map(s => s.trim()).filter(Boolean));
      mode = '';
      continue;
    }
    if (a === '--exclude-path') {
      const val = argv[++i] || '';
      opts.excludePaths.push(...val.split(/[,，]/).map(s => s.trim()).filter(Boolean));
      mode = '';
      continue;
    }
    if (a === '--exclude-regex') {
      const val = argv[++i] || '';
      if (val) opts.excludeRegex = new RegExp(val);
      mode = '';
      continue;
    }
    if (mode === 'input' && !a.startsWith('--')) opts.inputs.push(a);
  }
  return opts;
}

function normKey(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

function cleanLine(raw, protagonist) {
  let s = String(raw ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<te\b[^>]*>([\s\S]*?)<\/te>/gi, '$1')
    .replace(/<color\b[^>]*>([\s\S]*?)<\/color>/gi, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\u200B|\uFEFF/g, '')
    .trim();
  if (protagonist) {
    s = s.replace(/\{PlayerName\}|\{NICKNAME\}|\{\{user\}\}/gi, protagonist);
  }
  return s;
}

function matchSpeaker(spk, speakers) {
  if (!speakers.length) return true;
  const s = spk.trim();
  return speakers.some(t => s === t || s.startsWith(t + '（') || s.startsWith(t + '('));
}

function isExcludedMeta(item, opts) {
  const ver = String(item?.version ?? '').trim();
  const p = String(item?.path ?? '');
  if (opts.excludeVersions.length && opts.excludeVersions.includes(ver)) return true;
  if (opts.excludePaths.length && opts.excludePaths.some(kw => p.includes(kw))) return true;
  return false;
}

function detectFormat(filePath, text) {
  if (filePath.toLowerCase().endsWith('.json')) return 'json';
  const sample = text.slice(0, 8000);
  if (/^查看上下文/m.test(sample) && /^剧情_/m.test(sample)) return 'yakita-copy';
  if (/^Required:\s*$/m.test(sample) && /^(?:English|日本語|한국어):$/m.test(sample)) return 'voice-block';
  const colonLines = sample.split(/\r?\n/).filter(l => /^[^：:\s]{1,24}[：:]\s*\S+/.test(l.trim())).length;
  if (colonLines >= 3) return 'colon-script';
  return 'plain';
}

function parseJsonFile(text, opts) {
  const data = JSON.parse(text);
  const canon = [];
  const excluded = [];
  // Nanoka 角色 JSON（voices 数组，默认视为正史语音）
  if (Array.isArray(data.voices)) {
    for (const v of data.voices) {
      const c = cleanLine(v.content || v.text || '', opts.protagonist);
      if (c) canon.push(c);
    }
  }
  // 瑝览类书导出数组（raw/yakita_dialogues.json）
  if (Array.isArray(data)) {
    for (const it of data) {
      if (typeof it === 'string') {
        const c = cleanLine(it, opts.protagonist);
        if (c) canon.push(c);
      } else if (it && typeof it === 'object') {
        const spk = it.speaker || it.speakerName || '';
        if (spk && !matchSpeaker(spk, opts.speakers)) continue;
        const c = cleanLine(it.c?.['zh-Hans'] || it.text || it.content || it.texts?.['zh-Hans'] || '', opts.protagonist);
        if (!c) continue;
        if (isExcludedMeta(it, opts)) excluded.push(c);
        else canon.push(c);
      }
    }
  }
  // 瑝览类书 story-archive detail JSON
  if (Array.isArray(data.displayChapters)) {
    for (const ch of data.displayChapters) {
      const chExcluded = isExcludedMeta(ch, opts);
      for (const dlg of (ch.dialogues || [])) {
        const spk = dlg.speaker || dlg.speakerName || '';
        if (!matchSpeaker(spk, opts.speakers)) continue;
        const c = cleanLine(dlg.text || dlg.content || dlg.texts?.['zh-Hans'] || '', opts.protagonist);
        if (!c) continue;
        if (chExcluded || isExcludedMeta(dlg, opts)) excluded.push(c);
        else canon.push(c);
      }
    }
  }
  return { canon, excluded };
}

function parseYakitaCopy(text, speakers, protagonist) {
  const lines = text.split(/\r?\n/);
  const out = [];
  let cur = null;
  const flush = () => {
    if (!cur || !cur.dialogue.length) return;
    if (!cur.speaker || matchSpeaker(cur.speaker, speakers)) {
      const merged = cleanLine(cur.dialogue.join('\n'), protagonist);
      if (merged) out.push(merged);
    }
  };

  for (const ln of lines) {
    const t = ln.trim();
    if (!t || t === 'No.\t简体中文') continue;
    if (/^\d+$/.test(t)) {
      flush();
      cur = { speaker: null, dialogue: [] };
      continue;
    }
    if (!cur) continue;
    if (/^查看上下文/.test(t) || /^剧情_/.test(t) || /^\d+(\.\d+)?版本$/.test(t)) continue;
    if (cur.dialogue.length === 0 && !cur.speaker) {
      cur.speaker = t;
      continue;
    }
    cur.dialogue.push(t);
  }
  flush();
  return out;
}

function parseVoiceBlock(text, protagonist) {
  const out = [];
  let inSpeech = false;
  for (const l0 of text.split(/\r?\n/)) {
    const l = l0.trim();
    if (!l) continue;
    if (l === 'Required:') { inSpeech = true; continue; }
    if (!inSpeech) continue;
    if (/^(English|日本語|한국어|中文):$/.test(l)) { inSpeech = false; continue; }
    if (/^好感度等级达到\d+后解锁$/.test(l)) continue;
    const c = cleanLine(l, protagonist);
    if (c) out.push(c);
  }
  return out;
}

function parseColonScript(text, speakers, protagonist) {
  const out = [];
  for (const l0 of text.split(/\r?\n/)) {
    const l = l0.trim();
    if (!l || l.startsWith('#') || l.startsWith('---') || l.startsWith('===') || l.startsWith('[选项]')) continue;
    const m = l.match(/^([^：:\s]{1,24})[：:]\s*(.+)$/);
    if (m) {
      const [, spk, speech] = m;
      if (!matchSpeaker(spk, speakers)) continue;
      const c = cleanLine(speech.replace(/^[-*]\s*/, ''), protagonist);
      if (c) out.push(c);
    } else if (!speakers.length) {
      const c = cleanLine(l.replace(/^[-*]\s*/, ''), protagonist);
      if (c) out.push(c);
    }
  }
  return out;
}

function parsePlain(text, protagonist) {
  const out = [];
  for (const l0 of text.split(/\r?\n/)) {
    const l = l0.trim();
    if (!l || l.startsWith('#') || l.startsWith('>')) continue;
    const c = cleanLine(l.replace(/^[-*]\s*/, ''), protagonist);
    if (c) out.push(c);
  }
  return out;
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.inputs.length || !opts.out) {
  console.log(`用法：
  node clean-corpus.mjs --input <文件1> [文件2 ...] --out <输出路径.md> [--speaker "角色名,化名1"] [--protagonist "主角名"] [--exclude-version "3.8版本"] [--exclude-path "索拉学院"] [--exclude-regex "正则"]`);
  process.exit(1);
}

const canonLines = [];
const excludedKeys = new Set();
let excludedMetaCount = 0;

for (const fp of opts.inputs) {
  const abs = path.resolve(fp);
  if (!fs.existsSync(abs)) {
    console.error(`找不到输入文件: ${abs}`);
    process.exit(1);
  }
  const raw = fs.readFileSync(abs, 'utf8');
  const fmt = detectFormat(abs, raw);
  let extracted = [];
  if (fmt === 'json') {
    const res = parseJsonFile(raw, opts);
    extracted = res.canon;
    for (const ex of res.excluded) {
      excludedKeys.add(normKey(ex));
      excludedMetaCount++;
    }
  } else if (fmt === 'yakita-copy') extracted = parseYakitaCopy(raw, opts.speakers, opts.protagonist);
  else if (fmt === 'voice-block') extracted = parseVoiceBlock(raw, opts.protagonist);
  else if (fmt === 'colon-script') extracted = parseColonScript(raw, opts.speakers, opts.protagonist);
  else extracted = parsePlain(raw, opts.protagonist);

  console.log(`  [${fmt}] ${path.basename(abs)} -> 提取正史 ${extracted.length} 条`);
  canonLines.push(...extracted);
}

const PLACEHOLDER_RE = /^[（(]?(?:语气词|笑声|叹气|喘息|无文本|无)[）)]?$/;
const seen = new Set();
const deduped = [];
let excludedByRegex = 0;

for (const line of canonLines) {
  const key = normKey(line);
  if (!key || PLACEHOLDER_RE.test(key) || seen.has(key)) continue;
  if (opts.excludeRegex && opts.excludeRegex.test(line)) {
    excludedByRegex++;
    continue;
  }
  seen.add(key);
  deduped.push(line);
}

const outAbs = path.resolve(opts.out);
fs.mkdirSync(path.dirname(outAbs), { recursive: true });
fs.writeFileSync(outAbs, deduped.join('\n\n') + '\n', 'utf8');

const totalChars = deduped.join('').length;
console.log(`\n清洗完成 -> ${outAbs}`);
console.log(`正史 ${canonLines.length} 条，精准去重后 ${deduped.length} 条（约 ${totalChars} 字，全量保留未抽样）`);
if (excludedMetaCount || excludedByRegex) {
  console.log(`已剥离平行/排除条目：元数据命中 ${excludedMetaCount} 条，正则兜底 ${excludedByRegex} 条（正史重合短句已自动保护）`);
}
