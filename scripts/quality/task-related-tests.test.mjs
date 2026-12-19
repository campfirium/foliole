import { expect, it } from 'vitest';

import { batches, parseTaskArgs } from './task-related-tests.mjs';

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
