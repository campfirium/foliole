const EDGE = 16;
const WIDE = 660;
const TALL = 320;
const GAP = 10;

/** Covers the card, widening only for long text, and unfolds from it. */
export function placeStructureSectionEditor(surface: HTMLElement, id: string) {
  const scroller = surface.parentElement;
  const card = scroller?.querySelector<HTMLElement>(`.structure-card[data-structure-id="${CSS.escape(id)}"]`);
  if (!scroller || !card) return;
  const area = scroller.getBoundingClientRect();
  const from = card.getBoundingClientRect();
  const room = scroller.clientWidth - EDGE * 2;
  surface.style.width = `${from.width}px`;
  if (surface.offsetHeight > TALL) surface.style.width = `${Math.min(room, Math.max(from.width, Math.min(from.width * 2 + GAP, WIDE)))}px`;
  const left = from.left - area.left;
  surface.style.left = `${Math.max(EDGE, Math.min(left, scroller.clientWidth - EDGE - surface.offsetWidth))}px`;
  if (left < EDGE) surface.style.left = `${left}px`;
  surface.style.minHeight = `${from.height}px`;
  surface.style.top = `${from.top - area.top + scroller.scrollTop}px`;
  const isStill = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (!isStill) unfold(surface, from);
  surface.scrollIntoView({ behavior: isStill ? 'auto' : 'smooth', block: 'nearest' });
}

function unfold(surface: HTMLElement, from: DOMRect) {
  const box = surface.getBoundingClientRect();
  const inset = [0, box.right - from.right, box.bottom - from.bottom, from.left - box.left].map(edge => `${Math.max(0, edge)}px`).join(' ');
  surface.animate([{ clipPath: `inset(${inset} round 8px)` }, { clipPath: 'inset(-40px)' }], { duration: 160, easing: 'ease-out' });
}
