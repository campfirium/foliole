import { File } from 'node:buffer';

import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { EpubSplitOutline } from '../../lib/core/import/epub/epubSplitDepth';
import { renderWithLocalization } from '../shared/localization/testLocalization';
import type { ChooseEpubSplit, SelectedEpubSplitChoice } from '../shared/platform/import/selectedEpubImport';
import type { SelectedImportFile } from '../shared/platform/import/selectedImportFile';

import { CompanionCaptureSheet } from './CompanionCaptureSheet';

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

const outlines: EpubSplitOutline[] = [
  { depth: null, rows: [{ level: 1, title: 'Part', characters: 0 }, { level: 2, title: 'Chapter', characters: 12 }] },
  { depth: 1, rows: [{ level: 1, title: 'Part', characters: 0, autoSplit: true }, { level: 2, title: 'Chapter', characters: 12 }] }
];

function setup() {
  const answers: (SelectedEpubSplitChoice | null)[] = [];
  const onImportFile = vi.fn(async (_files: readonly SelectedImportFile[], _signal?: AbortSignal, choose?: ChooseEpubSplit) => {
    const choice = await choose!('Book.epub', outlines);
    answers.push(choice);
    return choice ? { nodeId: 'book' } : { cancelled: true as const };
  });
  function Surface() {
    const [open, setOpen] = useState(true);
    return <CompanionCaptureSheet draftScope="split-test" open={open} onOpenChange={setOpen} onSave={vi.fn()}
      onImportFile={onImportFile} onClipboardCreated={vi.fn()} />;
  }
  renderWithLocalization(<Surface />);
  fireEvent.change(screen.getByLabelText('Capture text'), { target: { value: 'Keep my draft' } });
  fireEvent.change(screen.getByLabelText('Upload File'), { target: { files: [new File(['book'], 'Book.epub')] } });
  return { answers };
}
const dialog = () => screen.findByRole('dialog', { name: 'Import EPUB' });

it('answers with the default split and the tapped reading mode', async () => {
  const { answers } = setup();
  const split = await dialog();
  expect(split).toHaveTextContent('Book.epub');
  expect(within(split).getAllByRole('listitem')).toHaveLength(2);
  fireEvent.click(within(split).getByRole('button', { name: /Free reading/ }));
  await waitFor(() => expect(split).not.toBeInTheDocument());
  expect(answers).toEqual([{ mode: 'free', splitDepth: null }]);
});

it('asks again before importing what is too long, and can go back to choose', async () => {
  const { answers } = setup();
  const split = await dialog();
  fireEvent.click(within(split).getByRole('radio', { name: 'Level 1' }));
  expect(within(split).getByRole('status')).toHaveTextContent('Too long to split only at Level 1.');
  fireEvent.click(within(split).getByRole('button', { name: /Sequential reading/ }));
  expect(answers).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Choose again' }));
  expect(screen.queryByRole('button', { name: 'Import anyway' })).toBeNull();
  fireEvent.click(within(split).getByRole('button', { name: /Sequential reading/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Import anyway' }));
  await waitFor(() => expect(answers).toEqual([{ mode: 'sequential', splitDepth: 1 }]));
});

it('brings the capture sheet back with its draft when the book is cancelled', async () => {
  const { answers } = setup();
  fireEvent.click(within(await dialog()).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.getByLabelText('Capture text')).toHaveValue('Keep my draft'));
  expect(answers).toEqual([null]);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('lets Escape, which system back sends, leave the confirmation before cancelling', async () => {
  const { answers } = setup();
  const split = await dialog();
  fireEvent.click(within(split).getByRole('radio', { name: 'Level 1' }));
  fireEvent.click(within(split).getByRole('button', { name: /Free reading/ }));
  fireEvent.keyDown(split, { key: 'Escape' });
  expect(screen.queryByRole('button', { name: 'Import anyway' })).toBeNull();
  expect(answers).toEqual([]);
  fireEvent.keyDown(split, { key: 'Escape' });
  await waitFor(() => expect(answers).toEqual([null]));
});
