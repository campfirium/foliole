// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { LocalizationProvider } from '../../../shared/localization/LocalizationProvider';

import { EpubImportSplitDialog } from './EpubImportSplitDialog';

afterEach(cleanup);

const outlines = [
  { depth: null, rows: [{ characters: 0, level: 1, title: 'Part' }, { characters: 62000, level: 2, title: 'Chapter' }] },
  { depth: 1 as const, rows: [{ characters: 62009, level: 1, title: 'Part' }] }
];

it('shows the structure each split level produces and returns the chosen level with the reading mode', () => {
  const onSelect = vi.fn();
  render(
    <LocalizationProvider>
      <EpubImportSplitDialog fileName="book.epub" onClose={() => undefined} onSelect={onSelect} outlines={outlines} />
    </LocalizationProvider>
  );

  expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual(['Part', 'Chapter62,000']);

  fireEvent.click(screen.getByRole('radio', { name: 'Level 1' }));
  expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual(['Part62,009']);

  fireEvent.click(screen.getByRole('button', { name: /Sequential reading/ }));
  expect(onSelect).toHaveBeenCalledWith('sequential', 1);
});
