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
  /** Stays the same when the file later gains an adjusted copy of the same highlight. */
  identity: string;
  kind: 'highlight' | 'note';
  location: HighlightSourceRecord['location'];
  note: string | null;
  order: number;
  text: string;
}

export interface HighlightSourceBook {
  author: string | null;
  bookLine: string;
  entries: HighlightSourceEntry[];
  mergedCount: number;
  title: string;
}

interface HighlightGroup {
  current: HighlightSourceRecord;
  members: HighlightSourceRecord[];
}

const squash = (value: string) => value.replace(/\s+/gu, ' ').trim();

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

function sharedEdgeLength(left: string, right: string) {
  for (let length = Math.min(left.length, right.length); length > 0; length -= 1) {
    if (left.endsWith(right.slice(0, length)) || right.endsWith(left.slice(0, length))) return length;
  }
  return 0;
}

/** Which of two records of the same passage to keep, or null when they are different passages. */
function chooseVersion(earlier: HighlightSourceRecord, later: HighlightSourceRecord) {
  if (!earlier.location || !later.location) {
    if (earlier.location || later.location || earlier.page !== later.page) return null;
    return squash(earlier.text) === squash(later.text) ? earlier : null;
  }
  if (earlier.location.start > later.location.end || later.location.start > earlier.location.end) return null;
  const [left, right] = [squash(earlier.text), squash(later.text)];
  if (left.includes(right)) return earlier;
  if (right.includes(left)) return later;
  return sharedEdgeLength(left, right) * 2 >= Math.min(left.length, right.length) ? later : null;
}

function groupHighlights(records: HighlightSourceRecord[]) {
  let groups: HighlightGroup[] = [];
  for (const record of records) {
    const group: HighlightGroup = { current: record, members: [record] };
    const separate: HighlightGroup[] = [];
    for (const candidate of groups) {
      const kept = chooseVersion(candidate.current, group.current);
      if (!kept) {
        separate.push(candidate);
        continue;
      }
      group.current = kept;
      group.members.push(...candidate.members);
    }
    groups = [...separate, group];
  }
  for (const group of groups) group.members.sort((left, right) => left.order - right.order);
  return groups;
}

function findNoteGroup(note: HighlightSourceRecord, groups: HighlightGroup[]) {
  const matching = (accepts: (member: HighlightSourceRecord) => boolean) => groups.filter((group) => group.members.some(accepts));
  const at = note.location?.start;
  if (at === undefined) {
    const samePage = note.page === null ? [] : matching((member) => !member.location && member.page === note.page);
    return samePage.length === 1 ? samePage[0]! : null;
  }
  const endingHere = matching((member) => member.location?.end === at);
  if (endingHere.length > 0) return endingHere.length === 1 ? endingHere[0]! : null;
  const around = matching((member) => Boolean(member.location && member.location.start <= at && at <= member.location.end));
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
  const highlights = records.filter((record) => record.kind === 'highlight');
  const groups = groupHighlights(highlights);
  const notes = new Map<HighlightGroup, string[]>();
  const entries: HighlightSourceEntry[] = [];
  for (const { first, last } of latestNotes(records.filter((record) => record.kind === 'note'))) {
    const group = findNoteGroup(last, groups);
    if (group) {
      const attached = notes.get(group) ?? [];
      if (!attached.includes(last.text)) notes.set(group, [...attached, last.text]);
      continue;
    }
    entries.push({ identity: identify(first), kind: 'note', location: last.location, note: null, order: first.order, text: last.text });
  }
  for (const group of groups) {
    entries.push({ identity: identify(group.members[0]!), kind: 'highlight', location: group.current.location,
      note: notes.get(group)?.join('\n') ?? null, order: group.members[0]!.order, text: group.current.text });
  }
  entries.sort((left, right) => (left.location?.start ?? Infinity) - (right.location?.start ?? Infinity) || left.order - right.order);
  return { ...splitBookLine(bookLine), bookLine, entries, mergedCount: highlights.length - groups.length };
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
