/** A chapter's title sticks to the top while its sections scroll by, so the chapter itself tells where it starts. */
function findCurrent(board: HTMLElement) {
  return board.querySelector<HTMLElement>('.structure-card[aria-current]')
    ?? board.querySelector<HTMLElement>('.structure-chapter[data-current]')?.closest<HTMLElement>('.structure-lane')
    ?? null;
}

function isInView(board: HTMLElement, current: HTMLElement) {
  const view = board.parentElement!.getBoundingClientRect();
  const isLane = current.classList.contains('structure-lane');
  const { bottom } = (isLane ? current.querySelector('.structure-chapter')! : current).getBoundingClientRect();
  const head = isLane ? 0 : current.closest('.structure-lane')?.querySelector('.structure-chapter')?.getBoundingClientRect().height ?? 0;
  return current.getBoundingClientRect().top >= view.top + head && bottom <= view.bottom;
}

/** Follows the caret in the text by lining the section up with the top of the board; one picked on the board moves as little as it can. */
export function showCurrentStructureCard(board: HTMLElement, isPicked: boolean) {
  const current = findCurrent(board);
  if (!current) return;
  if (isPicked) current.scrollIntoView({ block: 'nearest' });
  else if (!isInView(board, current)) current.scrollIntoView({ block: 'start' });
}
