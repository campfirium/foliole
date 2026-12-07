import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const updateCheckMock = vi.hoisted(() => ({
  resultStatus: 'current'
}));
const desktopUpdateMock = vi.hoisted(() => ({
  install: vi.fn(),
  state: { phase: 'not-applicable' as string, version: undefined as string | undefined }
}));

vi.mock('../../../../shared/platform/diagnosticBundle', () => ({
  copyDiagnosticReport: vi.fn()
}));

vi.mock('../../../../shared/platform/desktopUpdate', () => ({
  installDesktopUpdate: desktopUpdateMock.install,
  readDesktopUpdateState: () => desktopUpdateMock.state,
  subscribeDesktopUpdateState: () => () => undefined
}));

vi.mock('../../../../shared/platform/updateCheck', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../shared/platform/updateCheck')>();
  return {
    ...actual,
    checkForFolioleUpdates: vi.fn(async () => ({
      latestRelease: null,
      state: actual.readUpdateCheckState(),
      status: updateCheckMock.resultStatus
    }))
  };
});

import { NATIVE_COMMANDS } from '../../../../../lib/platform/nativeCommands';
import type { NativeInvoke } from '../../../../../lib/platform/nativeContract';
import { APP_COMMAND_IDS } from '../../../../shared/commands/ids';
import { APP_SETTINGS_STORAGE_KEYS } from '../../../../shared/config/appSettings';
import { APP_LANGUAGE_STORAGE_KEY } from '../../../../shared/localization/appLanguage';
import { renderWithLocalization } from '../../../../shared/localization/testLocalization';
import { checkForFolioleUpdates } from '../../../../shared/platform/updateCheck';

import { SettingsAboutSection } from './SettingsAboutSection';

beforeEach(() => {
  updateCheckMock.resultStatus = 'current';
  desktopUpdateMock.state = { phase: 'not-applicable', version: undefined };
  desktopUpdateMock.install.mockReset();
  window.localStorage.clear();
  window.localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'en');
  window.electronAPI = {
    invoke: vi.fn(async () => null) as unknown as NativeInvoke,
    onManagedInboxUpdated: () => () => undefined,
    onNativeMenuCommand: () => () => undefined,
    onSearchIndexRebuildStatus: () => () => undefined,
    onWindowResized: () => () => undefined
  };
});

it('runs support commands from About settings', async () => {
  const onRunSupportCommand = vi.fn();
  renderWithLocalization(<SettingsAboutSection onRunSupportCommand={onRunSupportCommand} />);

  expect(screen.getByRole('button', { name: /^GitHub$/ }).querySelector('svg')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'YouTube' }).querySelector('svg')).toBeInTheDocument();

  fireEvent.click(await screen.findByRole('button', { name: 'Check for Updates' }));
  expect(screen.getByText('Checking')).toBeInTheDocument();
  expect(screen.getByText('Checking for updates...')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Issues' }));
  fireEvent.click(screen.getByRole('button', { name: 'YouTube' }));
  fireEvent.focus(screen.getByRole('button', { name: 'Discussions' }));
  expect(await screen.findByRole('tooltip')).toHaveTextContent('Share ideas or ask questions.');
  fireEvent.blur(screen.getByRole('button', { name: 'Discussions' }));
  await waitFor(() => expect(screen.queryByText('Share ideas or ask questions.')).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: 'Send Feedback' }));
  const emailButton = screen.getByRole('button', { name: 'Email' });
  expect(emailButton).toHaveAttribute('title', 'hello@foliole.app');
  fireEvent.click(emailButton);
  fireEvent.focus(emailButton);

  const emailTooltip = await screen.findByRole('tooltip');
  expect(emailTooltip).toHaveTextContent('hello@foliole.app');
  expect(emailTooltip.closest<HTMLElement>('[data-side]')?.style.zIndex).toBe('var(--z-dropdown)');
  expect(checkForFolioleUpdates).toHaveBeenCalledWith({ force: true });
  expect(onRunSupportCommand).toHaveBeenNthCalledWith(1, APP_COMMAND_IDS.openGitHubIssues);
  expect(onRunSupportCommand).toHaveBeenNthCalledWith(2, APP_COMMAND_IDS.openYouTubePlaylist);
  expect(onRunSupportCommand).toHaveBeenNthCalledWith(3, APP_COMMAND_IDS.sendFeedback);
  expect(onRunSupportCommand).toHaveBeenNthCalledWith(4, APP_COMMAND_IDS.openSupportEmail);
});

