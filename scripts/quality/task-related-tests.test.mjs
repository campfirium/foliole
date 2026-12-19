import { expect, it } from 'vitest';

import { parseTaskArgs } from './task-related-tests.mjs';

it('takes either the task commits or one base', () => {
  expect(parseTaskArgs(['abc', 'def'])).toEqual({ commits: ['abc', 'def'], list: false });
  expect(parseTaskArgs(['--base', 'abc', '--list'])).toEqual({ base: 'abc', commits: [], list: true });
  expect(() => parseTaskArgs([])).toThrow('usage');
  expect(() => parseTaskArgs(['--base'])).toThrow('usage');
});
