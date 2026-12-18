import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { useStableCallback } from './useStableCallback';

it('keeps one identity across renders and calls the latest callback', () => {
  const view = renderHook(({ value }) => useStableCallback(() => value), { initialProps: { value: 'first' } });
  const stable = view.result.current;
  view.rerender({ value: 'second' });

  expect(view.result.current).toBe(stable);
  expect(stable()).toBe('second');
});
