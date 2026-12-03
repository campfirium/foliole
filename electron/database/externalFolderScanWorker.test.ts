// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import type { ExternalFolderScanRequest, ScannedDocument } from './externalFolderScan.js';
import { runExternalFolderScanInWorker } from './externalFolderScanWorkerClient.js';

const launch = {
  options: { execArgv: ['--experimental-loader', './scripts/android/ts-js-extension-loader.mjs', '--experimental-strip-types'] },
  url: new URL('./externalFolderScanWorker.ts', import.meta.url)
};

let root = '';

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-external-scan-worker-'));
  for (const name of ['alpha', 'beta', 'gamma']) await fs.writeFile(path.join(root, `${name}.md`), `# ${name}\n\nbody`);
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

function request(folderPath: string): ExternalFolderScanRequest {
  return {
    autoExcludedPaths: [],
    batchDocumentLimit: 1,
    folder: {
      attachment_mode: 'document_relative_first_then_fixed_root', attachment_root_path: null, created_at: '',
      document_count: 0, excluded_dirs: [], folder_path: folderPath, id: 'worker', indexed_at: null, last_error: null,
      status: 'idle', updated_at: ''
    },
    forceRead: false,
    known: []
  };
}

it('hands over one batch at a time from the scan thread', async () => {
  const received: ScannedDocument[] = [];
  let committing = 0;

  const result = await runExternalFolderScanInWorker(request(root), {
    batch: async (documents) => {
      expect(++committing).toBe(1);
      await new Promise((resolve) => setTimeout(resolve, 20));
      received.push(...documents);
      committing -= 1;
    },
    progress: () => undefined
  }, undefined, launch);

  expect(received.map((document) => document.derived?.title).sort()).toEqual(['alpha', 'beta', 'gamma']);
  expect(result.entries).toHaveLength(3);
  expect(result.failures).toEqual([]);
});

it('stops the scan thread when cancelled, after the batch in hand is committed', async () => {
  const controller = new AbortController();
  let committed = 0;

  await expect(runExternalFolderScanInWorker(request(root), {
    batch: async () => {
      controller.abort();
      await new Promise((resolve) => setTimeout(resolve, 20));
      committed += 1;
    },
    progress: () => undefined
  }, controller.signal, launch)).rejects.toThrow('AbortError');

  expect(committed).toBe(1);
});

it('reports a folder that cannot be listed', async () => {
  await expect(runExternalFolderScanInWorker(request(path.join(root, 'gone')), {
    batch: async () => undefined,
    progress: () => undefined
  }, undefined, launch)).rejects.toThrow('ENOENT');
});
