import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  backfill: vi.fn(), claim: vi.fn(), complete: vi.fn(), current: vi.fn(), fail: vi.fn(), fresh: vi.fn(),
  backlog: vi.fn(), prepare: vi.fn(), retire: vi.fn(), worker: vi.fn(),
  driver: {}, source: { identity: 'library', queuedRevision: 1, revision: 1 }
}));
vi.mock('../database/connection.js', () => ({ openDatabaseConnection: () => ({ driver: mocks.driver }) }));
vi.mock('../database/desktopDatabaseWriteQueue.js', () => ({
  runDesktopDatabaseWrite: (_priority: string, task: () => unknown) => task()
}));
vi.mock('../../lib/core/database/searchIndexInvalidations.js', () => ({
  claimSearchIndexInvalidations: mocks.claim, completeInvalidations: mocks.complete, failInvalidations: mocks.fail,
  hasFreshSearchIndexInvalidations: mocks.fresh, readSearchIndexInvalidationBacklog: mocks.backlog,
  isWorkspaceInvalidationRow: (row: { invalidation_type: string }) => row.invalidation_type === 'node_workspace'
}));
vi.mock('../../lib/core/database/externalSearchIndex.js', () => ({
  enqueueExternalSearchBackfill: mocks.backfill, isExternalSearchIndexCurrent: mocks.current
}));
vi.mock('../../lib/core/database/searchPendingState.js', () => ({ retireSearchPendingThrough: mocks.retire }));
vi.mock('../../lib/core/database/workspaceSearchSidecar.js', () => ({ prepareWorkspaceSearchSidecar: mocks.prepare }));
vi.mock('../../lib/core/database/workspaceSearchSidecarMetadata.js', () => ({
  resolveWorkspaceSearchStrategy: () => ({ strategy: 'word-based', tokenizer: 'unicode61' })
}));
vi.mock('../../lib/core/database/workspaceSearchSourceState.js', () => ({
  markWorkspaceSearchSourceRevisionQueued: () => mocks.source
}));
vi.mock('./searchIndexWorkerTransport.js', () => ({ runSearchWorker: mocks.worker }));

import { runWorkspaceSearchMaintenanceInWorker, runWorkspaceSearchRebuildInWorker } from './searchIndexRebuildWorkerClient.js';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.prepare.mockReturnValue(null);
  mocks.current.mockReturnValue(true);
  mocks.fresh.mockReturnValue(false);
  mocks.backlog.mockReturnValue({ total_count: 0 });
  mocks.claim.mockReturnValue([{ id: 7, invalidation_type: 'node_workspace', target_id: 'node' }]);
  mocks.worker.mockResolvedValue({ ok: true, status: { status: 'ready' }, coveredId: 5 });
});

it('rebuilds when required and completes the claimed incremental work', async () => {
  mocks.prepare.mockReturnValue('word-based');
  const signal = new AbortController().signal;
  expect(await runWorkspaceSearchMaintenanceInWorker(20, signal)).toEqual({ failed: 0, processed: 1, more: false, retryLater: false });
  expect(mocks.worker).toHaveBeenNthCalledWith(1, { strategy: 'word-based', source: mocks.source }, signal);
  expect(mocks.worker).toHaveBeenNthCalledWith(2, { rows: mocks.claim.mock.results[0]!.value, externalTokenizer: 'unicode61' }, signal);
  expect(mocks.retire).toHaveBeenCalledWith(mocks.driver, 5);
  expect(mocks.complete).toHaveBeenCalledWith(mocks.driver, [7]);
});

it('uses the same worker for both public entry points', async () => {
  await runWorkspaceSearchRebuildInWorker('word-based');
  await runWorkspaceSearchMaintenanceInWorker(20);
  expect(mocks.worker).toHaveBeenCalledTimes(2);
});

it('retains failure bookkeeping when worker processing fails', async () => {
  const failure = new Error('body unavailable');
  mocks.worker.mockRejectedValue(failure);
  expect(await runWorkspaceSearchMaintenanceInWorker(20)).toEqual({ failed: 1, processed: 0, more: false, retryLater: true });
  expect(mocks.fail).toHaveBeenCalledWith(mocks.driver, [7], failure);
  expect(mocks.complete).not.toHaveBeenCalled();
});

const mixedRows = [
  { id: 7, invalidation_type: 'node_workspace', target_id: 'node' },
  { id: 8, invalidation_type: 'stored_source_external', target_id: 'good' },
  { id: 9, invalidation_type: 'stored_source_opened', target_id: 'bad' }
];

it('fails one external source on its own without failing the round', async () => {
  mocks.claim.mockReturnValue(mixedRows);
  mocks.backlog.mockReturnValue({ total_count: 1 });
  mocks.worker.mockResolvedValue({ ok: true, status: { status: 'ready' }, itemFailures: [{ id: 9, message: 'denied' }] });
  expect(await runWorkspaceSearchMaintenanceInWorker(20)).toEqual({ failed: 0, processed: 2, more: false, retryLater: true });
  expect(mocks.fail.mock.calls).toEqual([[mocks.driver, [9], new Error('denied')]]);
  expect(mocks.complete).toHaveBeenCalledWith(mocks.driver, [7, 8]);
});

it('keeps indexed external sources when workspace indexing fails', async () => {
  mocks.claim.mockReturnValue(mixedRows);
  mocks.worker.mockResolvedValue({ ok: true, status: { status: 'ready' }, workspaceError: 'node failure' });
  expect(await runWorkspaceSearchMaintenanceInWorker(20)).toMatchObject({ failed: 1, processed: 2 });
  expect(mocks.fail.mock.calls).toEqual([[mocks.driver, [7], new Error('node failure')]]);
  expect(mocks.complete).toHaveBeenCalledWith(mocks.driver, [8, 9]);
});

it('queues every source before a worker replaces an outdated external index', async () => {
  mocks.current.mockReturnValue(false);
  mocks.claim.mockReturnValue([]);
  await runWorkspaceSearchMaintenanceInWorker(20);
  expect(mocks.backfill.mock.invocationCallOrder[0]).toBeLessThan(mocks.claim.mock.invocationCallOrder[0]!);
  expect(mocks.worker).toHaveBeenCalledWith({ rows: [], externalTokenizer: 'unicode61' }, undefined);
});
