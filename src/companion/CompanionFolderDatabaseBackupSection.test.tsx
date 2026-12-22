import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { CompanionFolderBackupState } from '../../lib/platform/companionFolderBackupContract';

const fixture = vi.hoisted(() => {
  const state: CompanionFolderBackupState = { configured: true, directoryLabel: 'Documents/Backup', databaseSavedAt: null,
    phase: 'idle', errorMessage: null };
  const listeners = new Set<(event: { state: unknown }) => void>();
  return { state, listeners, automaticListeners: new Set<(enabled: boolean) => void>(), automatic: false, forget: vi.fn(), setAutomatic: vi.fn(), request: vi.fn(), port: {
    getState: vi.fn(async () => ({ ...state })),
    addListener: vi.fn(async (_: string, listener: (event: { state: unknown }) => void) => {
      listeners.add(listener);
      return { remove: async () => { listeners.delete(listener); } };
    })
  } };
});

beforeEach(() => {
  Object.assign(fixture.state, { configured: true, directoryLabel: 'Documents/Backup', databaseSavedAt: null,
    phase: 'idle', errorMessage: null, attachmentFilesPending: undefined, pendingItems: 1 });
  vi.clearAllMocks();
});

it('shows the last unfinished attachment result without presenting it as a complete backup', async () => {
  Object.assign(fixture.state, { phase: 'pending', databaseSavedAt: '2026-11-04T07:55:00Z',
    attachmentFilesPending: 2, errorMessage: 'attachments: Directory permission unavailable.' });
  const view = render(<CompanionFolderDatabaseBackupSection />);
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Attachment copy failed'));
  expect(screen.queryByText('All backed up')).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent("The backup folder can't be used (folder_backup_folder_unavailable)");
  expect(screen.getByRole('alert')).toHaveTextContent('Choose the backup folder again.');
  fireEvent.click(screen.getByRole('button', { name: 'Choose again…' }));
  await waitFor(() => expect(fixture.request).toHaveBeenCalledWith(true));
  view.unmount();
});
it.each([
  ['Backup interrupted. Use Back up now to retry.', 'pending', 'Backup failed: The backup was interrupted (folder_backup_interrupted)'],
  ['confirm write refused', 'failed', 'Library backup failed: Try backing up again (folder_backup_failed)']
] as const)('retries the same folder after a backup-stage error: %s', async (errorMessage, phase, shown) => {
  Object.assign(fixture.state, { phase, databaseSavedAt: '2026-11-04T07:55:00Z', attachmentFilesPending: 2, errorMessage });
  fixture.request.mockResolvedValue({ state: { ...fixture.state, phase: 'saved', errorMessage: null, pendingItems: 0, attachmentFilesPending: 0 } });
  const view = render(<CompanionFolderDatabaseBackupSection />);
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(shown));
  expect(screen.getByRole('status')).not.toHaveTextContent(errorMessage);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Choose again…' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));
  await waitFor(() => expect(fixture.request).toHaveBeenCalledWith(false));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('All backed up'));
  view.unmount();
});

it('asks to choose again when a retry reports the folder grant is gone, and keeps that after reopening', async () => {
  Object.assign(fixture.state, { phase: 'pending', errorMessage: 'Backup interrupted. Use Back up now to retry.' });
  const revoked = 'Permission Denial: reading com.android.externalstorage.ExternalStorageProvider requires that you obtain access';
  fixture.request.mockImplementationOnce(async () => {
    Object.assign(fixture.state, { phase: 'failed', errorMessage: revoked });
    throw new Error(revoked);
  });
  const first = render(<CompanionFolderDatabaseBackupSection />);
  fireEvent.click(await screen.findByRole('button', { name: 'Back up now' }));
  await waitFor(() => expect(fixture.request).toHaveBeenCalledWith(false));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Choose the backup folder again.'));
  first.unmount();
  const second = render(<CompanionFolderDatabaseBackupSection />);
  fireEvent.click(await screen.findByRole('button', { name: 'Choose again…' }));
  await waitFor(() => expect(fixture.request).toHaveBeenLastCalledWith(true));
  second.unmount();
});
vi.mock('../shared/platform/companion/folderBackup/companionAutomaticFolderBackup', () => ({
  getCompanionAutomaticFolderBackup: async () => fixture.automatic,
  setCompanionAutomaticFolderBackup: fixture.setAutomatic,
  clearCompanionFolderBackupDirectory: fixture.forget,
  subscribeCompanionAutomaticFolderBackup: (listener: (enabled: boolean) => void) => {
    fixture.automaticListeners.add(listener); return () => { fixture.automaticListeners.delete(listener); };
  }
}));
vi.mock('../shared/platform/companion/folderBackup/companionFolderBackupState', () => ({
  getCompanionFolderBackupState: async (state?: CompanionFolderBackupState) => state ?? fixture.port.getState(),
  subscribeCompanionFolderBackupWork: () => () => undefined
}));
vi.mock('../shared/platform/companion/folderBackup/companionFolderBackupRuntimeRepository', () => ({
  supportsCompanionFolderDatabaseBackup: () => true, getCompanionFolderBackupPort: () => fixture.port
}));
vi.mock('../shared/platform/companion/folderBackup/companionFolderBackup', () => ({ backUpCompanionDatabase: fixture.request }));

