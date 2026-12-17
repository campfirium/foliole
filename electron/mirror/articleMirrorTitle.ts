import { countLeadingFrontmatterLines } from '../../lib/core/markdown/leadingFrontmatter.js';

const LEVEL_ONE_HEADING_PATTERN = /^\s{0,3}#\s+\S/;

export function hasArticleBodyTitleHeading(markdown: string) {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  let lineIndex = countLeadingFrontmatterLines(lines);
  while (lineIndex < lines.length && (lines[lineIndex] ?? '').trim().length === 0) {
    lineIndex += 1;
  }
  return LEVEL_ONE_HEADING_PATTERN.test(lines[lineIndex] ?? '');
}
