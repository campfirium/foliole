import { resolveImportedBodySearchFrom } from '../database/importHighlightBodyMatching.js';

import { normalizeFullTextWithMap } from './contextExcerptFullTextNormalize.js';

/** One text of a book: the book's own, a chapter's, or a part of a long one. */
export interface BookSection {
  content: string;
  nodeId: string;
}

export interface BookPassage {
  from: number;
  nodeId: string;
  /** Where it starts when all texts of the book are read one after another, without spaces and markup. */
  position: number;
  to: number;
}

interface IndexedSection {
  nodeId: string;
  /** Where each character of `text` is in the stored text. */
  rawIndexes: Int32Array;
  start: number;
  text: string;
}

export interface BookTextIndex {
  sections: IndexedSection[];
}

/** Stored offsets count both characters of a CRLF, which the normalized text has as one. */
function lineEndingOffsets(content: string) {
  if (!content.includes('\r\n')) return null;
  const offsets: number[] = [];
  for (let index = 0; index < content.length; index += 1) {
    if (content[index] === '\r' && content[index + 1] === '\n') index += 1;
    offsets.push(index);
  }
  return offsets;
}

/** Spacing and markup differ between a device and an imported text, so neither counts. */
export function comparableText(value: string) {
  return normalizeFullTextWithMap(value).normalized.replaceAll(' ', '');
}

function indexSection({ content, nodeId }: BookSection, start: number): IndexedSection {
  const { normalized, rawIndexes } = normalizeFullTextWithMap(content);
  const offsets = lineEndingOffsets(content);
  // The title at the top repeats words of the text and never takes a highlight.
  const searchFrom = resolveImportedBodySearchFrom(content);
  const kept: number[] = [];
  const characters: string[] = [];
  for (let index = 0; index < rawIndexes.length; index += 1) {
    const raw = offsets ? offsets[rawIndexes[index]!]! : rawIndexes[index]!;
    if (normalized[index] === ' ' || raw < searchFrom) continue;
    characters.push(normalized[index]!);
    kept.push(raw);
  }
  return { nodeId, rawIndexes: Int32Array.from(kept), start, text: characters.join('') };
}

export function indexBookText(sections: BookSection[]): BookTextIndex {
  let start = 0;
  return { sections: sections.map((section) => {
    const indexed = indexSection(section, start);
    start += indexed.text.length;
    return indexed;
  }) };
}

export function toPassage(section: IndexedSection, from: number, to: number): BookPassage {
  return { from: section.rawIndexes[from]!, nodeId: section.nodeId, position: section.start + from, to: section.rawIndexes[to - 1]! + 1 };
}

/** Enough characters to be rare in a book, so that one pass over it serves any number of texts. */
const OPENING = 8;

function groupByOpening(texts: string[]) {
  const groups = new Map<string, number[]>();
  texts.forEach((text, at) => {
    if (!text) return;
    const opening = text.slice(0, OPENING);
    const group = groups.get(opening);
    if (group) group.push(at);
    else groups.set(opening, [at]);
  });
  return groups;
}

/** For each text every place in the book that has it, up to `limit`. */
export function findPassages(index: BookTextIndex, texts: string[], limit: number) {
  const found: BookPassage[][] = texts.map(() => []);
  const groups = groupByOpening(texts);
  const lengths = [...new Set([...groups.keys()].map((opening) => opening.length))];
  for (const section of index.sections) {
    for (let from = 0; from < section.text.length; from += 1) {
      for (const length of lengths) {
        for (const at of groups.get(section.text.slice(from, from + length)) ?? []) {
          const text = texts[at]!;
          if (found[at]!.length < limit && section.text.startsWith(text, from)) found[at]!.push(toPassage(section, from, from + text.length));
        }
      }
    }
  }
  return found;
}

/** The position of a place already stored as an offset in one of the texts. */
export function positionOf(index: BookTextIndex, nodeId: string, from: number) {
  const section = index.sections.find((item) => item.nodeId === nodeId);
  if (!section) return null;
  // Offsets only rise, and every highlight imported earlier is looked up here.
  let low = 0;
  let high = section.rawIndexes.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (section.rawIndexes[middle]! < from) low = middle + 1;
    else high = middle;
  }
  return low < section.rawIndexes.length ? section.start + low : null;
}
