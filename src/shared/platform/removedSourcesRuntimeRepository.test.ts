import { beforeEach, expect, it, vi } from 'vitest';

import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('./runtimeInvoke', () => ({ getRuntimeInvoke: () => invoke }));

import {
  getCachedRuntimeRemovedSources,
  invalidateRuntimeRemovedSources,
  loadRuntimeRemovedSourceDocument,
  loadRuntimeRemovedSources
} from './removedSourcesRuntimeRepository';

beforeEach(() => invoke.mockReset());

it('marks the list stale without reading anything, and a re-read clears it', async () => {
  invoke.mockResolvedValue({ entries: [], loaded_at: '2026-12-12T00:00:00.000Z' });
  invalidateRuntimeRemovedSources();
  expect(invoke).not.toHaveBeenCalled();
  await loadRuntimeRemovedSources();
  invoke.mockClear();
  invalidateRuntimeRemovedSources();
  expect(getCachedRuntimeRemovedSources().isStale).toBe(true);
  expect(invoke).not.toHaveBeenCalled();
  await loadRuntimeRemovedSources();
  expect(getCachedRuntimeRemovedSources().isStale).toBeUndefined();
});

it('reads one body through the document command', async () => {
  invoke.mockResolvedValue({ content: 'body', content_preview: 'p', title: 'T' });
  await expect(loadRuntimeRemovedSourceDocument({ ruleId: 'r', sourcePath: 's.md' }))
    .resolves.toEqual({ content: 'body', contentPreview: 'p' });
  expect(invoke).toHaveBeenCalledWith(NATIVE_COMMANDS.loadRemovedSourceDocument, { rule_id: 'r', source_path: 's.md' });
});
