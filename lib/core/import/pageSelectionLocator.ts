import { readMarkdownVisibleText, type MarkdownSpan } from '../markdown/markdownVisibleText.js';

import { normalizeChineseVariants } from './chineseVariantNormalization.js';

/** Text the reader selected on a web page, with the text of the block around it. */
export interface PageSelection {
  context: string;
  text: string;
}

export interface TextRange {
  from: number;
  to: number;
}

interface Glyph extends TextRange {
  char: string;
}

/** Vowel signs and accents written on their own belong to the letter. */
const WORD = /[\p{L}\p{M}\p{N}]/u;
/** Scripts that write words apart, where a match inside a word is another word. */
const SPACED = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Latin}\p{N}]/u;

/** The characters that count in a comparison, each with its place in the source. Spacing never counts. */
function readGlyphs(source: string, hidden?: Uint8Array) {
  const glyphs: Glyph[] = [];
  let from = 0;
  for (const point of source) {
    const to = from + point.length;
    if (!hidden?.[from]) {
      for (const char of normalizeChineseVariants(point.normalize('NFKC'))) {
        if (!/[\s\p{Cf}]/u.test(char)) glyphs.push({ char, from, to });
      }
    }
    from = to;
  }
  return glyphs;
}

/** Only letters and digits, so punctuation written another way does not count. */
function words(glyphs: Glyph[]) {
  const found = glyphs.filter(({ char }) => WORD.test(char));
  // A passage of symbols alone is compared as it is.
  return found.length ? found : glyphs;
}

const join = (glyphs: Glyph[]) => glyphs.map(({ char }) => char).join('');

/** Lower case that keeps every place where it was. */
const fold = (value: string) => Array.from(value, (char) => {
  const lower = char.toLocaleLowerCase();
  return lower.length === char.length ? lower : char;
}).join('');

/** How a passage of plain text compares with another. */
export function comparableText(value: string) {
  return fold(join(words(readGlyphs(value))));
}

/** How an excerpt of an article compares: by what its Markdown shows. */
export function comparableMarkdown(value: string) {
  return fold(join(words(readGlyphs(value, readMarkdownVisibleText(value).hidden))));
}

/** The one place in `key` that reads `wanted`, in its own case if it can be told by that. */
function findOnly(key: string, wanted: string) {
  if (!wanted) return null;
  for (const [haystack, needle] of [[key, wanted], [fold(key), fold(wanted)]] as const) {
    const at = haystack.indexOf(needle);
    if (at >= 0) return haystack.indexOf(needle, at + 1) < 0 ? { at, length: needle.length } : null;
  }
  return null;
}

/**
 * The punctuation between each two letters. A page shows the brackets of a footnote mark, which its Markdown hides;
 * asterisks are left over where bold runs stand next to each other.
 */
function between(glyphs: Glyph[]) {
  const gaps: string[] = [];
  let gap = '';
  for (const { char } of glyphs) {
    if (WORD.test(char)) {
      gaps.push(gap);
      gap = '';
    } else if (!'[]*'.includes(char)) gap += char;
  }
  return gaps.slice(1).join('\n');
}

/** Takes in the punctuation the selection starts and ends with, as far as the article has the same. */
function withPunctuation(glyphs: Glyph[], wanted: Glyph[], first: number, last: number) {
  let head = wanted.findIndex(({ char }) => WORD.test(char));
  let tail = wanted.length - 1;
  while (tail >= 0 && !WORD.test(wanted[tail]!.char)) tail -= 1;
  let start = first;
  let end = last;
  while (head > 0 && glyphs[start - 1]?.char === wanted[head - 1]!.char) [start, head] = [start - 1, head - 1];
  while (tail >= 0 && tail < wanted.length - 1 && glyphs[end + 1]?.char === wanted[tail + 1]!.char) [end, tail] = [end + 1, tail + 1];
  return { from: glyphs[start]!.from, to: glyphs[end]!.to };
}

/** Widens a range that would cut through a link, a footnote or emphasis. */
function wholeConstructs(constructs: MarkdownSpan[], { from, to }: TextRange): TextRange {
  const cut = constructs.find((span) =>
    (span.from < from && from < span.to && span.to < to) || (from < span.from && span.from < to && to < span.to));
  if (!cut) return { from, to };
  return wholeConstructs(constructs, { from: Math.min(from, cut.from), to: Math.max(to, cut.to) });
}

function cutsWord(content: string, { from, to }: TextRange) {
  const joined = (at: number) => SPACED.test(content.charAt(at - 1)) && SPACED.test(content.charAt(at));
  return joined(from) || joined(to);
}

/** Where `key` reads the selection, told apart by the block around it when it reads so in several places. */
function findSelection(key: string, wanted: string, around: string) {
  const block = around ? findOnly(key, around) : null;
  const direct = findOnly(key, wanted);
  if (direct) return { ...direct, inBlock: Boolean(block) };
  const inside = block && findOnly(key.slice(block.at, block.at + block.length), wanted);
  return inside ? { at: block.at + inside.at, inBlock: true, length: inside.length } : null;
}

/**
 * Where the selection is in the article, or null when it is not there or could be in several places.
 * The page shows the article without its Markdown, so the search is in what the Markdown shows.
 * A near match is no match: a highlight must not cover other words.
 */
export function locatePageSelection(content: string, { context, text }: PageSelection): TextRange | null {
  const { constructs, hidden, tables } = readMarkdownVisibleText(content);
  const glyphs = readGlyphs(content, hidden);
  const selected = readGlyphs(text);
  // A selection of symbols alone is looked for among all characters.
  const lettered = selected.some(({ char }) => WORD.test(char));
  const shown = lettered ? words(glyphs) : glyphs;
  const key = join(shown);
  const found = findSelection(key, join(words(selected)), context ? join(words(readGlyphs(context))) : '');
  if (!found) return null;
  // `key` counts UTF-16 units, the glyphs count characters.
  const first = [...key.slice(0, found.at)].length;
  const last = first + [...key.slice(found.at, found.at + found.length)].length - 1;
  const start = glyphs.indexOf(shown[first]!);
  const end = glyphs.indexOf(shown[last]!);
  if (lettered && fold(between(glyphs.slice(start, end + 1))) !== fold(between(selected))) return null;
  const range = wholeConstructs(constructs, withPunctuation(glyphs, selected, start, end));
  // Part of a word, from a block the article does not have, was selected somewhere else on the page.
  if (context && !found.inBlock && cutsWord(content, range)) return null;
  // Rows of a table cut out of it are no table.
  const rows = content.slice(range.from, range.to).includes('\n');
  return rows && tables.some((table) => table.from < range.to && range.from < table.to) ? null : range;
}
