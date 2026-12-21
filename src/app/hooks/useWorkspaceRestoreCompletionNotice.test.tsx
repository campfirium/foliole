import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../store/workspaceRestoreSession', () => ({ consumeWorkspaceRestoreCompletion: vi.fn() }));
vi.mock('../../shared/platform/desktop/attachmentsFolder', () => ({ openAttachmentsFolder: vi.fn() }));

import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { openAttachmentsFolder } from '../../shared/platform/desktop/attachmentsFolder';
import { AppConfirmationProvider } from '../../shared/ui/AppConfirmationProvider';
import { consumeWorkspaceRestoreCompletion } from '../../store/workspaceRestoreSession';

import { useWorkspaceRestoreCompletionNotice } from './useWorkspaceRestoreCompletionNotice';

function RestoredWorkspace({ hydrated }: { hydrated: boolean }) {
  useWorkspaceRestoreCompletionNotice(hydrated);
  return null;
}

beforeEach(() => vi.mocked(consumeWorkspaceRestoreCompletion).mockReset());

function renderHydrated() {
  const view = renderWithLocalization(<AppConfirmationProvider><RestoredWorkspace hydrated={false} /></AppConfirmationProvider>);
  view.rerender(<AppConfirmationProvider><RestoredWorkspace hydrated /></AppConfirmationProvider>);
}

it('waits for hydration and keeps successful restoration visible until dismissed', async () => {
  vi.mocked(consumeWorkspaceRestoreCompletion).mockReturnValueOnce({ fileName: 'selected.db', attachmentNotice: null }).mockReturnValue(null);
  const view = renderWithLocalization(<AppConfirmationProvider><RestoredWorkspace hydrated={false} /></AppConfirmationProvider>);
  expect(consumeWorkspaceRestoreCompletion).not.toHaveBeenCalled();
  view.rerender(<AppConfirmationProvider><RestoredWorkspace hydrated /></AppConfirmationProvider>);
  expect(await screen.findByRole('dialog')).toHaveTextContent('The backup selected.db has been restored.');
  view.rerender(<AppConfirmationProvider><div>Rebuilt workspace</div></AppConfirmationProvider>);
  expect(screen.getByRole('dialog')).toHaveTextContent('selected.db');
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('tells the user to copy attachment files when the backup came from another computer', async () => {
  vi.mocked(consumeWorkspaceRestoreCompletion)
    .mockReturnValueOnce({ fileName: 'selected.db', attachmentNotice: 'other_computer' }).mockReturnValue(null);
  renderHydrated();
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('The backup selected.db has been restored.');
  expect(dialog).toHaveTextContent('This backup was created on another computer. Backups do not include attachment files.');
  fireEvent.click(screen.getByRole('button', { name: 'Open Attachments Folder' }));
  await waitFor(() => expect(openAttachmentsFolder).toHaveBeenCalledOnce());
});

it('says the Attachments folder is empty without opening it unless asked', async () => {
  vi.mocked(openAttachmentsFolder).mockClear();
  vi.mocked(consumeWorkspaceRestoreCompletion)
    .mockReturnValueOnce({ fileName: 'selected.db', attachmentNotice: 'empty_folder' }).mockReturnValue(null);
  renderHydrated();
  expect(await screen.findByRole('dialog')).toHaveTextContent('The Attachments folder is empty.');
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(openAttachmentsFolder).not.toHaveBeenCalled();
});
