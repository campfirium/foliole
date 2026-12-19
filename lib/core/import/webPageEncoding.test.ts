// @vitest-environment node

import { expect, it } from 'vitest';

import { decodeWebPageBytes } from './webPageArticle.js';
import { readUndeclaredWesternPage } from './westernPageText.js';

/** One byte per character: the source strings below only use code points under U+0100. */
const bytes = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));

const page = (body: string, meta = '') => `<html><head>${meta}<title>Loops</title></head><body><article><p>${body}</p></article></body></html>`;

const PROSE = 'A loop is a block of code that iterates a list of commands as long as the loop control condition is true. ';

/** A code listing gives the detector little to go on, as on the tldp.org page this was found with. */
const LISTING = '<pre>for planet in Mercury Venus; do echo $planet; done # [$i] = { x } | 0123456789</pre>';

it.each([
  ['non-breaking spaces only', `${LISTING}\u00a0\u00a0`, `${LISTING}\u00a0\u00a0`],
  ['French accents and curly quotes', 'Le caf\u00e9 est tr\u00e8s bon, \u00e0 c\u00f4t\u00e9 de l\u0092\u00e9cole o\u00f9 les \u00e9l\u00e8ves d\u00e9jeunent. ',
    'Le caf\u00e9 est tr\u00e8s bon, \u00e0 c\u00f4t\u00e9 de l\u2019\u00e9cole o\u00f9 les \u00e9l\u00e8ves d\u00e9jeunent. '],
  ['Finnish double vowels', 'T\u00e4m\u00e4 p\u00e4\u00e4te on hyv\u00e4 ja t\u00e4rke\u00e4 kaikille. ',
    'T\u00e4m\u00e4 p\u00e4\u00e4te on hyv\u00e4 ja t\u00e4rke\u00e4 kaikille. '],
  ['German umlauts', 'Die gr\u00f6\u00dfere Stra\u00dfe f\u00fchrt \u00fcber die Br\u00fccke zur Universit\u00e4t und zur\u00fcck. ',
    'Die gr\u00f6\u00dfere Stra\u00dfe f\u00fchrt \u00fcber die Br\u00fccke zur Universit\u00e4t und zur\u00fcck. ']
])('reads an undeclared Western page with %s', (_name, source, expected) => {
  expect(decodeWebPageBytes(bytes(page(source)), 'text/html')).toBe(page(expected));
});

it('reads a Western page whose server wrongly declares UTF-8', () => {
  const source = page(`${LISTING}\u00a0`);
  expect(decodeWebPageBytes(bytes(source), 'text/html; charset=utf-8')).toBe(source);
});

const english = (inside: number[]) => Uint8Array.from([
  ...bytes(`<html><body><p>${PROSE.repeat(20)}`), ...inside, ...bytes('</p></body></html>')
]);

it.each([
  ['GBK', [0xd6, 0xd0, 0xce, 0xc4]],
  ['one GBK character', [0x20, 0xd6, 0xd0, 0x20]],
  ['Shift_JIS kana', [0x82, 0xb1, 0x82, 0xea]],
  ['Shift_JIS katakana with ASCII trail bytes', [0x83, 0x41, 0x83, 0x43]],
  ['Big5', [0xa4, 0xa4, 0xa4, 0xe5]],
  ['EUC-KR', [0xc7, 0xd1, 0xb1, 0xdb]],
  ['windows-1251', [0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2]],
  ['windows-1250 Polish', [0x7a, 0xb3, 0x6f, 0x74, 0x79, 0x20, 0x6d, 0xbf, 0x61]]
])('does not guess %s bytes to be Western text', (_name, inside) => {
  expect(readUndeclaredWesternPage(english(inside))).toBeNull();
});

/** Central European and Turkish words among code, where the whole page looks English to the detector. */
it.each([
  ['Czech', 'P\u00f8\u00edli\u00b9 \u00belu\u00bbou\u00e8k\u00fd k\u00f9\u00f2 \u00fap\u00ecl \u00ef\u00e1belsk\u00e9 \u00f3dy. \u00c8esk\u00fd jazyk m\u00e1 h\u00e1\u00e8ky a \u00e8\u00e1rky.'],
  ['Czech in windows-1250', 'P\u00f8\u00edli\u009a \u009elu\u009dou\u00e8k\u00fd k\u00f9\u00f2 \u00fap\u00ecl \u00ef\u00e1belsk\u00e9 \u00f3dy. M\u00e1m r\u00e1d \u00e8e\u009atinu.'],
  ['Hungarian', 'Minden emberi l\u00e9ny szabadon sz\u00fcletik \u00e9s egyenl\u00f5 m\u00e9lt\u00f3s\u00e1ga van. \u00c1rv\u00edzt\u00fbr\u00f5 t\u00fck\u00f6rf\u00far\u00f3g\u00e9p.'],
  ['Turkish', 'B\u00fct\u00fcn insanlar h\u00fcr, haysiyet ve haklar bak\u00fdm\u00fdndan e\u00feit do\u00f0arlar. Ak\u00fdl ve vicdana sahiptirler.']
])('does not read %s among code listings as Western text', (_name, sentence) => {
  expect(readUndeclaredWesternPage(bytes(page(`${LISTING.repeat(8)}<p>${sentence}</p>`)))).toBeNull();
});

/** Mostly non-Latin pages, as they are actually served without an encoding. */
it.each([
  ['GBK', 'gbk', [0xd6, 0xd0, 0xce, 0xc4, 0xb5, 0xc4, 0xce, 0xc4, 0xd5, 0xc2, 0xa1, 0xa3], '\u4e2d\u6587\u7684\u6587\u7ae0\u3002'],
  ['Shift_JIS', 'shift_jis', [0x82, 0xb1, 0x82, 0xea, 0x82, 0xcd, 0x93, 0xfa, 0x96, 0x7b, 0x8c, 0xea, 0x81, 0x42], '\u3053\u308c\u306f\u65e5\u672c\u8a9e\u3002']
])('never turns an undeclared %s page into Western text', (_name, _label, sentence, expected) => {
  const source = Uint8Array.from([...bytes('<p>'), ...Array.from({ length: 20 }, () => sentence).flat(), ...bytes('</p>')]);
  let decoded: string;
  try {
    decoded = decodeWebPageBytes(source, 'text/html');
  } catch (error) {
    expect((error as Error).message).toContain('Text encoding could not be read safely');
    return;
  }
  expect(decoded).toContain(expected);
});

it('keeps reading declared pages the declared way', () => {
  const gbk = Uint8Array.from([...bytes('<meta charset="gbk"><p>'), 0xd6, 0xd0, 0xce, 0xc4]);
  expect(decodeWebPageBytes(gbk, 'text/html')).toBe('<meta charset="gbk"><p>\u4e2d\u6587');
  expect(decodeWebPageBytes(new TextEncoder().encode(page('caf\u00e9')), 'text/html; charset=utf-8')).toBe(page('caf\u00e9'));
});
