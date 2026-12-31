import { expect, it } from 'vitest';

import { dragStructureDivider, fitStructureLayout, getStructureGridColumns, loadStructureFontSize, loadStructureLayout, readStructureDividerEdge, readStructureLineHeight, saveStructureFontSize, setStructureTextShown, type StructureViewLayout } from './structureViewLayout';

const layout: StructureViewLayout = { aide: true, aideWidth: 340, boardWidth: 440, text: true };

it('makes room in a narrow window by hiding the text, never the structure', () => {
  expect(fitStructureLayout(layout, 1500)).toEqual(layout);
  expect(fitStructureLayout(layout, 1000)).toMatchObject({ boardWidth: 340, text: true });
  expect(fitStructureLayout(layout, 900)).toMatchObject({ aide: true, text: false });
});

it('closes Aide when the text needs its room', () => {
  expect(setStructureTextShown({ ...layout, text: false }, true, 900)).toMatchObject({ aide: false, text: true });
  expect(setStructureTextShown({ ...layout, text: false }, true, 1500)).toMatchObject({ aide: true, text: true });
});

it('closes a pane its divider is dragged over, keeps its width and opens it again', () => {
  expect(dragStructureDivider(layout, 'board', 500, 1500)).toMatchObject({ boardWidth: 500, text: true });
  const boardOnly = dragStructureDivider(layout, 'board', 1000, 1500);
  expect(boardOnly).toMatchObject({ boardWidth: 440, text: false });
  expect(dragStructureDivider(boardOnly, 'board', 700, 1500)).toMatchObject({ boardWidth: 700, text: true });
  const withoutAide = dragStructureDivider(layout, 'aide', 1400, 1500);
  expect(withoutAide).toMatchObject({ aide: false, aideWidth: 340 });
  expect(dragStructureDivider(withoutAide, 'aide', 1100, 1500)).toMatchObject({ aide: true, aideWidth: 400 });
});

it('keeps the structure when its divider is dragged to the left edge', () => {
  expect(fitStructureLayout(dragStructureDivider(layout, 'board', 10, 1500), 1500)).toMatchObject({ boardWidth: 240, text: true });
});

it('leaves the text its room while Aide grows', () => {
  expect(fitStructureLayout(dragStructureDivider(layout, 'aide', 300, 1000), 1000)).toMatchObject({ aideWidth: 420, text: true });
});

it('puts the structure divider beside whatever is on its right', () => {
  expect(readStructureDividerEdge(layout, 'board', 1500)).toBe(440);
  expect(readStructureDividerEdge({ ...layout, text: false }, 'board', 1500)).toBe(1160);
  expect(readStructureDividerEdge({ ...layout, aide: false, text: false }, 'board', 1500)).toBe(1500);
});

it('gives the whole width to the panes that are left', () => {
  expect(getStructureGridColumns(layout)).toBe('440px minmax(0,1fr) 340px');
  expect(getStructureGridColumns({ ...layout, aide: false, text: false })).toBe('minmax(0,1fr) 0px 0px');
});

it('ignores a structure pane an earlier version stored as closed', () => {
  window.localStorage.setItem('foliole-structure-view-layout', JSON.stringify({ ...layout, board: false }));
  expect(loadStructureLayout(1500)).toEqual(layout);
});

it('remembers the text size and falls back when it is out of range', () => {
  expect(loadStructureFontSize()).toBe(13);
  saveStructureFontSize(17);
  expect(loadStructureFontSize()).toBe(17);
  saveStructureFontSize(99);
  expect(loadStructureFontSize()).toBe(13);
  expect(readStructureLineHeight(13)).toBe(20);
});
