import { expect, it } from 'vitest';

import { batches, parseTaskArgs, withinTaskLimit } from './task-related-tests.mjs';

it('takes either the task commits or one base', () => {
  expect(parseTaskArgs(['abc', 'def'])).toEqual({ commits: ['abc', 'def'], list: false });
  expect(parseTaskArgs(['--base', 'abc', '--list'])).toEqual({ base: 'abc', commits: [], list: true });
  expect(() => parseTaskArgs([])).toThrow('usage');
  expect(() => parseTaskArgs(['--base'])).toThrow('usage');
});

it('splits a large selection into gate-sized batches', () => {
  expect(batches(['a', 'b', 'c'], 2)).toEqual([['a', 'b'], ['c']]);
  expect(batches([])).toEqual([]);
});

it('keeps only the name matches once the reach passes the task limit', () => {
  const selection = { all: ['a', 'b', 'c'], named: ['b'] };
  expect(withinTaskLimit(selection, 3)).toEqual({ files: ['a', 'b', 'c'], left: 0 });
  expect(withinTaskLimit(selection, 2)).toEqual({ files: ['b'], left: 2 });
});
