import { describe, expect, it } from 'vitest';

import { parseWorkspaceSurfaceColor, workspaceSurfaceColorToHsl } from './workspaceSurfaceColor';
import {
  DEFAULT_DARK_WORKSPACE_SURFACE_PALETTE,
  DEFAULT_WORKSPACE_SURFACE_PALETTE,
  LEGACY_DEFAULT_WORKSPACE_SURFACE_PALETTE
} from './workspaceSurfaceSettings';
import {
  applyWorkspaceSurfaceToneShift,
  clampWorkspaceSurfaceToneShift,
  intensityToToneShift,
  toneShiftToIntensity,
  WORKSPACE_SURFACE_TONE_SHIFT_MAX,
  WORKSPACE_SURFACE_TONE_SHIFT_MIN
} from './workspaceSurfaceToneAdjust';

function readHsl(hex: string) {
  const parsed = parseWorkspaceSurfaceColor(hex);
  expect(parsed).not.toBeNull();
  return workspaceSurfaceColorToHsl(parsed!);
}

describe('workspaceSurfaceToneAdjust', () => {
  it('returns the exact base palette when tone shift is 0', () => {
    expect(applyWorkspaceSurfaceToneShift(DEFAULT_WORKSPACE_SURFACE_PALETTE, 0, 'light')).toEqual(
      DEFAULT_WORKSPACE_SURFACE_PALETTE
    );
    expect(applyWorkspaceSurfaceToneShift(DEFAULT_DARK_WORKSPACE_SURFACE_PALETTE, 0, 'dark')).toEqual(
      DEFAULT_DARK_WORKSPACE_SURFACE_PALETTE
    );
  });

  it('clamps tone shift to the configured bidirectional bounds', () => {
    expect(clampWorkspaceSurfaceToneShift(-999)).toBe(WORKSPACE_SURFACE_TONE_SHIFT_MIN);
    expect(clampWorkspaceSurfaceToneShift(999)).toBe(WORKSPACE_SURFACE_TONE_SHIFT_MAX);
    expect(clampWorkspaceSurfaceToneShift(Number.NaN)).toBe(0);
  });

  it('softens light palettes toward white as opaque hex while preserving pure white and faint non-white tints', () => {
    const softened65 = applyWorkspaceSurfaceToneShift(LEGACY_DEFAULT_WORKSPACE_SURFACE_PALETTE, 65, 'light');
    const softened80 = applyWorkspaceSurfaceToneShift(DEFAULT_WORKSPACE_SURFACE_PALETTE, 80, 'light');

    expect(softened65[0]).toBe('#e7e4e0');
    expect(softened65[3]).toBe('#ffffff');
    expect(softened80[3]).toBe('#ffffff');
    expect(readHsl(softened80[0]!).l).toBeGreaterThan(readHsl(softened65[0]!).l);
    expect(softened80[2]).not.toBe('#ffffff');
    expect(softened80[4]).not.toBe('#ffffff');
    expect(softened80.every((color) => /^#[0-9a-f]{6}$/.test(color))).toBe(true);
  });

  it('turns the lightest end into a plain white workspace', () => {
    expect(applyWorkspaceSurfaceToneShift(DEFAULT_WORKSPACE_SURFACE_PALETTE, intensityToToneShift(-100), 'light'))
      .toEqual(DEFAULT_WORKSPACE_SURFACE_PALETTE.map(() => '#ffffff'));
  });

  it('shows intensity with + for stronger and − for lighter, round-tripping stored values', () => {
    expect(toneShiftToIntensity(40)).toBe(-40);
    expect(toneShiftToIntensity(-40)).toBe(40);
    expect(toneShiftToIntensity(0)).toBe(0);
    expect(intensityToToneShift(25)).toBe(-25);
    expect(intensityToToneShift(-100)).toBe(WORKSPACE_SURFACE_TONE_SHIFT_MAX);
    expect(intensityToToneShift(100)).toBe(WORKSPACE_SURFACE_TONE_SHIFT_MIN);
  });

  it('enriches light palettes safely without darkening pure white or oversaturating surfaces', () => {
    const richer = applyWorkspaceSurfaceToneShift(DEFAULT_WORKSPACE_SURFACE_PALETTE, WORKSPACE_SURFACE_TONE_SHIFT_MIN, 'light');

    expect(richer[3]).toBe('#ffffff');
    expect(readHsl(richer[0]!).l).toBeLessThan(readHsl(DEFAULT_WORKSPACE_SURFACE_PALETTE[0]!).l);
    expect(readHsl(richer[0]!).l).toBeGreaterThanOrEqual(34);
    expect(readHsl(richer[1]!).l).toBeGreaterThanOrEqual(72);
    expect(readHsl(richer[0]!).s).toBeLessThanOrEqual(52);
    expect(readHsl(richer[1]!).s).toBeLessThanOrEqual(38);
  });

  it('keeps dark mode tone shifts low-light and muted in both directions', () => {
    const softened = applyWorkspaceSurfaceToneShift(DEFAULT_DARK_WORKSPACE_SURFACE_PALETTE, 70, 'dark');
    const richer = applyWorkspaceSurfaceToneShift(DEFAULT_DARK_WORKSPACE_SURFACE_PALETTE, -40, 'dark');

    for (const color of [...softened, ...richer]) {
      const hsl = readHsl(color);
      expect(hsl.l).toBeGreaterThanOrEqual(8);
      expect(hsl.l).toBeLessThanOrEqual(26);
      expect(hsl.s).toBeLessThanOrEqual(26);
    }
  });
});
