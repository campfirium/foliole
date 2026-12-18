import { expect, it } from 'vitest';

import { hasTextBesideImages } from './imageLineText';
import { collectImageMatches } from './markdownImageMatches';

const check = (line: string) => hasTextBesideImages(10, line, collectImageMatches(10, line));

it('finds words that share a line with an image', () => {
  expect(check('Press enter to view image in full size![a](asset://hash-1.png)')).toBe(true);
  expect(check('![a](asset://hash-1.png) 图 1：说明')).toBe(true);
  expect(check('> See ![a](asset://hash-1.png)')).toBe(true);
  expect(check('→ ![a](asset://hash-1.png)')).toBe(true);
  expect(check('![a](asset://hash-1.png) (?)')).toBe(true);
  expect(check('- ![a](asset://hash-1.png)')).toBe(true);
  expect(check('1. ![a](asset://hash-1.png)')).toBe(true);
  expect(check('- [x] ![a](asset://hash-1.png)')).toBe(true);
});

it('ignores hidden prefixes, emphasis and link targets around an image', () => {
  expect(check('![a](asset://hash-1.png)')).toBe(false);
  expect(check('> ![a](asset://hash-1.png)')).toBe(false);
  expect(check('## ![a](asset://hash-1.png)')).toBe(false);
  expect(check('==![a](asset://hash-1.png)==')).toBe(false);
  expect(check('[![a](asset://hash-1.png)](https://example.com/page)')).toBe(false);
});
