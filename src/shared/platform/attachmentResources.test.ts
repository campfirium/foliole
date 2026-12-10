import { beforeEach, expect, it, vi } from 'vitest';

import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import type { NativeInvoke } from '../../../lib/platform/nativeContract';
import { createTestAttachmentResource } from '../../test/attachmentResourceTestSupport';

const capacitorMock = vi.hoisted(() => ({
  convertFileSrc: vi.fn((url: string) => `capacitor://${url}`),
  getPlatform: vi.fn(() => 'android'),
  isNativePlatform: vi.fn(() => true),
  plugin: {
    resolveAttachmentResource: vi.fn()
  }
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    convertFileSrc: capacitorMock.convertFileSrc,
    getPlatform: capacitorMock.getPlatform,
    isNativePlatform: capacitorMock.isNativePlatform
  },
  registerPlugin: vi.fn(() => capacitorMock.plugin)
}));

import {
  invalidateAttachmentResourceResolution,
  readAttachmentResourceCacheStats,
  resetAttachmentResourceResolutionCacheForTest,
  resolveRuntimeAttachmentResource
} from './attachmentResources';
import { getRuntimeInvoke } from './runtimeInvoke';

vi.mock('./runtimeInvoke', () => ({
  getRuntimeInvoke: vi.fn()
}));

beforeEach(() => {
  vi.clearAllMocks();
  capacitorMock.getPlatform.mockReturnValue('android');
  capacitorMock.isNativePlatform.mockReturnValue(true);
  vi.mocked(getRuntimeInvoke).mockReset();
  resetAttachmentResourceResolutionCacheForTest();
});

it('resolves native Android attachment file URLs through Capacitor', async () => {
  const resource = createTestAttachmentResource({ attachmentId: 'att-android-1' });
  capacitorMock.plugin.resolveAttachmentResource.mockResolvedValue({
    mime_type: 'image/png',
    resource_url: 'file:///data/user/0/com.foliole.android/files/attachments/hash-1',
    status: 'ready'
  });

  await expect(resolveRuntimeAttachmentResource(resource.assetUrl)).resolves.toEqual({
    mime_type: 'image/png',
    resource_url: 'capacitor://file:///data/user/0/com.foliole.android/files/attachments/hash-1',
    status: 'ready'
  });

  expect(capacitorMock.plugin.resolveAttachmentResource).toHaveBeenCalledWith({
    attachment_id: resource.description.contentHash,
    content_hash: resource.description.contentHash,
    mime_type: 'image/png',
    storage_key: resource.description.storageKey
  });
});

it('passes through Android missing PDF results using the strict bridge request', async () => {
  const resource = createTestAttachmentResource({ attachmentId: 'att-android-2', mimeType: 'application/pdf' });
  capacitorMock.plugin.resolveAttachmentResource.mockResolvedValue({
    mime_type: 'application/pdf',
    resource_url: null,
    status: 'missing_file'
  });

  await expect(resolveRuntimeAttachmentResource(resource.assetUrl, { imageDisplay: true })).resolves.toEqual({
    mime_type: 'application/pdf',
    resource_url: null,
    status: 'missing_file'
  });
  expect(capacitorMock.plugin.resolveAttachmentResource.mock.calls[0]?.[0]).not.toHaveProperty('image_display');
  expect(capacitorMock.convertFileSrc).not.toHaveBeenCalled();
});

it('bounds Android attachment resource resolution cache entries', async () => {
  capacitorMock.plugin.resolveAttachmentResource.mockImplementation(({ attachment_id }: { attachment_id: string }) =>
    Promise.resolve({
      mime_type: 'image/png',
      resource_url: `file:///attachments/${attachment_id}`,
      status: 'ready'
    })
  );

  for (let index = 0; index < 513; index += 1) {
    const resource = createTestAttachmentResource({
      attachmentId: `att-android-${index}`,
      contentHash: index.toString(16).padStart(64, '0')
    });
    await resolveRuntimeAttachmentResource(resource.assetUrl);
  }

  expect(readAttachmentResourceCacheStats().entries).toBe(512);
  capacitorMock.plugin.resolveAttachmentResource.mockClear();
  await resolveRuntimeAttachmentResource(createTestAttachmentResource({
    attachmentId: 'att-android-0', contentHash: '0'.repeat(64)
  }).assetUrl);

  expect(capacitorMock.plugin.resolveAttachmentResource).toHaveBeenCalledTimes(1);
});

