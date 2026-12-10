import { expect, it, vi } from 'vitest';

import { createDemoAttachmentStore } from './runtime/demoAttachmentStore';
import type { DemoAttachmentStoreBackend } from './runtime/demoAttachmentStore';

vi.mock('./runtimeLogging', () => ({ logRuntimeWarning: vi.fn() }));

function createMemoryBackend(): DemoAttachmentStoreBackend {
  const map = new Map<string, Blob>();
  return {
    clear: () => Promise.resolve(void map.clear()),
    get: (key) => Promise.resolve(map.get(key) ?? null),
    put: (key, blob) => Promise.resolve(void map.set(key, blob))
  };
}

it('stores, reads and clears blobs', async () => {
  const store = createDemoAttachmentStore(createMemoryBackend());
  expect(await store.get('a.png')).toBeNull();
  expect(await store.put('a.png', new Uint8Array([1, 2, 3]), 'image/png')).toBe(true);
  const blob = await store.get('a.png');
  expect(blob?.type).toBe('image/png');
  expect(blob?.size).toBe(3);
  expect(await store.clear()).toBe(true);
  expect(await store.get('a.png')).toBeNull();
});

it('fails soft when the backend is unavailable', async () => {
  const failing = vi.fn(() => Promise.reject(new Error('unavailable')));
  const store = createDemoAttachmentStore({ clear: failing, get: failing, put: failing });
  expect(await store.get('a.png')).toBeNull();
  expect(await store.put('a.png', new Blob(['x']), 'image/png')).toBe(false);
  expect(await store.clear()).toBe(false);
});
