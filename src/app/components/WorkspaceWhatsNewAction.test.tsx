import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { DEFAULT_UPDATE_STATE } from '../../shared/platform/updateCheckModel';

import { closeFeedView } from './feed/feedViewStore';
import { WorkspaceWhatsNewAction } from './WorkspaceWhatsNewAction';

const mocks = vi.hoisted(() => ({ version: '0.9.4' }));

vi.mock('../../shared/platform/appVersion', () => ({
  loadAppVersion: async () => mocks.version,
  useAppVersion: () => mocks.version
}));
vi.mock(import('../../shared/platform/updateTarget'), async (importOriginal) => ({
  ...await importOriginal(),
  resolveRuntimeUpdateTarget: () => ({ architecture: 'arm64', platform: 'macos' })
}));

const release = (version: string, whatsNew: boolean) => ({
  platforms: ['macos'], url: `https://github.com/campfirium/foliole/releases/tag/v${version}`, version, ...(whatsNew ? { whatsNew } : {})
});

function seed(options: { lastCheckedAt?: string | null; marked?: string[]; reviewed?: string } = {}) {
  const marked = options.marked ?? ['0.9.3'];
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.updateCheckState, JSON.stringify({
    ...DEFAULT_UPDATE_STATE,
    cachedManifest: { releases: ['0.9.2', '0.9.3', '0.9.4'].map((version) => release(version, marked.includes(version))), schemaVersion: 1 },
    lastCheckedAt: options.lastCheckedAt === undefined ? '2027-01-01T00:00:00.000Z' : options.lastCheckedAt,
    lastCheckStatus: 'current'
  }));
  if (options.reviewed) window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.whatsNewReviewedVersion, options.reviewed);
}

const button = () => screen.queryByRole('button', { name: "What's New" });

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => act(() => closeFeedView()));

it('hops once per launch and goes away for good once the opened view is left', () => {
  seed();
  const first = renderWithLocalization(<WorkspaceWhatsNewAction suppressed={false} />);
  expect(button()?.querySelector('.lucide-circle-letter-n')).toBeInTheDocument();
  expect(button()).toHaveClass('workspace-whats-new-hop');
  first.unmount();

  const second = renderWithLocalization(<WorkspaceWhatsNewAction suppressed={false} />);
  expect(button()).not.toHaveClass('workspace-whats-new-hop');
  fireEvent.click(button()!);

  // It stays as the way back while the view is showing.
  expect(button()).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(button()!);
  expect(button()).not.toBeInTheDocument();
  second.unmount();

  renderWithLocalization(<WorkspaceWhatsNewAction suppressed={false} />);
  expect(button()).not.toBeInTheDocument();
});

it('gives way to the update button', () => {
  seed();
  renderWithLocalization(<WorkspaceWhatsNewAction suppressed />);
  expect(button()).not.toBeInTheDocument();
});

it.each([
  ['a fresh installation', { lastCheckedAt: null }],
  ['releases without a mark', { marked: [] }],
  ['a marked release that was already reviewed', { reviewed: '0.9.3' }]
])('stays away for %s', (_case, options) => {
  seed(options);
  renderWithLocalization(<WorkspaceWhatsNewAction suppressed={false} />);
  expect(button()).not.toBeInTheDocument();
});
