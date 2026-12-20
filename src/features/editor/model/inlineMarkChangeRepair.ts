import { collectHiddenMarkerRuns, type HiddenMarkerRun, type InlineMarkKind, type InlineMarkSpan, leadingSpace, trailingSpace } from './inlineMarkSpans';

export interface MarkChange {
  from: number;
  insert: string;
  to: number;
}

export interface RepairedMarkChange extends MarkChange {
  /** Caret offset from `from` in the changed document. */
  caret: number;
  /** Spaces that moved out of the styled text the caret is still in; `offset` is where its markers now start. */
  pendingEnd?: { kinds: InlineMarkKind[]; markers: string; offset: number };
}

interface RepairContext {
  change: MarkChange;
  endSpans: readonly InlineMarkSpan[];
  slice: (from: number, to: number) => string;
  startSpans: readonly InlineMarkSpan[];
  /** Typed text takes the style of the first replaced character. */
  typed: boolean;
}

/** The edited range with touched markers pulled in, and the spans still open on each side of it. */
interface Edges {
  from: number;
  left: InlineMarkSpan[];
  right: InlineMarkSpan[];
  to: number;
}

const openers = (spans: readonly InlineMarkSpan[]) => spans.map((span) => span.marker).join('');
const closers = (spans: readonly InlineMarkSpan[]) => [...spans].reverse().map((span) => span.marker).join('');
const spansAround = (spans: readonly InlineMarkSpan[], position: number) =>
  spans.filter((span) => span.contentFrom <= position && position <= span.contentTo);

function resolveStart(runs: readonly HiddenMarkerRun[], position: number) {
  const opening = runs.find((run) => !run.closing && run.from < position && position <= run.to);
  if (opening) return opening.from;
  return runs.flatMap((run) => run.spans).find((span) => span.contentTo < position && position < span.to)?.contentTo ?? position;
}

function resolveEnd(runs: readonly HiddenMarkerRun[], position: number) {
  const closing = runs.find((run) => run.closing && run.from <= position && position < run.to);
  if (closing) return closing.to;
  return runs.flatMap((run) => run.spans).find((span) => span.from < position && position < span.contentFrom)?.contentFrom ?? position;
}

function createEdges({ endSpans, startSpans }: RepairContext, from: number, to: number): Edges {
  return { from, left: spansAround(startSpans, from), right: spansAround(endSpans, to), to };
}

/** How many open spans carry on across the edit, either as the same span or as one with the same marker. */
function countContinued(left: readonly InlineMarkSpan[], right: readonly InlineMarkSpan[]) {
  let count = 0;
  while (left[count] && left[count]!.marker === right[count]?.marker) count += 1;
  return count;
}

/** Deleting everything between two spans of the same style joins them. */
function joinNeighbours(context: RepairContext, edges: Edges, startRuns: readonly HiddenMarkerRun[], endRuns: readonly HiddenMarkerRun[]): Edges | null {
  if (context.change.insert) return null;
  const before = startRuns.find((run) => run.closing && run.to === edges.from);
  const after = endRuns.find((run) => !run.closing && run.from === edges.to);
  if (!before && !after) return null;
  const joined = createEdges(context, before?.from ?? edges.from, after?.to ?? edges.to);
  return countContinued(joined.left, joined.right) > countContinued(edges.left, edges.right) ? joined : null;
}

function splitAcrossLines({ change, slice }: RepairContext, { from, left, right, to }: Edges): RepairedMarkChange {
  const newline = change.insert.indexOf('\n');
  const first = change.insert.slice(0, newline);
  const rest = change.insert.slice(newline);
  // Markers must touch visible text, so boundary spaces move outside them.
  const leftSpace = left.length > 0 && !first ? trailingSpace(slice(left.at(-1)!.contentFrom, from)) : '';
  const rightSpace = right.length > 0 ? leadingSpace(slice(to, right.at(-1)!.contentTo)) : '';
  const insert = `${first}${closers(left)}${leftSpace}${rest}${rightSpace}${openers(right)}`;
  return { caret: insert.length, from: from - leftSpace.length, insert, to: to + rightSpace.length };
}

