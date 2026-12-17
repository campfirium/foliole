import { findLeadingFrontmatter } from '../markdown/leadingFrontmatter.js';

export interface ImportedBodyRange {
  from: number;
  to: number;
}

export type ImportedBodyMatch =
  | { range: ImportedBodyRange; status: 'unique' }
  | { range: null; status: 'ambiguous' | 'missing' };

function resolveFrontmatterEnd(content: string) {
  return findLeadingFrontmatter(content)?.bodyStart ?? 0;
}

function resolveFirstHeadingEnd(content: string, from: number) {
  const match = /^(?:[ \t]*\r?\n)*[ \t]{0,3}#[ \t]+[^\r\n]*(?:(?:\r?\n)+|$)/u.exec(content.slice(from));
  return match ? from + match[0].length : from;
}

interface ImportedBodyIndex {
  content: string;
  searchFrom: number;
  loose?: { normalized: string; normalizedFrom: number; rawIndexes: number[] };
}

// One import anchors every highlight against the same body; keep its derived index instead of rebuilding it per call.
let cachedBodyIndex: ImportedBodyIndex | null = null;

function importedBodyIndex(content: string) {
  if (cachedBodyIndex?.content !== content) {
    cachedBodyIndex = { content, searchFrom: resolveFirstHeadingEnd(content, resolveFrontmatterEnd(content)) };
  }
  return cachedBodyIndex;
}

export function resolveImportedBodySearchFrom(content: string) {
  return importedBodyIndex(content).searchFrom;
}

function looseImportedBody(content: string) {
  const index = importedBodyIndex(content);
  if (!index.loose) {
    const { normalized, rawIndexes } = normalizeLooseWhitespaceWithMap(content);
    index.loose = { normalized, normalizedFrom: rawIndexes.findIndex((raw) => raw >= index.searchFrom), rawIndexes };
  }
  return index.loose;
}

function findExactOccurrences(content: string, excerpt: string, from: number) {
  const occurrences: ImportedBodyRange[] = [];
  let index = content.indexOf(excerpt, from);
  while (index >= 0) {
    occurrences.push({ from: index, to: index + excerpt.length });
    if (occurrences.length > 1) break;
    index = content.indexOf(excerpt, index + 1);
  }
  return occurrences;
}

export function classifyImportedBodyOccurrence(content: string, excerpt: string): ImportedBodyMatch {
  if (!excerpt) return { range: null, status: 'missing' };
  const matches = findExactOccurrences(content, excerpt, resolveImportedBodySearchFrom(content));
  if (matches.length === 0) return { range: null, status: 'missing' };
  if (matches.length > 1) return { range: null, status: 'ambiguous' };
  const range = matches[0];
  return range ? { range, status: 'unique' } : { range: null, status: 'missing' };
}

export function findUniqueImportedBodyOccurrence(content: string, excerpt: string) {
  return classifyImportedBodyOccurrence(content, excerpt).range;
}

function normalizeLooseWhitespaceWithMap(value: string) {
  let normalized = '';
  const rawIndexes: number[] = [];
  let pendingWhitespaceStart: number | null = null;

  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (character === undefined) continue;
    if (/\s/u.test(character)) {
      if (pendingWhitespaceStart === null) pendingWhitespaceStart = index;
      continue;
    }
    if (pendingWhitespaceStart !== null && normalized.length > 0) {
      normalized += ' ';
      rawIndexes.push(pendingWhitespaceStart);
      pendingWhitespaceStart = null;
    }
    normalized += character;
    rawIndexes.push(index);
  }
  return { normalized: normalized.trim(), rawIndexes };
}

function classifyLooseImportedBodyOccurrence(content: string, excerpt: string): ImportedBodyMatch {
  const normalizedContent = looseImportedBody(content);
  const normalizedExcerpt = normalizeLooseWhitespaceWithMap(excerpt).normalized;
  if (!normalizedContent.normalized || !normalizedExcerpt) return { range: null, status: 'missing' };
  const { normalizedFrom } = normalizedContent;
  if (normalizedFrom < 0) return { range: null, status: 'missing' };
  const first = normalizedContent.normalized.indexOf(normalizedExcerpt, normalizedFrom);
  if (first < 0) return { range: null, status: 'missing' };
  if (normalizedContent.normalized.indexOf(normalizedExcerpt, first + 1) >= 0) {
    return { range: null, status: 'ambiguous' };
  }
  const rawStart = normalizedContent.rawIndexes[first];
  const rawEnd = normalizedContent.rawIndexes[first + normalizedExcerpt.length - 1];
  return rawStart === undefined || rawEnd === undefined
    ? { range: null, status: 'missing' }
    : { range: { from: rawStart, to: rawEnd + 1 }, status: 'unique' };
}

export function classifyImportedBodyCandidate(content: string, excerpt: string): ImportedBodyMatch {
  const exact = classifyImportedBodyOccurrence(content, excerpt);
  return exact.status === 'missing' ? classifyLooseImportedBodyOccurrence(content, excerpt) : exact;
}

export function findUniqueAvailableImportedBodyOccurrence(
  content: string,
  excerpt: string,
  occupiedRanges: ImportedBodyRange[],
  classified?: ImportedBodyMatch
) {
  const candidate = (classified ?? classifyImportedBodyCandidate(content, excerpt)).range;
  if (!candidate) return null;
  const overlaps = occupiedRanges.some((range) => candidate.from < range.to && candidate.to > range.from);
  return overlaps ? null : candidate;
}

export function findFirstAvailableImportedBodyOccurrence(
  content: string,
  excerpt: string,
  occupiedRanges: ImportedBodyRange[]
) {
  if (!excerpt) return null;
  const bodyFrom = resolveImportedBodySearchFrom(content);
  let from = content.indexOf(excerpt, bodyFrom);
  while (from >= 0) {
    const candidate = { from, to: from + excerpt.length };
    const overlaps = occupiedRanges.some((range) => candidate.from < range.to && candidate.to > range.from);
    if (!overlaps) return candidate;
    from = content.indexOf(excerpt, from + 1);
  }
  return null;
}
