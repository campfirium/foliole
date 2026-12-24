import fs from 'node:fs';
import path from 'node:path';

import { DAY_MS, diskUsageBytes } from './scheduled-disk-cleanup-steps.mjs';

const ELECTRON_IDLE_MS = 7 * DAY_MS;
const ELECTRON_ARCHIVE = /^electron-v(.+?)-(?:darwin|linux|mas|win32)-[^/]+\.zip$/u;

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

// Removes re-downloadable Electron archives on the internal disk that no installed version uses.
export function toolDownloadStep({ apply, electronCacheRoot, nowMs, projectRoots }) {
  const versions = installedElectronVersions(projectRoots);
  // Without a known version in use, every archive could still be needed.
  const targets = versions.size > 0 ? staleElectronDownloads(electronCacheRoot, versions, nowMs) : [];
  const sizes = targets.length > 0 ? diskUsageBytes(targets) : new Map();
  if (apply) for (const target of targets) fs.rmSync(target, { force: true, recursive: true });
  return {
    electronVersionsInUse: [...versions].sort(),
    removed: targets.map((target) => ({ bytes: sizes.get(target) ?? 0, path: target })),
    status: 'complete',
    summary: `旧 Electron 安装包 ${targets.length} 组`
  };
}
