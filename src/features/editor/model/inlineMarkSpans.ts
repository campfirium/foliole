import { collectMarkdownInlineRanges } from './markdownInlineProjection';

const MARKERS_BY_KIND = {
  emphasis: ['*', '_'],
  sourceHighlight: ['=='],
  strikethrough: ['~~'],
  strong: ['**', '__']
} as const;

export const HIDDEN_MARKERS: readonly string[] = Object.values(MARKERS_BY_KIND).flat();

export type InlineMarkKind = keyof typeof MARKERS_BY_KIND;

export interface InlineMarkSpan {
  contentFrom: number;
  contentTo: number;
  from: number;
  kind: InlineMarkKind;
  marker: string;
  to: number;
}

/** Touching hidden markers that all open or all close; the caret crosses them as one edge. */
export interface HiddenMarkerRun {
  closing: boolean;
  from: number;
  spans: InlineMarkSpan[];
  to: number;
}

export function leadingSpace(text: string) {
  return text.slice(0, text.length - text.trimStart().length);
}

export function trailingSpace(text: string) {
  return text.slice(text.trimEnd().length);
}

function isInlineMarkKind(kind: string): kind is InlineMarkKind {
  return kind in MARKERS_BY_KIND;
}

/** Styled spans of one line whose opening and closing markers match, outer spans first. */
export function collectInlineMarkSpans(lineText: string, lineFrom: number): InlineMarkSpan[] {
  if (!HIDDEN_MARKERS.some((marker) => lineText.includes(marker))) return [];
  return collectMarkdownInlineRanges(lineText, lineFrom).flatMap((range) => {
    const { contentFrom, contentTo, from, kind, to } = range;
    if (!isInlineMarkKind(kind) || contentTo <= contentFrom) return [];
    const marker = lineText.slice(from - lineFrom, contentFrom - lineFrom);
    const closing = lineText.slice(contentTo - lineFrom, to - lineFrom);
    if (marker !== closing || !MARKERS_BY_KIND[kind].some((known) => known === marker)) return [];
    return [{ contentFrom, contentTo, from, kind, marker, to }];
  });
}

export function collectHiddenMarkerRuns(spans: readonly InlineMarkSpan[]): HiddenMarkerRun[] {
  const markers = spans.flatMap((span): HiddenMarkerRun[] => [
    { closing: false, from: span.from, spans: [span], to: span.contentFrom },
    { closing: true, from: span.contentTo, spans: [span], to: span.to }
  ]).sort((left, right) => left.from - right.from);
  const runs: HiddenMarkerRun[] = [];
  for (const marker of markers) {
    const last = runs.at(-1);
    if (last && last.to === marker.from && last.closing === marker.closing) {
      last.to = marker.to;
      last.spans.push(...marker.spans);
    } else runs.push(marker);
  }
  return runs;
}

/** Whether everything between two positions is hidden markers. */
export function isHiddenBetween(runs: readonly HiddenMarkerRun[], from: number, to: number) {
  let position = from;
  for (const run of runs) if (run.from <= position && position < run.to) position = run.to;
  return from < to && position >= to;
}
