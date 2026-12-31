import { describe, expect, it } from 'vitest';

import { findHighlightSourceBookByTitle, groupHighlightSourceBooks, splitBookLine } from './highlightSourceBooks.js';
import { isKindleClippings, parseKindleClippings } from './kindleClippings.js';

const BOOK = 'The Long Road (Jane Doe)';
const DATE = 'Added on Monday, March 4, 2024 10:11:12 AM';
const clip = (detail: string, body = '', book = BOOK) => `${book}\r\n- ${detail} | ${DATE}\r\n\r\n${body}\r\n==========\r\n`;
const highlight = (range: string, body: string, book = BOOK) => clip(`Your Highlight on Location ${range}`, body, book);
const note = (at: number, body: string, book = BOOK) => clip(`Your Note on Location ${at}`, body, book);
const read = (...clips: string[]) => groupHighlightSourceBooks(parseKindleClippings(clips.join('')).records);
const entries = (...clips: string[]) => read(...clips)[0]!.entries.map(({ note: attached, text }) => ({ note: attached, text }));

describe('recognizing the file', () => {
  it('accepts a clippings file with a byte order mark before every book', () => {
    expect(isKindleClippings(`\uFEFF${highlight('10-12', 'One')}\uFEFF${highlight('20-22', 'Two')}`)).toBe(true);
    expect(read(`\uFEFF${highlight('10-12', 'One')}\uFEFF${highlight('20-22', 'Two')}`)).toHaveLength(1);
  });

  it.each([
    ['plain text', 'Chapter 1\n\nIt was a dark night.\n'],
    ['text divided by equals signs', 'Part 1\nSome text\n==========\nPart 2\nMore text\n==========\n'],
    ['a list under a divided heading', 'Shopping\n- milk\n- eggs\n==========\nTrip\n- tent\n==========\n'],
    ['an empty file', '']
  ])('refuses %s', (_name, text) => {
    expect(isKindleClippings(text)).toBe(false);
  });
});

describe('reading one clipping', () => {
  it.each([
    ['Your Highlight on page 12 | Location 180-182', { location: { end: 182, start: 180 }, page: '12' }],
    ['Highlight Loc. 1204-07', { location: { end: 1207, start: 1204 }, page: null }],
    ['Your Highlight on page xiv', { location: null, page: 'xiv' }],
    ['您在位置 #123-125的标注', { location: { end: 125, start: 123 }, page: null }],
    ['您在第 8 页（位置 #123-125）的标注', { location: { end: 125, start: 123 }, page: '8' }],
    ['Ihre Markierung auf Seite 7 | bei Position 90-91', { location: { end: 91, start: 90 }, page: '7' }],
    ['La subrayado en la página 5 | posición 60-61', { location: { end: 61, start: 60 }, page: '5' }],
    ['Votre surlignement sur la page 3 | emplacement 40-41', { location: { end: 41, start: 40 }, page: '3' }],
    ['12ページ|位置No. 200-201のハイライト', { location: { end: 201, start: 200 }, page: '12' }],
    ['Korostus kohdassa 70-72', { location: { end: 72, start: 70 }, page: null }],
    ['Korostus sivulla 9', { location: null, page: '9' }]
  ])('reads the place from "%s"', (detail, place) => {
    expect(parseKindleClippings(clip(detail, 'Text')).records).toMatchObject([{ kind: 'highlight', ...place }]);
  });

  it('does not take the date for a place when nothing else follows the kind', () => {
    const text = `${BOOK}\n- Highlight, 12-10-2024\n\nText\n==========\n`;
    expect(parseKindleClippings(text).records).toMatchObject([{ location: null, page: null }]);
  });

  it('skips bookmarks and counts publisher limits and damaged sections', () => {
    const parsed = parseKindleClippings([
      clip('Your Bookmark on Location 5'), highlight('6-7', '<You have reached the clipping limit for this item>'),
      'half a section\n==========\n', highlight('8-9', 'x <b>y</b> z'), highlight('10-11', 'Kept')
    ].join(''));
    expect(parsed).toMatchObject({ limitReachedByBook: new Map([[BOOK, 1]]), unreadableCount: 1 });
    expect(parsed.records.map(({ text }) => text)).toEqual(['x <b>y</b> z', 'Kept']);
  });

  it('keeps the paragraphs of a highlight', () => {
    expect(entries(highlight('1-3', 'First\r\n\r\nSecond'))[0]!.text).toBe('First\n\nSecond');
  });
});

