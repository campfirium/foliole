import { STRUCTURE_LINES_ALL } from './structureViewLayout';

const LINE_HEIGHT = 19;

/** Title and text share one line budget, so a longer title leaves fewer lines for the text. Measures first, then writes. */
export function shareStructureCardLines(board: HTMLElement, lines: number) {
  const total = lines + 1;
  const cards = [...board.querySelectorAll<HTMLElement>('.structure-card')].map(card => ({
    lead: card.querySelector<HTMLElement>('.structure-card-lead'), title: card.querySelector<HTMLElement>('h3')
  }));
  const isLimited = lines !== STRUCTURE_LINES_ALL;
  cards.forEach(({ title }) => title?.style.setProperty('-webkit-line-clamp', isLimited && lines > 0 ? String(total) : 'none'));
  if (!isLimited) return;
  const left = cards.map(({ title }) => title ? total - Math.round(title.clientHeight / LINE_HEIGHT) : total);
  cards.forEach(({ lead }, index) => {
    if (!lead) return;
    lead.hidden = left[index]! < 1;
    lead.style.setProperty('-webkit-line-clamp', String(Math.max(1, left[index]!)));
  });
}
