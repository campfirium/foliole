import type { StrongSpan } from './strongSpans';

export interface StrongChange {
  from: number;
  insert: string;
  to: number;
}

export interface RepairedStrongChange extends StrongChange {
  /** Caret offset from `from` in the changed document. */
  caret: number;
}

interface RepairContext {
  change: StrongChange;
  endSpans: readonly StrongSpan[];
  slice: (from: number, to: number) => string;
  startSpans: readonly StrongSpan[];
  /** Typed text takes the style of the first replaced character. */
  typed: boolean;
}

function mergeNeighbours({ change, endSpans, startSpans }: RepairContext, left?: StrongSpan, right?: StrongSpan): RepairedStrongChange | null {
  if (change.insert) return null;
  const before = left ?? startSpans.find((span) => span.to === change.from);
  const after = right ?? endSpans.find((span) => span.from === change.to);
  if (!before || !after || before.from === after.from || before.marker !== after.marker) return null;
  return {
    caret: 0,
    from: Math.min(change.from, before.contentTo),
    insert: '',
    to: Math.max(change.to, after.contentFrom)
  };
}

function splitAcrossLines(context: RepairContext, bounds: { from: number; to: number }, left?: StrongSpan, right?: StrongSpan): RepairedStrongChange {
  const { change, slice } = context;
  const newline = change.insert.indexOf('\n');
  const first = change.insert.slice(0, newline);
  const rest = change.insert.slice(newline);
  // Markers must touch visible text, so boundary spaces move outside them.
  const leftSpace = left && !first ? /\s*$/.exec(slice(left.contentFrom, bounds.from))?.[0] ?? '' : '';
  const rightSpace = right ? /^\s*/.exec(slice(bounds.to, right.contentTo))?.[0] ?? '' : '';
  const insert = `${first}${left ? left.marker + leftSpace : ''}${rest}${rightSpace}${right?.marker ?? ''}`;
  return { caret: insert.length, from: bounds.from - leftSpace.length, insert, to: bounds.to + rightSpace.length };
}

function replaceWithinLine(
  context: RepairContext,
  bounds: { from: number; to: number },
  left?: StrongSpan,
  right?: StrongSpan
): RepairedStrongChange {
  const { change, startSpans, typed } = context;
  const { insert } = change;
  if (left && !right && !insert.trim() && !context.slice(left.contentFrom, bounds.from).trim()) {
    const kept = context.slice(left.contentFrom, bounds.from) + insert;
    return { caret: kept.length, from: left.from, insert: kept, to: bounds.to };
  }
  const replaced = left || !insert ? undefined : startSpans.find((span) =>
    span.from <= change.from && change.from <= span.contentFrom && change.to > span.contentFrom &&
    (typed || (change.from === span.contentFrom && change.to <= span.contentTo && !insert.includes(span.marker))));
  const bold = left ?? replaced;
  if (!bold) return { ...bounds, caret: insert.length, insert: `${insert}${right?.marker ?? ''}` };
  const opening = replaced?.marker ?? '';
  const closing = right?.marker === bold.marker ? '' : `${bold.marker}${right?.marker ?? ''}`;
  return { ...bounds, caret: opening.length + insert.length, insert: `${opening}${insert}${closing}` };
}

/**
 * Keeps bold markers paired when an edit deletes, replaces or splits text across their hidden edges.
 * Returns null when the edit already leaves every marker paired.
 */
export function repairStrongChange(context: RepairContext): RepairedStrongChange | null {
  const { change, endSpans, slice, startSpans } = context;
  const splits = change.insert.includes('\n');
  if (change.from === change.to && !splits) return null;
  const left = startSpans.find((span) => span.contentFrom < change.from && change.from < span.to);
  const right = endSpans.find((span) => span.from < change.to && change.to < span.contentTo);
  const merged = mergeNeighbours(context, left, right);
  if (!merged && left && right && left.from === right.from && !splits) return null;

  const opener = startSpans.find((span) => span.from < change.from && change.from <= span.contentFrom);
  const closer = endSpans.find((span) => span.contentTo <= change.to && change.to < span.to);
  const bounds = {
    from: opener?.from ?? Math.min(change.from, left?.contentTo ?? change.from),
    to: closer?.to ?? Math.max(change.to, right?.contentFrom ?? change.to)
  };
  const repaired = merged ?? (splits
    ? splitAcrossLines(context, bounds, left, right)
    : replaceWithinLine(context, bounds, left, right));
  const unchanged = repaired.from <= change.from && repaired.to >= change.to &&
    repaired.insert === slice(repaired.from, change.from) + change.insert + slice(change.to, repaired.to);
  return unchanged ? null : repaired;
}
