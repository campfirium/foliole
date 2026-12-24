import fs from 'node:fs';
import path from 'node:path';

import { DAY_MS, diskUsageBytes } from './scheduled-disk-cleanup-steps.mjs';

const ELECTRON_IDLE_MS = 7 * DAY_MS;
const RUN_LOG_IDLE_MS = 30 * DAY_MS;
const ELECTRON_ARCHIVE = /^electron-v(.+?)-(?:darwin|linux|mas|win32)-[^/]+\.zip$/u;
const RUN_LOG = /^run-log-\d+-\d+\.zip$/u;

function directoryEntries(directory) {
  try { return fs.readdirSync(directory, { withFileTypes: true }); } catch { return []; }
}

// Projects sit directly under a root or one folder deeper.
export function installedElectronVersions(projectRoots) {
  const versions = new Set();
  const children = (directory) => directoryEntries(directory)
    .filter((entry) => entry.isDirectory() && entry.name !== 'node_modules' && !entry.name.startsWith('.'))
    .map((entry) => path.join(directory, entry.name));
  for (const root of projectRoots) {
    const projects = children(root);
    for (const project of [root, ...projects, ...projects.flatMap(children)]) {
      try {
        versions.add(JSON.parse(fs.readFileSync(path.join(project, 'node_modules/electron/package.json'), 'utf8')).version);
      } catch { /* Electron is not installed here */ }
    }
  }
  return versions;
}

function staleElectronDownloads(cacheRoot, versions, nowMs) {
  return directoryEntries(cacheRoot).filter((entry) => entry.isDirectory()).flatMap((entry) => {
    const directory = path.join(cacheRoot, entry.name);
    const names = fs.readdirSync(directory);
    const archives = names.map((name) => ELECTRON_ARCHIVE.exec(name)?.[1]);
    if (names.length === 0 || archives.some((version) => !version || versions.has(version))) return [];
    const newest = Math.max(...names.map((name) => fs.statSync(path.join(directory, name)).mtimeMs));
    return nowMs - newest > ELECTRON_IDLE_MS ? [directory] : [];
  });
}

function staleRunLogs(cacheRoot, nowMs) {
  return directoryEntries(cacheRoot).filter((entry) => entry.isFile() && RUN_LOG.test(entry.name))
    .map((entry) => path.join(cacheRoot, entry.name))
    .filter((filePath) => nowMs - fs.statSync(filePath).mtimeMs > RUN_LOG_IDLE_MS);
}

// Removes unused Electron archives and old GitHub run logs, which their own tools never expire.
export function toolDownloadStep({ apply, electronCacheRoot, githubCacheRoot, nowMs, projectRoots }) {
  const versions = installedElectronVersions(projectRoots);
  // Without a known version in use, every archive could still be needed.
  const electron = versions.size > 0 ? staleElectronDownloads(electronCacheRoot, versions, nowMs) : [];
  const runLogs = staleRunLogs(githubCacheRoot, nowMs);
  const targets = [...electron, ...runLogs];
  const sizes = targets.length > 0 ? diskUsageBytes(targets) : new Map();
  if (apply) for (const target of targets) fs.rmSync(target, { force: true, recursive: true });
  return {
    electronVersionsInUse: [...versions].sort(),
    removed: targets.map((target) => ({ bytes: sizes.get(target) ?? 0, path: target })),
    status: 'complete',
    summary: `旧 Electron 安装包 ${electron.length} 组，30 天前的 GitHub 运行日志 ${runLogs.length} 个`
  };
}
