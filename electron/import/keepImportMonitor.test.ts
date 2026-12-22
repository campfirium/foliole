// @vitest-environment node

import { expect, it, vi } from 'vitest';

import {
  createDefaultImportManagerSettings,
  type ImportManagerSettings
} from '../../lib/core/import/importManagerSettings.js';

vi.mock('electron', () => ({
  app: { getPath: vi.fn(() => '/tmp/foliole-user-data') }
}));

vi.mock('../managedPathSafety.js', () => ({
  loadManagedPathCandidates: vi.fn(() => [])
}));

import { createKeepImportMonitor } from './keepImportMonitor.js';
import { KeepImportWatchMissingDirectoryError } from './keepImportWatch.js';

function triggerWatchListener(listener: (() => void) | null) {
  if (!listener) {
    throw new Error('watch listener was not registered');
  }
  listener();
}

function createFolderSettings(primaryPath: string, highlightPath: string): ImportManagerSettings {
  return {
    ...createDefaultImportManagerSettings(),
    sources: [
      {
        actionMode: 'keep',
        archivePath: '',
        highlightMode: 'split',
        highlightPath,
        id: 'draft-import-source-1',
        keepPreview: null,
        keepState: 'enabled',
        primaryPath
      }
    ],
    updatedAt: '2026-03-26T01:00:00.000Z'
  };
}

it('watches both the document and the highlight folder', async () => {
  vi.useFakeTimers();
  const watch = vi.fn(() => ({ close: vi.fn() }));
  const monitor = createKeepImportMonitor({
    debounceMs: 0,
    loadSettings: () => createFolderSettings('/tmp/notes/Documents', '/tmp/notes/Highlights'),
    logError: vi.fn(),
    runCycle: vi.fn(async () => undefined),
    watch
  });

  await monitor.start();
  await vi.runAllTimersAsync();

  expect(watch).toHaveBeenCalledTimes(2);
  expect(watch).toHaveBeenNthCalledWith(1, '/tmp/notes/Documents', expect.any(Function));
  expect(watch).toHaveBeenNthCalledWith(2, '/tmp/notes/Highlights', expect.any(Function));

  monitor.stop();
  vi.useRealTimers();
});

it('reports a fresh snapshot only after a clean monitor cycle', async () => {
  vi.useFakeTimers();
  let listener: (() => void) | null = null;
  const runCycle = vi.fn(async () => undefined);
  const monitor = createKeepImportMonitor({
    debounceMs: 0,
    loadSettings: () => createFolderSettings('/tmp/notes/Documents', '/tmp/notes/Highlights'),
    logError: vi.fn(),
    runCycle,
    watch: vi.fn((_path, nextListener) => {
      listener = nextListener;
      return { close: vi.fn() };
    })
  });

  expect(monitor.isSnapshotFresh('draft-import-source-1')).toBe(false);
  await monitor.start();
  await vi.runAllTimersAsync();
  expect(monitor.isSnapshotFresh('draft-import-source-1')).toBe(true);

  triggerWatchListener(listener);
  expect(monitor.isSnapshotFresh('draft-import-source-1')).toBe(false);
  await vi.runAllTimersAsync();
  expect(monitor.isSnapshotFresh('draft-import-source-1')).toBe(true);

  monitor.stop();
  vi.useRealTimers();
});

it.each([
  {
    expectedCycleCount: 1,
    expectedMissingPaths: ['/tmp/notes/Documents'],
    label: 'primary path missing',
    missingPaths: new Set(['/tmp/notes/Documents'])
  },
  {
    expectedCycleCount: 1,
    expectedMissingPaths: ['/tmp/notes/Highlights'],
    label: 'highlight path missing',
    missingPaths: new Set(['/tmp/notes/Highlights'])
  },
  {
    expectedCycleCount: 0,
    expectedMissingPaths: ['/tmp/notes/Documents', '/tmp/notes/Highlights'],
    label: 'both paths missing',
    missingPaths: new Set(['/tmp/notes/Documents', '/tmp/notes/Highlights'])
  },
  {
    expectedCycleCount: 1,
    expectedMissingPaths: [],
    label: 'both paths present',
    missingPaths: new Set<string>()
  }
])('handles keep-import monitor startup when $label', async ({ expectedCycleCount, expectedMissingPaths, missingPaths }) => {
  vi.useFakeTimers();
  const logMissingDirectory = vi.fn();
  const runCycle = vi.fn(async () => undefined);
  const watch = vi.fn((watchPath: string) => {
    if (missingPaths.has(watchPath)) {
      throw new KeepImportWatchMissingDirectoryError(watchPath);
    }
    return { close: vi.fn() };
  });
  const monitor = createKeepImportMonitor({
    debounceMs: 0,
    loadSettings: () => createFolderSettings('/tmp/notes/Documents', '/tmp/notes/Highlights'),
    logError: vi.fn(),
    logMissingDirectory,
    runCycle,
    watch
  });

  await monitor.start();
  await vi.runAllTimersAsync();

  expect(runCycle).toHaveBeenCalledTimes(expectedCycleCount);
  if (expectedMissingPaths.length > 0) {
    expect(logMissingDirectory).toHaveBeenCalledWith(expect.objectContaining({ sourceId: 'draft-import-source-1' }), expectedMissingPaths);
  } else {
    expect(logMissingDirectory).not.toHaveBeenCalled();
  }
  expect(monitor.isSnapshotFresh('draft-import-source-1')).toBe(expectedCycleCount > 0);

  monitor.stop();
  vi.useRealTimers();
});

it('keeps non-missing watch failures on the existing auto cycle failure path', async () => {
  vi.useFakeTimers();
  const logError = vi.fn();
  const watchError = Object.assign(new Error('permission denied'), { code: 'EACCES' });
  const monitor = createKeepImportMonitor({
    debounceMs: 0,
    loadSettings: () => createFolderSettings('/tmp/notes/Documents', '/tmp/notes/Highlights'),
    logError,
    logMissingDirectory: vi.fn(),
    runCycle: vi.fn(async () => undefined),
    watch: vi.fn(() => {
      throw watchError;
    })
  });

  await monitor.start();
  await vi.runAllTimersAsync();

  expect(logError).toHaveBeenCalledWith(
    '[keep-import] auto cycle failed for /tmp/notes/Documents',
    watchError
  );

  monitor.stop();
  vi.useRealTimers();
});
