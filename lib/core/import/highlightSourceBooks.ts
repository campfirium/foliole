import { hashTextBody } from '../database/textBodyHash.js';

export interface HighlightSourceRecord {
  bookLine: string;
  kind: 'bookmark' | 'highlight' | 'note';
  location: { end: number; start: number } | null;
  /** Position in the file; the file is only ever appended to. */
  order: number;
  page: string | null;
  text: string;
}

export interface HighlightSourceEntry {
  /** The same for the same clipping, however much the file grows. */
  identity: string;
  kind: 'highlight' | 'note';
  location: HighlightSourceRecord['location'];
  note: string | null;
  order: number;
  page: string | null;
  text: string;
}

export interface HighlightSourceBook {
  author: string | null;
  bookLine: string;
  entries: HighlightSourceEntry[];
  title: string;
}

/** Splits "Title (Series) (Author)" at the last bracket pair, which may itself contain brackets. */
export function splitBookLine(bookLine: string) {
  if (!/[)）]$/u.test(bookLine)) return { author: null, title: bookLine };
  let depth = 0;
  for (let index = bookLine.length - 1; index > 0; index -= 1) {
    if (/[)）]/u.test(bookLine[index]!)) depth += 1;
    if (/[(（]/u.test(bookLine[index]!)) depth -= 1;
    if (depth > 0) continue;
    const title = bookLine.slice(0, index).trim();
    return title ? { author: bookLine.slice(index + 1, -1).trim() || null, title } : { author: null, title: bookLine };
  }
  return { author: null, title: bookLine };
}

function findNotedHighlight(note: HighlightSourceRecord, highlights: HighlightSourceRecord[]) {
  const at = note.location?.start;
  if (at === undefined) {
    const samePage = note.page === null ? [] : highlights.filter((item) => !item.location && item.page === note.page);
    return samePage.length === 1 ? samePage[0]! : null;
  }
  const endingHere = highlights.filter((item) => item.location?.end === at);
  if (endingHere.length > 0) return endingHere.at(-1)!;
  const around = highlights.filter((item) => item.location && item.location.start <= at && at <= item.location.end);
  return around.length === 1 ? around[0]! : null;
}

/** A rewritten note is appended at the same place, so the last one there is the note as it stands. */
function latestNotes(records: HighlightSourceRecord[]) {
  const places = new Map<string, { first: HighlightSourceRecord; last: HighlightSourceRecord }>();
  for (const record of records) {
    const place = record.location ? `at:${record.location.start}` : record.page !== null ? `page:${record.page}:${record.text}` : `${record.order}`;
    const known = places.get(place);
    places.set(place, { first: known?.first ?? record, last: record });
  }
  return [...places.values()];
}

function identify(record: HighlightSourceRecord) {
  const place = record.location ? record.location.start : `page:${record.page ?? ''}`;
  return hashTextBody(JSON.stringify([record.bookLine, record.kind, record.text, place]));
}

function buildBook(bookLine: string, records: HighlightSourceRecord[]): HighlightSourceBook {
  // The very same clipping twice has one identity and can only be one excerpt.
  const highlights = new Map<string, HighlightSourceRecord>();
  for (const record of records) {
    const identity = identify(record);
    if (record.kind === 'highlight' && !highlights.has(identity)) highlights.set(identity, record);
  }
  const notes = new Map<HighlightSourceRecord, string[]>();
  const entries: HighlightSourceEntry[] = [];
  for (const { first, last } of latestNotes(records.filter((record) => record.kind === 'note'))) {
    const highlight = findNotedHighlight(last, [...highlights.values()]);
    if (highlight) {
      const attached = notes.get(highlight) ?? [];
      if (!attached.includes(last.text)) notes.set(highlight, [...attached, last.text]);
      continue;
    }
    entries.push({ identity: identify(first), kind: 'note', location: last.location, note: null, order: first.order, page: last.page, text: last.text });
  }
  for (const [identity, highlight] of highlights) {
    entries.push({ identity, kind: 'highlight', location: highlight.location,
      note: notes.get(highlight)?.join('\n') ?? null, order: highlight.order,
      page: highlight.page, text: highlight.text });
  }
  entries.sort((left, right) => (left.location?.start ?? Infinity) - (right.location?.start ?? Infinity) || left.order - right.order);
  return { ...splitBookLine(bookLine), bookLine, entries };
}

export function groupHighlightSourceBooks(records: HighlightSourceRecord[]): HighlightSourceBook[] {
  const books = new Map<string, HighlightSourceRecord[]>();
  for (const record of records) {
    if (record.kind === 'bookmark') continue;
    const known = books.get(record.bookLine);
    if (known) known.push(record);
    else books.set(record.bookLine, [record]);
  }
  return [...books].map(([bookLine, bookRecords]) => buildBook(bookLine, bookRecords));
}

/** Leaves out what shops add in brackets, and how a title happens to be spaced, cased or punctuated. */
function comparableTitle(title: string) {
  const plain = (value: string) => value.toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, '');
  const normalized = title.normalize('NFKC');
  return plain(normalized.replace(/\([^()]*\)|\[[^[\]]*\]|【[^【】]*】/gu, ' ')) || plain(normalized);
}

/** The one book with this title, or null when none or several have it. */
export function findHighlightSourceBookByTitle(books: HighlightSourceBook[], title: string) {
  const wanted = comparableTitle(title);
  const matches = wanted ? books.flatMap((book, index) => (comparableTitle(book.title) === wanted ? [index] : [])) : [];
  return matches.length === 1 ? matches[0]! : null;
}
