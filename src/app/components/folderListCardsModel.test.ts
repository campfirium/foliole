import { expect, it } from 'vitest';

import { groupIntoRows, resolveCardsPerRow } from './folderListCardsModel';

it.each([2, 3, 4, 5])('keeps %i in a row while the column has its full reading width', (chosen) => {
  expect(resolveCardsPerRow(860, 860, chosen)).toBe(chosen);
  expect(resolveCardsPerRow(620, 620, chosen)).toBe(chosen);
});

it('drops to fewer only when a squeezed column would make each one too narrow', () => {
  expect(resolveCardsPerRow(588, 860, 2)).toBe(2);
  expect(resolveCardsPerRow(588, 860, 3)).toBe(2);
  expect(resolveCardsPerRow(588, 860, 4)).toBe(3);
  expect(resolveCardsPerRow(100, 860, 4)).toBe(1);
});

it('uses the chosen count before the column has been measured', () => {
  expect(resolveCardsPerRow(0, 860, 4)).toBe(4);
});

it('keeps order and leaves the last row short', () => {
  expect(groupIntoRows([1, 2, 3, 4, 5], 4)).toEqual([[1, 2, 3, 4], [5]]);
});
