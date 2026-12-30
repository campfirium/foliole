import { create } from 'zustand';

import type { StructureOutline } from '../../../features/structure-view/model/structureSections';

import {
  dragStructureDivider, fitStructureLayout, loadStructureLayout, loadStructureLines, saveStructureLayout,
  saveStructureLines, toggleStructurePane, type StructureViewLayout, type StructureViewPane
} from './structureViewLayout';

// Lives outside React: the workspace grid, the board and Aide sit in different columns and read the same state.
interface StructureViewState {
  currentId: string | null;
  foldedIds: ReadonlySet<string>;
  layout: StructureViewLayout;
  lines: number;
  /** The Topic whose structure is shown; null while the view is closed. */
  nodeId: string | null;
  outline: StructureOutline | null;
  windowWidth: number;
}

export const useStructureViewStore = create<StructureViewState>(() => ({
  currentId: null, foldedIds: new Set(), layout: loadStructureLayout(window.innerWidth), lines: loadStructureLines(),
  nodeId: null, outline: null, windowWidth: window.innerWidth
}));

const { getState, setState } = useStructureViewStore;

export function isStructureViewOpen() {
  return getState().nodeId !== null;
}

/** The list and the regular sidebar are hidden, so their shortcuts would change a layout nobody can see. */
export function skipInStructureView(run: () => void) {
  return () => { if (!isStructureViewOpen()) run(); };
}

export function useStructureViewOpen() {
  return useStructureViewStore(state => state.nodeId !== null);
}

export function openStructureView(nodeId: string) {
  setState({ currentId: null, foldedIds: new Set(), layout: loadStructureLayout(window.innerWidth), nodeId, outline: null,
    windowWidth: window.innerWidth });
}

export function closeStructureView() {
  if (isStructureViewOpen()) setState({ currentId: null, foldedIds: new Set(), nodeId: null, outline: null });
}

export function setStructureOutline(outline: StructureOutline | null) {
  setState({ outline });
}

export function setCurrentStructureSection(currentId: string | null) {
  if (getState().currentId !== currentId) setState({ currentId });
}

function changeLayout(change: (visible: StructureViewLayout, width: number) => StructureViewLayout) {
  const { layout, windowWidth } = getState();
  const next = change(fitStructureLayout(layout, windowWidth), windowWidth);
  saveStructureLayout(next);
  setState({ layout: next });
}

export function toggleStructureViewPane(pane: StructureViewPane) {
  changeLayout((layout, width) => toggleStructurePane(layout, pane, width));
}

export function showStructureAide() {
  changeLayout(layout => ({ ...layout, aide: true }));
}

export function moveStructureDivider(divider: 'aide' | 'board', x: number) {
  changeLayout((layout, width) => dragStructureDivider(layout, divider, x, width));
}

export function setStructureWindowWidth(windowWidth: number) {
  setState({ windowWidth });
}

export function useStructureLayout() {
  const layout = useStructureViewStore(state => state.layout);
  const width = useStructureViewStore(state => state.windowWidth);
  return fitStructureLayout(layout, width);
}

export function setStructureLines(lines: number) {
  saveStructureLines(lines);
  setState({ lines });
}

export function toggleStructureFold(id: string) {
  const foldedIds = new Set(getState().foldedIds);
  if (!foldedIds.delete(id)) foldedIds.add(id);
  setState({ foldedIds });
}

export function readStructureChapterIds(outline: StructureOutline | null) {
  return outline?.sections.flatMap(section => section.rank === 'chapter' ? [section.id] : []) ?? [];
}

export function toggleAllStructureFolds() {
  const ids = readStructureChapterIds(getState().outline);
  const allFolded = ids.every(id => getState().foldedIds.has(id));
  setState({ foldedIds: new Set(allFolded ? [] : ids) });
}
