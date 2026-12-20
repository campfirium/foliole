/** A run of PDF text, boxed in upright page coordinates with y growing downwards. */
export interface PdfTextBox {
  bottom: number;
  left: number;
  right: number;
  size: number;
  top: number;
}

interface Block extends PdfTextBox {
  items: number[];
  lines: PdfTextBox[];
}

// Fewer lines than this is a heading, caption, page number or formula, not a text column.
const MIN_COLUMN_LINES = 3;
// Chart axes, legends and table cells stack up like columns but are far narrower than a line of prose.
const MIN_COLUMN_WIDTH_IN_TEXT_SIZES = 10;

const overlap = (aStart: number, aEnd: number, bStart: number, bEnd: number) => Math.min(aEnd, bEnd) - Math.max(aStart, bStart);
const overlapsX = (a: PdfTextBox, b: PdfTextBox) =>
  overlap(a.left, a.right, b.left, b.right) > 0.3 * Math.min(a.right - a.left, b.right - b.left);

function extend(target: PdfTextBox, box: PdfTextBox) {
  target.left = Math.min(target.left, box.left);
  target.right = Math.max(target.right, box.right);
  target.top = Math.min(target.top, box.top);
  target.bottom = Math.max(target.bottom, box.bottom);
  target.size = Math.max(target.size, box.size);
}

function collectBlocks(boxes: Array<PdfTextBox | null>) {
  const blocks: Block[] = [];
  boxes.forEach((box, index) => {
    const block = blocks.at(-1);
    const line = block?.lines.at(-1);
    if (!box) {
      // Blank or slanted text has no column of its own, so it stays with the text before it.
      if (block) block.items.push(index);
      else blocks.push({ bottom: 0, left: 0, right: 0, size: 0, top: 0, items: [index], lines: [] });
      return;
    }
    if (!block || !line) {
      blocks.push({ ...box, items: [index], lines: [{ ...box }] });
      return;
    }
    const size = Math.max(line.size, box.size);
    const sameLine = Math.abs(box.bottom - line.bottom) < 0.6 * size &&
      box.left > line.left && box.left - line.right < 1.5 * size;
    const nextLine = box.bottom > line.bottom && box.top - line.bottom < 1.2 * size &&
      overlap(block.left, block.right, box.left, box.right) > 0;
    if (!sameLine && !nextLine) {
      blocks.push({ ...box, items: [index], lines: [{ ...box }] });
      return;
    }
    if (sameLine) extend(line, box);
    else block.lines.push({ ...box });
    extend(block, box);
    block.items.push(index);
  });
  return blocks;
}

/** Narrows a block to its usual line width, so one wide title does not make a column look page-wide. */
function toColumn(block: Block): Block {
  const median = (key: keyof PdfTextBox) =>
    block.lines.map(line => line[key]).sort((a, b) => a - b)[Math.floor(block.lines.length / 2)] ?? block[key];
  const usual = { left: median('left'), right: median('right'), size: median('size') };
  return usual.right > usual.left ? { ...block, ...usual } : block;
}

const isColumn = (block: Block) =>
  block.lines.length >= MIN_COLUMN_LINES && block.right - block.left >= MIN_COLUMN_WIDTH_IN_TEXT_SIZES * block.size;

/** Joins a column interrupted by a gap, unless the gap runs across the whole page and starts a new row. */
function joinColumns(columns: Block[]) {
  const joined: Block[] = [];
  for (const column of columns) {
    const previous = joined.at(-1);
    const continues = previous && column.top >= previous.bottom &&
      overlap(previous.left, previous.right, column.left, column.right) >
        0.8 * Math.max(previous.right - previous.left, column.right - column.left) &&
      columns.some(other => other.top < previous.bottom && other.bottom > column.top);
    if (!continues) {
      joined.push({ ...column, items: [...column.items] });
      continue;
    }
    extend(previous, column);
    previous.items.push(...column.items);
  }
  return joined;
}

function isLeftColumnOf(a: Block, b: Block) {
  if (overlapsX(a, b)) return false;
  const widths = [a.right - a.left, b.right - b.left];
  // A narrow sidebar is read apart from the text beside it.
  if (Math.min(...widths) < 0.6 * Math.max(...widths)) return false;
  return a.right <= b.left + b.size && overlap(a.top, a.bottom, b.top, b.bottom) > b.size;
}

const precedes = (a: Block, b: Block) =>
  overlapsX(a, b) ? a.bottom <= b.top + b.size / 2 && a.top < b.top : isLeftColumnOf(a, b);

function sortColumns(columns: Block[]): Block[] | null {
  // Notes and tables are often stored out of line too; only swapped columns turn a selection inside out.
  if (!columns.some((column, index) => columns.slice(index + 1).some(later => isLeftColumnOf(later, column)))) return null;
  const before = columns.map((column, index) =>
    columns.flatMap((other, otherIndex) => otherIndex !== index && precedes(other, column) ? [otherIndex] : []));
  const order: number[] = [];
  const placed = new Set<number>();
  const ready = (index: number) => index < columns.length && !placed.has(index) && (before[index] ?? []).every(other => placed.has(other));
  while (order.length < columns.length) {
    const following = (order.at(-1) ?? -1) + 1;
    const next = order.length > 0 && ready(following) ? following : columns.findIndex((_, index) => ready(index));
    if (next < 0) return null;
    order.push(next);
    placed.add(next);
  }
  return order.flatMap(index => columns[index] ?? []);
}

/**
 * Returns the item order for reading side-by-side columns left to right, or null when the PDF already
 * stores them that way. Text inside a column always keeps its stored order.
 */
export function resolvePdfReadingOrder(boxes: Array<PdfTextBox | null>): number[] | null {
  const blocks = collectBlocks(boxes);
  const columns = joinColumns(blocks.map(toColumn).filter(isColumn));
  const sorted = sortColumns(columns);
  if (!sorted) return null;
  const owner = new Map(columns.flatMap(column => column.items.map(item => [item, column] as const)));
  const top = Math.min(...columns.map(column => column.top));
  const bottom = Math.max(...columns.map(column => column.bottom));
  const head: number[] = [];
  const tail: number[] = [];
  const leading = new Map<Block, number[]>();
  const trailing = new Map<Block, number[]>();
  const attach = (target: Map<Block, number[]>, column: Block, items: number[]) =>
    target.set(column, [...(target.get(column) ?? []), ...items]);
  blocks.forEach((block, index) => {
    if (owner.has(block.items[0] ?? -1)) return;
    const previous = blocks.slice(0, index).map(other => owner.get(other.items[0] ?? -1)).findLast(Boolean);
    const next = blocks.slice(index + 1).map(other => owner.get(other.items[0] ?? -1)).find(Boolean);
    if (block.bottom <= top) head.push(...block.items);
    else if (block.top >= bottom) tail.push(...block.items);
    else if (next && next !== previous && block.bottom <= next.top && overlapsX(block, next)) attach(leading, next, block.items);
    else if (previous) attach(trailing, previous, block.items);
    else if (next) attach(leading, next, block.items);
  });
  const body = sorted.flatMap(column => [
    ...(leading.get(column) ?? []),
    ...[...column.items, ...(trailing.get(column) ?? [])].sort((a, b) => a - b)
  ]);
  return [...head, ...body, ...tail];
}