it('bounds desktop attachment resource resolution cache entries', async () => {
  capacitorMock.isNativePlatform.mockReturnValue(false);
  const invokeMock = vi.fn((_command: string, payload?: Record<string, unknown>) =>
    Promise.resolve({
      mime_type: 'image/png',
      resource_url: `file:///attachments/${String(payload?.attachment_id ?? '')}`,
      status: 'ready'
    })
  );
  const invoke: NativeInvoke = invokeMock;
  vi.mocked(getRuntimeInvoke).mockReturnValue(invoke);

  for (let index = 0; index < 513; index += 1) {
    const resource = createTestAttachmentResource({
      attachmentId: `att-desktop-${index}`,
      contentHash: index.toString(16).padStart(64, '0')
    });
    await resolveRuntimeAttachmentResource(resource.assetUrl);
  }

  expect(readAttachmentResourceCacheStats().entries).toBe(512);
  invokeMock.mockClear();
  const first = createTestAttachmentResource({ attachmentId: 'att-desktop-0', contentHash: '0'.repeat(64) });
  await resolveRuntimeAttachmentResource(first.assetUrl);

  expect(invokeMock).toHaveBeenCalledTimes(1);
  expect(invokeMock).toHaveBeenCalledWith(NATIVE_COMMANDS.resolveAttachmentResource, {
    storage_key: first.description.storageKey
  });
});

it('resolves native iOS image display through Capacitor without the strict digest', async () => {
  const resource = createTestAttachmentResource({
    attachmentId: 'att-ios',
    contentHash: 'c'.repeat(64),
    mimeType: 'image/png'
  });
  capacitorMock.getPlatform.mockReturnValue('ios');
  capacitorMock.plugin.resolveAttachmentResource.mockResolvedValue({
    mime_type: 'image/png',
    resource_url: 'file:///var/mobile/Containers/Data/Application/app/Library/Application Support/attachments/hash-ios',
    status: 'ready'
  });
  const invoke = vi.fn();
  vi.mocked(getRuntimeInvoke).mockReturnValue(invoke);

  await expect(resolveRuntimeAttachmentResource(resource.assetUrl, { imageDisplay: true })).resolves.toEqual({
    mime_type: 'image/png',
    resource_url: 'capacitor://file:///var/mobile/Containers/Data/Application/app/Library/Application Support/attachments/hash-ios',
    status: 'ready'
  });
  expect(capacitorMock.plugin.resolveAttachmentResource).toHaveBeenCalledWith({
    attachment_id: resource.description.contentHash, content_hash: resource.description.contentHash,
    image_display: true, mime_type: 'image/png', storage_key: resource.description.storageKey
  });
  expect(invoke).not.toHaveBeenCalled();
});

it('keeps the desktop no-bridge fallback returning null', async () => {
  const resource = createTestAttachmentResource({ attachmentId: 'att-desktop-no-bridge' });
  capacitorMock.isNativePlatform.mockReturnValue(false);
  vi.mocked(getRuntimeInvoke).mockReturnValue(null);

  await expect(resolveRuntimeAttachmentResource(resource.assetUrl)).resolves.toBeNull();
});

it('checks the current file when display requests a fresh resolution', async () => {
  const resource = createTestAttachmentResource();
  capacitorMock.plugin.resolveAttachmentResource.mockResolvedValueOnce({
    status: 'ready', resource_url: 'file:///attachments/image.png', mime_type: 'image/png'
  }).mockResolvedValueOnce({ status: 'missing_file', resource_url: null, mime_type: 'image/png' });
  expect((await resolveRuntimeAttachmentResource(resource.assetUrl, { imageDisplay: true }))?.status).toBe('ready');
  expect((await resolveRuntimeAttachmentResource(resource.assetUrl, {
    refresh: true, imageDisplay: true
  }))?.status).toBe('missing_file');
});

it('isolates Android image display from strict resolution while pending and after completion', async () => {
  const resource = createTestAttachmentResource();
  const display = { imageDisplay: true };
  const ready = { status: 'ready', resource_url: 'file:///attachments/image.png', mime_type: 'image/png' };
  const missing = { status: 'missing_file', resource_url: null, mime_type: 'image/png' };
  const native = capacitorMock.plugin.resolveAttachmentResource;
  native.mockResolvedValueOnce(ready).mockResolvedValueOnce(missing);

  const displayRequest = resolveRuntimeAttachmentResource(resource.assetUrl, display);
  const strictRequest = resolveRuntimeAttachmentResource(resource.assetUrl);
  expect(native).toHaveBeenCalledTimes(2);
  expect(native).toHaveBeenNthCalledWith(1, expect.objectContaining({ image_display: true }));
  expect(native.mock.calls[1]?.[0]).not.toHaveProperty('image_display');
  await expect(displayRequest).resolves.toMatchObject({ status: 'ready' });
  await expect(strictRequest).resolves.toEqual(missing);
  await expect(resolveRuntimeAttachmentResource(resource.assetUrl, display)).resolves.toMatchObject({ status: 'ready' });
  await expect(resolveRuntimeAttachmentResource(resource.assetUrl)).resolves.toEqual(missing);
  expect(native).toHaveBeenCalledTimes(2);

  invalidateAttachmentResourceResolution(resource.assetUrl);
  native.mockResolvedValueOnce(ready).mockResolvedValueOnce(missing);
  await expect(resolveRuntimeAttachmentResource(resource.assetUrl)).resolves.toMatchObject({ status: 'ready' });
  await expect(resolveRuntimeAttachmentResource(resource.assetUrl, display)).resolves.toEqual(missing);
  expect(native).toHaveBeenCalledTimes(4);
});

