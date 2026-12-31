/** Covers the card at its own width and grows only downwards. `onPlaced` runs before anything scrolls. */
export function placeStructureSectionEditor(surface: HTMLElement, id: string, onPlaced: () => void) {
  const scroller = surface.parentElement;
  const card = scroller?.querySelector<HTMLElement>(`.structure-card[data-structure-id="${CSS.escape(id)}"]`);
  if (!scroller || !card) return;
  const area = scroller.getBoundingClientRect();
  const from = card.getBoundingClientRect();
  surface.dataset.kind = card.dataset.kind;
  surface.style.width = `${from.width}px`;
  surface.style.left = `${from.left - area.left}px`;
  surface.style.minHeight = `${from.height}px`;
  surface.style.top = `${from.top - area.top + scroller.scrollTop}px`;
  onPlaced();
  const isStill = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (!isStill) unfold(surface, from);
  if (surface.offsetHeight <= scroller.clientHeight) surface.scrollIntoView({ behavior: isStill ? 'auto' : 'smooth', block: 'nearest' });
}

function unfold(surface: HTMLElement, from: DOMRect) {
  const below = Math.max(0, surface.getBoundingClientRect().bottom - from.bottom);
  if (below) surface.animate([{ clipPath: `inset(0 0 ${below}px round 8px)` }, { clipPath: 'inset(-48px)' }], { duration: 160, easing: 'ease-out' });
}
