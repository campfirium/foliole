// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isDestroyed: vi.fn(() => false),
  markWorkspaceSearchSidecarRebuilding: vi.fn(),
  openDatabaseConnection: vi.fn(),
  readSearchIndexInvalidationBacklog: vi.fn(),
  readWorkspaceSearchSidecarRebuildStatus: vi.fn(),
  isExternalSearchIndexCurrent: vi.fn(),
  runWorkspaceSearchRebuildInWorker: vi.fn(),
  send: vi.fn(),
  submitDesktopTask: vi.fn()
}));

vi.mock('electron', () => ({
  BrowserWindow: {
    getAllWindows: () => [{
      isDestroyed: mocks.isDestroyed,
      webContents: { send: mocks.send }
    }]
  }
}));

vi.mock('../database/connection.js', () => ({
  openDatabaseConnection: mocks.openDatabaseConnection
}));

vi.mock('../../lib/core/database/externalSearchIndex.js', () => ({
  isExternalSearchIndexCurrent: mocks.isExternalSearchIndexCurrent
}));

vi.mock('../../lib/core/database/workspaceSearchSidecarMetadata.js', () => ({
  resolveWorkspaceSearchStrategy: () => ({ strategy: 'word-based', tokenizer: 'unicode61' })
}));

vi.mock('../desktopTaskScheduler.js', () => ({
  desktopTaskScheduler: {
    submit: mocks.submitDesktopTask
  }
}));

vi.mock('../../lib/core/database/workspaceSearchSidecar.js', () => ({
  markWorkspaceSearchSidecarRebuilding: mocks.markWorkspaceSearchSidecarRebuilding,
  readWorkspaceSearchSidecarRebuildStatus: mocks.readWorkspaceSearchSidecarRebuildStatus
}));

vi.mock('../../lib/core/database/searchIndexInvalidations.js', () => ({
  readSearchIndexInvalidationBacklog: mocks.readSearchIndexInvalidationBacklog
}));

vi.mock('./searchIndexRebuildWorkerClient.js', () => ({
  runWorkspaceSearchRebuildInWorker: mocks.runWorkspaceSearchRebuildInWorker
}));

import {
  asFullTextSearchIndexStrategy,
  loadSearchIndexRebuildStatus,
  requestSearchIndexRebuild,
  resetSearchIndexRebuildRuntimeForTests
} from './searchIndexRebuild.js';

const connection = { driver: {}, sqlite: {} };

beforeEach(() => {
  vi.clearAllMocks();
  resetSearchIndexRebuildRuntimeForTests();
  mocks.openDatabaseConnection.mockReturnValue(connection);
  mocks.readSearchIndexInvalidationBacklog.mockReturnValue({
    failed_count: 0,
    pending_count: 0,
    running_count: 0,
    total_count: 0
  });
  mocks.markWorkspaceSearchSidecarRebuilding.mockImplementation((_connection, strategy: string) => ({
    status: 'rebuilding',
    strategy,
    tokenizer: strategy === 'cjk-trigram' ? 'trigram' : 'unicode61'
  }));
  mocks.runWorkspaceSearchRebuildInWorker.mockImplementation(async (strategy: string) => ({
    status: 'ready',
    strategy,
    tokenizer: strategy === 'cjk-trigram' ? 'trigram' : 'unicode61'
  }));
  mocks.isExternalSearchIndexCurrent.mockReturnValue(true);
  mocks.submitDesktopTask.mockImplementation((definition) => {
    const promise = Promise.resolve(definition.run({
      hasHigherPriorityPending: () => false,
      logger: { error: vi.fn(), info: vi.fn() },
      progress: vi.fn(),
      signal: new AbortController().signal,
      yieldIfNeeded: async () => undefined
    }));
    return {
      cancel: vi.fn(),
      id: definition.id,
      promise
    };
  });
});

it('reports unfinished incremental coverage as pending even after an unsuccessful attempt', () => {
  mocks.readWorkspaceSearchSidecarRebuildStatus.mockReturnValue({
    status: 'ready',
    strategy: 'word-based',
    tokenizer: 'unicode61'
  });
  mocks.readSearchIndexInvalidationBacklog.mockReturnValue({
    failed_count: 0,
    pending_count: 2,
    running_count: 1,
    total_count: 3
  });
  expect(loadSearchIndexRebuildStatus()).toEqual({ status: 'rebuilding', strategy: 'word-based' });

  mocks.readSearchIndexInvalidationBacklog.mockReturnValue({
    failed_count: 1,
    pending_count: 1,
    running_count: 0,
    total_count: 1
  });
  expect(loadSearchIndexRebuildStatus()).toEqual({
    error: 'Some search data could not be updated.',
    status: 'rebuilding',
    strategy: 'word-based'
  });
});

it('rejects invalid search index strategies', () => {
  expect(() => asFullTextSearchIndexStrategy('trigram')).toThrow('invalid search index strategy');
});

it('loads persisted search rebuild status without exposing tokenizer', () => {
  mocks.readWorkspaceSearchSidecarRebuildStatus.mockReturnValue({
    status: 'failed',
    strategy: 'cjk-trigram',
    tokenizer: 'trigram',
    error: 'boom'
  });

  expect(loadSearchIndexRebuildStatus()).toEqual({
    error: 'boom',
    status: 'failed',
    strategy: 'cjk-trigram'
  });
});

it('persists and broadcasts rebuilding before async rebuild work drains', () => {
  expect(requestSearchIndexRebuild('cjk-trigram')).toEqual({
    status: 'rebuilding',
    strategy: 'cjk-trigram'
  });

  expect(mocks.markWorkspaceSearchSidecarRebuilding).toHaveBeenCalledWith(connection, 'cjk-trigram');
  expect(mocks.send).toHaveBeenCalledWith('foliole:search-index-rebuild-status', {
    status: 'rebuilding',
    strategy: 'cjk-trigram'
  });
  expect(mocks.submitDesktopTask).not.toHaveBeenCalled();
  expect(mocks.runWorkspaceSearchRebuildInWorker).not.toHaveBeenCalled();
});

it('coalesces quick rebuild requests so only the last strategy is rebuilt', async () => {
  requestSearchIndexRebuild('cjk-trigram');
  requestSearchIndexRebuild('word-based');

  await new Promise((resolve) => setImmediate(resolve));
  await Promise.resolve();

  expect(mocks.submitDesktopTask).toHaveBeenCalledWith(expect.objectContaining({
    concurrencyKey: 'search-index-rebuild',
    runOn: 'utility',
    source: 'search-index-rebuild'
  }));
  expect(mocks.runWorkspaceSearchRebuildInWorker).toHaveBeenCalledTimes(1);
  expect(mocks.runWorkspaceSearchRebuildInWorker).toHaveBeenCalledWith('word-based');
  expect(mocks.send).toHaveBeenLastCalledWith('foliole:search-index-rebuild-status', {
    status: 'ready',
    strategy: 'word-based'
  });
});

it('reports rebuilding while the external index is still built for another version or tokenizer', () => {
  mocks.readWorkspaceSearchSidecarRebuildStatus.mockReturnValue({
    status: 'ready', strategy: 'word-based', tokenizer: 'unicode61'
  });
  mocks.isExternalSearchIndexCurrent.mockReturnValue(false);

  expect(loadSearchIndexRebuildStatus()).toEqual({ status: 'rebuilding', strategy: 'word-based' });

  mocks.isExternalSearchIndexCurrent.mockReturnValue(true);
  expect(loadSearchIndexRebuildStatus()).toEqual({ status: 'ready', strategy: 'word-based' });
});
