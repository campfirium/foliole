import { STRUCTURE_LINES_ALL } from './structureViewLayout';

/** Padding, border, and the space between title and text. */
const CARD_FRAME = 27;

/**
 * Title and text share one line budget, so a longer title leaves fewer lines for the text. Measures first, then writes.
 * Every card is as tall as the budget, however little it holds, so the board stays even.
 */
export function shareStructureCardLines(board: HTMLElement, lines: number, lineHeight: number) {
  const total = lines + 1;
  const cards = [...board.querySelectorAll<HTMLElement>('.structure-card')].map(card => ({
    card,
    lead: card.querySelector<HTMLElement>('.structure-card-lead'), title: card.querySelector<HTMLElement>('h3, .structure-card-untitled')
  }));
  const isLimited = lines !== STRUCTURE_LINES_ALL;
  cards.forEach(({ title }) => title?.style.setProperty('-webkit-line-clamp', isLimited && lines > 0 ? String(total) : 'none'));
  const height = isLimited && lines > 0 ? `${total * lineHeight + CARD_FRAME}px` : '';
  cards.forEach(({ card }) => { card.style.minHeight = height; });
  if (!isLimited) return;
  const left = cards.map(({ title }) => title ? total - Math.round(title.clientHeight / lineHeight) : total);
  cards.forEach(({ lead }, index) => {
    if (!lead) return;
    lead.hidden = left[index]! < 1;
    lead.style.setProperty('-webkit-line-clamp', String(Math.max(1, left[index]!)));
  });
}
