import { applyImportedHighlightAnchors } from '../database/importHighlightAnchors.js';

import { normalizeQuoteText } from './contextExcerptQuoteLocator.js';

/** Text the reader selected on a web page, with the text of the block around it. */
export interface PageSelection {
  context: string;
  text: string;
}

export interface TextRange {
  from: number;
  to: number;
}

/** Only letters and digits, so Markdown marks, spacing and punctuation written another way do not count. */
export function comparableText(value: string) {
  // A passage of symbols alone is compared as it is.
  return normalizeQuoteText(value).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '') || value.trim();
}

/** The one place that reads the same as the text. A near match is no match: a highlight must not cover other words. */
function findOnly(content: string, text: string): TextRange | null {
  const [found] = applyImportedHighlightAnchors({ content, highlights: [{ content: text, label: null }] }).highlights;
  if (found?.from === undefined || found.to === undefined) return null;
  return comparableText(content.slice(found.from, found.to)) === comparableText(text) ? { from: found.from, to: found.to } : null;
}

/** Where the selection is in the article, or null when it is not there or could be in several places. */
export function locatePageSelection(content: string, { context, text }: PageSelection): TextRange | null {
  const direct = findOnly(content, text);
  if (direct || !context || comparableText(context) === comparableText(text)) return direct;
  const block = findOnly(content, context);
  const inside = block && findOnly(content.slice(block.from, block.to), text);
  return inside ? { from: block.from + inside.from, to: block.from + inside.to } : null;
}
