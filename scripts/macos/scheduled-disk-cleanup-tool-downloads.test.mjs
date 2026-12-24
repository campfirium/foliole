// @vitest-environment node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DAY_MS } from './scheduled-disk-cleanup-steps.mjs';
import { toolDownloadStep } from './scheduled-disk-cleanup-tool-downloads.mjs';

const nowMs = Date.now();
let root;

function write(relativePath, ageDays, content = 'x') {
  const filePath = path.join(root, relativePath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
  const time = new Date(nowMs - ageDays * DAY_MS);
  fs.utimesSync(filePath, time, time);
}

const run = (apply) => toolDownloadStep({
  apply, electronCacheRoot: path.join(root, 'electron'), githubCacheRoot: path.join(root, 'gh'), nowMs,
  projectRoots: [path.join(root, 'projects'), path.join(root, 'missing')]
});
const removedNames = (step) => step.removed.map((item) => path.basename(item.path)).sort();

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'foliole-tool-downloads-'));
  write('electron/old/electron-v45.3.3-darwin-arm64.zip', 40);
  write('electron/old/electron-v45.3.3-mas-arm64.zip', 40);
  write('electron/current/electron-v45.8.2-darwin-arm64.zip', 40);
  write('electron/nested/electron-v44.0.0-win32-x64.zip', 40);
  write('electron/recent/electron-v45.7.0-darwin-arm64.zip', 3);
  write('electron/unknown/notes.txt', 40);
  write('gh/run-log-1-2.zip', 31);
  write('gh/run-log-3-4.zip', 29);
  write('gh/tuf-repo.github.com.json', 90);
});

afterEach(() => fs.rmSync(root, { force: true, recursive: true }));

describe('tool download cleanup', () => {
  it('removes only unused Electron archives and expired run logs', () => {
    write('projects/app/node_modules/electron/package.json', 1, '{"version":"45.8.2"}');
    write('projects/group/app/node_modules/electron/package.json', 1, '{"version":"44.0.0"}');

    expect(removedNames(run(false))).toEqual(['old', 'run-log-1-2.zip']);
    expect(fs.existsSync(path.join(root, 'electron/old'))).toBe(true);

    expect(removedNames(run(true))).toEqual(['old', 'run-log-1-2.zip']);
    expect(fs.readdirSync(path.join(root, 'electron')).sort()).toEqual(['current', 'nested', 'recent', 'unknown']);
    expect(fs.readdirSync(path.join(root, 'gh')).sort()).toEqual(['run-log-3-4.zip', 'tuf-repo.github.com.json']);
  });

  it('keeps every Electron archive when no installed version is found', () => {
    expect(removedNames(run(true))).toEqual(['run-log-1-2.zip']);
    expect(fs.existsSync(path.join(root, 'electron/old'))).toBe(true);
  });
});
