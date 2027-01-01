import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { NativeHighlightImportPreview } from '../../../lib/platform/nativeHighlightImportContract';
import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { HighlightImportDialog } from './HighlightImportDialog';
import { requestHighlightImport, useHighlightImportState } from './highlightImportRequest';
import { useHighlightImportPicker } from './useHighlightImportPicker';

const { notice, pick, preview, release, run } = vi.hoisted(() => ({
  notice: vi.fn(), pick: vi.fn(), preview: vi.fn(), release: vi.fn(), run: vi.fn()
}));
vi.mock('../../shared/ui/AppRuntimeNotice', () => ({ showAppRuntimeNotice: notice }));
vi.mock('../../shared/platform/import/highlightImportRuntimeRepository', () => ({
  pickRuntimeHighlightImportSource: pick, previewRuntimeHighlightImport: preview,
  releaseRuntimeHighlightImportSource: release, runRuntimeHighlightImport: run
}));

const counts: NativeHighlightImportPreview = {
  already_imported_count: 30, body_hash: 'body-1', kept_note_count: 0, note_count: 0, same_place_count: 19,
  placed_count: 132, trashed_count: 0, unplaced_count: 8
};
const source = {
  books: [{ author: 'Ann Reed', highlight_count: 173, limit_reached_count: 0, title: 'The Long Winter' }, { author: null, highlight_count: 42, limit_reached_count: 12, title: 'Rivers' }],
  file_name: 'My Clippings.txt', source_id: 'source-1', suggested_book_index: 0 as number | null
};
const saveDraft = vi.fn(async () => true);

function Host() {
  useHighlightImportPicker(saveDraft);
  return <HighlightImportDialog />;
}

async function open(input: { counts?: Partial<NativeHighlightImportPreview>; suggested?: number | null } = {}) {
  pick.mockResolvedValue({ status: 'ready', source: { ...source, suggested_book_index: input.suggested === undefined ? 0 : input.suggested } });
  preview.mockResolvedValue({ status: 'ready', preview: { ...counts, ...input.counts } });
  renderWithLocalization(<Host />);
  act(() => requestHighlightImport('topic-1'));
  await screen.findByRole('dialog');
}

const button = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
  vi.resetAllMocks();
  saveDraft.mockResolvedValue(true);
  release.mockResolvedValue(undefined);
  useHighlightImportState.setState({ picking: null, request: null });
});

it('saves the draft before asking for the file and shows what the suggested book would add', async () => {
  pick.mockImplementation(async () => {
    expect(saveDraft).toHaveBeenCalledOnce();
    return { status: 'ready', source };
  });
  preview.mockResolvedValue({ status: 'ready', preview: counts });
  renderWithLocalization(<Host />);
  act(() => requestHighlightImport('topic-1'));
  expect(await screen.findByText('New highlights: 140')).toBeInTheDocument();
  expect(screen.getByText('Matched: 132. Not matched: 8')).toBeInTheDocument();
  expect(screen.getByText('30 already imported, left as they are')).toBeInTheDocument();
  expect(screen.getByText('19 left out, already covered by a longer highlight')).toBeInTheDocument();
  expect(run).not.toHaveBeenCalled();
});

it('imports only what was found once the unplaced ones are left out', async () => {
  run.mockResolvedValue({ status: 'imported', added_count: 132, note_count: 0, too_long_count: 1, unplaced_count: 0 });
  await open();
  await screen.findByText('New highlights: 140');
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(button('Import 132'));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(run).toHaveBeenCalledWith({ bookIndex: 0, expectedBodyHash: 'body-1', includeUnplaced: false, nodeId: 'topic-1', sourceId: 'source-1' });
  expect(notice).toHaveBeenCalledWith('Highlights imported: 132. Too long to import: 1.', 'success');
});

it('waits for a book when none matches the title', async () => {
  await open({ suggested: null });
  expect(preview).not.toHaveBeenCalled();
  expect(button('Import')).toBeDisabled();
  fireEvent.click(screen.getByRole('radio', { name: /Rivers/ }));
  await screen.findByText('New highlights: 140');
  expect(preview).toHaveBeenCalledWith({ bookIndex: 1, nodeId: 'topic-1', sourceId: 'source-1' });
  expect(screen.getByText(/^12 skipped: the publisher/)).toBeInTheDocument();
});

it('brings the suggested book into view and still closes where scrolling returns a promise', async () => {
  const scroll = vi.fn(() => Promise.resolve());
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scroll });
  try {
    await open();
    expect(scroll.mock.contexts).toEqual([screen.getByRole('radio', { name: /The Long Winter/ }).closest('label')]);
    fireEvent.click(button('Cancel'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  }
});

it('makes Cancel the main button when nothing was found in the text', async () => {
  await open({ counts: { placed_count: 0, unplaced_count: 173 } });
  expect(await screen.findByText('No highlights could be found in the text')).toBeInTheDocument();
  const names = screen.getAllByRole('button').map((element) => element.textContent);
  expect(names).toEqual(['Import 173 anyway', 'Cancel']);
  fireEvent.click(button('Cancel'));
  expect(release).toHaveBeenCalledWith('source-1');
  expect(run).not.toHaveBeenCalled();
});

it('asks to check the edition when a fifth or more was not found', async () => {
  await open({ counts: { placed_count: 113, unplaced_count: 60 } });
  expect(await screen.findByText(/^60 highlights could not be found in the text/)).toBeInTheDocument();
});

it('leaves nothing to import when everything is already there', async () => {
  await open({ counts: { placed_count: 0, unplaced_count: 0 } });
  expect(await screen.findByText('No new highlights.')).toBeInTheDocument();
  expect(button('Import')).toBeDisabled();
});

it('checks again instead of importing when the topic changed in the meantime', async () => {
  run.mockResolvedValue({ status: 'target_changed' });
  await open();
  await screen.findByText('New highlights: 140');
  preview.mockResolvedValue({ status: 'ready', preview: { ...counts, body_hash: 'body-2', placed_count: 100 } });
  fireEvent.click(button('Import 140'));
  expect(await screen.findByText('New highlights: 108')).toBeInTheDocument();
  expect(screen.getByText('This Topic has just changed. Please check again before importing.')).toBeInTheDocument();
});

it.each([
  ['not_clippings', 'This is not a My Clippings.txt file from a Kindle.'],
  ['target_unsupported', 'Highlights cannot be imported into this Topic.']
])('explains %s without opening the window, and can be asked again', async (status, text) => {
  pick.mockResolvedValue({ status });
  renderWithLocalization(<Host />);
  act(() => requestHighlightImport('topic-1'));
  await waitFor(() => expect(notice).toHaveBeenCalledWith(text, 'error'));
  await waitFor(() => expect(useHighlightImportState.getState().picking).toBeNull());
  act(() => requestHighlightImport('topic-1'));
  await waitFor(() => expect(pick).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('does not ask for a file while the draft cannot be saved', async () => {
  saveDraft.mockResolvedValue(false);
  renderWithLocalization(<Host />);
  act(() => requestHighlightImport('topic-1'));
  await waitFor(() => expect(notice).toHaveBeenCalledWith('Could not import highlights. Please try again.', 'error'));
  expect(pick).not.toHaveBeenCalled();
});
