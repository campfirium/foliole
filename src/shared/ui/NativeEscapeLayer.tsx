import { useLayoutEffect, type RefObject } from 'react';

import { onWindowEscape } from '../platform/keyboard';

// Holds a Radix surface's place in the Escape order; Radix still does the closing.
// A layout effect, so controls inside the surface register above it.
export function NativeEscapeLayer({ surfaceRef }: { surfaceRef: RefObject<HTMLElement | null> }) {
  useLayoutEffect(
    () => onWindowEscape(() => (surfaceRef.current?.dataset.state === 'closed' ? false : 'native')),
    [surfaceRef]
  );
  return null;
}
