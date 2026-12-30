import { toLineFeed, toLineFeedLocator } from './anchorLineEndings.js';
import { createTextAnchorLocatorRemapper, type TextAnchorLocator, type TextAnchorLocatorRemapper } from './textAnchorLocator.js';

/** `[from, to)` of the previous text reads the same at `target` in the next text. Ordered by `from`, in LF offsets. */
export interface KeptTextRange {
  from: number;
  to: number;
  target: number;
}

const isOffset = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

export function parseKeptTextRanges(value: unknown): KeptTextRange[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error('kept_text_ranges_invalid');
  return value.map((item: unknown) => {
    const range = item as Partial<KeptTextRange> | null;
    if (!isOffset(range?.from) || !isOffset(range.to) || !isOffset(range.target) || range.to <= range.from) {
      throw new Error('kept_text_ranges_invalid');
    }
    return { from: range.from, to: range.to, target: range.target };
  });
}

function describesEdit(ranges: readonly KeptTextRange[], previous: string, next: string) {
  let end = 0;
  return ranges.every((range) => {
    const ordered = range.from >= end;
    end = range.to;
    return ordered && range.to <= previous.length
      && previous.slice(range.from, range.to) === next.slice(range.target, range.target + range.to - range.from);
  });
}

function findRangeIndex(ranges: readonly KeptTextRange[], position: number) {
  let low = 0;
  let high = ranges.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const range = ranges[middle]!;
    if (position < range.from) high = middle - 1;
    else if (position >= range.to) low = middle + 1;
    else return middle;
  }
  return -1;
}

/** Whether these ranges still follow each other, with no other kept text placed between them. */
function staysTogether(ranges: readonly KeptTextRange[], first: number, last: number, targetOrder: () => Map<KeptTextRange, number>) {
  const order = targetOrder();
  for (let index = first; index < last; index += 1) {
    if (order.get(ranges[index + 1]!) !== order.get(ranges[index]!)! + 1) return false;
  }
  return true;
}

/**
 * Follows anchors through an edit that reported which text it kept, so two identical sentences each stay with the
 * passage they were moved with. Falls back to comparing the texts when the report does not fit them.
 */
export function createKeptTextLocatorRemapper(
  content: string,
  previousContent: string,
  ranges: readonly KeptTextRange[] | undefined
): TextAnchorLocatorRemapper {
  const compare = createTextAnchorLocatorRemapper(content, previousContent);
  if (!ranges?.length) return compare;
  const previous = toLineFeed(previousContent);
  if (!describesEdit(ranges, previous, content)) return compare;
  let order: Map<KeptTextRange, number> | undefined;
  const targetOrder = () => order ??= new Map([...ranges].sort((a, b) => a.target - b.target).map((range, index) => [range, index]));
  return (locator) => {
    const source: TextAnchorLocator = previousContent.includes('\r') ? toLineFeedLocator(previousContent, locator) ?? locator : locator;
    if (source.to <= source.from) return compare(locator);
    const first = findRangeIndex(ranges, source.from);
    const last = findRangeIndex(ranges, source.to - 1);
    if (first < 0 || last < 0 || !staysTogether(ranges, first, last, targetOrder)) return compare(locator);
    const from = ranges[first]!.target + source.from - ranges[first]!.from;
    const to = ranges[last]!.target + source.to - ranges[last]!.from;
    // A stale locator keeps its own text; only a range that spans changed text has to read it again.
    return { ...source, from, originalText: first === last ? source.originalText : content.slice(from, to), to };
  };
}
