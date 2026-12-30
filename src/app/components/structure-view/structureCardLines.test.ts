import { expect, it } from 'vitest';

import { shareStructureCardLines } from './structureCardLines';
import { STRUCTURE_LINES_ALL } from './structureViewLayout';

function createBoard() {
  const board = document.createElement('div');
  board.innerHTML = '<div class="structure-card"><h3>Title</h3><p class="structure-card-lead">Text</p></div><div class="structure-card"><h3>Empty</h3></div>';
  return { board, heights: () => [...board.querySelectorAll<HTMLElement>('.structure-card')].map(card => card.style.minHeight) };
}

it('makes every card as tall as the chosen number of lines', () => {
  const { board, heights } = createBoard();
  shareStructureCardLines(board, 9, 20);
  expect(heights()).toEqual(['227px', '227px']);
});

it('lets cards follow their content for full text and for titles only', () => {
  const { board, heights } = createBoard();
  for (const lines of [STRUCTURE_LINES_ALL, 0]) {
    shareStructureCardLines(board, 9, 20);
    shareStructureCardLines(board, lines, 20);
    expect(heights()).toEqual(['', '']);
  }
});
