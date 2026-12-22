import { afterEach, expect, it, vi } from 'vitest';

import type { NativeInvoke } from '../../../lib/platform/nativeContract';

import { onRuntimeReadwiseBookEpubProgress } from './readwiseBooksRuntimeRepository';

function createMockElectronApi(invoke: NativeInvoke) {
  return {
    invoke,
    onManagedInboxUpdated: vi.fn(() => () => undefined),
    onNativeMenuCommand: vi.fn(() => () => undefined),
    onReadwiseBookEpubProgress: vi.fn(() => () => undefined),
    onWindowResized: vi.fn(() => () => undefined)
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('normalizes readwise book epub progress events', () => {
  const onReadwiseBookEpubProgress = vi.fn(
    (handler: (payload: { detail: string; nodeId: string; phase: string; progress: number }) => void) => {
      handler({
      detail: 'Downloading EPUB…',
      nodeId: 'node-book-a',
      phase: 'downloading_epub',
      progress: 0.2
    });
    return () => undefined;
    }
  );
  window.electronAPI = {
    ...createMockElectronApi(vi.fn()),
    onReadwiseBookEpubProgress
  };
  const handler = vi.fn();

  onRuntimeReadwiseBookEpubProgress(handler);

  expect(handler).toHaveBeenCalledWith({
    detail: 'Downloading EPUB…',
    nodeId: 'node-book-a',
    phase: 'downloading_epub',
    progress: 0.2
  });
});
