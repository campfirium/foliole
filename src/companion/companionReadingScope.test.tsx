// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { readCompanionColorMode, saveCompanionColorMode } from './companionReadingColorMode';
import { saveCompanionReadingDisplay, useCompanionReadingDisplay } from './companionReadingDisplay';
import { loadCompanionReadingMode, saveCompanionReadingMode } from './companionReadingMode';
import { useCompanionFeedReadingScope } from './companionReadingScope';
import { useCompanionReadingTypographySettings } from './useCompanionReadingTypographySettings';

describe('Feed reading appearance', () => {
  afterEach(() => { cleanup(); window.localStorage.clear(); });

  it('follows the library until Feed saves its own value, and never writes back to the library', () => {
    saveCompanionReadingMode('continuous');
    saveCompanionReadingDisplay({ overlayToolbars: true });
    saveCompanionColorMode('dark');
    const library = renderHook(() => ({ display: useCompanionReadingDisplay(), type: useCompanionReadingTypographySettings() }));
    act(() => { library.result.current.type.updateSettings({ ...library.result.current.type.settings, fontSize: 20 }); });

    const feed = renderHook(() => useCompanionFeedReadingScope());
    expect(loadCompanionReadingMode()).toBe('continuous');
    expect(readCompanionColorMode()).toBe('dark');
    expect(library.result.current.display.overlayToolbars).toBe(true);
    expect(library.result.current.type.settings.fontSize).toBe(20);

    act(() => {
      saveCompanionReadingMode('paged');
      saveCompanionColorMode('light');
      saveCompanionReadingDisplay({ overlayToolbars: false });
      library.result.current.type.updateSettings({ ...library.result.current.type.settings, fontSize: 24 });
    });
    expect(loadCompanionReadingMode()).toBe('paged');
    expect(readCompanionColorMode()).toBe('light');
    expect(library.result.current.type.settings.fontSize).toBe(24);

    act(() => feed.unmount());
    expect(loadCompanionReadingMode()).toBe('continuous');
    expect(readCompanionColorMode()).toBe('dark');
    expect(library.result.current.display.overlayToolbars).toBe(true);
    expect(library.result.current.type.settings.fontSize).toBe(20);
  });
});
