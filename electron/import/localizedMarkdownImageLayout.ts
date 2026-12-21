import type { ImageIntrinsicSize } from './imageIntrinsicSize.js';

interface MarkdownImageRange {
  from: number;
  to: number;
}

export interface LocalizedImageLayoutResult {
  before: string;
  cursor: number;
  image: string;
}

const LARGE_IMAGE_MIN_WIDTH = 320;

function isLargeImage(size: ImageIntrinsicSize | null) {
  return size !== null && size.width >= LARGE_IMAGE_MIN_WIDTH;
}

function findLineStart(text: string, index: number) {
  return text.lastIndexOf('\n', Math.max(0, index - 1)) + 1;
}

function findLineEnd(text: string, index: number) {
  const lineEnd = text.indexOf('\n', index);
  return lineEnd >= 0 ? lineEnd : text.length;
}

function consumeInlineWhitespace(text: string, index: number) {
  let cursor = index;
  while (text[cursor] === ' ' || text[cursor] === '\t') {
    cursor += 1;
  }
  return cursor;
}

/** Where the link wrapping an image ends, `](target)` right after it, or -1; the target may hold balanced parentheses. */
function findWrappingLinkEnd(text: string, index: number) {
  if (!text.startsWith('](', index)) return -1;
  let depth = 0;
  for (let cursor = index + 2; cursor < text.length; cursor += 1) {
    const character = text[cursor];
    if (character === '\n') return -1;
    if (character === '(') depth += 1;
    else if (character === ')') {
      if (depth === 0) return cursor + 1;
      depth -= 1;
    }
  }
  return -1;
}

/**
 * A linked image, `[![alt](src)](target)`, moves as one piece: its link brackets are not text beside the image,
 * and a break inside them would undo the link.
 */
function findImageBlockRange(text: string, range: MarkdownImageRange) {
  let labelStart = range.from;
  while (labelStart > 0 && (text[labelStart - 1] === ' ' || text[labelStart - 1] === '\t')) labelStart -= 1;
  if (text[labelStart - 1] !== '[') return range;
  const labelEnd = consumeInlineWhitespace(text, range.to);
  const linkEnd = findWrappingLinkEnd(text, labelEnd);
  return linkEnd < 0 ? range : { from: labelStart - 1, to: linkEnd };
}

export function layoutLocalizedMarkdownImage(input: {
  imageMarkdown: string;
  markdown: string;
  range: MarkdownImageRange;
  size: ImageIntrinsicSize | null;
  textBeforeImage: string;
}): LocalizedImageLayoutResult {
  if (!isLargeImage(input.size)) {
    return { before: input.textBeforeImage, cursor: input.range.to, image: input.imageMarkdown };
  }

  const linked = findImageBlockRange(input.markdown, input.range);
  const prefix = input.markdown.slice(linked.from, input.range.from);
  const block = prefix.length <= input.textBeforeImage.length ? linked : input.range;
  const blockPrefix = input.markdown.slice(block.from, input.range.from);
  const blockSuffix = input.markdown.slice(input.range.to, block.to);
  const lineStart = findLineStart(input.markdown, block.from);
  const lineEnd = findLineEnd(input.markdown, block.to);
  const hasTextBefore = input.markdown.slice(lineStart, block.from).trim().length > 0;
  const hasTextAfter = input.markdown.slice(block.to, lineEnd).trim().length > 0;
  const textBeforeBlock = input.textBeforeImage.slice(0, input.textBeforeImage.length - blockPrefix.length);
  const before = hasTextBefore ? `${textBeforeBlock.replace(/[ \t]+$/u, '')}\n\n${blockPrefix}` : input.textBeforeImage;
  const image = `${input.imageMarkdown}${blockSuffix}${hasTextAfter ? '\n\n' : ''}`;
  const cursor = hasTextAfter ? consumeInlineWhitespace(input.markdown, block.to) : block.to;
  return { before, cursor, image };
}
