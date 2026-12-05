import type { EditorSelection } from './EditorAdapter';

export const MARKDOWN_TABLE_SOURCE_FROM_ATTRIBUTE = 'data-md-src-from';

/** null: the selection is not table text; 'unmappable': table text that cannot be placed in the source exactly. */
export type RenderedTableSelection = EditorSelection | 'unmappable' | null;

interface SelectedText {
  cell: Element | null;
  from: number;
  node: Text;
  to: number;
}

function closestWithin(root: Element, node: Node, selector: string) {
  const element = node instanceof Element ? node : node.parentElement;
  const match = element?.closest(selector) ?? null;
  return match && root.contains(match) ? match : null;
}

function collectSelectedText(root: Element, range: Range): SelectedText[] {
  const container = range.commonAncestorContainer;
  const walker = root.ownerDocument.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const selected: SelectedText[] = [];
  for (let node = container instanceof Text ? container : walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    if (!range.intersectsNode(text)) continue;
    const from = text === range.startContainer ? range.startOffset : 0;
    const to = text === range.endContainer ? range.endOffset : text.length;
    if (!text.data.slice(from, to).trim()) continue;
    selected.push({ cell: closestWithin(root, text, '.cm-md-table-cell'), from, node: text, to });
  }
  return selected;
}

function resolveSourcePosition(root: Element, node: Text, offset: number) {
  const mapped = closestWithin(root, node, `[${MARKDOWN_TABLE_SOURCE_FROM_ATTRIBUTE}]`);
  return mapped ? Number(mapped.getAttribute(MARKDOWN_TABLE_SOURCE_FROM_ATTRIBUTE)) + offset : null;
}

export function resolveRenderedTableSelection(root: Element): RenderedTableSelection {
  const selection = root.ownerDocument.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return null;
  const { anchorNode, focusNode } = selection;
  // A drag that starts and ends outside a table covers it as ordinary document text.
  if (![anchorNode, focusNode].some((node) => node && closestWithin(root, node, '.cm-md-table-widget'))) return null;
  const selected = collectSelectedText(root, selection.getRangeAt(0));
  const first = selected[0];
  const last = selected[selected.length - 1];
  if (!first || !last || !selected.some((entry) => entry.cell)) return null;
  if (!first.cell || selected.some((entry) => entry.cell !== first.cell)) return 'unmappable';
  const from = resolveSourcePosition(root, first.node, first.from);
  const to = resolveSourcePosition(root, last.node, last.to);
  return from === null || to === null || from >= to ? 'unmappable' : { from, to };
}

export function resolveRenderedTablePositionAtPoint(root: Element, clientX: number, clientY: number) {
  const target = root.ownerDocument.elementFromPoint?.(clientX, clientY);
  const mapped = target ? closestWithin(root, target, `[${MARKDOWN_TABLE_SOURCE_FROM_ATTRIBUTE}]`) : null;
  return mapped ? Number(mapped.getAttribute(MARKDOWN_TABLE_SOURCE_FROM_ATTRIBUTE)) : null;
}

export function isPositionInRenderedTable(root: Element, position: number) {
  return [...root.querySelectorAll<HTMLElement>('.cm-md-table-widget')].some((table) =>
    position >= Number(table.dataset.mdTableFrom) && position <= Number(table.dataset.mdTableTo));
}
