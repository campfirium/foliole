/**
 * Images written as `![[label]](target)`. CommonMark parses `[[label]]` as a nested link label, so the
 * Markdown tree has no Image node for them, yet the editor displays them. Every reader that decides which
 * files a body uses must see the same images the editor shows, so both sides scan with this.
 */
export const BRACKETED_ALT_IMAGE_PREFIX = '![[';

export interface BracketedAltImage {
  /** Label text between `[[` and `]]`, unnormalized. */
  alt: string;
  start: number;
  /** Exclusive end, after the closing parenthesis. */
  end: number;
  targetFrom: number;
  targetTo: number;
}

export function findInlineClosingParen(text: string, from: number) {
  let escaped = false;
  for (let cursor = from; cursor < text.length; cursor += 1) {
    const character = text[cursor] ?? '';
    if (character === '\n') return -1;
    if (!escaped && character === ')') return cursor;
    escaped = !escaped && character === '\\';
  }
  return -1;
}

function bracketedAltImageAt(text: string, start: number): BracketedAltImage | null {
  const altFrom = start + BRACKETED_ALT_IMAGE_PREFIX.length;
  const altTo = text.indexOf(']]', altFrom);
  if (altTo < 0 || text[altTo + 2] !== '(') return null;
  const targetFrom = altTo + 3;
  const targetTo = findInlineClosingParen(text, targetFrom);
  if (targetTo < 0) return null;
  return { alt: text.slice(altFrom, altTo), start, end: targetTo + 1, targetFrom, targetTo };
}

export function collectBracketedAltImages(text: string) {
  const images: BracketedAltImage[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    const start = text.indexOf(BRACKETED_ALT_IMAGE_PREFIX, cursor);
    if (start < 0) break;
    const image = bracketedAltImageAt(text, start);
    if (image) images.push(image);
    cursor = image ? image.end : start + BRACKETED_ALT_IMAGE_PREFIX.length;
  }
  return images;
}
