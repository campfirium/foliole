import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_READING_TYPOGRAPHY_SETTINGS,
  loadReadingTypographySettings,
  normalizeReadingTypographySettings,
  saveReadingTypographySettings
} from './companionReadingTypographySettings';

describe('companion reading typography settings', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('uses defaults when local settings are missing or malformed', () => {
    expect(normalizeReadingTypographySettings(null)).toEqual(DEFAULT_READING_TYPOGRAPHY_SETTINGS);
    expect(normalizeReadingTypographySettings({ fontSize: 'huge', lineHeight: 'wide' })).toEqual({
      ...DEFAULT_READING_TYPOGRAPHY_SETTINGS
    });
  });

  it('hydrates known local typography settings', () => {
    window.localStorage.setItem('foliole-companion-reading-typography-settings', JSON.stringify({
      contrast: 'high',
      fontFamily: 'serif',
      fontSize: 'large',
      lineHeight: 'relaxed'
    }));

    expect(loadReadingTypographySettings()).toEqual({
      contrast: 'high',
      fontFamily: 'serif',
      fontSize: 19,
      fontWeight: 400,
      lineHeight: 1.78,
      paragraphSpacing: 0.35, topMargin: 8, bottomMargin: 8
    });
  });

  it('keeps a stored imported font choice across reloads', () => {
    const selected = {
      ...DEFAULT_READING_TYPOGRAPHY_SETTINGS,
      fontFamily: 'custom:12345678-1234-1234-1234-123456789abc' as const
    };
    expect(saveReadingTypographySettings(selected)).toBe(true);
    expect(loadReadingTypographySettings()).toEqual(selected);
  });

  it('keeps a device font choice across reloads', () => {
    const selected = { ...DEFAULT_READING_TYPOGRAPHY_SETTINGS, fontFamily: 'system:Noto Sans SC' as const };
    expect(saveReadingTypographySettings(selected)).toBe(true);
    expect(loadReadingTypographySettings()).toEqual(selected);
  });

  it('returns false instead of throwing when local persistence fails', () => {
    const storage = {
      setItem: () => {
        throw new Error('blocked');
      }
    } as unknown as Storage;

    expect(saveReadingTypographySettings(DEFAULT_READING_TYPOGRAPHY_SETTINGS, storage)).toBe(false);
  });
});


it('stores intermediate numeric values without rounding them to presets', () => {
  const settings = { ...DEFAULT_READING_TYPOGRAPHY_SETTINGS, fontSize: 18, lineHeight: 1.67 };
  expect(saveReadingTypographySettings(settings)).toBe(true);
  expect(loadReadingTypographySettings()).toEqual(settings);
  window.localStorage.clear();
});

it('bounds numeric inputs and rejects non-finite values', () => {
  expect(normalizeReadingTypographySettings({ fontSize: 100, lineHeight: 3 }))
    .toMatchObject({ fontSize: 80, lineHeight: 2 });
  expect(normalizeReadingTypographySettings({ fontSize: 1, lineHeight: 0 }))
    .toMatchObject({ fontSize: 14, lineHeight: 1.3 });
  expect(normalizeReadingTypographySettings({ fontSize: NaN, lineHeight: Infinity }))
    .toEqual(DEFAULT_READING_TYPOGRAPHY_SETTINGS);
});


it('does not interpret object prototype names as stored sizes', () => {
  expect(normalizeReadingTypographySettings({ fontSize: 'constructor', lineHeight: 'toString' }))
    .toEqual(DEFAULT_READING_TYPOGRAPHY_SETTINGS);
});


it('preserves the existing paragraph spacing for absent and invalid settings', () => {
  for (const paragraphSpacing of [undefined, null, '', '0.8', NaN, Infinity, {}, []]) {
    expect(normalizeReadingTypographySettings({ paragraphSpacing })).toMatchObject({ paragraphSpacing: 0.35 });
  }
});

it('uses shared paragraph spacing bounds and steps when saving and hydrating', () => {
  for (const [input, expected] of [[-1, 0], [2, 1.5], [0.43, 0.45], [0.35, 0.35]]) {
    const settings = { ...DEFAULT_READING_TYPOGRAPHY_SETTINGS, paragraphSpacing: input! };
    expect(saveReadingTypographySettings(settings)).toBe(true);
    expect(loadReadingTypographySettings()).toMatchObject({ paragraphSpacing: expected });
  }
});


it('normalizes and persists pixel margins independently', () => {
  for (const value of [undefined, null, '80', NaN, Infinity, {}, []]) {
    expect(normalizeReadingTypographySettings({ topMargin: value, bottomMargin: value, sideMargin: value }))
      .toEqual(DEFAULT_READING_TYPOGRAPHY_SETTINGS);
  }
  const chosen = { ...DEFAULT_READING_TYPOGRAPHY_SETTINGS, topMargin: 33, bottomMargin: 0, sideMargin: 121 };
  expect(saveReadingTypographySettings(chosen)).toBe(true);
  expect(loadReadingTypographySettings()).toEqual({ ...chosen, sideMargin: 120 });
  window.localStorage.clear();
});

it('turns a stored text width percentage into the side margin it produced', () => {
  vi.stubGlobal('screen', { width: 812, height: 375 });
  // 375px wide: a 335px column at 80% leaves 33.5px more on each side of the 20px rail.
  expect(normalizeReadingTypographySettings({ textWidth: 80 }).sideMargin).toBe(54);
  expect(normalizeReadingTypographySettings({ textWidth: 100 })).toEqual(DEFAULT_READING_TYPOGRAPHY_SETTINGS);
  expect(normalizeReadingTypographySettings({ textWidth: 80, sideMargin: 12 }).sideMargin).toBe(12);
  vi.unstubAllGlobals();
});
