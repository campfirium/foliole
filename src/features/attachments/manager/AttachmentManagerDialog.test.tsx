import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../../shared/localization/testLocalization';

import { AttachmentManagerDialog } from './AttachmentManagerDialog';

const { listUsedAttachments } = vi.hoisted(() => ({ listUsedAttachments: vi.fn() }));
vi.mock('../../../shared/platform/desktop/attachmentListActions', () => ({ listUsedAttachments, openAttachmentFile: vi.fn() }));
const { runAttachmentMaintenance } = vi.hoisted(() => ({ runAttachmentMaintenance: vi.fn() }));
vi.mock('../../../shared/platform/attachments/attachmentMaintenance', () => ({ runAttachmentMaintenance }));
vi.mock('./attachmentFileLabel', () => ({
  cachedAttachmentFileLabel: () => undefined, loadAttachmentFileLabel: async () => ({ kind: 'unknown' })
}));

const MB = 1024 * 1024;
let unreferenced: Array<{ storageKey: string; sizeBytes: number; observedDays: number }> = [];

beforeEach(() => {
  runAttachmentMaintenance.mockReset();
  unreferenced = [
    { storageKey: 'old.pdf', sizeBytes: 12 * MB, observedDays: 30 },
    { storageKey: 'new.png', sizeBytes: 2 * MB, observedDays: 18 }
  ];
  runAttachmentMaintenance.mockImplementation(async (request: { action: string; storageKeys?: string[] }) => {
    if (request.action !== 'delete-files') return { unreferenced };
    const kept: string[] = request.storageKeys!.filter(key => key === 'old.pdf');
    unreferenced = unreferenced.filter(file => kept.includes(file.storageKey) || !request.storageKeys!.includes(file.storageKey));
    return { deleted: request.storageKeys!.filter(key => !kept.includes(key)), kept };
  });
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

it('lists unreferenced files with days unused and deletes chosen ones only after confirmation', async () => {
  renderWithLocalization(<AttachmentManagerDialog onClose={vi.fn()} onOpenNode={vi.fn()} />);
  await screen.findByText('Book.pdf');
  fireEvent.click(screen.getByRole('tab', { name: /^Unreferenced/ }));

  expect(screen.getByRole('tab', { name: /^Unreferenced/ })).toHaveTextContent('14 MB');
  expect(screen.getByText('18 days')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Delete…' })).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
  expect(screen.getByText('2 selected · 14 MB')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Delete…' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete files (2)?' });
  expect(dialog).toHaveTextContent('older backup');
  expect(runAttachmentMaintenance).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'delete-files' }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(runAttachmentMaintenance).toHaveBeenCalledWith({ action: 'delete-files', storageKeys: ['old.pdf', 'new.png'] }));
  expect(await screen.findByText(/Deleted: 1\. Kept because a topic uses them again: 1\./)).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByText('new.png')).not.toBeInTheDocument());
});

it('deletes a large selection in batches and writes pending editor text before each', async () => {
  unreferenced = Array.from({ length: 150 }, (_, index) => ({ storageKey: `${String(index).padStart(64, '0')}.png`, sizeBytes: 1024, observedDays: 3 }));
  let flushes = 0;
  const runtime = window as Window & { __folioleFlushPendingEditorDraftBeforeClose?: () => Promise<boolean> };
  runtime.__folioleFlushPendingEditorDraftBeforeClose = async () => { flushes++; return true; };
  try {
    renderWithLocalization(<AttachmentManagerDialog onClose={vi.fn()} onOpenNode={vi.fn()} />);
    await screen.findByText('Book.pdf');
    fireEvent.click(screen.getByRole('tab', { name: /^Unreferenced/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
    const before = flushes;
    fireEvent.click(screen.getByRole('button', { name: 'Delete…' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Delete files (150)?' })).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Deleted: 150.')).toBeInTheDocument();
    const batches = runAttachmentMaintenance.mock.calls.map(([request]) => request)
      .filter((request: { action: string }) => request.action === 'delete-files');
    expect(batches.map((request: { storageKeys: string[] }) => request.storageKeys.length)).toEqual([100, 50]);
    expect(flushes - before).toBeGreaterThanOrEqual(2);
  } finally { delete runtime.__folioleFlushPendingEditorDraftBeforeClose; }
});

it('mounts only the rows near the viewport when the library holds thousands of attachments', async () => {
  listUsedAttachments.mockResolvedValue(Array.from({ length: 3000 }, (_, index) => ({
    storage_key: `${index}.pdf`, kind: 'pdf', name: `File ${index}.pdf`, size_bytes: (3000 - index) * 1024,
    topics: [{ node_id: `n${index}`, path: ['Books', `Topic ${index}`] }]
  })));
  renderWithLocalization(<AttachmentManagerDialog onClose={vi.fn()} onOpenNode={vi.fn()} />);

  // jsdom gives the list no height, so rows can come and go as the virtualizer settles; check them while they show.
  await waitFor(() => {
    const rows = document.querySelectorAll('[role=listitem]').length;
    expect(rows).toBeGreaterThan(0);
    expect(rows).toBeLessThan(60);
  });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
  expect(screen.getByText(/^3,?000 selected/)).toBeInTheDocument();
});

it('shows what happens to each kind of selected file and only the kinds selected', async () => {
  renderWithLocalization(<AttachmentManagerDialog onClose={vi.fn()} onOpenNode={vi.fn()} />);
  await screen.findByText('Book.pdf');

  fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
  fireEvent.click(screen.getByRole('button', { name: 'Compress…' }));
  let dialog = await screen.findByRole('dialog', { name: 'Compress 2 files' });
  expect(within(dialog).getByRole('heading', { name: '1 PDF' })).toBeInTheDocument();
  expect(within(dialog).getByRole('radio', { name: /Text layer only/ })).toBeInTheDocument();
  expect(within(dialog).getByRole('heading', { name: '1 image' })).toBeInTheDocument();
  expect(within(dialog).getByText(/Convert to WebP/)).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

  fireEvent.click(screen.getByRole('tab', { name: /^Images/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Compress…' }));
  dialog = await screen.findByRole('dialog', { name: 'Compress 1 image' });
  expect(within(dialog).queryByRole('heading', { name: /PDF/ })).not.toBeInTheDocument();
  expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument();
  expect(within(dialog).getByRole('heading', { name: '1 image' })).toBeInTheDocument();
});

it('writes pending editor text before reading which files are unused', async () => {
  const order: string[] = [];
  const runtime = window as Window & { __folioleFlushPendingEditorDraftBeforeClose?: () => Promise<boolean> };
  runtime.__folioleFlushPendingEditorDraftBeforeClose = async () => { order.push('flush'); return true; };
  const answer = runAttachmentMaintenance.getMockImplementation();
  runAttachmentMaintenance.mockImplementation(async (...args: [{ action: string }]) => { order.push('read'); return answer?.(...args); });
  try {
    renderWithLocalization(<AttachmentManagerDialog onClose={vi.fn()} onOpenNode={vi.fn()} />);
    await waitFor(() => expect(order).toEqual(['flush', 'read']));
  } finally { delete runtime.__folioleFlushPendingEditorDraftBeforeClose; }
});
