import { expect, it } from 'vitest';

import { fitStructureColumns, readMaxStructureColumns, readStructureCardWidth } from './structureCardColumns';

it('keeps the chosen count for the same board, whatever its width', () => {
  for (let board = 240; board <= 2400; board += 7) {
    for (let columns = 1; columns <= readMaxStructureColumns(board); columns += 1) {
      expect(fitStructureColumns(board, readStructureCardWidth(board, columns))).toBe(columns);
    }
  }
});

it('adds and drops columns so cards stay about as wide as chosen', () => {
  const chosen = readStructureCardWidth(900, 3);
  expect(fitStructureColumns(1200, chosen)).toBe(4);
  expect(fitStructureColumns(600, chosen)).toBe(2);
  expect(fitStructureColumns(240, chosen)).toBe(1);
});

it('never makes cards too narrow to read', () => {
  expect(readMaxStructureColumns(440)).toBe(3);
  expect(fitStructureColumns(440, 20)).toBe(3);
  expect(fitStructureColumns(0, null)).toBe(1);
});
