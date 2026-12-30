import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../../shared/platform/storage';

export interface StructureViewLayout {
  aide: boolean;
  aideWidth: number;
  board: boolean;
  boardWidth: number;
  text: boolean;
}
export type StructureViewPane = 'aide' | 'board' | 'text';

export const STRUCTURE_TEXT_MIN_WIDTH = 320;
export const STRUCTURE_BOARD_MIN_WIDTH = 240;
const AIDE_WIDTH = { max: 560, min: 280 };
const BOTH_PANES_MIN_WIDTH = 580;
/** Dragging a divider past these leaves the pane too small to use, so it closes instead. */
const CLOSE_AT = { aide: 170, board: 150, text: 260 };

export const STRUCTURE_LINES_ALL = 13;
const DEFAULT_LINES = 3;
export const STRUCTURE_FONT_SIZE = { max: 20, min: 11 };
const DEFAULT_FONT_SIZE = 13;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function readRoom(layout: StructureViewLayout, width: number) {
  return width - (layout.aide ? layout.aideWidth : 0);
}

/** What fits the window right now. The stored layout stays as chosen, so a wider window brings panes back. */
export function fitStructureLayout(layout: StructureViewLayout, width: number): StructureViewLayout {
  const aideWidth = clamp(layout.aideWidth, AIDE_WIDTH.min, Math.max(AIDE_WIDTH.min, Math.min(AIDE_WIDTH.max, width - STRUCTURE_TEXT_MIN_WIDTH)));
  const next = { ...layout, aideWidth };
  const room = readRoom(next, width);
  if (next.board && next.text && room < BOTH_PANES_MIN_WIDTH) next.board = false;
  next.boardWidth = clamp(next.boardWidth, STRUCTURE_BOARD_MIN_WIDTH, Math.max(STRUCTURE_BOARD_MIN_WIDTH, room - STRUCTURE_TEXT_MIN_WIDTH));
  return next;
}

/** Structure and text never close together: closing the last one opens the other. */
export function toggleStructurePane(layout: StructureViewLayout, pane: StructureViewPane, width: number): StructureViewLayout {
  if (pane === 'aide') return { ...layout, aide: !layout.aide };
  const other = pane === 'board' ? 'text' : 'board';
  const next = { ...layout, [pane]: !layout[pane] };
  if (!next.board && !next.text) next[other] = true;
  if (next.board && next.text && readRoom(next, width) < BOTH_PANES_MIN_WIDTH) next[other] = false;
  return next;
}

export function dragStructureDivider(layout: StructureViewLayout, divider: 'aide' | 'board', x: number, width: number): StructureViewLayout {
  if (divider === 'aide') {
    const aideWidth = width - x;
    return aideWidth < CLOSE_AT.aide ? { ...layout, aide: false } : { ...layout, aide: true, aideWidth };
  }
  if (x < CLOSE_AT.board) return { ...layout, board: false, text: true };
  if (readRoom(layout, width) - x < CLOSE_AT.text) return { ...layout, board: true, text: false };
  return { ...layout, board: true, boardWidth: x, text: true };
}

export function getStructureGridColumns(layout: StructureViewLayout) {
  const board = layout.board ? (layout.text ? `${layout.boardWidth}px` : 'minmax(0,1fr)') : '0px';
  return `${board} ${layout.text ? 'minmax(0,1fr)' : '0px'} ${layout.aide ? `${layout.aideWidth}px` : '0px'}`;
}

function readDefaultLayout(width: number): StructureViewLayout {
  return { aide: width > 1000, aideWidth: 340, board: true, boardWidth: width > 1300 ? 440 : 300, text: true };
}

export function loadStructureLayout(width: number): StructureViewLayout {
  const fallback = readDefaultLayout(width);
  try {
    const stored = JSON.parse(getWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.structureViewLayout) ?? '{}') as Partial<StructureViewLayout>;
    const flag = (value: unknown, or: boolean) => typeof value === 'boolean' ? value : or;
    const size = (value: unknown, or: number) => typeof value === 'number' && Number.isFinite(value) ? value : or;
    const layout = {
      aide: flag(stored.aide, fallback.aide),
      aideWidth: size(stored.aideWidth, fallback.aideWidth),
      board: flag(stored.board, fallback.board),
      boardWidth: size(stored.boardWidth, fallback.boardWidth),
      text: flag(stored.text, fallback.text)
    };
    return layout.board || layout.text ? layout : { ...layout, text: true };
  } catch {
    return fallback;
  }
}

export function saveStructureLayout(layout: StructureViewLayout) {
  setWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.structureViewLayout, JSON.stringify(layout));
}

export function loadStructureLines() {
  const stored = getWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.structureViewLines);
  const lines = stored ? Number(stored) : DEFAULT_LINES;
  return Number.isInteger(lines) && lines >= 0 && lines <= STRUCTURE_LINES_ALL ? lines : DEFAULT_LINES;
}

export function saveStructureLines(lines: number) {
  setWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.structureViewLines, String(lines));
}

export function loadStructureFontSize() {
  const size = Number(getWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.structureViewFontSize) ?? Number.NaN);
  return Number.isInteger(size) && size >= STRUCTURE_FONT_SIZE.min && size <= STRUCTURE_FONT_SIZE.max ? size : DEFAULT_FONT_SIZE;
}

export function saveStructureFontSize(size: number) {
  setWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.structureViewFontSize, String(size));
}

/** Whole pixels, so a number of lines is an exact height. */
export function readStructureLineHeight(fontSize: number) {
  return Math.round(fontSize * 1.55);
}
