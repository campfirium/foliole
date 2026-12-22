import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({
  copy: vi.fn<(text: string) => Promise<void>>(async () => undefined),
  previous: vi.fn(async (): Promise<{ savedAt: string; bytes: number } | null> => null),
  reload: vi.fn(),
  supported: vi.fn(() => true),
  switchToEmpty: vi.fn()
}));

vi.mock('../shared/platform/companion/backupRestore/companionBackupRestoreRuntimeRepository', () => ({
  supportsCompanionBackupRestore: fixture.supported
}));
vi.mock('../shared/platform/companion/backupRestore/companionLibrarySetAsideRuntimeRepository', () => ({
  switchToEmptyCompanionLibrary: fixture.switchToEmpty
}));
vi.mock('../shared/platform/companion/runtime/textClipboard', () => ({ writeClipboardText: fixture.copy }));
vi.mock('./companionPreviousLibrary', async (importOriginal) => ({
  ...await importOriginal<typeof import('./companionPreviousLibrary')>(), readCompanionPreviousLibrary: fixture.previous
}));

import { AppConfirmationProvider } from '../shared/ui/AppConfirmationProvider';

import { CompanionLibraryFailureSurface } from './CompanionLibraryFailureSurface';
import { closeForCompanionLibrarySwitch, resetCompanionLibrarySwitchForTest } from './companionLibrarySwitch';
import { CompanionLibrarySwitchGate } from './CompanionLibrarySwitchGate';

const REASON = 'Companion database blocked: integrity';

function show(library = { hostName: 'Spare Phone', newerVersion: false }) {
  return render(<AppConfirmationProvider><CompanionLibrarySwitchGate onReopen={fixture.reload}>
    <CompanionLibraryFailureSurface library={library} reason={REASON} onRetry={fixture.reload} />
  </CompanionLibrarySwitchGate></AppConfirmationProvider>);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetCompanionLibrarySwitchForTest();
  fixture.supported.mockReturnValue(true);
  fixture.previous.mockResolvedValue(null);
  fixture.switchToEmpty.mockImplementation(({ close }: { close: (task: () => Promise<void>) => Promise<void> }) =>
    close(async () => undefined));
});

it('explains that the library is still there and keeps the internal reason for the copied diagnostics', async () => {
  show();
  const alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent('Your library can’t be opened');
  expect(alert).toHaveTextContent('Don’t uninstall Foliole or clear its app data');
  expect(alert).not.toHaveTextContent('blocked');
  fireEvent.click(screen.getByRole('button', { name: 'Copy diagnostics' }));
  expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  expect(fixture.copy.mock.calls[0]![0]).toContain(REASON);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(fixture.reload).toHaveBeenCalledOnce();
});

it('only asks for an update when the library is from a newer version', () => {
  show({ hostName: 'Spare Phone', newerVersion: true });
  expect(screen.getByRole('alert')).toHaveTextContent('Update Foliole');
  expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual(['Retry']);
});

it('does not mention an empty library where the app cannot make one', () => {
  fixture.supported.mockReturnValue(false);
  show();
  expect(screen.getByRole('alert')).not.toHaveTextContent('empty library');
  expect(screen.queryByRole('button', { name: 'Use an empty library…' })).not.toBeInTheDocument();
});

it('switches to an empty library only after the user confirms', async () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Use an empty library…' }));
  expect(await screen.findByText('Use an empty library?')).toBeInTheDocument();
  expect(screen.queryByText(/will be deleted/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await act(async () => undefined);
  expect(fixture.switchToEmpty).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Use an empty library…' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Use an empty library' }));
  await waitFor(() => expect(fixture.switchToEmpty).toHaveBeenCalledWith({
    close: closeForCompanionLibrarySwitch, hostName: 'Spare Phone', replacePrevious: false }));
});

it('names the earlier kept library before agreeing to delete it', async () => {
  fixture.previous.mockResolvedValue({ savedAt: '2026-11-21T08:30:00Z', bytes: 5 * 1024 * 1024 });
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Use an empty library…' }));
  expect(await screen.findByText(/about 5 MB\) will be deleted/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Use an empty library' }));
  await waitFor(() => expect(fixture.switchToEmpty).toHaveBeenCalledWith(expect.objectContaining({ replacePrevious: true })));
});

it('says the library is still there when the switch fails', async () => {
  fixture.switchToEmpty.mockImplementation(async ({ close }: { close: (task: () => Promise<void>) => Promise<void> }) => {
    await close(async () => undefined);
    throw new Error('restore_nothing_staged');
  });
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Use an empty library…' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Use an empty library' }));
  expect(await screen.findByText('Couldn’t switch library')).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('hasn’t been deleted');
  expect(screen.getByRole('alert')).not.toHaveTextContent('restore_nothing_staged');
  fireEvent.click(screen.getByRole('button', { name: 'Reopen Foliole' }));
  expect(fixture.reload).toHaveBeenCalledOnce();
});
