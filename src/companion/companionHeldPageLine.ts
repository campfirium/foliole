import { companionPageViewport } from './companionPagedLines';

type HeldLine = { text: Text; offset: number; fromTop: number; scrollTop: number };

const held = new WeakMap<HTMLElement, HeldLine>();
const MOVED_PX = 1;

function characterRect(text: Text, offset: number) {
  const range = document.createRange();
  range.setStart(text, offset);
  range.setEnd(text, Math.min(text.length, offset + 1));
  return typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : null;
}

function firstTextBelow(node: Node, y: number): Text | null {
  if (node instanceof Text) {
    if (!node.data.trim()) return null;
    const last = characterRect(node, node.length - 1);
    return last && last.height > 0 && last.bottom > y + MOVED_PX ? node : null;
  }
  if (!(node instanceof Element)) return null;
  const rect = node.getBoundingClientRect();
  if (rect.height > 0 && rect.bottom <= y) return null;
  for (const child of Array.from(node.childNodes)) {
    const found = firstTextBelow(child, y);
    if (found) return found;
  }
  return null;
}

/** Remembers the line a page turn placed at the top of the page. */
export function holdCompanionPageLine(surface: HTMLElement) {
  held.delete(surface);
  const { top } = companionPageViewport(surface);
  const text = firstTextBelow(surface.querySelector('[data-companion-article-document]') ?? surface, top);
  if (!text) return;
  let offset = 0;
  let end = text.length - 1;
  while (offset < end) {
    const middle = Math.floor((offset + end) / 2);
    if ((characterRect(text, middle)?.bottom ?? 0) > top + MOVED_PX) end = middle;
    else offset = middle + 1;
  }
  const line = characterRect(text, offset);
  if (line) held.set(surface, { text, offset, fromTop: line.top - top, scrollTop: surface.scrollTop });
}

function heldLineShift(surface: HTMLElement, line: HeldLine) {
  const rect = line.text.isConnected && line.offset < line.text.length ? characterRect(line.text, line.offset) : null;
  return rect && rect.height > 0 ? rect.top - companionPageViewport(surface).top - line.fromTop : null;
}

/** The reader or a jump moved the page on, so its old first line no longer matters. */
export function releaseMovedCompanionPageLine(surface: HTMLElement) {
  const line = held.get(surface);
  if (!line || Math.abs(surface.scrollTop - line.scrollTop) < MOVED_PX) return;
  const shift = heldLineShift(surface, line);
  // The editor may correct the scroll position itself, which leaves the line where it was.
  if (shift !== null && Math.abs(shift) <= MOVED_PX) line.scrollTop = surface.scrollTop;
  else held.delete(surface);
}

/**
 * The editor estimates the height of text it has not drawn and corrects it just after a page turn. Without
 * this the first line of the new page slides up out of sight, and no page ever shows it.
 */
export function restoreCompanionPageLine(surface: HTMLElement) {
  releaseMovedCompanionPageLine(surface);
  const line = held.get(surface);
  if (!line) return;
  const shift = heldLineShift(surface, line);
  if (shift === null) held.delete(surface);
  else if (Math.abs(shift) > MOVED_PX) {
    surface.scrollTop += shift;
    line.scrollTop = surface.scrollTop;
  }
}
