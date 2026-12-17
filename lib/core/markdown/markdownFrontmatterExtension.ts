import type { BlockContext, Line } from '@lezer/markdown';

import { findLeadingFrontmatter } from './leadingFrontmatter.js';

interface MarkdownInputAccess {
  input?: {
    length: number;
    read(from: number, to: number): string;
  };
}

interface FrontmatterBlockBounds {
  afterTo: number;
  closingFrom: number;
  closingTo: number;
  contentFrom: number;
  contentTo: number;
  openingTo: number;
}

function isFrontmatterDelimiterText(value: string) {
  return value.trim() === '---';
}

function findFrontmatterBlockBounds(source: string): FrontmatterBlockBounds | null {
  const block = findLeadingFrontmatter(source);
  if (!block) return null;
  const openingTo = block.openingLine.length;
  const contentFrom = openingTo + block.newline.length;
  const closingFrom = block.bodyStart - block.closingNewline.length - block.closingLine.length;
  return {
    afterTo: block.bodyStart,
    closingFrom,
    closingTo: closingFrom + block.closingLine.length,
    contentFrom,
    contentTo: block.empty ? contentFrom : closingFrom - 1,
    openingTo
  };
}

export function parseFrontmatterBlock(cx: BlockContext, line: Line) {
  if (cx.lineStart !== 0 || !isFrontmatterDelimiterText(line.text.slice(line.pos))) return false;
  const input = (cx as unknown as MarkdownInputAccess).input;
  if (!input) return false;
  const source = input.read(0, input.length);
  const bounds = findFrontmatterBlockBounds(source);
  if (!bounds) return false;

  const children = [cx.elt('FrontmatterDelimiter', 0, bounds.openingTo)];
  if (bounds.contentFrom < bounds.contentTo) {
    children.push(cx.elt('FrontmatterContent', bounds.contentFrom, bounds.contentTo));
  }
  children.push(cx.elt('FrontmatterDelimiter', bounds.closingFrom, bounds.closingTo));
  cx.addElement(cx.elt('Frontmatter', 0, bounds.closingTo, children));
  while (cx.lineStart < bounds.afterTo && cx.nextLine()) {
    // Move the block parser past the consumed frontmatter block.
  }
  return true;
}