it('shares one in-flight desktop resolution across concurrent refresh requests', async () => {
  capacitorMock.isNativePlatform.mockReturnValue(false);
  const resource = createTestAttachmentResource({ attachmentId: 'att-desktop-concurrent' });
  let finishResolution: (value: unknown) => void = () => undefined;
  const invoke = vi.fn(() => new Promise((resolve) => {
    finishResolution = resolve;
  }));
  vi.mocked(getRuntimeInvoke).mockReturnValue(invoke);

  const first = resolveRuntimeAttachmentResource(resource.assetUrl, { refresh: true });
  const second = resolveRuntimeAttachmentResource(resource.assetUrl, { refresh: true });
  expect(invoke).toHaveBeenCalledTimes(1);
  finishResolution({ status: 'ready', resource_url: 'file:///attachments/shared.png', mime_type: 'image/png' });

  await expect(Promise.all([first, second])).resolves.toEqual([
    { status: 'ready', resource_url: 'file:///attachments/shared.png', mime_type: 'image/png' },
    { status: 'ready', resource_url: 'file:///attachments/shared.png', mime_type: 'image/png' }
  ]);
});

it.each(['android', 'ios'])('refreshes only the exact downloaded key without descriptions on %s', async platform => {
  capacitorMock.getPlatform.mockReturnValue(platform);
  const pdf = createTestAttachmentResource({ mimeType: 'application/pdf' });
  const image = createTestAttachmentResource();
  capacitorMock.plugin.resolveAttachmentResource.mockResolvedValue({ status: 'missing_file' });
  await resolveRuntimeAttachmentResource(pdf.assetUrl);
  await resolveRuntimeAttachmentResource(image.assetUrl);
  capacitorMock.plugin.resolveAttachmentResource.mockResolvedValue({ status: 'ready', resource_url: 'file:///downloaded.pdf' });

  invalidateAttachmentResourceResolution(pdf.description.storageKey);
  expect((await resolveRuntimeAttachmentResource(pdf.assetUrl))?.status).toBe('ready');
  expect((await resolveRuntimeAttachmentResource(image.assetUrl))?.status).toBe('missing_file');
  expect(capacitorMock.plugin.resolveAttachmentResource).toHaveBeenCalledTimes(3);
  expect(capacitorMock.plugin.resolveAttachmentResource).toHaveBeenLastCalledWith(expect.objectContaining({
    storage_key: pdf.description.storageKey
  }));
});

it('serves demo attachments from the demo store and falls back to static assets', async () => {
  vi.resetModules();
  const hash = 'a'.repeat(64);
  const stored = new Blob(['x'], { type: 'image/png' });
  const get = vi.fn(async (key: string) => (key === `${hash}.png` ? stored : null));
  const createObjectURL = vi.fn(() => 'blob:demo-1');
  const revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
  const fetchMock = vi.fn(async (url: string) => ({ ok: url.endsWith(`${'b'.repeat(64)}.png`) }));
  vi.stubGlobal('fetch', fetchMock);
  vi.doMock('./runtime/demoRuntime', () => ({ getDemoRuntimeState: () => ({ isDemo: true }) }));
  vi.doMock('./runtime/demoAttachmentStore', () => ({
    getDemoAttachmentStore: () => ({ clear: vi.fn(async () => true), get })
  }));
  const invoke = vi.fn();
  vi.doMock('./runtimeInvoke', () => ({ getRuntimeInvoke: () => invoke }));
  const mod = await import('./attachmentResources');

  expect(await mod.resolveRuntimeAttachmentResource(`asset://${hash}.png`)).toEqual({
    mime_type: 'image/png', resource_url: 'blob:demo-1', status: 'ready'
  });
  expect(await mod.resolveRuntimeAttachmentResource(`asset://${hash}.png`, { refresh: true, imageDisplay: true })).toMatchObject({
    resource_url: 'blob:demo-1'
  });
  expect(createObjectURL).toHaveBeenCalledTimes(1);
  expect(revokeObjectURL).not.toHaveBeenCalled();
  const staticHit = await mod.resolveRuntimeAttachmentResource(`asset://${'b'.repeat(64)}.png`);
  expect(staticHit).toMatchObject({ status: 'ready' });
  expect((staticHit as { resource_url: string }).resource_url).toContain(`demo-assets/${'b'.repeat(64)}.png`);
  expect(await mod.resolveRuntimeAttachmentResource(`asset://${'c'.repeat(64)}.png`)).toEqual({
    resource_url: null, status: 'not_found'
  });
  expect(invoke).not.toHaveBeenCalled();

  await mod.clearDemoAttachmentData();
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:demo-1');
  expect(mod.readAttachmentResourceCacheStats().entries).toBe(0);

  vi.unstubAllGlobals();
  vi.doUnmock('./runtime/demoRuntime');
  vi.doUnmock('./runtime/demoAttachmentStore');
  vi.doUnmock('./runtimeInvoke');
});
