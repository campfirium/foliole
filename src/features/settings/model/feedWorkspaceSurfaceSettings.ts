import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../../shared/platform/storage';

import { sanitizeWorkspaceSurfaceColor } from './workspaceSurfaceColor';
import {
  DEFAULT_DARK_WORKSPACE_SURFACE_PALETTE,
  DEFAULT_WORKSPACE_SURFACE_ASSIGNMENTS,
  DEFAULT_WORKSPACE_SURFACE_PALETTE,
  type WorkspaceSurfaceAssignments,
  type WorkspaceSurfaceColorMode,
  type WorkspaceSurfacePalette,
  type WorkspaceSurfaceRegionId
} from './workspaceSurfaceSettings';
import {
  applyWorkspaceSurfaceToneShift,
  clampWorkspaceSurfaceToneShift,
  WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT
} from './workspaceSurfaceToneAdjust';

const FEED_REGION_IDS = Object.keys(DEFAULT_WORKSPACE_SURFACE_ASSIGNMENTS) as WorkspaceSurfaceRegionId[];

/**
 * Light Feed default: the main default palette with each column's OKLCH hue turned to its complement
 * (warm greige to mist blue), lightness kept and chroma raised 15% so the blue still reads as blue.
 * Dark mode has no separate Feed default and follows the main workspace until the user edits it.
 */
export const DEFAULT_FEED_WORKSPACE_SURFACE_PALETTE: WorkspaceSurfacePalette = [
  '#c7ced5',
  '#ebedf2',
  '#f1f5f9',
  '#ffffff',
  '#fafbfc'
];

function getFeedStorageKeys(mode: WorkspaceSurfaceColorMode) {
  return mode === 'dark'
    ? {
        assignments: APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceAssignmentsDark,
        palette: APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfacePaletteDark,
        toneShift: APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceToneShiftDark
      }
    : {
        assignments: APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceAssignments,
        palette: APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfacePalette,
        toneShift: APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceToneShift
      };
}

export function getDefaultFeedWorkspaceSurfacePalette(mode: WorkspaceSurfaceColorMode) {
  return mode === 'dark' ? DEFAULT_DARK_WORKSPACE_SURFACE_PALETTE : DEFAULT_FEED_WORKSPACE_SURFACE_PALETTE;
}

function getDefaultPalette(mode: WorkspaceSurfaceColorMode) {
  return mode === 'dark' ? DEFAULT_DARK_WORKSPACE_SURFACE_PALETTE : DEFAULT_WORKSPACE_SURFACE_PALETTE;
}

function parseJson(key: string): unknown {
  const raw = getWhitelistedLocalStorageItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function normalizePalette(input: unknown, fallback: WorkspaceSurfacePalette): WorkspaceSurfacePalette {
  if (!Array.isArray(input)) return [...fallback];
  const normalized = input
    .filter((value): value is string => typeof value === 'string')
    .map((value, index) => sanitizeWorkspaceSurfaceColor(value, fallback[index] ?? fallback[0] ?? '#ffffff'));
  return normalized.length > 0 ? normalized : [...fallback];
}

function normalizeAssignments(
  input: unknown,
  paletteLength: number,
  fallback: WorkspaceSurfaceAssignments
): WorkspaceSurfaceAssignments {
  const record = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const maxIndex = Math.max(paletteLength - 1, 0);
  return Object.fromEntries(
    FEED_REGION_IDS.map((regionId) => {
      const rawValue = record[regionId];
      const value = typeof rawValue === 'number' && Number.isFinite(rawValue) ? rawValue : fallback[regionId];
      return [regionId, Math.min(Math.max(Math.round(value), 0), maxIndex)];
    })
  ) as WorkspaceSurfaceAssignments;
}

/** Feed has its own colors unless the user switched it to follow the main workspace. */
export function getFeedWorkspaceSurfaceCustomEnabled(): boolean {
  return getWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceCustomEnabled) !== 'false';
}

export function setFeedWorkspaceSurfaceCustomEnabled(enabled: boolean): boolean {
  setWhitelistedLocalStorageItem(
    APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceCustomEnabled,
    enabled ? 'true' : 'false'
  );
  return enabled;
}

