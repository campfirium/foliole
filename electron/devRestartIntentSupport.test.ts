// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, expect, it, vi } from 'vitest';

import { createNodeFileSystem } from './devRestartIntentSupport.js';

const roots: string[] = [];
afterEach(() => {
  roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true }));
});

it('creates the intent directory and observes direct and rename-into-place writes', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-intent-watch-'));
  roots.push(root);
  const intentPath = path.join(root, 'runtime', 'intent.json');
  const error = vi.fn();
  const fileSystem = createNodeFileSystem({ error });
  const seen: string[] = [];
  const listener = () => {
    if (fs.existsSync(intentPath)) seen.push(fs.readFileSync(intentPath, 'utf8'));
  };
  fileSystem.watchIntentFile(intentPath, listener);
  try {
    fs.writeFileSync(intentPath, 'direct');
    await vi.waitFor(() => expect(seen).toContain('direct'), { timeout: 3000 });
    fs.writeFileSync(`${intentPath}.next`, 'renamed');
    fs.renameSync(`${intentPath}.next`, intentPath);
    await vi.waitFor(() => expect(seen).toContain('renamed'), { timeout: 3000 });
    expect(error).not.toHaveBeenCalled();
  } finally {
    fileSystem.unwatchIntentFile(intentPath, listener);
  }
});
