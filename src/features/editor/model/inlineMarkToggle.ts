import { collectHiddenMarkerRuns, type InlineMarkKind, type InlineMarkSpan, leadingSpace, trailingSpace } from './inlineMarkSpans';

export interface MarkToggleLine {
  from: number;
  spans: readonly InlineMarkSpan[];
  text: string;
}

interface TextChange {
  from: number;
  insert?: string;
  to?: number;
}

interface LineSegment {
  line: MarkToggleLine;
  others: readonly InlineMarkSpan[];
  own: readonly InlineMarkSpan[];
  segmentFrom: number;
  segmentTo: number;
}

const BLOCK_PREFIX_PATTERN = /^\s*(?:(?:>|[-+*]|\d+[.)]|#{1,6})\s+(?:\[[ xX]\]\s+)?)*/;
const MARKER_BY_KIND = { emphasis: '*', strong: '**' } as const;

function trimSegment(line: MarkToggleLine, kind: InlineMarkKind, selectionFrom: number, selectionTo: number): LineSegment | null {
  const prefixLength = BLOCK_PREFIX_PATTERN.exec(line.text)?.[0].length ?? 0;
  let from = Math.max(selectionFrom - line.from, prefixLength);
  let to = Math.min(selectionTo - line.from, line.text.length);
  if (!line.text.slice(from, to).trim()) return null;
  from += leadingSpace(line.text.slice(from, to)).length;
  to -= trailingSpace(line.text.slice(from, to)).length;
  return {
    line,
    others: line.spans.filter((span) => span.kind !== kind),
    own: line.spans.filter((span) => span.kind === kind),
    segmentFrom: line.from + from,
    segmentTo: line.from + to
  };
}

function isSegmentMarked({ line, own, segmentFrom, segmentTo }: LineSegment) {
  const runs = collectHiddenMarkerRuns(line.spans);
  for (let position = segmentFrom; position < segmentTo; position += 1) {
    if (!line.text[position - line.from]!.trim()) continue;
    if (runs.some((run) => run.from <= position && position < run.to)) continue;
    if (!own.some((span) => span.from <= position && position < span.to)) return false;
  }
  return true;
}

/** Moves the ends so they never land inside a span of another style that they only partly cover. */
function nestRange(others: readonly InlineMarkSpan[], initialFrom: number, initialTo: number) {
  let from = initialFrom;
  let to = initialTo;
  for (let settled = false; !settled;) {
    const previous = [from, to];
    for (const span of others) {
      if (to <= span.from || from >= span.to || (from >= span.contentFrom && to <= span.contentTo)) continue;
      const onlyTouches = from >= span.from && to <= span.to;
      if (onlyTouches && from <= span.contentFrom && to < span.contentTo) from = span.contentFrom;
      else if (onlyTouches && from > span.contentFrom && to >= span.contentTo) to = span.contentTo;
      else {
        from = Math.min(from, span.from);
        to = Math.max(to, span.to);
      }
    }
    settled = previous[0] === from && previous[1] === to;
  }
  return { from, to };
}

function addMark({ others, own, segmentFrom, segmentTo }: LineSegment, marker: string): TextChange[] {
  let range = nestRange(others, segmentFrom, segmentTo);
  let touched: InlineMarkSpan[] = [];
  for (let count = -1; count !== touched.length;) {
    count = touched.length;
    const { from, to } = range;
    touched = own.filter((span) => span.to >= from && span.from <= to);
    range = nestRange(others, Math.min(from, ...touched.map((span) => span.from)), Math.max(to, ...touched.map((span) => span.to)));
  }
  return [
    { from: range.from, insert: marker },
    ...touched.flatMap((span) => [{ from: span.from, to: span.contentFrom }, { from: span.contentTo, to: span.to }]),
    { from: range.to, insert: marker }
  ];
}

function removeMark({ line: { from, text }, others, own, segmentFrom, segmentTo }: LineSegment): TextChange[] {
  return own.filter((span) => span.to > segmentFrom && span.from < segmentTo).flatMap((span) => {
    const inner = others.filter((other) => other.from >= span.contentFrom && other.to <= span.contentTo);
    const kept = nestRange(inner, Math.max(span.contentFrom, segmentFrom), Math.min(span.contentTo, segmentTo));
    // A cut inside another style would cross its markers, so the whole span goes instead.
    const crosses = inner.some((other) => [kept.from, kept.to].some((cut) => other.from < cut && cut < other.to));
    const before = crosses ? '' : text.slice(span.contentFrom - from, kept.from - from).trimEnd();
    const after = crosses ? '' : text.slice(kept.to - from, span.contentTo - from).trimStart();
    return [
      before.trim()
        ? { from: span.contentFrom + before.length, insert: span.marker }
        : { from: span.from, to: span.contentFrom },
      after.trim()
        ? { from: span.contentTo - after.length, insert: span.marker }
        : { from: span.contentTo, to: span.to }
    ];
  });
}

/** Removes the style when every selected character has it; otherwise styles the whole selection, line by line. */
export function toggleMarkInLines(
  lines: readonly MarkToggleLine[],
  kind: keyof typeof MARKER_BY_KIND,
  selectionFrom: number,
  selectionTo: number
): TextChange[] {
  const segments = lines.flatMap((line) => trimSegment(line, kind, selectionFrom, selectionTo) ?? []);
  return segments.every(isSegmentMarked)
    ? segments.flatMap(removeMark)
    : segments.flatMap((segment) => addMark(segment, MARKER_BY_KIND[kind]));
}
