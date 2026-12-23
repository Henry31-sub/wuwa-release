/**
 * @file prod-stage-builder.mjs
 * @description 基于 `dev_card/card/` 单源派生正式版组装区 `dist_card/prod_stage/` 并打包正式卡 PNG 至 `dist_card/prod_card/`
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const LOADER_MAX_BYTES = 20 * 1024;
const PROD_CONFIG_KEY = 'WuWa_MVU_Prod';

export function extractCharaJsonFromPng(pngPath) {
  const buf = fs.readFileSync(pngPath);
  let off = 8;
  let ccv3Raw = null;
  let charaRaw = null;
  while (off + 12 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    if (type === 'tEXt') {
      const data = buf.subarray(off + 8, off + 8 + len);
      const nul = data.indexOf(0);
      if (nul !== -1) {
        const kw = data.toString('latin1', 0, nul);
        if (kw === 'ccv3') {
          ccv3Raw = data.subarray(nul + 1).toString('latin1');
        } else if (kw === 'chara' && charaRaw === null) {
          charaRaw = data.subarray(nul + 1).toString('latin1');
        }
      }
    }
    off += 12 + len;
    if (type === 'IEND') break;
  }
  const targetB64 = ccv3Raw ?? charaRaw;
  if (targetB64) {
    const rawJson = Buffer.from(targetB64, 'base64').toString('utf8');
    const parsed = JSON.parse(rawJson);
    return parsed.data || parsed;
  }
  throw new Error(`未能从 ${pngPath} 提取 chara/ccv3 元数据`);
}

function discoverManagedScriptTargets(workspaceRoot) {
  const packagesDir = path.join(workspaceRoot, 'src_v2', 'packages');
  const targets = [];
  for (const dirent of fs.readdirSync(packagesDir, { withFileTypes: true })) {
    if (!dirent.isDirectory()) continue;
    const metaPath = path.join(packagesDir, dirent.name, 'package.meta.json');
    if (!fs.existsSync(metaPath)) continue;
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (meta.enabled === false || meta.kind !== 'script') continue;
    if (meta.localCardScriptFile) {
      targets.push({ name: meta.name, localCardScriptFile: meta.localCardScriptFile, managedScriptId: meta.managedScriptId });
    }
    for (const sub of meta.extraEntries || []) {
      if (sub.localCardScriptFile) {
        targets.push({ name: sub.name, localCardScriptFile: sub.localCardScriptFile, managedScriptId: sub.managedScriptId });
      }
    }
  }
  return targets;
}

function discoverV2RegexBasenames(workspaceRoot) {
  const packagesDir = path.join(workspaceRoot, 'src_v2', 'packages');
  const basenames = new Set();
  for (const dirent of fs.readdirSync(packagesDir, { withFileTypes: true })) {
    if (!dirent.isDirectory()) continue;
    const metaPath = path.join(packagesDir, dirent.name, 'package.meta.json');
    if (!fs.existsSync(metaPath)) continue;
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (meta.enabled === false || meta.kind !== 'regex') continue;
    const base = meta.outputFileName ? meta.outputFileName.replace(/\.txt$/i, '') : meta.scriptName;
    if (base) basenames.add(base);
  }
  return basenames;
}

function findTopLevelSection(lines, keyName) {
  const start = lines.findIndex((l) => l.startsWith(`${keyName}:`));
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^[^\s#][^:\r\n]*:/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return { start, end };
}

function rewriteFilePathLine(line, v2RegexBasenames) {
  const m = line.match(/^(\s*(?:-\s+)?文件:\s*)(['"]?)(.+?)\2(\s*)$/);
  if (!m) return line;
  const [, prefix, quote, rawVal, suffix] = m;
  const normalized = rawVal.replace(/[\\/]+/g, '/');

  if (normalized.startsWith('世界书/')) {
    return `${prefix}${quote}../../dev_card/card/${normalized}${quote}${suffix}`;
  }
  if (normalized.startsWith('正则/')) {
    const base = normalized.slice('正则/'.length);
    const nextVal = v2RegexBasenames.has(base) ? `../regex/${base}` : `../../dev_card/card/${normalized}`;
    return `${prefix}${quote}${nextVal}${quote}${suffix}`;
  }
  if (normalized.startsWith('脚本/')) {
    return `${prefix}${quote}${normalized}${quote}${suffix}`;
  }
  return line;
}

function deriveProdIndexYaml(devYamlText, prodMeta, v2RegexBasenames) {
  const eol = devYamlText.includes('\r\n') ? '\r\n' : '\n';
  const lines = devYamlText.replace(/\r\n/g, '\n').split('\n');

  const avatarIdx = lines.findIndex((l) => l.startsWith('头像:'));
  if (avatarIdx === -1) throw new Error('dev_card/card/index.yaml 缺少顶层字段 "头像:"');
  lines[avatarIdx] = '头像: ../../dev_card/card/头像';

  const wbIdx = lines.findIndex((l) => l.startsWith('世界书名称:'));
  if (wbIdx === -1) throw new Error('dev_card/card/index.yaml 缺少顶层字段 "世界书名称:"');
  lines[wbIdx] = `世界书名称: ${prodMeta.worldbookName}`;

  const remarkSec = findTopLevelSection(lines, '备注');
  const remarkLine = `备注: ${JSON.stringify(prodMeta.creatorNotes)}`;
  if (remarkSec) {
    const hadTrailingBlank = remarkSec.end > remarkSec.start + 1 && lines[remarkSec.end - 1].trim() === '';
    const replacement = hadTrailingBlank ? [remarkLine, ''] : [remarkLine];
    lines.splice(remarkSec.start, remarkSec.end - remarkSec.start, ...replacement);
  } else {
    const authorIdx = lines.findIndex((l) => l.startsWith('作者:'));
    const insertAt = authorIdx !== -1 ? authorIdx + 1 : avatarIdx + 1;
    lines.splice(insertAt, 0, remarkLine);
  }

  return lines.map((line) => rewriteFilePathLine(line, v2RegexBasenames)).join(eol);
}

function validateProdRegexHtml(workspaceRoot, distRegexDir, devRegexDir, v2RegexBasenames) {
  const checkHtmlScript = path.join(workspaceRoot, '.zcode', 'check-html.mjs');
  if (!fs.existsSync(checkHtmlScript)) return;

  const staticRegexFiles = fs
    .readdirSync(devRegexDir, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.endsWith('.txt') && !v2RegexBasenames.has(d.name.slice(0, -4)))
    .map((d) => path.join(devRegexDir, d.name))
    .sort();

  const targets = [distRegexDir, ...staticRegexFiles];
  const res = spawnSync(process.execPath, [checkHtmlScript, ...targets], { encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`正式卡正则 HTML 校验失败:\n${res.stdout}\n${res.stderr}`);
  }
}

function collectRawThScripts(cardData) {
  const rawTh = cardData.extensions?.tavern_helper;
  const rawNodes = Array.isArray(rawTh)
    ? rawTh.find((entry) => Array.isArray(entry) && entry[0] === 'scripts')?.[1] || []
    : rawTh?.scripts || [];
  const out = [];
  const walk = (nodes) => {
    if (!Array.isArray(nodes)) return;
    for (const n of nodes) {
      if (!n || typeof n !== 'object') continue;
      if (n.type === 'folder' && Array.isArray(n.scripts)) walk(n.scripts);
      else if (n.type === 'script') out.push(n);
    }
  };
  walk(rawNodes);
  return out;
}

export function buildProdCardStage({ workspaceRoot, distCardDir }) {
  const prodMetaPath = path.join(workspaceRoot, 'src_v2', 'tools', 'prod-card-meta.json');
  const prodMeta = JSON.parse(fs.readFileSync(prodMetaPath, 'utf8'));

  const devCardDir = path.join(workspaceRoot, 'dev_card', 'card');
  const devIndexPath = path.join(devCardDir, 'index.yaml');
  const devRegexDir = path.join(devCardDir, '正则');
  const devSyncScript = path.join(workspaceRoot, 'dev_card', 'sync', 'tavern_sync.mjs');
  const loadersDir = path.join(distCardDir, 'loaders');
  const distRegexDir = path.join(distCardDir, 'regex');
  const prodStageDir = path.join(distCardDir, 'prod_stage');
  const prodCardDir = path.join(distCardDir, 'prod_card');
  const stageScriptsDir = path.join(prodStageDir, '脚本');

  fs.rmSync(prodStageDir, { recursive: true, force: true });
  fs.mkdirSync(stageScriptsDir, { recursive: true });
  fs.mkdirSync(prodCardDir, { recursive: true });

  // 1. 中文脚本名精确映射 + < 20 KB 防呆
  const scriptTargets = discoverManagedScriptTargets(workspaceRoot);
  if (scriptTargets.length !== 6) {
    throw new Error(`预期 6 个受管 R2 Loader 脚本，实际发现 ${scriptTargets.length} 个`);
  }
  for (const target of scriptTargets) {
    const loaderPath = path.join(loadersDir, `${target.name}.loader.js`);
    if (!fs.existsSync(loaderPath)) {
      throw new Error(`缺少编译后的 R2 Loader: ${loaderPath}`);
    }
    const loaderRaw = fs.readFileSync(loaderPath, 'utf8');
    const loaderSize = Buffer.byteLength(loaderRaw, 'utf8');
    if (loaderSize >= LOADER_MAX_BYTES) {
      throw new Error(`防呆拦截: Loader ${target.name}.loader.js 体积 ${(loaderSize / 1024).toFixed(1)} KB >= 20 KB`);
    }
    fs.writeFileSync(path.join(stageScriptsDir, target.localCardScriptFile), loaderRaw.replace(/\r?\n/g, '\r\n'), 'utf8');
  }

  // 2. 零拷贝跨目录派生 dist_card/prod_stage/index.yaml
  const v2RegexBasenames = discoverV2RegexBasenames(workspaceRoot);
  const devYamlText = fs.readFileSync(devIndexPath, 'utf8');
  const prodYamlText = deriveProdIndexYaml(devYamlText, prodMeta, v2RegexBasenames);
  fs.writeFileSync(path.join(prodStageDir, 'index.yaml'), prodYamlText, 'utf8');

  // 3. 正式云端壳 + 5 条静态正则 HTML 校验
  validateProdRegexHtml(workspaceRoot, distRegexDir, devRegexDir, v2RegexBasenames);

  // 4. 自包含临时打包配置与 tavern_sync.mjs 硬链接
  const stageSyncYaml = [
    '配置:',
    `  ${PROD_CONFIG_KEY}:`,
    '    类型: 角色卡',
    `    酒馆中的名称: ${prodMeta.cardName}`,
    '    本地文件路径: index',
    `    导出文件路径: ../prod_card/${prodMeta.cardName}`,
    '',
  ].join('\n');
  fs.writeFileSync(path.join(prodStageDir, 'tavern_sync.yaml'), stageSyncYaml, 'utf8');

  const stageSyncScript = path.join(prodStageDir, 'tavern_sync.mjs');
  try {
    fs.linkSync(devSyncScript, stageSyncScript);
  } catch {
    fs.copyFileSync(devSyncScript, stageSyncScript);
  }

  const bundleRes = spawnSync(process.execPath, [stageSyncScript, 'bundle', PROD_CONFIG_KEY], {
    cwd: prodStageDir,
    encoding: 'utf8',
  });
  if (bundleRes.status !== 0) {
    throw new Error(`正式卡 prod_stage bundle 失败:\n${bundleRes.stdout}\n${bundleRes.stderr}`);
  }

  // 5. 产物强断言
  const cardPngPath = path.join(prodCardDir, `${prodMeta.cardName}.png`);
  if (!fs.existsSync(cardPngPath)) {
    throw new Error(`未生成正式卡 PNG: ${cardPngPath}`);
  }
  const cardData = extractCharaJsonFromPng(cardPngPath);
  if (cardData.name !== prodMeta.cardName) {
    throw new Error(`正式卡 name 断言失败: 预期 "${prodMeta.cardName}"，实际 "${cardData.name}"`);
  }
  if (cardData.character_book?.name !== prodMeta.worldbookName) {
    throw new Error(`正式卡 worldbookName 断言失败: 预期 "${prodMeta.worldbookName}"，实际 "${cardData.character_book?.name}"`);
  }
  if (cardData.creator_notes !== prodMeta.creatorNotes) {
    throw new Error('正式卡 creator_notes 断言失败：与 prod-card-meta.json 不一致');
  }

  const allScripts = collectRawThScripts(cardData);
  const managedIds = new Set(scriptTargets.map((t) => t.managedScriptId).filter(Boolean));
  const externalScripts = allScripts.filter((s) => managedIds.has(s.id));
  if (externalScripts.length !== 6) {
    throw new Error(`正式卡外部 Loader 脚本数断言失败: 预期 6 个，实际匹配 ${externalScripts.length} 个`);
  }
  for (const s of externalScripts) {
    const bytes = Buffer.byteLength(String(s.content || ''), 'utf8');
    if (bytes >= LOADER_MAX_BYTES) {
      throw new Error(`正式卡脚本 "${s.name}" 正文体积 ${(bytes / 1024).toFixed(1)} KB >= 20 KB（疑似误打入完整脚本）`);
    }
  }

  const regexScripts = Array.isArray(cardData.extensions?.regex_scripts) ? cardData.extensions.regex_scripts : [];
  const openingRegex = regexScripts.find((r) => r && r.scriptName === '[开场白]鸣潮开场');
  if (!openingRegex) {
    throw new Error('正式卡正则断言失败：缺少 "[开场白]鸣潮开场" 正则条目');
  }
  const openingBody = String(openingRegex.replaceString || '');
  if (!openingBody.includes('wuwaimages.dpdns.org') || openingBody.includes('__WUWA_LOCAL_OPENING')) {
    throw new Error(
      '正式卡正则断言失败："[开场白]鸣潮开场" 正文必须包含 "wuwaimages.dpdns.org" 且不得包含 "__WUWA_LOCAL_OPENING"（疑似误打入本地开场桥接壳）'
    );
  }

  return { cardPngPath, cardData, prodMeta };
}
