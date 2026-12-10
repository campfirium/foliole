import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { CLOUD_FETCHING_GUIDE_URL } from '../../../../lib/core/feed/cloudFetchingRules';
import type { CloudFetchingProgressEvent, CloudFetchingResult, CloudFetchingSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';

import { CloudFetchingSection, CloudFetchingStatus, useCloudFetching } from './CloudFetchingSection';

const EMPTY: CloudFetchingSettingsView = {
  backlog: false, cloudFailingSourceIds: [], enabled: false, hasToken: false, lastError: null, lastErrorKind: null, lastReceived: 0,
  lastRunAt: null, lastSyncAt: null, stalled: false, storageFull: false, url: ''
};
const MANAGED = { ...EMPTY, enabled: true, managed: true, hasToken: true, url: 'https://foliole-cloud-fetching.example.workers.dev' };

const mock = vi.hoisted(() => ({
  loadCloudFetchingSettings: vi.fn(),
  saveCloudFetchingSettings: vi.fn(),
  startCloudFetchingDeploy: vi.fn(),
  onCloudFetchingDeployProgress: vi.fn(),
  respondCloudFetchingDeploy: vi.fn(),
  cancelCloudFetchingDeploy: vi.fn(),
  openExternalUrl: vi.fn()
}));
vi.mock('../../../shared/platform/desktop/feedRepository', () => ({ getFeedRepository: () => mock }));
vi.mock('../../../shared/platform/runtimeExternalNavigation', () => ({ openExternalUrl: mock.openExternalUrl }));

function Section() {
  return <CloudFetchingSection buffer={useCloudFetching()} />;
}

let listener: (event: CloudFetchingProgressEvent) => void;
let finish: (result: CloudFetchingResult) => void;
const unsubscribe = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  mock.loadCloudFetchingSettings.mockResolvedValue(EMPTY);
  mock.onCloudFetchingDeployProgress.mockImplementation((handler) => {
    listener = handler;
    return unsubscribe;
  });
  mock.startCloudFetchingDeploy.mockImplementation(() => new Promise<CloudFetchingResult>((resolve) => { finish = resolve; }));
  mock.respondCloudFetchingDeploy.mockResolvedValue(true);
  mock.cancelCloudFetchingDeploy.mockImplementation(async () => { finish({ status: 'cancelled' }); return true; });
});

function progress(event: CloudFetchingProgressEvent) {
  act(() => listener(event));
}

function button(name: string) {
  return screen.getByRole('button', { name: (accessibleName) => accessibleName === name });
}

