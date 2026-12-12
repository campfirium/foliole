import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ loadDocument: vi.fn() }));

vi.mock('../../shared/platform/removedSourcesRuntimeRepository', () => ({
  loadRuntimeRemovedSourceDocument: mocks.loadDocument,
  restoreRuntimeRemovedSource: vi.fn()
}));

import { useRemovedSourceBody } from './RemovedSourcePreviewSurface';

type Entry = Parameters<typeof useRemovedSourceBody>[0];

function entry(id: string, content: string | null = null): NonNullable<Entry> {
  return {
    content, contentPreview: null, deletedAt: '', firstSeenAt: '', hasSourceUpdate: false, id,
    lastImportedAt: null, lastNodeId: null, ruleId: 'rule', sourcePath: id, title: id
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

beforeEach(() => mocks.loadDocument.mockReset());

it('reads a body only for the selected entry and never for entries that already carry one', async () => {
  mocks.loadDocument.mockResolvedValue({ content: 'body A', contentPreview: null });
  const { rerender, result } = renderHook(({ item }: { item: Entry }) => useRemovedSourceBody(item), {
    initialProps: { item: entry('a', 'inline') }
  });
  expect(result.current).toEqual({ content: 'inline', isLoading: false });
  expect(mocks.loadDocument).not.toHaveBeenCalled();
  rerender({ item: entry('b') });
  expect(result.current.isLoading).toBe(true);
  await act(async () => { await Promise.resolve(); });
  expect(result.current).toEqual({ content: 'body A', isLoading: false });
  expect(mocks.loadDocument).toHaveBeenCalledTimes(1);
});

it('drops a late answer for a previous selection', async () => {
  const first = deferred<{ content: string; contentPreview: null }>();
  const second = deferred<{ content: string; contentPreview: null }>();
  mocks.loadDocument.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const { rerender, result } = renderHook(({ item }: { item: Entry }) => useRemovedSourceBody(item), {
    initialProps: { item: entry('a') }
  });
  rerender({ item: entry('b') });
  await act(async () => { second.resolve({ content: 'body B', contentPreview: null }); await Promise.resolve(); });
  expect(result.current).toEqual({ content: 'body B', isLoading: false });
  await act(async () => { first.resolve({ content: 'body A', contentPreview: null }); await Promise.resolve(); });
  expect(result.current).toEqual({ content: 'body B', isLoading: false });
});
