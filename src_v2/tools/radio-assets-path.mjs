/**
 * @file src_v2/tools/radio-assets-path.mjs
 * @description 先约电台本地媒体资产目录单一真源解析与跨盘预览 URL 辅助模块
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEFAULT_WIN_RADIO_DIR = 'D:\\WuwaWorks_Radio';
export const REMOTE_RADIO_BASE = 'https://wuwaimages.dpdns.org/radio/';

/**
 * 解析先约电台本地原档目录（可移植 + 环境变量优先）
 * 优先级：
 *   1. process.env.WUWA_RADIO_DIR（非空时直接 path.resolve）
 *   2. Windows 下默认 D:\WuwaWorks_Radio（存在时优先命中）
 *   3. 兼容回退 <repoRoot>/dist_r2/radio（旧目录存在时命中）
 *   4. Windows 仍返回 D:\WuwaWorks_Radio（便于清晰报错提示目录位置）
 *
 * @param {string} repoRoot
 * @returns {string}
 */
export function resolveRadioAssetsDir(repoRoot) {
  const envDir = String(process.env.WUWA_RADIO_DIR || '').trim();
  if (envDir) return path.resolve(envDir);

  const isWin = process.platform === 'win32';
  if (isWin && fs.existsSync(DEFAULT_WIN_RADIO_DIR)) {
    return DEFAULT_WIN_RADIO_DIR;
  }

  const legacyDir = path.join(path.resolve(repoRoot), 'dist_r2', 'radio');
  if (fs.existsSync(legacyDir)) {
    return legacyDir;
  }

  return isWin ? DEFAULT_WIN_RADIO_DIR : legacyDir;
}

/**
 * 将本地电台目录转换为 file:// 预览基础 URL（始终带尾部斜杠）
 * 形如：file:///D:/WuwaWorks_Radio/
 *
 * @param {string} radioDir
 * @returns {string}
 */
export function toLocalRadioPreviewUrl(radioDir) {
  if (!radioDir) return '';
  const href = pathToFileURL(path.resolve(radioDir)).href;
  return href.endsWith('/') ? href : `${href}/`;
}

/**
 * 若 radioDir 恰好位于 repoRoot 内，返回相对 dist_card/ 的 HTTP 相对路径（带尾部斜杠）；
 * 若跨盘或位于仓库外，返回空字符串（预览页在 http:// 下自动回退至线上 R2）。
 *
 * @param {string} radioDir
 * @param {string} repoRoot
 * @returns {string}
 */
export function toHttpRadioPreviewRelPath(radioDir, repoRoot) {
  if (!radioDir || !repoRoot) return '';
  const absRadio = path.resolve(radioDir);
  const absRoot = path.resolve(repoRoot);
  const relFromRoot = path.relative(absRoot, absRadio);
  if (!relFromRoot || relFromRoot.startsWith('..') || path.isAbsolute(relFromRoot)) {
    return '';
  }
  const relFromDistCard = path.relative(path.join(absRoot, 'dist_card'), absRadio);
  return `${relFromDistCard.replace(/\\/g, '/').replace(/\/+$/, '')}/`;
}

/**
 * 剥离路径中可能混入的本地电台根目录、dist_r2/radio/ 或 radio_assets/ 前缀，
 * 确保输出至 catalog_curated.json 与前端内置曲库的均为纯相对键（绝不泄漏盘符绝对路径）。
 *
 * @param {string} rawPath
 * @param {string} [radioDir]
 * @returns {string}
 */
export function stripRadioDirPrefix(rawPath, radioDir = '') {
  let s = String(rawPath || '').replace(/\\/g, '/').trim();
  if (!s) return '';

  if (s.toLowerCase().startsWith('file:///')) {
    s = s.slice('file:///'.length);
  }
  s = s.replace(/\/+/g, '/');

  if (radioDir) {
    const normDir = path.resolve(radioDir).replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/+$/, '') + '/';
    if (s.toLowerCase().startsWith(normDir.toLowerCase())) {
      s = s.slice(normDir.length);
    }
  }

  s = s.replace(/^\/+/, '');
  s = s.replace(/^(?:dist_r2\/radio|radio_assets)\//i, '');
  return s.replace(/^\/+/, '');
}
