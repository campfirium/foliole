import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { DEFAULT_UPDATE_STATE } from '../../shared/platform/updateCheckModel';

import { WorkspaceWhatsNewAction } from './WorkspaceWhatsNewAction';

const mocks = vi.hoisted(() => ({ openExternalUrl: vi.fn(), version: '0.9.4' }));

vi.mock('../../shared/platform/appVersion', () => ({
  loadAppVersion: async () => mocks.version,
  useAppVersion: () => mocks.version
}));
vi.mock('../../shared/platform/runtimeExternalNavigation', () => ({ openExternalUrl: mocks.openExternalUrl }));
vi.mock(import('../../shared/platform/updateTarget'), async (importOriginal) => ({
  ...await importOriginal(),
  resolveRuntimeUpdateTarget: () => ({ architecture: 'arm64', platform: 'macos' })
}));

const release = (version: string, whatsNew: boolean) => ({
  platforms: ['macos'], url: `https://github.com/campfirium/foliole/releases/tag/v${version}`, version, ...(whatsNew ? { whatsNew } : {})
});

function seed(options: { lastCheckedAt?: string | null; marked?: string[]; reviewed?: string } = {}) {
  const marked = options.marked ?? ['0.9.3'];
  const notes = {
    '0.9.2': { notes: ['New', 'An old feature.'] },
    '0.9.3': { notes: ['New', 'Get the clipper (https://example.com/clipper).'] },
    '0.9.4': { notes: ['Fixed', 'A later fix.'] }
  };
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.updateCheckState, JSON.stringify({
    ...DEFAULT_UPDATE_STATE,
    cachedManifest: { releases: Object.keys(notes).map((version) => release(version, marked.includes(version))), schemaVersion: 1 },
    cachedReleaseNotes: { en: notes },
    lastCheckedAt: options.lastCheckedAt === undefined ? '2027-01-01T00:00:00.000Z' : options.lastCheckedAt,
    lastCheckStatus: 'current'
  }));
  if (options.reviewed) window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.whatsNewReviewedVersion, options.reviewed);
}

const button = () => screen.queryByRole('button', { name: "What's New" });

beforeEach(() => {
  window.localStorage.clear();
  mocks.openExternalUrl.mockReset();
});

it('hops once per launch and goes away for good only after it is opened', async () => {
  seed();
  const first = renderWithLocalization(<WorkspaceWhatsNewAction suppressed={false} />);
  expect(button()?.querySelector('.lucide-circle-letter-n')).toBeInTheDocument();
  expect(button()).toHaveClass('workspace-whats-new-hop');
  first.unmount();

  const second = renderWithLocalization(<WorkspaceWhatsNewAction suppressed={false} />);
  expect(button()).not.toHaveClass('workspace-whats-new-hop');
  fireEvent.click(button()!);

  expect(await screen.findByText('A later fix.')).toBeInTheDocument();
  expect(screen.queryByText('An old feature.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'https://example.com/clipper' }));
  expect(mocks.openExternalUrl).toHaveBeenCalledWith('https://example.com/clipper');
  await waitFor(() => expect(screen.queryByRole('button', { hidden: true, name: "What's New" })).not.toBeInTheDocument());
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
