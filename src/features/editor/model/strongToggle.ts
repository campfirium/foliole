import type { StrongSpan } from './strongSpans';

export interface StrongToggleLine {
  from: number;
  spans: readonly StrongSpan[];
  text: string;
}

interface TextChange {
  from: number;
  insert?: string;
  to?: number;
}

interface LineSegment extends StrongToggleLine {
  segmentFrom: number;
  segmentTo: number;
}

const BLOCK_PREFIX_PATTERN = /^\s*(?:(?:>|[-+*]|\d+[.)]|#{1,6})\s+(?:\[[ xX]\]\s+)?)*/;
const STRONG_MARKER = '**';

function trimSegment(line: StrongToggleLine, selectionFrom: number, selectionTo: number): LineSegment | null {
  const prefixLength = BLOCK_PREFIX_PATTERN.exec(line.text)?.[0].length ?? 0;
  let from = Math.max(selectionFrom - line.from, prefixLength);
  let to = Math.min(selectionTo - line.from, line.text.length);
  while (from < to && /\s/.test(line.text[from]!)) from += 1;
  while (to > from && /\s/.test(line.text[to - 1]!)) to -= 1;
  return from < to ? { ...line, segmentFrom: line.from + from, segmentTo: line.from + to } : null;
}

function isSegmentStrong({ from, segmentFrom, segmentTo, spans, text }: LineSegment) {
  for (let position = segmentFrom; position < segmentTo; position += 1) {
    if (/\s/.test(text[position - from]!)) continue;
    if (!spans.some((span) => span.from <= position && position < span.to)) return false;
  }
  return true;
}

function addStrong({ segmentFrom, segmentTo, spans }: LineSegment): TextChange[] {
  const touched = spans.filter((span) => span.to >= segmentFrom && span.from <= segmentTo);
  const from = Math.min(segmentFrom, ...touched.map((span) => span.from));
  const to = Math.max(segmentTo, ...touched.map((span) => span.to));
  return [
    { from, insert: STRONG_MARKER },
    ...touched.flatMap((span) => [{ from: span.from, to: span.contentFrom }, { from: span.contentTo, to: span.to }]),
    { from: to, insert: STRONG_MARKER }
  ];
}

function removeStrong({ from, segmentFrom, segmentTo, spans, text }: LineSegment): TextChange[] {
  return spans.filter((span) => span.to > segmentFrom && span.from < segmentTo).flatMap((span) => {
    const before = text.slice(span.contentFrom - from, Math.max(span.contentFrom, segmentFrom) - from).trimEnd();
    const after = text.slice(Math.min(span.contentTo, segmentTo) - from, span.contentTo - from).trimStart();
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

/** Removes bold when every selected character is bold; otherwise makes the whole selection bold, line by line. */
export function toggleStrongInLines(lines: readonly StrongToggleLine[], selectionFrom: number, selectionTo: number): TextChange[] {
  const segments = lines.flatMap((line) => trimSegment(line, selectionFrom, selectionTo) ?? []);
  return segments.flatMap(segments.every(isSegmentStrong) ? removeStrong : addStrong);
}
