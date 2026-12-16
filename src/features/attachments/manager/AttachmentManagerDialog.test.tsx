import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../../shared/localization/testLocalization';

import { AttachmentManagerDialog } from './AttachmentManagerDialog';

const { listUsedAttachments } = vi.hoisted(() => ({ listUsedAttachments: vi.fn() }));
vi.mock('../../../shared/platform/desktop/attachmentListActions', () => ({ listUsedAttachments, openAttachmentFile: vi.fn() }));
const { runAttachmentMaintenance } = vi.hoisted(() => ({ runAttachmentMaintenance: vi.fn() }));
vi.mock('../../../shared/platform/attachments/attachmentMaintenance', () => ({ runAttachmentMaintenance }));
vi.mock('./attachmentFileLabel', () => ({ readAttachmentFileLabel: async () => ({ kind: 'unknown' }) }));

const MB = 1024 * 1024;

beforeEach(() => {
  runAttachmentMaintenance.mockReset();
  runAttachmentMaintenance.mockResolvedValue({ observationThreshold: 30, unreferenced: [
    { storageKey: 'old.pdf', sizeBytes: 12 * MB, observedDays: 30 },
    { storageKey: 'new.png', sizeBytes: 2 * MB, observedDays: 18 }
  ] });
  listUsedAttachments.mockReset();
  listUsedAttachments.mockResolvedValue([
    { storage_key: 'a.pdf', kind: 'pdf', name: 'Book.pdf', size_bytes: 38 * MB, topics: [{ node_id: 'book', path: ['Books', 'Cognition'] }] },
    { storage_key: 'b.jpg', kind: 'image', name: 'IMG_2041.jpg', size_bytes: 8 * MB, topics: [{ node_id: 'trip', path: ['Life', 'Travel'] }] }
  ]);
});

it('lists used attachments with path and size and opens a topic from its path', async () => {
  const onOpenNode = vi.fn();
  renderWithLocalization(<AttachmentManagerDialog onClose={vi.fn()} onOpenNode={onOpenNode} />);

  expect(await screen.findByText('Book.pdf')).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: /^All/ })).toHaveTextContent('46 MB');
  const rows = screen.getAllByRole('listitem');
  expect(within(rows[0]!).getByText('38 MB')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Books / Cognition' }));
  expect(onOpenNode).toHaveBeenCalledWith('book');
});

it('counts the selection and drops rows a tab hides', async () => {
  renderWithLocalization(<AttachmentManagerDialog onClose={vi.fn()} onOpenNode={vi.fn()} />);
  await screen.findByText('Book.pdf');

  fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
  expect(screen.getByText('2 selected · 46 MB')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: /^PDF/ }));
  expect(screen.getByText('1 selected · 38 MB')).toBeInTheDocument();
  expect(screen.queryByText('IMG_2041.jpg')).not.toBeInTheDocument();
});

it('lists unreferenced files with their status and moves only files past the threshold to the trash', async () => {
  renderWithLocalization(<AttachmentManagerDialog onClose={vi.fn()} onOpenNode={vi.fn()} />);
  await screen.findByText('Book.pdf');
  fireEvent.click(screen.getByRole('tab', { name: /^Unreferenced/ }));

  expect(screen.getByRole('tab', { name: /^Unreferenced/ })).toHaveTextContent('14 MB');
  expect(screen.getByText('Ready to clean up')).toBeInTheDocument();
  expect(screen.getByText('Ready in 12 days')).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: 'Select new.png' })).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
  expect(screen.getByText('1 selected · 12 MB')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Move to Trash' }));
  await waitFor(() => expect(runAttachmentMaintenance).toHaveBeenCalledWith({ action: 'trash-files', storageKeys: ['old.pdf'] }));
});
