import type { MarkdownImageMatch } from './markdownImageTypes';

const BLOCK_PREFIX = /^(?:\s*(?:>|[-+*]\s|\d+[.)]\s|#{1,6}\s|\[[ xX]\]\s|\[![\w-]+\][-+]?))*/;
const LINK_DESTINATION = /\]\([^)]*\)/g;

/** Whether a line shows any words besides its images; prefixes and link targets are hidden in preview. */
export function hasTextBesideImages(lineFrom: number, lineText: string, images: readonly MarkdownImageMatch[]) {
  let rest = '';
  let end = 0;
  for (const image of images) {
    rest += lineText.slice(end, image.from - lineFrom);
    end = image.to - lineFrom;
  }
  rest += lineText.slice(end);
  return /[\p{L}\p{N}]/u.test(rest.replace(BLOCK_PREFIX, '').replace(LINK_DESTINATION, ']'));
}