it('connects from the default card and opens manual setup only when requested', async () => {
  renderWithLocalization(<Section />);
  const connect = await screen.findByRole('button', { name: 'Connect Cloudflare' });
  expect(screen.getByRole('heading', { name: 'Cloud Fetching' })).toBeTruthy();
  const advanced = button('Manual connection (advanced)');
  expect(advanced.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByRole('textbox', { name: 'Worker address' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Deploy to Cloudflare' })).toBeNull();
  expect(screen.getByText(/Workers Paid may incur charges/)).toBeTruthy();

  fireEvent.click(connect);
  expect(mock.startCloudFetchingDeploy).toHaveBeenCalledExactlyOnceWith('connect');
  progress({ stage: 'authorizing' });
  expect(screen.getByRole('status').textContent).toMatch(/in your browser/);
  await act(async () => finish({ status: 'completed', view: { ...MANAGED, lastSyncAt: '2026-12-10T09:00:00.000Z' }, revocationFailed: false }));
  expect(button('Update cloud service')).toBeTruthy();
  expect(screen.getByText(MANAGED.url)).toBeTruthy();
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});

it('passes the selected account and edited subdomain through their current prompts', async () => {
  renderWithLocalization(<Section />);
  fireEvent.click(await screen.findByRole('button', { name: 'Connect Cloudflare' }));
  progress({ stage: 'needs-account', promptId: 'account', accounts: [{ id: 'a', name: 'Personal' }, { id: 'b', name: 'Other account' }] });
  expect(button('Continue')).toBeDisabled();
  fireEvent.change(screen.getByRole('combobox', { name: 'Cloudflare account' }), { target: { value: 'b' } });
  fireEvent.click(button('Continue'));
  expect(mock.respondCloudFetchingDeploy).toHaveBeenCalledWith({ kind: 'account', promptId: 'account', accountId: 'b' });

  progress({ stage: 'needs-subdomain', promptId: 'subdomain' });
  const prefix = screen.getByRole('textbox', { name: 'Workers subdomain prefix' }) as HTMLInputElement;
  expect(prefix.value).toMatch(/^foliole-[a-f0-9]{6}$/);
  fireEvent.change(prefix, { target: { value: 'taken' } });
  fireEvent.click(button('Continue'));
  progress({ stage: 'needs-subdomain', promptId: 'conflict', previous: 'taken', issue: 'subdomain-conflict' });
  expect(screen.getByRole('alert').textContent).toMatch(/prefix is taken/);
  expect(screen.getByRole('textbox', { name: 'Workers subdomain prefix' })).toHaveValue('taken');

  progress({ stage: 'needs-subdomain', promptId: 'terms', previous: 'available', issue: 'workers-terms' });
  fireEvent.click(button('Open Workers & Pages'));
  expect(mock.openExternalUrl).toHaveBeenCalledWith(expect.stringContaining('dash.cloudflare.com'));
  fireEvent.click(button('I’ve accepted the terms'));
  expect(mock.respondCloudFetchingDeploy).toHaveBeenLastCalledWith({ kind: 'subdomain', promptId: 'terms', subdomain: 'available' });
  await act(async () => finish({ status: 'completed', view: MANAGED, revocationFailed: false }));
});

it('keeps failure visible, allows a retry, and cancels the authorization in progress', async () => {
  renderWithLocalization(<Section />);
  fireEvent.click(await screen.findByRole('button', { name: 'Connect Cloudflare' }));
  await act(async () => finish({ status: 'failed', reason: 'oauth-permissions', revocationFailed: false }));
  expect(screen.getByRole('alert').textContent).toMatch(/Grant Foliole access to the account, Workers, and D1/);
  fireEvent.click(button('Connect Cloudflare'));
  await act(async () => fireEvent.click(button('Cancel')));
  expect(mock.cancelCloudFetchingDeploy).toHaveBeenCalledOnce();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(button('Connect Cloudflare')).toBeEnabled();
});

it('saves an advanced connection with its typed token and provides the CLI guide', async () => {
  mock.saveCloudFetchingSettings.mockResolvedValue({ failure: null, view: { ...MANAGED, managed: false, url: 'http://127.0.0.1:8787' } });
  renderWithLocalization(<Section />);
  await screen.findByRole('button', { name: 'Connect Cloudflare' });
  fireEvent.click(button('Manual connection (advanced)'));
  const address = screen.getByTestId('cloud-fetching-url');
  const token = screen.getByTestId('cloud-fetching-token') as HTMLInputElement;
  expect(token.type).toBe('password');
  fireEvent.change(address, { target: { value: 'http://127.0.0.1:8787' } });
  fireEvent.change(token, { target: { value: 'manual-token-123456' } });
  fireEvent.click(button('Save'));
  await waitFor(() => expect(mock.saveCloudFetchingSettings).toHaveBeenCalledWith({
    enabled: true, url: 'http://127.0.0.1:8787', token: 'manual-token-123456'
  }));
  fireEvent.click(button('Deployment guide'));
  expect(mock.openExternalUrl).toHaveBeenCalledWith(CLOUD_FETCHING_GUIDE_URL);
});

it('upgrades without exposing manual credentials and defaults removal to disconnect only', async () => {
  mock.loadCloudFetchingSettings.mockResolvedValue(MANAGED);
  renderWithLocalization(<Section />);
  fireEvent.click(await screen.findByRole('button', { name: 'Update cloud service' }));
  expect(mock.startCloudFetchingDeploy).toHaveBeenCalledWith('upgrade');
  await act(async () => finish({ status: 'completed', view: MANAGED, revocationFailed: false }));
  fireEvent.click(button('Remove cloud service'));
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  fireEvent.click(button('Disconnect'));
  expect(mock.startCloudFetchingDeploy).toHaveBeenLastCalledWith('disconnect');
  await act(async () => finish({ status: 'completed', view: EMPTY, revocationFailed: false }));
  expect(button('Connect Cloudflare')).toBeTruthy();
});

it('requires opting in before requesting deletion of cloud posts', async () => {
  mock.loadCloudFetchingSettings.mockResolvedValue(MANAGED);
  renderWithLocalization(<Section />);
  fireEvent.click(await screen.findByRole('button', { name: 'Remove cloud service' }));
  expect(screen.queryByRole('button', { name: 'Delete service and disconnect' })).toBeNull();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(screen.getByText(/posts still waiting in the cloud will be permanently deleted/i)).toBeTruthy();
  fireEvent.click(button('Delete service and disconnect'));
  expect(mock.startCloudFetchingDeploy).toHaveBeenLastCalledWith('delete');
  await act(async () => finish({ status: 'completed', view: EMPTY, revocationFailed: false }));
});

it('distinguishes managed and manual upgrades when collection finds an older protocol', () => {
  const outdated = { ...MANAGED, lastError: 'Older version', lastErrorKind: 'outdated' as const, lastSyncAt: '2026-12-08T12:00:00.000Z' };
  const { rerender } = renderWithLocalization(<CloudFetchingStatus locale="en" view={outdated} />);
  expect(screen.getByText(/Update the cloud service to resume syncing/)).toBeTruthy();
  rerender(<CloudFetchingStatus locale="en" view={{ ...outdated, managed: false }} />);
  expect(screen.getByText(/Update the Worker with Wrangler/)).toBeTruthy();
});
