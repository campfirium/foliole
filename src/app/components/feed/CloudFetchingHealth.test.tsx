import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { CloudFetchingSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';

const { updateSubscription } = vi.hoisted(() => ({ updateSubscription: vi.fn(async () => null) }));
vi.mock('../../../shared/platform/desktop/feedRepository', () => ({ getFeedRepository: () => ({ updateSubscription }) }));

const { CloudFetchingStatus } = await import('./CloudFetchingSection');
const { cloudFetchingCannotFetch, cloudFetchingNotices } = await import('./feedManagementModel');
const { FeedSubscriptionNotes } = await import('./FeedSubscriptionNotes');

function view(patch: Partial<CloudFetchingSettingsView> = {}): CloudFetchingSettingsView {
  return {
    backlog: false, cloudFailingSourceIds: [], enabled: true, hasToken: true, lastError: null, lastErrorKind: null, lastReceived: 3,
    lastRunAt: '2026-12-08T11:55:00.000Z', lastSyncAt: '2026-12-08T12:00:00.000Z', stalled: false, storageFull: false,
    url: 'https://buffer.example.workers.dev', ...patch
  };
}

function subscription(patch: Partial<FeedSubscription> = {}): FeedSubscription {
  return {
    allowPrivateNetwork: false, autoFullText: false, autoFullTextPaused: false, createdAt: '2026-12-01T00:00:00.000Z', etag: null,
    failureCount: 0, feedUrl: 'https://blocked.example/feed', gap: null, groupName: null, id: 'blocked', lastAttemptAt: '2026-12-08T11:00:00.000Z',
    lastError: null, lastModified: null, lastSuccessAt: '2026-12-08T11:00:00.000Z', localOnly: false, nextFetchAt: null,
    refreshIntervalMinutes: null, siteUrl: null, title: 'Blocked', ...patch
  } as FeedSubscription;
}

beforeEach(() => updateSubscription.mockClear());

it('lists what needs attention, most urgent first, and nothing while the buffer is off', () => {
  expect(cloudFetchingNotices(view({ backlog: true, stalled: true, storageFull: true }))).toEqual(['stalled', 'storageFull', 'backlog']);
  expect(cloudFetchingNotices(view({ backlog: true, enabled: false, stalled: true }))).toEqual([]);
});

it('shows an edge error, a stopped buffer, a full one and a backlog under the last collection', () => {
  renderWithLocalization(<CloudFetchingStatus locale="en" view={view({
    backlog: true, lastError: 'Cloudflare answered HTTP 429 instead of the buffer.', lastErrorKind: 'edge', stalled: true, storageFull: true
  })} />);
  expect(screen.getByText(/Cloudflare.*(?:unavailable|instead of the Worker)|Cloud Fetching is unavailable/)).toBeTruthy();
  expect(document.querySelector('[data-cloud-fetching-notice="stalled"]')?.textContent).toMatch(/since .*\d{1,2}:\d{2}/);
  expect(document.querySelector('[data-cloud-fetching-notice="storageFull"]')?.textContent).toMatch(/nearly full/);
  expect(document.querySelector('[data-cloud-fetching-notice="backlog"]')?.textContent).toMatch(/waiting in the cloud/);
});

it('marks a feed only when the buffer keeps failing on it and this computer fetches it fine', () => {
  const health = view({ cloudFailingSourceIds: ['blocked'] });
  expect(cloudFetchingCannotFetch(subscription(), health)).toBe(true);
  expect(cloudFetchingCannotFetch(subscription({ lastError: 'HTTP 403' }), health)).toBe(false);
  expect(cloudFetchingCannotFetch(subscription({ lastSuccessAt: null }), health)).toBe(false);
  expect(cloudFetchingCannotFetch(subscription({ localOnly: true }), health)).toBe(false);
  expect(cloudFetchingCannotFetch(subscription(), view({ cloudFailingSourceIds: ['blocked'], enabled: false }))).toBe(false);
  expect(cloudFetchingCannotFetch(subscription({ id: 'other' }), health)).toBe(false);
});

it('keeps a feed the buffer cannot fetch on this computer in one click', async () => {
  renderWithLocalization(<FeedSubscriptionNotes cloudFetchingView={view({ cloudFailingSourceIds: ['blocked'] })} subscription={subscription()} />);
  expect(document.querySelector('[data-feed-status="buffer-cannot-fetch"]')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Fetch on this computer only' }));
  await waitFor(() => expect(updateSubscription).toHaveBeenCalledWith('blocked', { localOnly: true }));
});
