import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../../shared/platform/storage';

const GRID = { gap: 10, padding: 24 };
/** Until the user chooses, a card is at least this wide. */
const DEFAULT_MIN_WIDTH = 192;
/** Below this a line holds too few characters to read. */
const MIN_WIDTH = 130;

function readRoom(boardWidth: number) {
  return boardWidth - GRID.padding + GRID.gap;
}

export function readMaxStructureColumns(boardWidth: number) {
  return Math.max(1, Math.floor(readRoom(boardWidth) / (MIN_WIDTH + GRID.gap)));
}

/** Cards share the width evenly; the count is the one that keeps them closest to the chosen width. */
export function fitStructureColumns(boardWidth: number, cardWidth: number | null) {
  if (cardWidth === null) return Math.max(1, Math.floor(readRoom(boardWidth) / (DEFAULT_MIN_WIDTH + GRID.gap)));
  const columns = Math.round(readRoom(boardWidth) / (cardWidth + GRID.gap));
  return Math.max(1, Math.min(readMaxStructureColumns(boardWidth), columns));
}

/** Choosing a count stores the width it gives, so cards keep their size when the board gets wider or narrower. */
export function readStructureCardWidth(boardWidth: number, columns: number) {
  return Math.round(readRoom(boardWidth) / columns - GRID.gap);
}

export function loadStructureCardWidth() {
  const width = Number(getWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.structureViewCardWidth) ?? Number.NaN);
  return Number.isFinite(width) && width > 0 ? width : null;
}

export function saveStructureCardWidth(width: number) {
  setWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.structureViewCardWidth, String(width));
}
