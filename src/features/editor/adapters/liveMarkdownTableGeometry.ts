import type { EditorSelection } from './EditorAdapter';
import { MARKDOWN_TABLE_SOURCE_FROM_ATTRIBUTE } from './liveMarkdownTableSelection';

// CodeMirror cannot measure or paint inside a table widget, so source offsets are mapped through the cell text.
const MAPPED_SELECTOR = `[${MARKDOWN_TABLE_SOURCE_FROM_ATTRIBUTE}]`;
const READING_SELECTION_HIGHLIGHT = 'foliole-reading-selection';

interface MappedText {
  element: Element;
  from: number;
  text: Text;
}

function mappedTexts(root: Element): MappedText[] {
  return [...root.querySelectorAll(MAPPED_SELECTOR)].flatMap((element) => {
    const text = element.firstChild;
    return text instanceof Text
      ? [{ element, from: Number(element.getAttribute(MARKDOWN_TABLE_SOURCE_FROM_ATTRIBUTE)), text }]
      : [];
  });
}

function findMappedText(root: Element, position: number) {
  const texts = mappedTexts(root);
  return texts.find((entry) => position >= entry.from && position < entry.from + entry.text.length) ??
    texts.find((entry) => position === entry.from + entry.text.length) ?? null;
}

export function isPositionInRenderedTable(root: Element, position: number) {
  return [...root.querySelectorAll<HTMLElement>('.cm-md-table-widget')].some((table) =>
    position >= Number(table.dataset.mdTableFrom) && position <= Number(table.dataset.mdTableTo));
}

/** A range may be ordinary document text, or stay inside one table cell; it never ends part way into a table. */
export function canSelectSourceRange(root: Element, range: EditorSelection) {
  const cells = [range.from, range.to].map((position) => {
    if (!isPositionInRenderedTable(root, position)) return null;
    return findMappedText(root, position)?.element.closest('.cm-md-table-cell') ?? 'unmapped';
  });
  return cells[0] !== 'unmapped' && cells[0] === cells[1];
}

export function resolveRenderedTableCaretRect(root: Element, position: number) {
  const entry = findMappedText(root, position);
  if (!entry) return null;
  const range = root.ownerDocument.createRange();
  range.setStart(entry.text, position - entry.from);
  range.collapse(true);
  return range.getClientRects?.()[0] ?? null;
}

function distanceToSpan(value: number, start: number, end: number) {
  return value < start ? start - value : value > end ? value - end : 0;
}

/** Measures characters instead of hit testing, so a drag handle under the finger cannot hide the text. */
export function resolveRenderedTablePositionAtPoint(root: Element, clientX: number, clientY: number) {
  const cell = [...root.querySelectorAll('.cm-md-table-cell')].find((candidate) => {
    const rect = candidate.getBoundingClientRect();
    return clientX >= rect.left && clientX < rect.right && clientY >= rect.top && clientY < rect.bottom;
  });
  if (!cell) return null;
  const range = root.ownerDocument.createRange();
  let best: { position: number; line: number; column: number } | null = null;
  for (const entry of mappedTexts(cell)) {
    for (let offset = 0; offset < entry.text.length; offset += 1) {
      range.setStart(entry.text, offset);
      range.setEnd(entry.text, offset + 1);
      const rect = range.getClientRects?.()[0];
      if (!rect) continue;
      const line = distanceToSpan(clientY, rect.top, rect.bottom);
      const column = distanceToSpan(clientX, rect.left, rect.right);
      if (best && (line > best.line || (line === best.line && column >= best.column))) continue;
      best = { position: entry.from + offset + (clientX > (rect.left + rect.right) / 2 ? 1 : 0), line, column };
    }
  }
  return best?.position ?? null;
}

export function paintRenderedTableReadingSelection(root: Element, selection: EditorSelection | null) {
  const registry = globalThis.CSS?.highlights;
  if (!registry) return;
  const ranges = selection ? mappedTexts(root).flatMap((entry) => {
    const from = Math.max(selection.from - entry.from, 0);
    const to = Math.min(selection.to - entry.from, entry.text.length);
    if (from >= to) return [];
    const range = root.ownerDocument.createRange();
    range.setStart(entry.text, from);
    range.setEnd(entry.text, to);
    return [range];
  }) : [];
  if (ranges.length > 0) registry.set(READING_SELECTION_HIGHLIGHT, new Highlight(...ranges));
  else registry.delete(READING_SELECTION_HIGHLIGHT);
}