describe('finding the book of a topic', () => {
  const books = read(highlight('1-2', 'One', '漫长的冬天（全新修订版） (张三)'), highlight('1-2', 'Two', 'Rivers: A History (Lee)'),
    highlight('1-2', 'Three', 'Letters (Ann)'), highlight('1-2', 'Four', 'Letters (Bob)'));

  it.each([
    ['漫长的冬天', 0], ['rivers a history', 1], ['Rivers', null], ['Letters', null], ['', null]
  ])('for "%s" suggests %s', (title, index) => {
    expect(findHighlightSourceBookByTitle(books, title)).toBe(index);
  });
});

describe('splitting the book line', () => {
  it.each([
    ['The Long Road (Jane Doe)', 'The Long Road', 'Jane Doe'],
    ['路（全新修订版） (张三)', '路（全新修订版）', '张三'],
    ['The Road (Lee (editor))', 'The Road', 'Lee (editor)'],
    ['Untitled notes', 'Untitled notes', null],
    ['(Jane Doe)', '(Jane Doe)', null]
  ])('splits "%s"', (line, title, author) => {
    expect(splitBookLine(line)).toEqual({ author, title });
  });
});

describe('copies of the same highlight', () => {
  it('keeps one of an exact copy and counts the merge', () => {
    const [book] = read(highlight('10-12', 'Same text'), highlight('10-12', 'Same  text'));
    expect(book).toMatchObject({ entries: [{ text: 'Same text' }], mergedCount: 1 });
  });

  it.each([
    ['extended', 'the quick fox', 'the quick fox jumps', 'the quick fox jumps'],
    ['shortened', 'the quick fox jumps', 'the quick fox', 'the quick fox jumps'],
    ['moved along', 'the quick brown fox', 'quick brown fox jumps', 'quick brown fox jumps']
  ])('keeps one version of a highlight that was %s', (_name, first, second, kept) => {
    expect(entries(highlight('10-12', first), highlight('11-13', second)).map(({ text }) => text)).toEqual([kept]);
  });

  it('keeps neighbours, repeated sentences and barely overlapping passages apart', () => {
    expect(entries(highlight('10-12', 'ends here.'), highlight('12-14', 'Starts here')))
      .toHaveLength(2);
    expect(entries(highlight('10-12', 'Again'), highlight('50-52', 'Again'))).toHaveLength(2);
    expect(entries(highlight('10-14', 'a long first passage with'), highlight('14-18', 'with another long passage')))
      .toHaveLength(2);
  });

  it('joins two earlier highlights that a later one covers', () => {
    expect(entries(highlight('10-11', 'one two'), highlight('12-13', 'three four'), highlight('10-13', 'one two three four')))
      .toEqual([{ note: null, text: 'one two three four' }]);
  });

  it('merges by page only when both page and text are equal', () => {
    const onPage = (page: number, body: string) => clip(`Your Highlight on page ${page}`, body);
    expect(entries(onPage(3, 'Same'), onPage(3, 'Same'), onPage(4, 'Same'), onPage(3, 'Same but longer'))).toHaveLength(3);
  });

  it('does not mix two books with different book lines', () => {
    expect(read(highlight('10-12', 'Same'), highlight('10-12', 'Same', 'The Long Road (John Roe)'))).toHaveLength(2);
  });

  it('keeps the identity when an adjusted copy is appended later', () => {
    const first = highlight('10-12', 'the quick fox');
    const [before] = read(first);
    const [after] = read(first, highlight('10-13', 'the quick fox jumps'));
    expect(after!.entries[0]!.text).not.toBe(before!.entries[0]!.text);
    expect(after!.entries[0]!.identity).toBe(before!.entries[0]!.identity);
  });
});

describe('notes', () => {
  it('attaches a note to the highlight that ends where the note is', () => {
    expect(entries(highlight('10-12', 'First'), highlight('12-20', 'Second'), note(12, 'Mine'))).toEqual([
      { note: 'Mine', text: 'First' }, { note: null, text: 'Second' }
    ]);
  });

  it('keeps the last wording at one place and joins notes at different places', () => {
    expect(entries(highlight('10-14', 'Text'), note(12, 'Old'), note(12, 'New'), note(14, 'End')))
      .toEqual([{ note: 'New\nEnd', text: 'Text' }]);
  });

  it('moves the note of a replaced copy to the copy that stays', () => {
    expect(entries(highlight('10-12', 'the quick fox'), note(12, 'Mine'), highlight('10-15', 'the quick fox jumps')))
      .toEqual([{ note: 'Mine', text: 'the quick fox jumps' }]);
  });

  it('keeps a note on its own when no single highlight fits', () => {
    expect(entries(note(5, 'Alone'), highlight('10-20', 'aaaa'), highlight('15-30', 'bbbb'), note(17, 'Between'))).toEqual([
      { note: null, text: 'Alone' }, { note: null, text: 'aaaa' }, { note: null, text: 'bbbb' }, { note: null, text: 'Between' }
    ]);
  });
});
