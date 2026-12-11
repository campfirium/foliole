import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../../shared/platform/storage';

import {
  formatWorkspaceSurfaceColorCss,
  parseWorkspaceSurfaceColor,
  workspaceSurfaceColorFromHsl,
  workspaceSurfaceColorToHsl,
  type WorkspaceSurfaceColorValue
} from './workspaceSurfaceColor';
import type { WorkspaceSurfaceColorMode, WorkspaceSurfacePalette } from './workspaceSurfaceSettings';

// Stored value: positive softens toward the base (white in light mode), negative enriches.
// The settings slider shows the opposite sign so that + reads as stronger color; see toneShiftToIntensity.
export const WORKSPACE_SURFACE_TONE_SHIFT_MIN = -100;
export const WORKSPACE_SURFACE_TONE_SHIFT_MAX = 100;
export const WORKSPACE_SURFACE_TONE_SHIFT_STEP = 5;
export const WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT = 0;

const LIGHT_RICH_MIN_LIGHTNESS = [34, 72, 78, 86, 82] as const;
const LIGHT_RICH_MAX_SATURATION = [52, 38, 34, 24, 30] as const;
const DARK_RICH_MAX_SATURATION = [26, 22, 20, 12, 22] as const;
const DARK_FALLBACK_ANCHOR: WorkspaceSurfaceColorValue = { a: 1, b: 24, g: 25, r: 22 };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** The signed percentage the settings slider shows: + is stronger color, − is lighter. */
export function toneShiftToIntensity(toneShift: number) {
  return -clampWorkspaceSurfaceToneShift(toneShift) || 0;
}

export function intensityToToneShift(intensity: number) {
  return clampWorkspaceSurfaceToneShift(-intensity) || 0;
}

export function clampWorkspaceSurfaceToneShift(value: number) {
  if (!Number.isFinite(value)) {
    return WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT;
  }
  return clamp(Math.round(value), WORKSPACE_SURFACE_TONE_SHIFT_MIN, WORKSPACE_SURFACE_TONE_SHIFT_MAX);
}

function isPureWhite(color: WorkspaceSurfaceColorValue) {
  return color.r >= 255 && color.g >= 255 && color.b >= 255;
}

function mixChannel(source: number, target: number, ratio: number) {
  return clamp(Math.round(source + (target - source) * ratio), 0, 255);
}

function softenLightColor(color: WorkspaceSurfaceColorValue, ratio: number): WorkspaceSurfaceColorValue {
  if (isPureWhite(color) || ratio >= 1) {
    // Full softening removes the surface color entirely: a plain white workspace.
    return { a: color.a, b: 255, g: 255, r: 255 };
  }
  const mixed = {
    a: color.a,
    b: mixChannel(color.b, 255, ratio),
    g: mixChannel(color.g, 255, ratio),
    r: mixChannel(color.r, 255, ratio)
  };
  if (!isPureWhite(mixed)) {
    return mixed;
  }
  // Keep a faint tint on non-white surfaces so adjacent columns never collapse into flat white.
  const minChannel = Math.min(color.r, color.g, color.b);
  return {
    a: color.a,
    b: color.b === minChannel ? 253 : 254,
    g: color.g === minChannel ? 253 : 254,
    r: color.r === minChannel ? 253 : 254
  };
}

function enrichLightColor(color: WorkspaceSurfaceColorValue, strength: number, slotIndex: number): WorkspaceSurfaceColorValue {
  if (isPureWhite(color)) {
    return color;
  }
  const hsl = workspaceSurfaceColorToHsl(color);
  const minLightness = LIGHT_RICH_MIN_LIGHTNESS[slotIndex] ?? 72;
  const maxSaturation = LIGHT_RICH_MAX_SATURATION[slotIndex] ?? 36;
  const lightnessDrop = (100 - hsl.l) * strength * 0.45 + strength * 12;
  const nextLightness = clamp(Math.round(hsl.l - lightnessDrop), minLightness, hsl.l);
  const nextSaturation = hsl.s <= 4
    ? hsl.s
    : clamp(Math.round(hsl.s + strength * 28), hsl.s, Math.max(hsl.s, maxSaturation));
  return workspaceSurfaceColorFromHsl({ a: color.a, h: hsl.h, l: nextLightness, s: nextSaturation });
}

