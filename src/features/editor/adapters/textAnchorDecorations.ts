import { RangeSetBuilder } from '@codemirror/state';
import { Decoration, type DecorationSet } from '@codemirror/view';

import type { EditorTextAnchorDecoration } from './EditorAdapter';

interface TextAnchorCoverageSegment {
  activeClozeCount: number;
  activeHighlightCount: number;
  from: number;
  to: number;
}

const DECORATION_BY_CLASS = {
  'cm-md-anchor-overlap': Decoration.mark({ class: 'cm-md-anchor-overlap' }),
  'cm-md-cloze': Decoration.mark({ class: 'cm-md-cloze' }),
  'cm-md-highlight': Decoration.mark({ class: 'cm-md-highlight' }),
  'cm-md-highlight-overlap': Decoration.mark({ class: 'cm-md-highlight-overlap' })
} as const;

function collectTextAnchorSegments(
  decorations: readonly EditorTextAnchorDecoration[],
  maxLength: number
): TextAnchorCoverageSegment[] {
  const boundaries = new Set<number>([0, maxLength]);
  const normalized = decorations
    .map((entry) => ({
      from: Math.max(0, Math.min(entry.from, maxLength)),
      kind: entry.kind,
      to: Math.max(0, Math.min(entry.to, maxLength))
    }))
    .filter((entry) => entry.to > entry.from);

  normalized.forEach((entry) => {
    boundaries.add(entry.from);
    boundaries.add(entry.to);
  });

  const orderedBoundaries = [...boundaries].sort((left, right) => left - right);
  const segments: TextAnchorCoverageSegment[] = [];
  for (let index = 0; index < orderedBoundaries.length - 1; index += 1) {
    const from = orderedBoundaries[index];
    const to = orderedBoundaries[index + 1];
    if (from === undefined || to === undefined) {
      continue;
    }
    if (to <= from) {
      continue;
    }
    const covering = normalized.filter((entry) => entry.from < to && entry.to > from);
    if (covering.length === 0) {
      continue;
    }
    segments.push({
      activeClozeCount: covering.filter((entry) => entry.kind === 'cloze').length,
      activeHighlightCount: covering.filter((entry) => entry.kind === 'highlight').length,
      from,
      to
    });
  }
  return segments;
}

function addDecoration(
  builder: RangeSetBuilder<Decoration>,
  from: number,
  to: number,
  className: keyof typeof DECORATION_BY_CLASS
) {
  if (to <= from) {
    return;
  }
  builder.add(from, to, DECORATION_BY_CLASS[className]);
}

export function buildEditorTextAnchorDecorations(
  docLength: number,
  decorations: readonly EditorTextAnchorDecoration[] | null | undefined
): DecorationSet {
  if (!decorations || decorations.length === 0) {
    return Decoration.none;
  }

  const segments = collectTextAnchorSegments(decorations, docLength);
  if (segments.length === 0) {
    return Decoration.none;
  }

  const builder = new RangeSetBuilder<Decoration>();
  segments.forEach((segment) => {
    getSegmentClasses(segment).forEach((className) => addDecoration(builder, segment.from, segment.to, className));
  });

  return builder.finish();
}

function getSegmentClasses(segment: TextAnchorCoverageSegment) {
  const classNames: Array<keyof typeof DECORATION_BY_CLASS> = [];
  if (segment.activeHighlightCount > 0) {
    classNames.push(segment.activeHighlightCount > 1 ? 'cm-md-highlight-overlap' : 'cm-md-highlight');
  }
  if (segment.activeClozeCount > 0) classNames.push('cm-md-cloze');
  if (segment.activeHighlightCount + segment.activeClozeCount > 1 && segment.activeHighlightCount <= 1) {
    classNames.push('cm-md-anchor-overlap');
  }
  return classNames;
}

/** Splits [from, to) at anchor boundaries, for text drawn outside the editor's own mark layer. */
export function sliceTextByAnchorClasses(
  decorations: readonly EditorTextAnchorDecoration[],
  from: number,
  to: number
) {
  const covered = collectTextAnchorSegments(decorations, to).filter((segment) => segment.to > from);
  const pieces: Array<{ classNames: string[]; from: number; to: number }> = [];
  let cursor = from;
  for (const segment of covered) {
    const segmentFrom = Math.max(segment.from, from);
    if (segmentFrom > cursor) pieces.push({ classNames: [], from: cursor, to: segmentFrom });
    pieces.push({ classNames: getSegmentClasses(segment), from: segmentFrom, to: segment.to });
    cursor = segment.to;
  }
  if (cursor < to) pieces.push({ classNames: [], from: cursor, to });
  return pieces;
}
