import type { ChangeSet, Text } from '@codemirror/state';

import type { KeptTextRange } from '../../../../lib/core/anchors/keptTextRanges';

/** Marks a transaction that moves or rewrites whole sections, so guards for typing leave it alone. */
export const STRUCTURE_EDIT_EVENT = 'structure';

interface TextLine { from: number; text: string }
interface MovedLine { from: number; target: number; text: string; targetText: string }

const HEADING_MARKER = /^([^\p{L}\p{N}#\n]{0,6})#{1,6}(?=\s)/u;
const withoutLevel = (text: string) => text.replace(HEADING_MARKER, '');

/** The lines of a removed or inserted piece, without the blank lines that only separate it from its neighbors. */
function readLines(at: number, text: string): TextLine[] {
  let from = at;
  const lines = text.split('\n').map((line) => {
    const entry = { from, text: line };
    from += line.length + 1;
    return entry;
  });
  while (lines.length && !lines[0]!.text.trim()) lines.shift();
  while (lines.length && !lines.at(-1)!.text.trim()) lines.pop();
  return lines;
}

const describeLines = (lines: readonly TextLine[]) => lines.map(line => withoutLevel(line.text).trimEnd()).join('\n');

/** Pairs each removed passage with the same passage inserted elsewhere, whatever level its headings now have. */
export function collectMovedLines(changes: ChangeSet, before: Text): MovedLine[] {
  const removed: TextLine[][] = [];
  const inserted = new Map<string, TextLine[][]>();
  changes.iterChanges((fromA, toA, fromB, _toB, text) => {
    const source = readLines(fromA, before.sliceString(fromA, toA));
    if (source.length) removed.push(source);
    const target = readLines(fromB, text.toString());
    if (!target.length) return;
    const key = describeLines(target);
    inserted.set(key, [...inserted.get(key) ?? [], target]);
  }, true);
  return removed.flatMap((source) => {
    const target = inserted.get(describeLines(source))?.shift();
    return target ? source.map((line, index) => ({
      from: line.from, target: target[index]!.from, text: line.text, targetText: target[index]!.text
    })) : [];
  });
}

function keptPartOfLine(line: MovedLine, next: MovedLine | undefined): KeptTextRange | null {
  const same = line.text === line.targetText;
  const skipped = same ? 0 : line.text.length - withoutLevel(line.text).length;
  const targetSkipped = same ? 0 : line.targetText.length - withoutLevel(line.targetText).length;
  const length = Math.min(line.text.length - skipped, line.targetText.length - targetSkipped);
  const breaks = next?.from === line.from + line.text.length + 1 && next.target === line.target + line.targetText.length + 1
    && length === line.text.length - skipped ? 1 : 0;
  return length + breaks > 0
    ? { from: line.from + skipped, to: line.from + skipped + length + breaks, target: line.target + targetSkipped } : null;
}

function joinRanges(ranges: KeptTextRange[]) {
  const joined: KeptTextRange[] = [];
  for (const range of ranges.sort((a, b) => a.from - b.from)) {
    const previous = joined.at(-1);
    if (previous && previous.to === range.from && previous.target + previous.to - previous.from === range.target) previous.to = range.to;
    else joined.push({ ...range });
  }
  return joined;
}

/** What a structure edit, or its undo, left as it was and where that text now stands. */
export function describeKeptText(changes: ChangeSet, before: Text): KeptTextRange[] {
  const ranges: KeptTextRange[] = [];
  changes.iterGaps((from, target, length) => {
    if (length > 0) ranges.push({ from, to: from + length, target });
  });
  const lines = collectMovedLines(changes, before);
  lines.forEach((line, index) => {
    const range = keptPartOfLine(line, lines[index + 1]);
    if (range) ranges.push(range);
  });
  return joinRanges(ranges);
}