function softenDarkColor(
  color: WorkspaceSurfaceColorValue,
  anchor: WorkspaceSurfaceColorValue,
  ratio: number
): WorkspaceSurfaceColorValue {
  const mixRatio = ratio * 0.72;
  const mixed = {
    a: color.a,
    b: mixChannel(color.b, anchor.b, mixRatio),
    g: mixChannel(color.g, anchor.g, mixRatio),
    r: mixChannel(color.r, anchor.r, mixRatio)
  };
  const hsl = workspaceSurfaceColorToHsl(mixed);
  return workspaceSurfaceColorFromHsl({
    a: color.a,
    h: hsl.h,
    l: hsl.l,
    s: clamp(Math.round(hsl.s * (1 - ratio * 0.65)), 0, 100)
  });
}

function enrichDarkColor(color: WorkspaceSurfaceColorValue, strength: number, slotIndex: number): WorkspaceSurfaceColorValue {
  const hsl = workspaceSurfaceColorToHsl(color);
  const maxSaturation = DARK_RICH_MAX_SATURATION[slotIndex] ?? 22;
  const lightnessDelta = slotIndex === 3 ? -Math.round(strength * 4) : Math.round(strength * 6);
  const nextLightness = clamp(hsl.l + lightnessDelta, 8, 26);
  const nextSaturation = hsl.s <= 2
    ? hsl.s
    : clamp(Math.round(hsl.s + strength * 18), hsl.s, Math.max(hsl.s, maxSaturation));
  return workspaceSurfaceColorFromHsl({ a: color.a, h: hsl.h, l: nextLightness, s: nextSaturation });
}

function resolveDarkAnchor(palette: WorkspaceSurfacePalette): WorkspaceSurfaceColorValue {
  const candidate = palette[3] ?? palette[0];
  return (candidate ? parseWorkspaceSurfaceColor(candidate) : null) ?? DARK_FALLBACK_ANCHOR;
}

export function applyWorkspaceSurfaceToneShift(
  palette: WorkspaceSurfacePalette,
  toneShift: number,
  mode: WorkspaceSurfaceColorMode = 'light'
): WorkspaceSurfacePalette {
  const clampedShift = clampWorkspaceSurfaceToneShift(toneShift);
  if (clampedShift === 0) {
    return [...palette];
  }
  const darkAnchor = mode === 'dark' ? resolveDarkAnchor(palette) : DARK_FALLBACK_ANCHOR;
  const ratio = Math.abs(clampedShift) / 100;

  return palette.map((entry, index) => {
    const parsed = parseWorkspaceSurfaceColor(entry);
    if (!parsed) {
      return entry;
    }
    const next = mode === 'dark'
      ? clampedShift > 0
        ? softenDarkColor(parsed, darkAnchor, ratio)
        : enrichDarkColor(parsed, ratio, index)
      : clampedShift > 0
        ? softenLightColor(parsed, ratio)
        : enrichLightColor(parsed, ratio, index);
    return formatWorkspaceSurfaceColorCss(next);
  });
}

function getToneShiftStorageKey(mode: WorkspaceSurfaceColorMode) {
  return mode === 'dark'
    ? APP_SETTINGS_STORAGE_KEYS.workspaceSurfaceToneShiftDark
    : APP_SETTINGS_STORAGE_KEYS.workspaceSurfaceToneShift;
}

export function getWorkspaceSurfaceToneShift(mode: WorkspaceSurfaceColorMode = 'light') {
  const raw = getWhitelistedLocalStorageItem(getToneShiftStorageKey(mode));
  if (!raw) {
    return WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT;
  }
  return clampWorkspaceSurfaceToneShift(Number(raw));
}

export function setWorkspaceSurfaceToneShift(value: number, mode: WorkspaceSurfaceColorMode = 'light') {
  const clamped = clampWorkspaceSurfaceToneShift(value);
  setWhitelistedLocalStorageItem(getToneShiftStorageKey(mode), String(clamped));
  return clamped;
}
