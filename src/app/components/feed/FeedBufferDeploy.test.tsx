import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { FEED_BUFFER_DEPLOY_URL, generateFeedBufferToken } from '../../../../lib/core/feed/feedBufferRules';
import type { FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';

const VIEW: FeedBufferSettingsView = {
  backlog: false, cloudFailingSourceIds: [], enabled: false, hasToken: false, lastError: null, lastErrorKind: null, lastReceived: 0,
  lastRunAt: null, lastSyncAt: null, stalled: false, storageFull: false, url: ''
};
const { loadBufferSettings, openExternalUrl, saveBufferSettings } = vi.hoisted(() => ({
  loadBufferSettings: vi.fn(async () => VIEW),
  openExternalUrl: vi.fn(async () => undefined),
  saveBufferSettings: vi.fn(async () => ({ failure: null, view: VIEW }))
}));
vi.mock('../../../shared/platform/desktop/feedRepository', () => ({ getFeedRepository: () => ({ loadBufferSettings, saveBufferSettings }) }));
vi.mock('../../../shared/platform/runtimeExternalNavigation', () => ({ openExternalUrl }));

const { FeedBufferSection, FeedBufferStatus, useFeedBuffer } = await import('./FeedBufferSection');

function Section() {
  return <FeedBufferSection buffer={useFeedBuffer()} />;
}

const writeText = vi.fn(async () => undefined);
beforeEach(() => {
  writeText.mockClear();
  openExternalUrl.mockClear();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
});

it('makes a 48-character hex token from random bytes', () => {
  const token = generateFeedBufferToken((bytes) => bytes.fill(171));
  expect(token).toBe('ab'.repeat(24));
  expect(generateFeedBufferToken()).toMatch(/^[0-9a-f]{48}$/);
  expect(generateFeedBufferToken()).not.toBe(generateFeedBufferToken());
});

it('generates a token, copies it and shows it in the token field, ready to save', async () => {
  renderWithLocalization(<Section />);
  fireEvent.click(await screen.findByTestId('feed-buffer-generate-token'));
  const field = screen.getByTestId('feed-buffer-token') as HTMLInputElement;
  await waitFor(() => expect(field.value).toMatch(/^[0-9a-f]{48}$/));
  expect(field.type).toBe('text');
  expect(writeText).toHaveBeenCalledWith(field.value);
  expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(false);
});

it('opens Cloudflare’s deploy page for the Worker in docs/feed-buffer', async () => {
  renderWithLocalization(<Section />);
  fireEvent.click(await screen.findByTestId('feed-buffer-deploy'));
  expect(openExternalUrl).toHaveBeenCalledWith(FEED_BUFFER_DEPLOY_URL);
  expect(FEED_BUFFER_DEPLOY_URL).toBe('https://deploy.workers.cloudflare.com/?url=https://github.com/campfirium/foliole/tree/dev/docs/feed-buffer');
  expect(screen.getByText(/free GitHub account and a free Cloudflare account/)).toBeTruthy();
});

it('asks to deploy again when the Worker is an older version', () => {
  renderWithLocalization(<FeedBufferStatus locale="en" view={{
    ...VIEW, enabled: true, lastError: 'The buffer Worker is an older version (protocol 1); deploy it again.', lastErrorKind: 'outdated',
    lastSyncAt: '2026-12-08T12:00:00.000Z'
  }} />);
  expect(document.querySelector('[data-feed-buffer-status="failed"]')?.textContent).toMatch(/older version that this Foliole cannot use\. Deploy it again/);
});
