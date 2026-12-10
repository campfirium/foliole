// @vitest-environment node
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { expect, it } from 'vitest';

import { CLOUD_FETCHING_PROTOCOL } from '../../lib/core/feed/cloudFetchingRules.js';

import { compatibilityDate, crons, readCloudFetchingWorker, workerDatabaseBinding, workerFile, workerName } from './cloudFetchingAsset.js';

const root = path.resolve(import.meta.dirname, '../..');

it('uploads the same Worker, database binding, protocol and schedules as the Wrangler deployment', async () => {
  const config = await readFile(path.join(root, 'docs/cloud-fetching/wrangler.toml'), 'utf8');
  const worker = await readCloudFetchingWorker({ isPackaged: false, getAppPath: () => path.join(root, 'dist', 'electron') });
  expect(config).toContain(`name = "${workerName}"`);
  expect(config).toContain(`main = "${workerFile}"`);
  expect(config).toContain(`database_name = "${workerName}"`);
  expect(config).toContain(`binding = "${workerDatabaseBinding}"`);
  expect(config).toContain(`compatibility_date = "${compatibilityDate}"`);
  expect(config).toContain(`crons = [${crons.map((cron) => JSON.stringify(cron)).join(', ')}]`);
  expect(worker).toMatch(new RegExp(`const PROTOCOL_VERSION = ${CLOUD_FETCHING_PROTOCOL}\\b`));
});

it('reads the single Worker source from the shared Mac and Windows installer resource mapping', async () => {
  const resources = await mkdtemp(path.join(os.tmpdir(), 'foliole-worker-asset-'));
  try {
    const builder = JSON.parse(await readFile(path.join(root, 'electron/builder.json'), 'utf8'));
    const asset = builder.extraResources.find(({ from }: { from: string }) => from === 'docs/cloud-fetching/worker.js');
    expect(asset?.to).toBe('cloud-fetching/worker.js');
    const destination = path.join(resources, asset.to);
    await mkdir(path.dirname(destination), { recursive: true });
    await copyFile(path.join(root, asset.from), destination);
    const installed = await readCloudFetchingWorker({ isPackaged: true, getAppPath: () => 'app.asar' }, resources);
    expect(installed).toBe(await readFile(path.join(root, 'docs/cloud-fetching/worker.js'), 'utf8'));
  } finally {
    await rm(resources, { recursive: true, force: true });
  }
});
