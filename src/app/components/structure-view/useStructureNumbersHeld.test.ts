import { act, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useStructureNumbersHeld } from './useStructureNumbersHeld';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const wait = (time: number) => act(() => vi.advanceTimersByTime(time));

it('shows numbers while Option is held and hides them on release', () => {
  const { result } = renderHook(() => useStructureNumbersHeld());
  fireEvent.keyDown(window, { key: 'Alt' });
  wait(200);
  expect(result.current).toBe(false);
  wait(200);
  expect(result.current).toBe(true);
  fireEvent.keyDown(window, { key: 'Alt', repeat: true });
  expect(result.current).toBe(true);
  fireEvent.keyUp(window, { key: 'Alt' });
  expect(result.current).toBe(false);
});

it('stays quiet for shortcuts and hides when the window loses focus', () => {
  const { result } = renderHook(() => useStructureNumbersHeld());
  fireEvent.keyDown(window, { key: 'Alt' });
  fireEvent.keyDown(window, { altKey: true, key: 'ArrowLeft' });
  wait(500);
  expect(result.current).toBe(false);

  fireEvent.keyDown(window, { key: 'Alt', metaKey: true });
  wait(500);
  expect(result.current).toBe(false);

  fireEvent.keyDown(window, { key: 'Alt' });
  wait(500);
  expect(result.current).toBe(true);
  fireEvent.blur(window);
  expect(result.current).toBe(false);
});
