// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';

import { expect, it } from 'vitest';

import { CLOUD_FETCHING_PROTOCOL, isCloudFetchingStalled, parseCloudFetchingStatus } from '../../lib/core/feed/cloudFetchingRules.js';

import { readCloudFetchingStatus, refreshFeedsAfterCloudFetching, syncCloudFetching } from './cloudFetchingSync.js';
import { buffer, WORKER_TOKEN, bufferPost, deps, fetcherDeps, subscribe, subscribeOrigin, useCloudFetchingHarness } from './cloudFetchingSync.testSupport.js';

/** What the computer learns about the buffer's health: Cloudflare edge errors, stopped runs, a full buffer and feeds it cannot fetch. */
useCloudFetchingHarness();

it('records the buffer’s last run, a full database and feeds failing three times in a row', async () => {
  const busy = subscribe('https://busy.example/feed', 'Busy');
  bufferPost(busy.id, 1);
  buffer.status = {
    lastRunAt: '2026-12-07T22:00:00.000Z',
    sourceFailures: [{ failures: 2, id: 'flaky' }, { failures: 3, id: 'blocked' }, { failures: 7, id: 'gone' }],
    storageFull: true
  };

  expect(await syncCloudFetching(deps())).toMatchObject({ inserted: 1, status: 'synced' });
  expect(buffer.state).toMatchObject({
    cloudFailingSourceIds: ['blocked', 'gone'], lastError: null, lastErrorKind: null,
    lastRunAt: '2026-12-07T22:00:00.000Z', storageFull: true
  });
});

it('still reads the status while a backlog waits', async () => {
  const busy = subscribe('https://busy.example/feed', 'Busy');
  for (let index = 1; index <= 120; index += 1) bufferPost(busy.id, index);
  buffer.pageCap = 2;
  buffer.status.storageFull = true;

  expect(await syncCloudFetching(deps())).toMatchObject({ backlog: true, status: 'synced' });
  expect(buffer.state).toMatchObject({ backlog: true, storageFull: true });
});

it('takes a Cloudflare 429 or an HTML page for an edge error and still fetches directly', async () => {
  subscribeOrigin('Origin');
  buffer.originItems = [1];
  buffer.edge.set('/v1/entries', { body: '<html>Error 1027: Worker exceeded its daily request limit</html>', status: 429 });

  const failures: (string | null)[] = [];
  await refreshFeedsAfterCloudFetching(deps(), fetcherDeps(), null, (error) => failures.push(error));
  expect(buffer.state).toMatchObject({ lastErrorKind: 'edge' });
  expect(failures).toHaveLength(1);
  expect(buffer.requestLog).toContain('origin');

  buffer.edge.set('/v1/entries', { body: '<html>Just a moment…</html>', status: 200 });
  expect(await syncCloudFetching(deps())).toMatchObject({ errorKind: 'edge', status: 'failed' });
});

it('counts a failed confirmation as a buffer error', async () => {
  const busy = subscribe('https://busy.example/feed', 'Busy');
  bufferPost(busy.id, 1);
  buffer.edge.set('/v1/ack', { body: '<html>Worker threw exception</html>', status: 503 });

  expect(await syncCloudFetching(deps())).toMatchObject({ errorKind: 'edge', inserted: 1, status: 'failed' });
  expect(buffer.state).toMatchObject({ lastErrorKind: 'edge', pendingAckSeq: 1 });
});

it('names a refused token and an unreachable address apart', async () => {
  expect(await syncCloudFetching(deps('wrong-token-0123456789'))).toMatchObject({ errorKind: 'refused', status: 'failed' });
  const offline = { ...deps(), connection: async () => ({ token: WORKER_TOKEN, url: 'http://127.0.0.1:9' }) };
  expect(await syncCloudFetching(offline)).toMatchObject({ errorKind: 'unreachable', status: 'failed' });
});

it('checks a connection by its status, rejecting what is not the Worker', async () => {
  const connection = { token: WORKER_TOKEN, url: `${buffer.base}/buffer` };
  await expect(readCloudFetchingStatus(deps(), connection)).resolves.toMatchObject({ lastRunAt: '2026-12-07T23:55:00.000Z' });
  await expect(readCloudFetchingStatus(deps(), { ...connection, token: 'wrong-token-0123456789' })).rejects.toMatchObject({ kind: 'refused' });
  buffer.edge.set('/v1/status', { body: '{"hello":"world"}', status: 200 });
  await expect(readCloudFetchingStatus(deps(), connection)).rejects.toMatchObject({ kind: 'unexpected' });
});

it('calls the buffer stopped only after two hours without a run, never before its first', () => {
  const now = Date.parse('2026-12-08T12:00:00.000Z');
  expect(isCloudFetchingStalled(null, now)).toBe(false);
  expect(isCloudFetchingStalled('2026-12-08T10:30:00.000Z', now)).toBe(false);
  expect(isCloudFetchingStalled('2026-12-08T09:59:00.000Z', now)).toBe(true);
  expect(parseCloudFetchingStatus({ error: 'not_found' })).toBeNull();
});

it('stops at an older Worker before collecting anything, so it can be deployed again', async () => {
  const busy = subscribe('https://busy.example/feed', 'Busy');
  bufferPost(busy.id, 1);
  const older = JSON.stringify({ failingSources: 0, lastRunAt: null, protocol: 1, storageFull: false });
  buffer.edge.set('/v1/status', { body: older, status: 200 });
  buffer.requestLog = [];

  expect(await syncCloudFetching(deps())).toMatchObject({ errorKind: 'outdated', inserted: 0, status: 'failed' });
  expect(buffer.requestLog).toEqual([]);
  expect(buffer.state).toMatchObject({ cursor: 0, lastErrorKind: 'outdated' });
  await expect(readCloudFetchingStatus(deps(), { token: WORKER_TOKEN, url: `${buffer.base}/buffer` })).rejects.toMatchObject({ kind: 'outdated' });
});

it('speaks the protocol of the Worker in docs/cloud-fetching', () => {
  const worker = fs.readFileSync(path.resolve(import.meta.dirname, '../../docs/cloud-fetching/worker.js'), 'utf8');
  expect(worker.match(/const PROTOCOL_VERSION = (\d+);/)?.[1]).toBe(String(CLOUD_FETCHING_PROTOCOL));
});
