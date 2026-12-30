import { expect, it } from 'vitest';

import { dragStructureDivider, fitStructureLayout, getStructureGridColumns, loadStructureFontSize, readStructureLineHeight, saveStructureFontSize, toggleStructurePane, type StructureViewLayout } from './structureViewLayout';

const layout: StructureViewLayout = { aide: true, aideWidth: 340, board: true, boardWidth: 440, text: true };

it('makes room in a narrow window without forgetting the chosen panes', () => {
  expect(fitStructureLayout(layout, 1500)).toEqual(layout);
  expect(fitStructureLayout(layout, 1000)).toMatchObject({ board: true, boardWidth: 340, text: true });
  expect(fitStructureLayout(layout, 900)).toMatchObject({ aide: true, board: false, text: true });
});

it('never closes structure and text together', () => {
  const boardOnly = toggleStructurePane(layout, 'text', 1500);
  expect(boardOnly).toMatchObject({ board: true, text: false });
  expect(toggleStructurePane(boardOnly, 'board', 1500)).toMatchObject({ board: false, text: true });
  expect(toggleStructurePane({ ...layout, board: false }, 'board', 900)).toMatchObject({ board: true, text: false });
});

it('closes the pane a divider is dragged over and keeps its width for later', () => {
  expect(dragStructureDivider(layout, 'board', 500, 1500)).toMatchObject({ boardWidth: 500 });
  expect(dragStructureDivider(layout, 'board', 100, 1500)).toMatchObject({ board: false, boardWidth: 440 });
  expect(dragStructureDivider(layout, 'board', 1000, 1500)).toMatchObject({ board: true, text: false });
  expect(dragStructureDivider(layout, 'aide', 1400, 1500)).toMatchObject({ aide: false, aideWidth: 340 });
});

it('gives the whole width to the panes that are left', () => {
  expect(getStructureGridColumns(layout)).toBe('440px minmax(0,1fr) 340px');
  expect(getStructureGridColumns({ ...layout, aide: false, text: false })).toBe('minmax(0,1fr) 0px 0px');
});

it('remembers the text size and falls back when it is out of range', () => {
  expect(loadStructureFontSize()).toBe(13);
  saveStructureFontSize(17);
  expect(loadStructureFontSize()).toBe(17);
  saveStructureFontSize(99);
  expect(loadStructureFontSize()).toBe(13);
  expect(readStructureLineHeight(13)).toBe(20);
});
