import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CompanionReadingSessionHost } from './CompanionReadingSession';
import { useImmersiveReadableArticleState } from './useImmersiveReadableArticleState';

function clickEvent(target: Element) {
  // jsdom lays nothing out, so the zero-width surface never counts as a page-turn region.
  return { target, currentTarget: document.createElement('div') } as unknown as Parameters<ReturnType<typeof useImmersiveReadableArticleState>['handleSurfaceClick']>[0];
}

describe('useImmersiveReadableArticleState', () => {
  it('starts with chrome hidden and toggles it from ordinary article taps', () => {
    const { result } = renderHook(() => useImmersiveReadableArticleState(), { wrapper: CompanionReadingSessionHost });
    const paragraph = document.createElement('p');

    expect(result.current.isChromeVisible).toBe(false);

    act(() => result.current.handleSurfaceClick(clickEvent(paragraph)));
    expect(result.current.isChromeVisible).toBe(true);

    act(() => result.current.handleSurfaceClick(clickEvent(paragraph)));
    expect(result.current.isChromeVisible).toBe(false);
  });

  it.each([false, true])('leaves editing with the toolbars as they were before, shown=%s', (shown) => {
    const { result } = renderHook(() => useImmersiveReadableArticleState(), { wrapper: CompanionReadingSessionHost });
    if (shown) act(() => result.current.handleSurfaceClick(clickEvent(document.createElement('p'))));

    act(() => result.current.enterContentEditing());
    act(() => result.current.exitContentEditing());

    expect(result.current.isChromeVisible).toBe(shown);
  });

  it('does not toggle chrome from interactive controls', () => {
    const { result } = renderHook(() => useImmersiveReadableArticleState(), { wrapper: CompanionReadingSessionHost });
    const button = document.createElement('button');

    act(() => result.current.handleSurfaceClick(clickEvent(button)));

    expect(result.current.isChromeVisible).toBe(false);
  });
});