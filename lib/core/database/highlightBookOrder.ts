import type { HighlightSourceBook } from '../import/highlightSourceBooks.js';
import { titleSimilarity } from '../import/titleSimilarity.js';

import type { DatabaseDriver } from './driver.js';
import { readHighlightImportTarget } from './importHighlightsTarget.js';

const SAMPLES_PER_BOOK = 3;
/** Long enough to be in one book only, short enough to fit between two images or footnotes. */
const SAMPLE_LENGTH = 24;

const comparableText = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, '');

/** Looks a few of a book's longest highlights up in the topic's text and counts those that are in it. */
export function createBookTextSampler(driver: DatabaseDriver, nodeId: string) {
  const text = comparableText(readHighlightImportTarget(driver, nodeId)?.sections.map(({ content }) => content).join('\n') ?? '');
  return (book: HighlightSourceBook) => {
    const samples = book.entries.filter(({ kind }) => kind === 'highlight').sort((left, right) => right.text.length - left.text.length)
      .slice(0, SAMPLES_PER_BOOK).map((entry) => comparableText(entry.text)).filter((sample) => sample.length >= SAMPLE_LENGTH);
    return samples.filter((sample) => {
      const middle = Math.floor((sample.length - SAMPLE_LENGTH) / 2);
      return text.includes(sample.slice(middle, middle + SAMPLE_LENGTH));
    }).length;
  };
}

/** The same title first, then the books whose highlights are in the text, then the nearest titles. */
export function orderBooksByLikelihood<T extends HighlightSourceBook>(books: T[], title: string, foundSamples: number[]): T[] {
  return books.map((book, index) => ({ book, found: foundSamples[index] ?? 0, similarity: titleSimilarity(book.title, title) }))
    .sort((left, right) => Number(right.similarity === 1) - Number(left.similarity === 1) || right.found - left.found
      || right.similarity - left.similarity).map(({ book }) => book);
}
