import { expect, it } from 'vitest';

import { indexBookText, positionOf } from './bookTextIndex.js';

it('turns a stored offset into its position among the compared characters of the whole book', () => {
  const index = indexBookText([
    { content: 'ab cd', nodeId: 'one' },
    { content: 'ef\r\n\r\ngh', nodeId: 'two' }
  ]);

  expect([0, 1, 2, 3, 4].map((from) => positionOf(index, 'one', from))).toEqual([0, 1, 2, 2, 3]);
  // An offset on spacing belongs to the next character, counted after the texts before it.
  expect([0, 2, 6, 7].map((from) => positionOf(index, 'two', from))).toEqual([4, 6, 6, 7]);
  expect(positionOf(index, 'one', 5)).toBeNull();
  expect(positionOf(index, 'missing', 0)).toBeNull();
});
