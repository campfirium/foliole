import type { HighlightSourceRecord } from './highlightSourceBooks.js';

const SEPARATOR = /^={10}\s*$/;
// The device writes this line in its own language; only the kind and the two number labels are read from it.
const NOTE = /\bnote\b|notiz|\bnota\b|notitie|笔记|筆記|メモ|заметк/iu;
const BOOKMARK = /bookmark|lesezeichen|signet|marcador|segnalibro|bladwijzer|书签|書籤|ブックマーク|закладк/iu;
const HIGHLIGHT = /highlight|markierung|surlignement|subrayado|evidenziazione|destaque|markering|标注|標註|ハイライト|выделен/iu;
const RANGE = String.raw`(\d+)(?:\s*[-–]\s*(\d+))?`;
const LOCATION = new RegExp(String.raw`(?:location|loc\.|position|posici[oó]n|posizione|posi[cç][aã]o|emplacement|locatie|мест\p{L}*|位置)[^\d|]{0,6}${RANGE}`, 'iu');
const UNLABELLED_RANGE = /(\d+)\s*[-–]\s*(\d+)/u;
const PAGE = /(?:page|seite|p[aá]gina|страниц\p{L}*)\s*([ivxlcdm]+\b|\d+)|(\d+)\s*(?:页|頁|ページ)/iu;

export interface ParsedClippings {
  /** How many highlights of each book, by its line in the file, the publisher's limit left without text. */
  limitReachedByBook: Map<string, number>;
  records: HighlightSourceRecord[];
  unreadableCount: number;
}

interface ClippingSection {
  body: string;
  bookLine: string;
  detail: string;
}

function readSections(text: string) {
  const lines = text.replace(/\uFEFF/gu, '').replace(/\r\n?/gu, '\n').split('\n');
  const sections: string[][] = [];
  let current: string[] = [];
  let separators = 0;
  for (const line of lines) {
    if (!SEPARATOR.test(line)) {
      current.push(line);
      continue;
    }
    separators += 1;
    sections.push(current);
    current = [];
  }
  sections.push(current);
  return { sections: sections.filter((section) => section.some((line) => line.trim())), separators };
}

function readSection(lines: string[]): ClippingSection | null {
  const start = lines.findIndex((line) => line.trim());
  const bookLine = lines[start]?.trim() ?? '';
  const detail = lines[start + 1]?.trim() ?? '';
  if (!bookLine || !detail.startsWith('-') || !/\d/u.test(detail)) return null;
  return { body: lines.slice(start + 2).join('\n').trim(), bookLine, detail };
}

function toNumber(value: string | undefined) {
  return value === undefined ? null : Number(value);
}

/** Older devices shorten the end of a range: 1204-07 means 1204-1207. */
function readRange(match: RegExpExecArray | null) {
  const start = toNumber(match?.[1]);
  if (start === null) return null;
  const end = toNumber(match?.[2]) ?? start;
  if (end >= start) return { end, start };
  const digits = String(start);
  const completed = Number(digits.slice(0, Math.max(0, digits.length - match![2]!.length)) + match![2]!);
  return { end: Math.max(start, completed), start };
}

/** In a language whose labels are unknown, only a range can be told to be a location. */
function readPlace(detail: string, hasDatePart: boolean): Pick<HighlightSourceRecord, 'location' | 'page'> {
  const location = readRange(LOCATION.exec(detail));
  const labelled = PAGE.exec(detail);
  const page = labelled?.[1]?.toLowerCase() ?? labelled?.[2] ?? null;
  if (location || page !== null || !hasDatePart) return { location, page };
  const range = readRange(UNLABELLED_RANGE.exec(detail));
  return range ? { location: range, page: null } : { location: null, page: /\d+/u.exec(detail)?.[0] ?? null };
}

function readKind(detail: string): HighlightSourceRecord['kind'] | null {
  if (BOOKMARK.test(detail)) return 'bookmark';
  if (HIGHLIGHT.test(detail)) return 'highlight';
  return NOTE.test(detail) ? 'note' : null;
}

/** Past the publisher's limit the device stores one bracketed sentence instead of the marked text. */
function isLimitNotice(body: string) {
  return /^<[^<>="/\n]+>$/u.test(body) && (/(?:\S+\s+){3}/u.test(body) || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{6}/u.test(body));
}

export function isKindleClippings(text: string) {
  const { sections, separators } = readSections(text);
  if (separators === 0) return false;
  const readable = sections.filter((section) => readSection(section)).length;
  return readable * 2 > sections.length;
}

export function parseKindleClippings(text: string): ParsedClippings {
  const result: ParsedClippings = { limitReachedByBook: new Map(), records: [], unreadableCount: 0 };
  readSections(text).sections.forEach((lines, order) => {
    const section = readSection(lines);
    if (!section) {
      result.unreadableCount += 1;
      return;
    }
    const header = section.detail.split('|');
    // The last part is the date, whose digits must not be read as a place in the book.
    const detail = header.length > 1 ? header.slice(0, -1).join('|') : section.detail;
    const kind = readKind(detail) ?? (section.body ? 'highlight' : 'bookmark');
    if (kind === 'bookmark') return;
    if (isLimitNotice(section.body)) {
      result.limitReachedByBook.set(section.bookLine, (result.limitReachedByBook.get(section.bookLine) ?? 0) + 1);
      return;
    }
    if (!section.body) {
      result.unreadableCount += 1;
      return;
    }
    result.records.push({ bookLine: section.bookLine, kind, order, text: section.body,
      ...readPlace(detail, header.length > 1) });
  });
  return result;
}