it('opens the Foliole homepage from the About community section', async () => {
  window.localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'zh-Hans');
  renderWithLocalization(<SettingsAboutSection />);

  const community = within(screen.getByRole('region', { name: '社区入口区' }));
  expect(community.getByRole('heading', { name: '社区' })).toBeInTheDocument();
  expect(community.getByText('项目与社区入口。')).toBeInTheDocument();
  fireEvent.click(community.getByRole('button', { name: 'Homepage' }));

  await waitFor(() => expect(window.electronAPI?.invoke).toHaveBeenCalledWith(
    NATIVE_COMMANDS.openExternalUrl,
    { url: 'https://foliole.app/' }
  ));

  fireEvent.click(community.getByRole('button', { name: '许可证' }));

  await waitFor(() => expect(window.electronAPI?.invoke).toHaveBeenCalledWith(
    NATIVE_COMMANDS.openExternalUrl,
    { url: 'https://github.com/campfirium/foliole#license' }
  ));
});

it('opens update details when a manual update check finds an available release', async () => {
  updateCheckMock.resultStatus = 'available';
  desktopUpdateMock.state = { phase: 'idle', version: undefined };
  window.electronAPI!.invoke = vi.fn(async (command: string) =>
    command === NATIVE_COMMANDS.appGetVersion ? '0.7.0' : null
  ) as unknown as NativeInvoke;
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.updateCheckState, JSON.stringify({
    cachedManifest: {
      releases: [
        { date: '2026-06-14', platforms: ['windows'], url: 'https://github.com/campfirium/foliole/releases/tag/v0.7.1', version: '0.7.1' }
      ],
      schemaVersion: 1
    },
    cachedReleaseNotes: {
      en: {
        '0.7.1': { notes: ['Fixed', 'Imported PDFs can now be previewed and read normally.'] }
      }
    },
    dismissedVersion: null,
    lastCheckedAt: '2026-06-14T00:00:00.000Z',
    lastCheckStatus: 'available',
    lastSeenVersion: '0.7.1',
    latestReleaseUrl: 'https://github.com/campfirium/foliole/releases/tag/v0.7.1',
    latestVersion: '0.7.1'
  }));
  renderWithLocalization(<SettingsAboutSection />);

  expect(await screen.findByText('Version 0.7.0')).toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Check for Updates' }));

  expect(await screen.findByRole('dialog', { name: 'Update details' })).toBeInTheDocument();
  expect(screen.getByText('v0.7.1')).toBeInTheDocument();
  expect(screen.getByText('Fixed')).toBeInTheDocument();
});

it('does not require an explicit download action after the desktop updater confirms the gated release', () => {
  desktopUpdateMock.state = { phase: 'available', version: '0.6.6' };
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.updateCheckState, JSON.stringify({
    cachedManifest: { releases: [], schemaVersion: 1 },
    cachedReleaseNotes: null,
    dismissedVersion: null,
    lastCheckedAt: '2026-06-14T00:00:00.000Z',
    lastCheckStatus: 'available',
    lastSeenVersion: '0.6.6',
    latestReleaseUrl: 'https://github.com/campfirium/foliole/releases/tag/v0.6.6',
    latestVersion: '0.6.6'
  }));
  renderWithLocalization(<SettingsAboutSection />);

  expect(screen.queryByRole('button', { name: 'Download update' })).not.toBeInTheDocument();
});

it('uses the shared install command and disables it once restart begins', () => {
  desktopUpdateMock.state = { phase: 'ready', version: '0.7.3' };
  renderWithLocalization(<SettingsAboutSection />);

  fireEvent.click(screen.getByRole('button', { name: 'Restart and install' }));
  expect(desktopUpdateMock.install).toHaveBeenCalledTimes(1);
});

it('shows immediate restart feedback in About settings', () => {
  desktopUpdateMock.state = { phase: 'restarting', version: '0.7.3' };
  renderWithLocalization(<SettingsAboutSection />);

  expect(screen.getByText('Restarting')).toBeInTheDocument();
  expect(screen.getByText('Foliole is restarting to finish the update. This may take a moment.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Restarting… This may take a moment.' })).toBeDisabled();
});
