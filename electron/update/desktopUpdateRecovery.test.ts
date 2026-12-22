import { afterEach, expect, it, vi } from 'vitest';

import { createDesktopUpdateServiceHarness as createHarness } from './desktopUpdateService.testSupport.js';

afterEach(() => vi.useRealTimers());

it('downloads the same target on the next check after an outage exhausted the download retries', async () => {
  const harness = createHarness();
  await harness.service.check('0.7.0', harness.sender as never);
  harness.rejectDownload(new Error('net::ERR_INTERNET_DISCONNECTED'));
  await vi.waitFor(() => expect(harness.service.getState()).toMatchObject({ phase: 'error' }));

  await expect(harness.service.check('0.7.0', harness.sender as never)).resolves.toMatchObject({
    phase: 'downloading', version: '0.7.0'
  });
  harness.resolveDownload();
  await vi.waitFor(() => expect(harness.service.getState()).toMatchObject({ phase: 'ready', version: '0.7.0' }));
  expect(harness.updater.quitAndInstall).not.toHaveBeenCalled();
});

it('checks the same target again after the provider was unreachable or missing its metadata', async () => {
  const harness = createHarness();
  harness.updater.checkForUpdates
    .mockRejectedValueOnce(new Error('net::ERR_INTERNET_DISCONNECTED'))
    .mockRejectedValueOnce(Object.assign(new Error('missing'), { code: 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND' }));

  await expect(harness.service.check('0.7.0', harness.sender as never)).resolves.toMatchObject({ phase: 'error' });
  await expect(harness.service.check('0.7.0', harness.sender as never)).resolves.toMatchObject({ phase: 'error' });
  await expect(harness.service.check('0.7.0', harness.sender as never)).resolves.toMatchObject({ phase: 'downloading' });
});

it('spends one attempt per later check instead of a new retry burst', async () => {
  vi.useFakeTimers();
  const harness = createHarness({ retryDelaysMs: [10] });
  harness.updater.checkForUpdates.mockRejectedValue(new Error('net::ERR_INTERNET_DISCONNECTED'));
  await harness.service.check('0.7.0', harness.sender as never);
  await vi.advanceTimersByTimeAsync(10);
  expect(harness.service.getState()).toMatchObject({ phase: 'error' });
  expect(harness.updater.checkForUpdates).toHaveBeenCalledTimes(2);

  await harness.service.check('0.7.0', harness.sender as never);
  await vi.advanceTimersByTimeAsync(1000);

  expect(harness.updater.checkForUpdates).toHaveBeenCalledTimes(3);
  expect(harness.service.getState()).toMatchObject({ phase: 'error' });
});

it('leaves a scheduled retry alone when the same target is checked again', async () => {
  vi.useFakeTimers();
  const harness = createHarness({ retryDelaysMs: [10] });
  harness.updater.checkForUpdates.mockRejectedValueOnce(new Error('net::ERR_INTERNET_DISCONNECTED'));
  await harness.service.check('0.7.0', harness.sender as never);

  await expect(harness.service.check('0.7.0', harness.sender as never)).resolves.toMatchObject({ phase: 'pending-asset' });
  expect(harness.updater.checkForUpdates).toHaveBeenCalledTimes(1);
});

it('does not download a package again after its integrity check failed', async () => {
  const harness = createHarness();
  await harness.service.check('0.7.0', harness.sender as never);
  harness.rejectDownload(new Error('sha512 checksum mismatch'));
  await vi.waitFor(() => expect(harness.service.getState()).toMatchObject({ phase: 'error' }));

  await expect(harness.service.check('0.7.0', harness.sender as never)).resolves.toMatchObject({ phase: 'error' });
  expect(harness.updater.downloadUpdate).toHaveBeenCalledTimes(1);
});