import { CompanionFolderDatabaseBackupSection } from './CompanionFolderDatabaseBackupSection';

it('retains working state across leaving and returning, then receives the actual completion without reopening settings', async () => {
  fixture.request.mockImplementation(() => {
    fixture.state.phase = 'working';
    return new Promise(() => undefined);
  });
  const first = render(<CompanionFolderDatabaseBackupSection />);
  await screen.findByText('Documents/Backup');
  fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));
  await waitFor(() => expect(fixture.request).toHaveBeenCalled());
  first.unmount();
  const second = render(<CompanionFolderDatabaseBackupSection />);
  await screen.findByText('Documents/Backup');
  const working = screen.getByRole('button', { name: 'Backing up…' });
  expect(working).toBeDisabled();
  // The in-progress button carries the shared spinner like every other running action.
  expect(working).toHaveAttribute('aria-busy', 'true');
  expect(working.querySelector('.animate-spin')).not.toBeNull();
  const completed: CompanionFolderBackupState = { ...fixture.state, phase: 'saved', pendingItems: 0, databaseSavedAt: '2026-11-04T07:55:00Z' };
  act(() => { for (const listener of fixture.listeners) listener({ state: completed }); });
  expect(screen.getByRole('button', { name: 'Back up now' })).toBeEnabled();
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('All backed up'));
  expect(screen.queryByText(/2026/)).not.toBeInTheDocument();
  second.unmount();
  await waitFor(() => expect(fixture.listeners.size).toBe(0));
});

it('keeps automatic backup separate from folder authorization and lets it be disabled during a backup', async () => {
  fixture.automatic = false;
  const view = render(<CompanionFolderDatabaseBackupSection />);
  const toggle = await screen.findByRole('switch', { name: 'Automatic backup' });
  await waitFor(() => expect(toggle).toBeEnabled()); expect(toggle).not.toBeChecked();
  expect(fixture.setAutomatic).not.toHaveBeenCalled();
  fireEvent.click(toggle); await waitFor(() => expect(fixture.setAutomatic).toHaveBeenCalledWith(true));
  await waitFor(() => expect(toggle).toBeChecked());
  act(() => { for (const listener of fixture.listeners) listener({ state: { ...fixture.state, phase: 'working' } }); });
  expect(toggle).toBeEnabled(); fireEvent.click(toggle);
  await waitFor(() => expect(fixture.setAutomatic).toHaveBeenLastCalledWith(false));
  await waitFor(() => expect(toggle).not.toBeChecked()); view.unmount();
});

it('shows only the current folder and change action, and closes without changing configuration', async () => {
  const view = render(<CompanionFolderDatabaseBackupSection />);
  fireEvent.click(await screen.findByRole('button', { name: 'Backup location Documents/Backup' }));
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('Documents/Backup');
  expect(within(dialog).queryByRole('button', { name: 'Stop using folder' })).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(fixture.request).not.toHaveBeenCalled();
  expect(fixture.forget).not.toHaveBeenCalled();
  view.unmount();
});

