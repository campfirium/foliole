import { useCallback, useRef } from 'react';

/** Keeps one function identity across renders while always calling the latest one, so memoized rows stay memoized. */
export function useStableCallback<Args extends unknown[], Result>(callback: (...args: Args) => Result) {
  const latest = useRef(callback);
  latest.current = callback;
  return useCallback((...args: Args) => latest.current(...args), []);
}
