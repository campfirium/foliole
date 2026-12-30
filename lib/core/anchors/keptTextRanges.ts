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

const isInside = (range: KeptTextRange, from: number, to: number) => from >= range.target && to <= range.target + range.to - range.from;

/** The nearest copy of the anchored text that this edit put in; copies in kept text belong to other passages. */
function findInsertedText(ranges: readonly KeptTextRange[], content: string, text: string, near: number) {
  let best = -1;
  if (!text) return best;
  for (let at = content.indexOf(text); at >= 0; at = content.indexOf(text, at + 1)) {
    if (best >= 0 && Math.abs(at - near) >= Math.abs(best - near)) {
      if (at > near) break;
      continue;
    }
    if (!ranges.some(range => isInside(range, at, at + text.length))) best = at;
  }
  return best;
}

/** Where a position of replaced text falls in the text that took its place. */
function mapReplacedPosition(ranges: readonly KeptTextRange[], position: number, contentLength: number) {
  const nextIndex = ranges.findIndex(range => range.to > position);
  const next = nextIndex < 0 ? undefined : ranges[nextIndex];
  if (next && next.from <= position) return next.target + position - next.from;
  const previous = nextIndex < 0 ? ranges.at(-1) : ranges[nextIndex - 1];
  const start = previous ? previous.target + previous.to - previous.from : 0;
  const end = next && next.target >= start ? next.target : contentLength;
  return Math.min(start + position - (previous?.to ?? 0), end);
}

/** The kept part of an anchor that lost one or both ends, with a replacement that begins or ends exactly there. */
function mapKeptPart(ranges: readonly KeptTextRange[], source: TextAnchorLocator, targetOrder: () => Map<KeptTextRange, number>) {
  const first = ranges.findIndex(range => range.to > source.from);
  let last = first;
  if (first < 0 || ranges[first]!.from >= source.to) return null;
  while (last + 1 < ranges.length && ranges[last + 1]!.from < source.to) last += 1;
  const kept = ranges.slice(first, last + 1)
    .reduce((sum, range) => sum + Math.min(range.to, source.to) - Math.max(range.from, source.from), 0);
  if (kept * 2 < source.to - source.from) return null;
  const head = ranges[first]!;
  const tail = ranges[last]!;
  const before = head.from > source.from && ranges[first - 1]?.to === source.from ? first - 1 : first;
  const after = tail.to < source.to && ranges[last + 1]?.from === source.to ? last + 1 : last;
  if (!staysTogether(ranges, before, after, targetOrder)) return null;
  const previous = ranges[before]!;
  return {
    from: before < first ? previous.target + previous.to - previous.from : head.target + Math.max(0, source.from - head.from),
    to: after > last ? ranges[after]!.target : tail.target + Math.min(tail.to, source.to) - tail.from
  };
}

/**
 * Follows an anchor whose own text was replaced. When the new text no longer has it, the anchor keeps its words at an
 * empty place, so undoing the edit finds them again.
 */
function remapReplacedText(ranges: readonly KeptTextRange[], content: string, source: TextAnchorLocator,
  targetOrder: () => Map<KeptTextRange, number>): TextAnchorLocator {
  const near = mapReplacedPosition(ranges, source.from, content.length);
  const at = findInsertedText(ranges, content, source.originalText, near);
  if (at >= 0) return { ...source, from: at, to: at + source.originalText.length };
  const kept = source.to > source.from ? mapKeptPart(ranges, source, targetOrder) : null;
  if (kept && kept.to > kept.from) return { ...source, ...kept, originalText: content.slice(kept.from, kept.to) };
  return { ...source, from: near, to: near };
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
    if (source.to <= source.from) return remapReplacedText(ranges, content, source, targetOrder);
    const first = findRangeIndex(ranges, source.from);
    const last = findRangeIndex(ranges, source.to - 1);
    if (first < 0 || last < 0) return remapReplacedText(ranges, content, source, targetOrder);
    if (!staysTogether(ranges, first, last, targetOrder)) return compare(locator);
    const from = ranges[first]!.target + source.from - ranges[first]!.from;
    const to = ranges[last]!.target + source.to - ranges[last]!.from;
    // A stale locator keeps its own text; only a range that spans changed text has to read it again.
    return { ...source, from, originalText: first === last ? source.originalText : content.slice(from, to), to };
  };
}
