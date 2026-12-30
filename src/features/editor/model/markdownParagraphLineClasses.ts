import type { MarkdownBlockRange, MarkdownLineClassRange } from './markdownBlockProjection';
import type { MarkdownSyntaxTree } from './markdownLinkReferences';

type MarkdownSyntaxNode = MarkdownSyntaxTree['topNode'];

interface PlainLine {
  blank: boolean;
  from: number;
}

const PARAGRAPH_LINE_CLASS_PRIORITY = 0;
/** Blocks whose blank lines are content, not the space between two paragraphs. */
const VERBATIM_BLOCKS = new Set(['CodeBlock', 'FencedCode', 'Frontmatter', 'MathBlock']);

function collectVerbatimRanges(node: MarkdownSyntaxNode, ranges: Array<{ from: number; to: number }> = []) {
  if (VERBATIM_BLOCKS.has(node.name)) {
    ranges.push({ from: node.from, to: node.to });
    return ranges;
  }
  for (let child = node.firstChild; child; child = child.nextSibling) collectVerbatimRanges(child, ranges);
  return ranges;
}

function collectLines(source: string, verbatimRanges: Array<{ from: number; to: number }>) {
  const lines: PlainLine[] = [];
  let from = 0;
  let rangeIndex = 0;
  for (const text of source.split('\n')) {
    while (rangeIndex < verbatimRanges.length && verbatimRanges[rangeIndex]!.to < from) rangeIndex += 1;
    const range = verbatimRanges[rangeIndex];
    const verbatim = range !== undefined && range.from < from && from < range.to;
    lines.push({ blank: !verbatim && /^[ \t]*$/.test(text), from });
    from += text.length + 1;
  }
  return lines;
}

/**
 * The blank lines that only separate paragraphs. In each run it is the line before the next paragraph, and also
 * the line after the previous one once another line is left to write on. Blank lines beyond those were left on
 * purpose and stay full lines, as does the one a new paragraph starts on, so writing there moves nothing.
 */
function collectGapLines(lines: PlainLine[]) {
  const gaps = new Set<number>();
  for (let start = 0; start < lines.length; start += 1) {
    if (!lines[start]!.blank) continue;
    let end = start;
    while (lines[end + 1]?.blank) end += 1;
    const length = end - start + 1;
    const hasNext = end + 1 < lines.length;
    if (start > 0) {
      if (hasNext) gaps.add(end);
      if (length >= (hasNext ? 3 : 2)) gaps.add(start);
    }
    start = end;
  }
  return gaps;
}

export function collectPlainParagraphLineClassRanges(
  tree: MarkdownSyntaxTree,
  source: string,
  offset: number,
  blockRanges: MarkdownBlockRange[],
  occupiedLineStarts: ReadonlySet<number>
): MarkdownLineClassRange[] {
  const thematicBreakStarts = new Set(blockRanges.map((range) => range.from));
  const lines = collectLines(source, collectVerbatimRanges(tree.topNode));
  const gaps = collectGapLines(lines);
  const ranges: MarkdownLineClassRange[] = [];
  lines.forEach((line, index) => {
    const from = offset + line.from;
    if (occupiedLineStarts.has(from) || thematicBreakStarts.has(from)) return;
    const className = gaps.has(index) ? 'cm-line-paragraph-gap'
      : gaps.has(index + 1) ? 'cm-line-paragraph cm-line-before-gap' : 'cm-line-paragraph';
    ranges.push({ className, from, priority: PARAGRAPH_LINE_CLASS_PRIORITY });
  });
  return ranges;
}
