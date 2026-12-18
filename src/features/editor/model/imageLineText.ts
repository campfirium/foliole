import type { MarkdownImageMatch } from './markdownImageTypes';

// Only quote and heading syntax is hidden in preview; list, task and callout markers stay on screen.
const HIDDEN_PREFIX = /^\s*(?:(?:>|#{1,6}\s)\s*)*/;
const LINK_DESTINATION = /\]\([^)]*\)/g;
const VISIBLE_CHARACTER = /[^\s=*_~[\]]/;

/** Whether a line shows anything besides its images. */
export function hasTextBesideImages(
  lineFrom: number,
  lineText: string,
  images: readonly MarkdownImageMatch[],
  prefixShown = false
) {
  let rest = '';
  let end = 0;
  for (const image of images) {
    rest += lineText.slice(end, image.from - lineFrom);
    end = image.to - lineFrom;
  }
  rest += lineText.slice(end);
  const content = prefixShown ? rest : rest.replace(HIDDEN_PREFIX, '');
  return VISIBLE_CHARACTER.test(content.replace(LINK_DESTINATION, ']'));
}