it.each([true, false])('sets up automatic backup from the unconfigured switch, configured=%s', async configured => {
  fixture.automatic = false;
  Object.assign(fixture.state, { configured: false, directoryLabel: null });
  fixture.request.mockResolvedValue({ state: { ...fixture.state, configured, directoryLabel: configured ? 'Documents/Backup' : null } });
  const view = render(<CompanionFolderDatabaseBackupSection />);
  const toggle = await screen.findByRole('switch', { name: 'Automatic backup' });
  await waitFor(() => expect(toggle).toBeEnabled());
  fireEvent.click(toggle);
  await waitFor(() => expect(fixture.request).toHaveBeenCalledWith(true));
  await waitFor(() => expect(toggle).toBeEnabled());
  if (configured) expect(fixture.setAutomatic).toHaveBeenCalledWith(true);
  else expect(fixture.setAutomatic).not.toHaveBeenCalled();
  view.unmount();
});

it('updates the automatic switch when the persisted setting changes outside this control', async () => {
  fixture.automatic = false;
  const view = render(<CompanionFolderDatabaseBackupSection />);
  const toggle = await screen.findByRole('switch', { name: 'Automatic backup' });
  await waitFor(() => expect(toggle).toBeEnabled()); expect(toggle).not.toBeChecked();
  act(() => { for (const listener of fixture.automaticListeners) listener(true); });
  expect(toggle).toBeChecked(); view.unmount();
});

it('keeps the remaining work visible in both modes and separates location details from choosing a folder', async () => {
  fixture.automatic = false;
  Object.assign(fixture.state, { pendingItems: 3, databaseSavedAt: '2026-11-04T07:55:00Z' });
  const view = render(<CompanionFolderDatabaseBackupSection />);
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Pending manual backup: 3'));
  act(() => { for (const listener of fixture.automaticListeners) listener(true); });
  expect(screen.getByRole('status')).toHaveTextContent('Pending automatic backup: 3');
  fireEvent.click(screen.getByRole('button', { name: 'Backup location Documents/Backup' }));
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('Documents/Backup');
  expect(fixture.request).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Change location…' }));
  await waitFor(() => expect(fixture.request).toHaveBeenCalledWith(true));
  view.unmount();
});

it('offers to replace a backup this library does not own instead of only asking for another folder', async () => {
  const other = 'This folder already contains an unrecognized backup file. Choose another folder.';
  fixture.request.mockImplementationOnce(async () => { throw new Error(other); });
  fixture.request.mockResolvedValueOnce({ state: { ...fixture.state, phase: 'saved', errorMessage: null, pendingItems: 0 } });
  const view = render(<CompanionFolderDatabaseBackupSection />);
  fireEvent.click(await screen.findByRole('button', { name: 'Back up now' }));
  expect(await screen.findByRole('dialog')).toHaveTextContent('This folder has another backup');
  expect(fixture.request).toHaveBeenCalledTimes(1);
  // Cancelling keeps a plain explanation, not the native message, and the row asks again.
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('This folder has another backup'));
  expect(screen.queryByText(/unrecognized backup file/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByTestId('companion-database-backup'));
  expect(fixture.request).toHaveBeenCalledTimes(1);
  fireEvent.click(await screen.findByTestId('companion-backup-replace'));
  await waitFor(() => expect(fixture.request).toHaveBeenLastCalledWith(false, { replaceExisting: true }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('All backed up'));
  view.unmount();
});

it.each([
  ['cannot write /storage/emulated/0/Private/Foliole.sqlite: No space left on device',
    'Library backup failed: Not enough storage space (folder_backup_no_space)'],
  ['attachments: /private/var/mobile/Private/Attachments/a.pdf could not be copied',
    'Attachment copy failed: Try backing up again (folder_backup_failed)']
])('names the failed step without the native message, also after reopening: %s', async (errorMessage, shown) => {
  Object.assign(fixture.state, { phase: 'failed', errorMessage });
  for (let opening = 0; opening < 2; opening += 1) {
    const view = render(<CompanionFolderDatabaseBackupSection />);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(shown));
    expect(document.body.textContent).not.toMatch(/Private|sqlite|\.pdf|cannot write|could not be copied/);
    view.unmount();
  }
});
