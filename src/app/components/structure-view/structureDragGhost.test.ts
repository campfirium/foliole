import { expect, it } from 'vitest';

import { createStructureGhost } from './structureDragGhost';

function createLane(cards: string) {
  const lane = document.createElement('section');
  lane.className = 'structure-lane';
  lane.innerHTML = `<div class="structure-chapter" data-structure-id="c"><h2>Chapter</h2></div>${cards}`;
  return lane;
}
const CARDS = `<div class="structure-grid"><div class="structure-group">
  <div class="structure-card" data-structure-id="a">First</div><div class="structure-card" data-structure-id="b">Detail</div>
</div><div class="structure-card" data-structure-id="d">Last</div></div>`;
const textOf = (ghost: HTMLElement) => [ghost, ...ghost.querySelectorAll('*')]
  .flatMap(part => part.matches('.structure-card, h2') ? part.textContent : []).join(' ');

it('picks up everything that moves along, without leaving a second copy of any section to find', () => {
  const lane = createLane(CARDS);
  const card = (id: string) => lane.querySelector<HTMLElement>(`[data-structure-id=${id}]`)!;
  const chapter = createStructureGhost(card('c'), 'chapter', 800).ghost;
  expect(textOf(chapter)).toBe('Chapter First Detail Last');
  expect(chapter.querySelector('[data-structure-id]')).toBeNull();
  expect(textOf(createStructureGhost(card('a'), 'section', 800).ghost)).toBe('First Detail');
  expect(textOf(createStructureGhost(card('b'), 'sub', 800).ghost)).toBe('Detail');
  expect(textOf(createStructureGhost(card('d'), 'section', 800).ghost)).toBe('Last');
});

it('picks up only the title of a folded chapter', () => {
  const lane = createLane('');
  const { ghost } = createStructureGhost(lane.querySelector<HTMLElement>('.structure-chapter')!, 'chapter', 800);
  expect(ghost).toHaveClass('structure-chapter', 'structure-ghost');
});
