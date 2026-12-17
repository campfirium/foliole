/**
 * Single recognition, split and join rule for the YAML block at the very start of a Topic.
 * Rule (same as the editor parser): the block starts at offset 0, a delimiter line is `---` with
 * optional surrounding whitespace, and an unclosed block is not a block.
 * Newline contract: only the opening line up to and including the closing delimiter line and its
 * line ending belong to the block. Whatever follows (including blank lines) stays in the body, so
 * `joinLeadingFrontmatter(splitLeadingFrontmatter(x))` reproduces `x` byte for byte.
 */
export interface LeadingFrontmatterBlock {
  /** Offset of the first character after the closing delimiter line and its line ending. */
  bodyStart: number;
  /** Raw closing delimiter line text without its line ending. */
  closingLine: string;
  /** Line ending after the closing delimiter, empty at end of text. */
  closingNewline: string;
  /** True for `---` immediately followed by `---` (no content lines). */
  empty: boolean;
  /** YAML text between the delimiter lines, without the line ending before the closing delimiter. */
  frontmatter: string;
  /** Line ending used by the opening delimiter line. */
  newline: string;
  /** Raw opening delimiter line text without its line ending. */
  openingLine: string;
}

export interface LeadingFrontmatterParts extends Omit<LeadingFrontmatterBlock, 'bodyStart'> {
  body: string;
}

function isDelimiterText(value: string) {
  return value.trim() === '---';
}

function lineEndOf(source: string, from: number) {
  const newline = source.indexOf('\n', from);
  return newline < 0 ? source.length : newline;
}

function trimCarriageReturn(source: string, to: number) {
  return to > 0 && source[to - 1] === '\r' ? to - 1 : to;
}

export function findLeadingFrontmatter(source: string): LeadingFrontmatterBlock | null {
  const openingLineEnd = lineEndOf(source, 0);
  const openingTo = trimCarriageReturn(source, openingLineEnd);
  if (!isDelimiterText(source.slice(0, openingTo))) return null;
  const newline = source.slice(openingTo, openingLineEnd < source.length ? openingLineEnd + 1 : openingLineEnd);
  const contentFrom = openingLineEnd < source.length ? openingLineEnd + 1 : source.length;

  let lineFrom = contentFrom;
  while (lineFrom < source.length) {
    const lineEnd = lineEndOf(source, lineFrom);
    const lineTo = trimCarriageReturn(source, lineEnd);
    if (isDelimiterText(source.slice(lineFrom, lineTo))) {
      const empty = lineFrom === contentFrom;
      const contentTo = empty ? contentFrom : trimCarriageReturn(source, lineFrom - 1);
      return {
        bodyStart: lineEnd < source.length ? lineEnd + 1 : lineEnd,
        closingLine: source.slice(lineFrom, lineTo),
        closingNewline: source.slice(lineTo, lineEnd < source.length ? lineEnd + 1 : lineEnd),
        empty,
        frontmatter: source.slice(contentFrom, contentTo),
        newline: newline || '\n',
        openingLine: source.slice(0, openingTo)
      };
    }
    lineFrom = lineEnd < source.length ? lineEnd + 1 : source.length;
  }
  return null;
}

export function splitLeadingFrontmatter(source: string): LeadingFrontmatterParts | null {
  const block = findLeadingFrontmatter(source);
  if (!block) return null;
  const { bodyStart, ...rest } = block;
  return { ...rest, body: source.slice(bodyStart) };
}

export function joinLeadingFrontmatter(parts: LeadingFrontmatterParts, frontmatter: string = parts.frontmatter) {
  const content = parts.empty && frontmatter === '' ? '' : `${frontmatter}${parts.newline}`;
  return `${parts.openingLine}${parts.newline}${content}${parts.closingLine}${parts.closingNewline}${parts.body}`;
}

/** Content without its leading YAML block; unchanged when there is no closed block. */
export function stripLeadingFrontmatter(source: string) {
  const block = findLeadingFrontmatter(source);
  return block ? source.slice(block.bodyStart) : source;
}

/** Lines between the delimiters (no line endings); empty when there is no closed block. */
export function readLeadingFrontmatterLines(source: string) {
  const block = findLeadingFrontmatter(source);
  if (!block || block.empty) return [];
  return block.frontmatter.split(/\r?\n/u);
}

/**
 * Number of leading lines taken by a closed block (0 when none) for callers that already split the
 * text into lines. Equals the delimiter-to-delimiter line span of `findLeadingFrontmatter`.
 */
export function countLeadingFrontmatterLines(lines: readonly string[]) {
  if (!isDelimiterText(lines[0] ?? '')) return 0;
  for (let index = 1; index < lines.length; index += 1) {
    if (isDelimiterText(lines[index] ?? '')) return index + 1;
  }
  return 0;
}

/**
 * Full Markdown text of a Topic stored as separate YAML field and body: the field already ends with its
 * closing delimiter line. Only when the field has no trailing line ending and the body is not empty is one
 * line ending (the field's own style) added, so the delimiter never fuses with the first body line.
 */
export function joinNodeFrontmatterAndBody(frontmatter: string | null | undefined, body: string) {
  if (!frontmatter) return body;
  if (!body || frontmatter.endsWith('\n')) return `${frontmatter}${body}`;
  return `${frontmatter}${frontmatter.includes('\r\n') ? '\r\n' : '\n'}${body}`;
}

/** A stored YAML field larger than this stays in the body instead (same cap as the one-time migration). */
export const NODE_FRONTMATTER_MAX_BYTES = 64 * 1024;

/**
 * Inbound split for text that enters a Topic as one string (import, Readwise, Feed, Agent, alternate body).
 * The leading block moves whole (fences, line endings and delimiter whitespace untouched) into the field;
 * an over-sized block stays in the body. `joinNodeFrontmatterAndBody` of the result reproduces the input.
 */
export function splitNodeFrontmatterAndBody(source: string): { body: string; frontmatter: string | null } {
  const block = findLeadingFrontmatter(source);
  if (!block) return { body: source, frontmatter: null };
  const frontmatter = source.slice(0, block.bodyStart);
  if (new TextEncoder().encode(frontmatter).length > NODE_FRONTMATTER_MAX_BYTES) return { body: source, frontmatter: null };
  return { body: source.slice(block.bodyStart), frontmatter };
}
