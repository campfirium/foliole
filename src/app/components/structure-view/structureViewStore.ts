import { create } from 'zustand';

import type { TextPoint } from '../../../features/editor/adapters/sectionTextEditor';
import type { StructureOutline } from '../../../features/structure-view/model/structureSections';

import { loadStructureCardWidth, readStructureCardWidth, saveStructureCardWidth } from './structureCardColumns';
import {
  dragStructureDivider, fitStructureLayout, loadStructureFontSize, loadStructureLayout, loadStructureLines, saveStructureFontSize, saveStructureLayout,
  saveStructureLines, setStructureTextShown, type StructureViewLayout
} from './structureViewLayout';

// Lives outside React: the workspace grid, the board and Aide sit in different columns and read the same state.
/** The section being changed right on the board: its title in the chapter line, or its text in an editor over its card. */
export type StructureEditing = { caret: number; id: string; kind: 'title' } | { caret?: TextPoint | number | undefined; id: string; inTitle?: boolean; kind: 'intro' | 'text' };

/** Which part of a section the side-by-side dialog replaces, and the text it starts with. */
export interface StructureReplacing {
  draft: string;
  id: string;
  scope: 'own' | 'subtree';
  /** The Aide reply the text came from. */
  turnId?: string;
}

interface StructureViewState {
  /** Room for cards on the board, as measured. */
  boardWidth: number;
  /** Whether what is open now can be shown in this view; the rail button follows it. */
  canOpen: boolean;
  /** The card width the user chose; null until they do. */
  cardWidth: number | null;
  currentId: string | null;
  editing: StructureEditing | null;
  /** The section whose text has just been replaced. */
  flashId: string | null;
  /** The section shown alone in the text column. */
  focusedId: string | null;
  foldedIds: ReadonlySet<string>;
  /** Whether the current section was chosen on the board rather than by the caret in the text. */
  isPicked: boolean;
  layout: StructureViewLayout;
  /** Of titles and text on the board, read or edited. */
  fontSize: number;
  lines: number;
  /** The Topic whose structure is shown; null while the view is closed. */
  nodeId: string | null;
  outline: StructureOutline | null;
  replacing: StructureReplacing | null;
  /** The section the user does not want to send to Aide, until they pick one again. */
  unlinkedId: string | null;
  windowWidth: number;
}

const FLASH_DURATION = 1100;
const CLOSED = { currentId: null, editing: null, flashId: null, focusedId: null, isPicked: false, outline: null, replacing: null, unlinkedId: null };

export const useStructureViewStore = create<StructureViewState>(() => ({
  ...CLOSED, boardWidth: 0, canOpen: false, cardWidth: loadStructureCardWidth(), foldedIds: new Set(),
  fontSize: loadStructureFontSize(), layout: loadStructureLayout(window.innerWidth), lines: loadStructureLines(),
  nodeId: null, windowWidth: window.innerWidth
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
  setState({ ...CLOSED, foldedIds: new Set(), layout: loadStructureLayout(window.innerWidth), nodeId, windowWidth: window.innerWidth });
}

export function closeStructureView() {
  if (isStructureViewOpen()) setState({ ...CLOSED, foldedIds: new Set(), nodeId: null });
}

export function setStructureOutline(outline: StructureOutline | null) {
  setState({ outline });
}

export function setCurrentStructureSection(currentId: string | null) {
  if (getState().currentId !== currentId) setState({ currentId, isPicked: false, unlinkedId: null });
}

export function pickStructureSection(currentId: string) {
  setState({ currentId, isPicked: true, unlinkedId: null });
}

export function unlinkStructureSection() {
  setState(state => ({ unlinkedId: state.currentId }));
}

export function setFocusedStructureSection(focusedId: string | null) {
  if (getState().focusedId !== focusedId) setState({ focusedId });
}

export function setStructureEditing(editing: StructureEditing | null) {
  setState({ editing });
}

export function setStructureReplacing(replacing: StructureReplacing | null) {
  setState({ replacing });
}

let flashTimer: ReturnType<typeof setTimeout> | undefined;

export function flashStructureSection(flashId: string) {
  clearTimeout(flashTimer);
  setState({ flashId });
  flashTimer = setTimeout(() => setState({ flashId: null }), FLASH_DURATION);
}

function changeLayout(change: (visible: StructureViewLayout, width: number) => StructureViewLayout) {
  const { layout, windowWidth } = getState();
  const next = change(fitStructureLayout(layout, windowWidth), windowWidth);
  saveStructureLayout(next);
  setState({ layout: next });
}

/** Aide can push the text out of a narrow window; the text stays chosen and returns once there is room. */
function changeAide(change: (visible: StructureViewLayout, width: number) => StructureViewLayout) {
  const { layout } = getState();
  changeLayout((visible, width) => {
    const { aide, aideWidth } = change(visible, width);
    return { ...layout, aide, aideWidth };
  });
}

export function setStructureAideShown(aide: boolean) {
  changeAide(layout => ({ ...layout, aide }));
}

export function setStructureTextVisible(text: boolean) {
  changeLayout((layout, width) => setStructureTextShown(layout, text, width));
}

export function moveStructureDivider(divider: 'aide' | 'board', x: number) {
  if (divider === 'aide') changeAide((layout, width) => dragStructureDivider(layout, divider, x, width));
  else changeLayout((layout, width) => dragStructureDivider(layout, divider, x, width));
}

export function toggleStructureDividerPane(divider: 'aide' | 'board') {
  const { layout, windowWidth } = getState();
  const visible = fitStructureLayout(layout, windowWidth);
  if (divider === 'aide') setStructureAideShown(!visible.aide);
  else setStructureTextVisible(!visible.text);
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

export function setStructureBoardWidth(boardWidth: number) {
  if (getState().boardWidth !== boardWidth) setState({ boardWidth });
}

export function setStructureColumns(columns: number) {
  const cardWidth = readStructureCardWidth(getState().boardWidth, columns);
  saveStructureCardWidth(cardWidth);
  setState({ cardWidth });
}

export function setStructureFontSize(fontSize: number) {
  saveStructureFontSize(fontSize);
  setState({ fontSize });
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