/** Spans whose whole start is being replaced, so the new text keeps their style. */
function findReplacedSpans({ change, startSpans, typed }: RepairContext, runs: readonly HiddenMarkerRun[]): InlineMarkSpan[] {
  if (!change.insert) return [];
  const run = runs.find((candidate) => !candidate.closing && candidate.from <= change.from && change.from <= candidate.to);
  if (!run || change.to <= run.to) return [];
  if (typed) return run.spans;
  const keepsStyle = change.from === run.to && startSpans.every((span) =>
    !run.spans.includes(span) || (change.to <= span.contentTo && !change.insert.includes(span.marker)));
  return keepsStyle ? run.spans : [];
}

function replaceWithinLine(context: RepairContext, edges: Edges, runs: readonly HiddenMarkerRun[]): RepairedMarkChange {
  const { slice } = context;
  const { right, to } = edges;
  const replaced = findReplacedSpans(context, runs);
  const left = [...edges.left, ...replaced];
  const continued = countContinued(left, right);
  let { from } = edges;
  let insert = context.change.insert;
  // A span left with nothing visible goes away together with its markers.
  while (left.length > continued && left.length > replaced.length && replaced.length === 0) {
    const inner = left.at(-1)!;
    const kept = slice(inner.contentFrom, from);
    if (insert.trim() || kept.trim()) break;
    insert = kept + insert;
    from = inner.from;
    left.pop();
  }
  return moveEdgeSpacesOut(context, { closed: left.slice(continued), from, insert, opened: right.slice(continued), replaced, to }, left.at(-1));
}

interface ReplacementParts {
  closed: InlineMarkSpan[];
  from: number;
  insert: string;
  opened: InlineMarkSpan[];
  replaced: InlineMarkSpan[];
  to: number;
}

/** Only bold is still recognized with a space beside its markers. */
const needsTextAtEdge = (spans: readonly InlineMarkSpan[]) => spans.some((span) => span.kind !== 'strong');

function moveEdgeSpacesOut({ change, slice }: RepairContext, parts: ReplacementParts, inner?: InlineMarkSpan): RepairedMarkChange {
  const { closed, opened, replaced } = parts;
  let { from, insert, to } = parts;
  let lead = '';
  let trail = '';
  let gap = '';
  if (needsTextAtEdge(replaced)) {
    lead = leadingSpace(insert);
    insert = insert.slice(lead.length);
  }
  if (inner && needsTextAtEdge(closed)) {
    if (!insert.trim() && replaced.length === 0) {
      const before = trailingSpace(slice(inner.contentFrom, from));
      from -= before.length;
      insert = before + insert;
    }
    trail = trailingSpace(insert);
    insert = insert.slice(0, insert.length - trail.length);
  }
  if (needsTextAtEdge(opened)) {
    gap = leadingSpace(slice(to, opened.at(-1)!.contentTo));
    to += gap.length;
  }
  const opening = lead + openers(replaced);
  const closing = closers(closed);
  const result = `${opening}${insert}${closing}${trail}${gap}${openers(opened)}`;
  const caret = opening.length + insert.length + (trail ? closing.length + trail.length : 0);
  return {
    // A space typed at the start of styled text stays before it, and the caret stays inside.
    caret: change.from === change.to && opened.length > 0 ? result.length : caret,
    from,
    insert: result,
    ...(trail ? { pendingEnd: { kinds: closed.map((span) => span.kind), markers: closing, offset: opening.length + insert.length } } : {}),
    to
  };
}

/**
 * Keeps markers paired when an edit deletes, replaces or splits text across their hidden edges.
 * Returns null when the edit already leaves every marker paired.
 */
export function repairInlineMarkChange(context: RepairContext): RepairedMarkChange | null {
  const { change, endSpans, slice, startSpans } = context;
  const splits = change.insert.includes('\n');
  const plainInsertion = change.from === change.to && !splits && change.insert.trim() === change.insert;
  if (plainInsertion || startSpans.length + endSpans.length === 0) return null;
  const startRuns = collectHiddenMarkerRuns(startSpans);
  const endRuns = collectHiddenMarkerRuns(endSpans);
  const edges = createEdges(context, resolveStart(startRuns, change.from), resolveEnd(endRuns, change.to));
  const repaired = splits
    ? splitAcrossLines(context, edges)
    : replaceWithinLine(context, joinNeighbours(context, edges, startRuns, endRuns) ?? edges, startRuns);
  const unchanged = repaired.from <= change.from && repaired.to >= change.to &&
    repaired.insert === slice(repaired.from, change.from) + change.insert + slice(change.to, repaired.to);
  return unchanged ? null : repaired;
}
