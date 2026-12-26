import type { DefaultTreeAdapterTypes } from 'parse5';

import type { HtmlConversionWarning } from './htmlToMarkdownCompatible.js';
import { readCodeText } from './htmlToMarkdownCompatibleCode.js';
import { findContentBlocks, getAttribute } from './htmlToMarkdownCompatibleUtils.js';

type HtmlNode = DefaultTreeAdapterTypes.Node;
type HtmlElement = DefaultTreeAdapterTypes.Element;

/** Authors write huge spans to mean "the whole width"; columns nothing fills are trimmed afterwards. */
const MAX_COLUMN_SPAN = 100;

export interface TableRenderers {
  blocks: (nodes: HtmlNode[]) => string[];
  inline: (nodes: HtmlNode[]) => string;
}

function isElement(node: HtmlNode): node is HtmlElement {
  return 'tagName' in node;
}

/** Elements with the name inside a table, without those of a table nested in it. */
function findOwn(node: HtmlElement, tagName: string): HtmlElement[] {
  return node.childNodes.filter(isElement).flatMap((child) => {
    if (child.tagName === tagName) return [child];
    return child.tagName === 'table' ? [] : findOwn(child, tagName);
  });
}

function contains(node: HtmlElement, tagName: string): boolean {
  return node.childNodes.some((child) => isElement(child) && (child.tagName === tagName || contains(child, tagName)));
}

function readRows(table: HtmlElement) {
  return findOwn(table, 'tr')
    .map((row) => row.childNodes.filter(isElement).filter(({ tagName }) => tagName === 'td' || tagName === 'th'))
    .filter((cells) => cells.length > 0);
}

export function renderTable(table: HtmlElement, warnings: Set<HtmlConversionWarning>, render: TableRenderers): string[] {
  const caption = findOwn(table, 'caption').flatMap((node) => render.blocks(node.childNodes));
  const rows = readRows(table);
  const code = readNumberedCode(rows);
  if (code) return [...caption, ...render.blocks(code.childNodes)];
  if (isLayoutTable(rows)) {
    if (rows.some((cells) => cells.length > 1)) warnings.add('table_degraded');
    return [...caption, ...rows.flat().flatMap((cell) => render.blocks(cell.childNodes))];
  }
  const grid = buildGrid(rows, warnings, render);
  const [header, ...body] = grid;
  if (!header?.length) return caption;
  const markdown = [header, header.map(() => '---'), ...body].map((row) => `| ${row.map((cell) => cell || ' ').join(' | ')} |`).join('\n');
  return [...caption, markdown];
}

/** Highlighters put line numbers in one cell and the code in the next. */
function readNumberedCode(rows: HtmlElement[][]) {
  const [cells] = rows;
  if (rows.length !== 1 || cells?.length !== 2 || !cells.every((cell) => contains(cell, 'pre'))) return null;
  return /^[\d\s]+$/.test(readCodeText(cells[0]!)) ? cells[1]! : null;
}

/** A table that only places content on the page, or whose cells hold what a Markdown cell cannot. */
function isLayoutTable(rows: HtmlElement[][]) {
  const cells = rows.flat();
  if (cells.some((cell) => contains(cell, 'table') || holdsCodeLines(cell))) return true;
  if (cells.some(({ tagName }) => tagName === 'th')) return false;
  const placesContent = rows.length === 1 || rows.every((row) => row.length === 1);
  return placesContent && cells.some((cell) => findContentBlocks(cell).length > 0);
}

function holdsCodeLines(cell: HtmlElement): boolean {
  return cell.childNodes.filter(isElement)
    .some((child) => (child.tagName === 'pre' ? readCodeText(child).trim().includes('\n') : holdsCodeLines(child)));
}

function readSpan(cell: HtmlElement, name: 'colspan' | 'rowspan') {
  const span = Number.parseInt(getAttribute(cell, name) ?? '1', 10);
  return Number.isNaN(span) || span < 0 ? 1 : span;
}

/** Lays the cells out as a rectangle; the places a merged cell covers and the ends of short rows stay empty. */
function buildGrid(rows: HtmlElement[][], warnings: Set<HtmlConversionWarning>, render: TableRenderers) {
  const grid: string[][] = rows.map(() => []);
  rows.forEach((cells, rowIndex) => {
    let column = 0;
    for (const cell of cells) {
      while (grid[rowIndex]![column] !== undefined) column += 1;
      const width = Math.min(Math.max(readSpan(cell, 'colspan'), 1), MAX_COLUMN_SPAN);
      const height = Math.min(readSpan(cell, 'rowspan') || rows.length, rows.length - rowIndex);
      if (width > 1 || height > 1) warnings.add('table_degraded');
      const text = renderCell(cell, render);
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) grid[rowIndex + y]![column + x] ??= x === 0 && y === 0 ? text : '';
      }
      column += width;
    }
  });
  const width = grid.reduce((widest, row) => row.reduce((end, text, column) => (text ? Math.max(end, column + 1) : end), widest), 0);
  return grid.map((row) => Array.from({ length: width }, (_, column) => row[column] ?? ''));
}

function renderCell(cell: HtmlElement, render: TableRenderers) {
  return render.inline(cell.childNodes).replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
}