export function hasStoredFeedWorkspaceSurfacePalette(mode: WorkspaceSurfaceColorMode = 'light'): boolean {
  return getWhitelistedLocalStorageItem(getFeedStorageKeys(mode).palette) !== null;
}

export function getFeedWorkspaceSurfacePalette(
  mode: WorkspaceSurfaceColorMode = 'light',
  fallbackPalette?: WorkspaceSurfacePalette
): WorkspaceSurfacePalette {
  // Light mode falls back to the mist-blue Feed default; dark mode to the main palette the caller passes.
  const fallback = mode === 'light' ? DEFAULT_FEED_WORKSPACE_SURFACE_PALETTE : fallbackPalette ?? getDefaultPalette(mode);
  return normalizePalette(parseJson(getFeedStorageKeys(mode).palette), fallback);
}

export function setFeedWorkspaceSurfacePalette(
  value: WorkspaceSurfacePalette,
  mode: WorkspaceSurfaceColorMode = 'light'
): WorkspaceSurfacePalette {
  const normalized = normalizePalette(value, getDefaultPalette(mode));
  setWhitelistedLocalStorageItem(getFeedStorageKeys(mode).palette, JSON.stringify(normalized));
  return normalized;
}

export function getFeedWorkspaceSurfaceAssignments(
  mode: WorkspaceSurfaceColorMode = 'light',
  fallbackAssignments?: WorkspaceSurfaceAssignments,
  fallbackPalette?: WorkspaceSurfacePalette
): WorkspaceSurfaceAssignments {
  const palette = getFeedWorkspaceSurfacePalette(mode, fallbackPalette);
  return normalizeAssignments(
    parseJson(getFeedStorageKeys(mode).assignments),
    palette.length,
    fallbackAssignments ?? DEFAULT_WORKSPACE_SURFACE_ASSIGNMENTS
  );
}

export function setFeedWorkspaceSurfaceAssignments(
  value: WorkspaceSurfaceAssignments,
  paletteLength: number,
  mode: WorkspaceSurfaceColorMode = 'light'
): WorkspaceSurfaceAssignments {
  const normalized = normalizeAssignments(value, paletteLength, DEFAULT_WORKSPACE_SURFACE_ASSIGNMENTS);
  setWhitelistedLocalStorageItem(getFeedStorageKeys(mode).assignments, JSON.stringify(normalized));
  return normalized;
}

export function hasStoredFeedWorkspaceSurfaceToneShift(mode: WorkspaceSurfaceColorMode = 'light'): boolean {
  return getWhitelistedLocalStorageItem(getFeedStorageKeys(mode).toneShift) !== null;
}

/** Until Feed intensity is adjusted on its own, it matches the main workspace intensity. */
export function getFeedWorkspaceSurfaceToneShift(
  mode: WorkspaceSurfaceColorMode = 'light',
  fallbackToneShift: number = WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT
): number {
  const raw = getWhitelistedLocalStorageItem(getFeedStorageKeys(mode).toneShift);
  if (!raw) return clampWorkspaceSurfaceToneShift(fallbackToneShift);
  return clampWorkspaceSurfaceToneShift(Number(raw));
}

export function setFeedWorkspaceSurfaceToneShift(value: number, mode: WorkspaceSurfaceColorMode = 'light'): number {
  const clamped = clampWorkspaceSurfaceToneShift(value);
  setWhitelistedLocalStorageItem(getFeedStorageKeys(mode).toneShift, String(clamped));
  return clamped;
}

export function resolveActiveWorkspaceSurface(input: {
  activeTarget: 'feed' | 'main';
  feedAssignments: WorkspaceSurfaceAssignments;
  feedCustomEnabled: boolean;
  feedPalette: WorkspaceSurfacePalette;
  feedToneShift: number;
  mainAssignments: WorkspaceSurfaceAssignments;
  mainPalette: WorkspaceSurfacePalette;
  mainToneShift: number;
  mode: WorkspaceSurfaceColorMode;
}) {
  if (input.activeTarget === 'feed' && input.feedCustomEnabled) {
    return {
      assignments: input.feedAssignments,
      palette: applyWorkspaceSurfaceToneShift(input.feedPalette, input.feedToneShift, input.mode)
    };
  }
  return {
    assignments: input.mainAssignments,
    palette: applyWorkspaceSurfaceToneShift(input.mainPalette, input.mainToneShift, input.mode)
  };
}
