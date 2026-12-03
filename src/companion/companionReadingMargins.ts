import type { CSSProperties } from 'react';

export interface CompanionReadingMargins {
  topMargin: number;
  bottomMargin: number;
  /** Absent until chosen: the page keeps the standard rail, which depends on the screen width. */
  sideMargin?: number;
}

export const READING_MARGIN_MIN = 0;
export const READING_MARGIN_MAX = 120;
/** Matches --companion-page-content-gap. This much scrolls with the text; anything above it stays in place. */
export const DEFAULT_READING_VERTICAL_MARGIN = 8;
const CONTENT_MAX_WIDTH = 760;
const LEGACY_TEXT_WIDTH_MIN = 50;

export function clampReadingMargin(value: number) {
  return Math.round(Math.min(READING_MARGIN_MAX, Math.max(READING_MARGIN_MIN, value)));
}

function storedMargin(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? clampReadingMargin(value) : undefined;
}

/** The standard rail of companionMobileRailClassName. */
export function standardReadingSideMargin(width = window.innerWidth) {
  return width >= 640 ? 28 : 20;
}

/** Text width used to be stored as a percentage of the column; portrait width keeps the result stable. */
function legacySideMargin(textWidth: unknown): number | undefined {
  if (typeof textWidth !== 'number' || !Number.isFinite(textWidth) || textWidth >= 100) return undefined;
  const width = Math.min(window.screen.width, window.screen.height);
  if (width <= 0) return undefined;
  const rail = standardReadingSideMargin(width);
  const column = Math.min(CONTENT_MAX_WIDTH, width - 2 * rail);
  return clampReadingMargin(rail + column * (100 - Math.max(LEGACY_TEXT_WIDTH_MIN, textWidth)) / 200);
}

export function normalizeReadingMargins(record: Record<string, unknown>): CompanionReadingMargins {
  const sideMargin = storedMargin(record.sideMargin) ?? legacySideMargin(record.textWidth);
  return {
    topMargin: storedMargin(record.topMargin) ?? DEFAULT_READING_VERTICAL_MARGIN,
    bottomMargin: storedMargin(record.bottomMargin) ?? DEFAULT_READING_VERTICAL_MARGIN,
    ...(sideMargin === undefined ? {} : { sideMargin })
  };
}

function verticalMargin(edge: 'top' | 'bottom', margin: number) {
  const gap = Math.min(DEFAULT_READING_VERTICAL_MARGIN, margin);
  return {
    [`--companion-reading-${edge}-gap`]: `${gap}px`,
    [`--companion-reading-${edge}-inset`]: `${margin - gap}px`
  };
}

/** Consumed by companionReadingDisplay.css on the reading surface. */
export function readingMarginStyle(margins: CompanionReadingMargins): CSSProperties {
  return {
    ...verticalMargin('top', margins.topMargin),
    ...verticalMargin('bottom', margins.bottomMargin),
    ...(margins.sideMargin === undefined ? {} : { '--companion-reading-side-margin': `${margins.sideMargin}px` })
  } as CSSProperties;
}
