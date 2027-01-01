import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { KindleBookImportDialog } from './KindleBookImportDialog';
import { requestKindleBookImport, requestKindleLink, useKindleImportState } from './kindleImportRequest';
import { KindleLinkDialog } from './KindleLinkDialog';
import { useKindleImportRequests } from './useKindleImportRequests';

const mocks = vi.hoisted(() => ({
  importOriginal: vi.fn(), link: vi.fn(), list: vi.fn(), notice: vi.fn(), open: vi.fn(), originals: vi.fn(), preview: vi.fn(), refresh: vi.fn(),
  release: vi.fn(), run: vi.fn()
}));
vi.mock('../../shared/ui/AppRuntimeNotice', () => ({ showAppRuntimeNotice: mocks.notice }));
vi.mock('../../store/workspaceNodePreparation', () => ({ openWorkspaceNodeWithPreparedDocument: mocks.open }));
vi.mock('../../store/workspaceStore', () => ({ useWorkspaceStore: { getState: () => ({ activeNodeId: 'kindle' }) } }));
vi.mock('../../store/workspaceRefreshScheduler', () => ({ refreshWorkspaceState: mocks.refresh }));
vi.mock('../../shared/platform/import/highlightImportRuntimeRepository', () => ({ releaseRuntimeHighlightImportSource: mocks.release }));
vi.mock('../../shared/platform/import/kindleImportRuntimeRepository', () => ({
  listRuntimeKindleLinkOriginals: mocks.originals, loadRuntimeKindleImportBooks: mocks.list, previewRuntimeKindleLink: mocks.preview,
  runRuntimeKindleBookImport: mocks.run, runRuntimeKindleLink: mocks.link
}));

const saveDraft = vi.fn(async () => true);
const books = [
  { author: 'Lee', imported_before: false, index: 1, new_count: 42, title: 'Rivers' },
  { author: 'Ann Reed', imported_before: true, index: 0, new_count: 2, title: 'The Long Winter' }
];
const ready = { body_hash: 'hash', matched_count: 165, status: 'ready', title: 'The Long Winter', unmatched_count: 8 };

function Host() {
  useKindleImportRequests(saveDraft);
  return <><KindleBookImportDialog /><KindleLinkDialog importOriginal={mocks.importOriginal} /></>;
}
const button = (name: string) => screen.getByRole('button', { name });
const box = (name: string) => screen.getByRole('checkbox', { name });

async function openList(firstImport: boolean) {
  mocks.list.mockResolvedValue({ books, first_import: firstImport, source_id: 'source-1', status: 'ready' });
  renderWithLocalization(<Host />);
  act(() => requestKindleBookImport(['/My Clippings.txt']));
  await screen.findByRole('dialog');
}

async function openLink() {
  renderWithLocalization(<Host />);
  act(() => requestKindleLink('kindle', 'The Long Winter（Kindle）'));
  await screen.findByRole('radio', { name: 'The Long Winter' });
}

beforeEach(() => {
  vi.resetAllMocks();
  saveDraft.mockResolvedValue(true);
  mocks.refresh.mockResolvedValue(undefined);
  mocks.release.mockResolvedValue(undefined);
  mocks.preview.mockResolvedValue(ready);
  mocks.originals.mockResolvedValue([{ node_id: 'book', suggested: true, title: 'The Long Winter' }, { node_id: 'other', suggested: false, title: 'Rivers' }]);
  useKindleImportState.setState({ books: null, files: [], link: null });
});

it('selects every book the first time and imports the ones left selected', async () => {
  mocks.run.mockResolvedValue({ added_count: 2, book_count: 1, failed_titles: [], status: 'finished', too_long_count: 0 });
  await openList(true);
  expect(saveDraft).toHaveBeenCalledOnce();
  expect(box('Select all books')).toBeChecked();
  fireEvent.click(screen.getByText('Rivers'));
  expect(box('Rivers')).not.toBeChecked();
  fireEvent.click(button('Import'));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(mocks.run).toHaveBeenCalledWith({ bookIndexes: [0], sourceId: 'source-1' });
  expect(mocks.notice).toHaveBeenCalledWith('Highlights imported: 2. Books: 1.', 'success');
  expect(mocks.refresh.mock.invocationCallOrder[0]).toBeLessThan(mocks.notice.mock.invocationCallOrder[0]!);
});

