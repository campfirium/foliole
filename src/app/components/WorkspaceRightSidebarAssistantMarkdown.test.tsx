import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { subscribeNodeLinkOpen } from '../../shared/platform/runtime/nodeLinkOpen';

import { WorkspaceRightSidebarAssistantMarkdown } from './WorkspaceRightSidebarAssistantMarkdown';

it('opens a Foliole link in the app and leaves web links and unknown schemes as they were', () => {
  const opened = vi.fn();
  const unsubscribe = subscribeNodeLinkOpen(opened);
  try {
    render(<WorkspaceRightSidebarAssistantMarkdown source="[Topic](foliole://node/node-1) [Site](https://example.com) [Bad](foliole://x)" />);

    expect(fireEvent.click(screen.getByRole('link', { name: 'Topic' }))).toBe(false);
    expect(opened).toHaveBeenCalledWith('node-1');
    expect(fireEvent.click(screen.getByRole('link', { name: 'Site' }))).toBe(true);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('link', { name: 'Bad' })).toBeNull();
  } finally {
    unsubscribe();
  }
});

function tableTexts(source: string) {
  const view = render(<WorkspaceRightSidebarAssistantMarkdown source={source} />);
  const texts = screen.getAllByRole('row').map((row) =>
    Array.from((row as HTMLTableRowElement).cells, (cell) => cell.textContent?.trim())
  );
  view.unmount();
  return texts;
}

it('keeps every table cell in its column when some cells are empty', () => {
  expect(tableTexts('| | Shelve | Dismiss |\n|---|---|---|\n| a |  | c |\n|  | b | |\n||b||')).toEqual([
    ['', 'Shelve', 'Dismiss'],
    ['a', '', 'c'],
    ['', 'b', ''],
    ['', 'b', '']
  ]);
});

it('keeps columns in tables written without outer pipes or with escaped pipes', () => {
  expect(tableTexts('a \\| b | | c\n---|---|---\n\\| |  | z\nx | | ')).toEqual([
    ['a | b', '', 'c'],
    ['|', '', 'z'],
    ['x', '']
  ]);
});
