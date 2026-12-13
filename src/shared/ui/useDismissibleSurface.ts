import { useEffect, useLayoutEffect, useRef } from 'react';

import { onWindowEscape } from '../platform/keyboard';

export function useDismissibleSurface(args: {
  enabled?: boolean;
  onDismiss: () => void;
  shouldDismiss?: (event: KeyboardEvent) => boolean | 'native';
}) {
  const { enabled = true } = args;
  const latest = useRef(args);
  useLayoutEffect(() => {
    latest.current = args;
  });

  // Registered once per opening: Escape closes layers in the order they opened,
  // so a re-render must not move a lower layer to the top.
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    return onWindowEscape((event) => {
      const decision = latest.current.shouldDismiss?.(event) ?? true;
      if (decision !== true) {
        return decision;
      }
      latest.current.onDismiss();
      return true;
    });
  }, [enabled]);
}
