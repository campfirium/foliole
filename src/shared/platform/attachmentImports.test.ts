import { beforeEach, expect, it, vi } from 'vitest';

import { importClipboardImageAttachment } from './attachmentImports';
import { setDemoAttachmentStoreForTest } from './runtime/demoAttachmentStore';

const mocks = vi.hoisted(() => ({ isDemo: true, invoke: vi.fn() }));

vi.mock('./runtime/demoRuntime', () => ({ getDemoRuntimeState: () => ({ isDemo: mocks.isDemo }) }));
vi.mock('./runtimeInvoke', () => ({ getRuntimeInvoke: () => mocks.invoke }));

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3];
const put = vi.fn();

function file(bytes: number[] | Uint8Array, name = 'a.png') {
  return new File([new Uint8Array(bytes)], name, { type: 'image/png' });
}

beforeEach(() => {
  mocks.isDemo = true;
  mocks.invoke.mockReset();
  put.mockReset().mockResolvedValue(true);
  setDemoAttachmentStoreForTest({ clear: vi.fn(), get: vi.fn(), put });
});

it('stores demo images by content hash without native invoke', async () => {
  const first = await importClipboardImageAttachment('n1', file(PNG));
  const second = await importClipboardImageAttachment('n2', file(PNG, 'b.png'));
  expect(first?.status).toBe('imported');
  if (first?.status !== 'imported' || second?.status !== 'imported') throw new Error('expected imported');
  expect(first.storage_key).toMatch(/^[0-9a-f]{64}\.png$/);
  expect(second.storage_key).toBe(first.storage_key);
  expect(first.original_name).toBe('a.png');
  expect(put).toHaveBeenCalledWith(first.storage_key, expect.any(Uint8Array), 'image/png');
  expect(mocks.invoke).not.toHaveBeenCalled();
});

it('rejects oversized, non-image and unstorable demo files', async () => {
  const big = new Uint8Array(10 * 1024 * 1024 + 1);
  big.set(PNG);
  expect(await importClipboardImageAttachment('n', file(big))).toBeNull();
  expect(await importClipboardImageAttachment('n', file([1, 2, 3, 4]))).toBeNull();
  expect(put).not.toHaveBeenCalled();
  put.mockResolvedValue(false);
  expect(await importClipboardImageAttachment('n', file(PNG))).toBeNull();
});

it('uses native invoke outside the demo', async () => {
  mocks.isDemo = false;
  mocks.invoke.mockResolvedValue({ status: 'error' });
  await importClipboardImageAttachment('n', file(PNG));
  expect(mocks.invoke).toHaveBeenCalledTimes(1);
  expect(put).not.toHaveBeenCalled();
});

it('refuses an image past the native size limit before reading it', async () => {
  mocks.isDemo = false;
  const huge = file(PNG);
  Object.defineProperty(huge, 'size', { value: 33 * 1024 * 1024 });
  const read = vi.spyOn(huge, 'arrayBuffer');
  expect(await importClipboardImageAttachment('n', huge)).toBeNull();
  expect(read).not.toHaveBeenCalled();
  expect(mocks.invoke).not.toHaveBeenCalled();
});