it('selects only the books that were imported before the next time', async () => {
  await openList(false);
  expect(box('The Long Winter')).toBeChecked();
  expect(box('Rivers')).not.toBeChecked();
  expect(screen.queryByRole('checkbox', { name: 'Select all books' })).not.toBeInTheDocument();
  expect(screen.getByText('Only books with new highlights are shown.')).toBeInTheDocument();
  fireEvent.click(box('The Long Winter'));
  expect(button('Import')).toBeDisabled();
});

it('names the book that failed', async () => {
  mocks.run.mockResolvedValue({ added_count: 2, book_count: 1, failed_titles: ['Rivers'], status: 'finished', too_long_count: 0 });
  await openList(true);
  fireEvent.click(button('Import'));
  await waitFor(() => expect(mocks.notice).toHaveBeenCalledWith(
    'Could not import “Rivers”. Please try again. The other books were imported.', 'error'));
});

it('opens no window when the file has nothing new and goes on with the next file', async () => {
  mocks.list.mockResolvedValueOnce({ status: 'nothing_new' }).mockResolvedValue({ books, first_import: true, source_id: 'source-2', status: 'ready' });
  renderWithLocalization(<Host />);
  act(() => requestKindleBookImport(['/one.txt', '/two.txt']));
  await screen.findByRole('dialog');
  expect(mocks.notice).toHaveBeenCalledWith('No new highlights to import.', 'info');
  expect(mocks.list.mock.calls).toEqual([['/one.txt'], ['/two.txt']]);
});

it('links the suggested original after showing what matches', async () => {
  mocks.link.mockResolvedValue({ status: 'linked', topic_trashed: true });
  await openLink();
  fireEvent.click(button('Next'));
  expect(await screen.findByText('Matched: 165')).toBeInTheDocument();
  expect(screen.getByText('Not matched: 8')).toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  fireEvent.click(button('Link'));
  await waitFor(() => expect(mocks.notice).toHaveBeenCalledWith('Original book linked.', 'success'));
  expect(mocks.refresh.mock.invocationCallOrder[0]).toBeLessThan(mocks.notice.mock.invocationCallOrder[0]!);
  expect(mocks.open).toHaveBeenCalledWith('book', { forceLoad: true, keepWarm: true });
  expect(mocks.link).toHaveBeenCalledWith({ expectedBodyHash: 'hash', nodeId: 'kindle', originalNodeId: 'book' });
});

it('stays where it is when the Kindle topic is kept', async () => {
  mocks.link.mockResolvedValue({ status: 'linked', topic_trashed: false });
  await openLink();
  fireEvent.click(button('Next'));
  fireEvent.click(await screen.findByRole('button', { name: 'Link' }));
  await waitFor(() => expect(mocks.notice).toHaveBeenCalledWith('Original book linked.', 'success'));
  expect(mocks.open).not.toHaveBeenCalled();
});

it('warns and makes Cancel the main choice when nothing matches', async () => {
  mocks.preview.mockResolvedValue({ ...ready, matched_count: 0, unmatched_count: 173 });
  await openLink();
  fireEvent.click(button('Next'));
  expect(await screen.findByText(/No highlights could be found in the text/)).toBeInTheDocument();
  const actions = screen.getAllByRole('button').map(({ textContent }) => textContent);
  expect(actions.indexOf('Cancel')).toBeGreaterThan(actions.indexOf('Link'));
});

it('checks again when the original has changed meanwhile', async () => {
  mocks.link.mockResolvedValue({ status: 'target_changed' });
  await openLink();
  fireEvent.click(button('Next'));
  fireEvent.click(await screen.findByRole('button', { name: 'Link' }));
  expect(await screen.findByText('The content has just changed. Please check again before linking.')).toBeInTheDocument();
  expect(mocks.preview).toHaveBeenCalledTimes(2);
});

it('goes on with a book that was just imported', async () => {
  mocks.importOriginal.mockResolvedValue('imported');
  await openLink();
  fireEvent.click(button('Import Original Book File…'));
  expect(await screen.findByText('Matched: 165')).toBeInTheDocument();
  expect(mocks.preview).toHaveBeenCalledWith({ nodeId: 'kindle', originalNodeId: 'imported' });
});
