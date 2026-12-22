import { useEffect, useRef } from 'react';

import { isAnnotationToolbarTarget } from '../hooks/selectionAnnotationToolbarLifecycle';

/** Closes an annotation panel that has no selection toolbar of its own when another place is pressed. */
export function useOutsidePointerDismissal(onDismiss: () => void) {
  const latest = useRef(onDismiss);
  latest.current = onDismiss;
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!isAnnotationToolbarTarget(event.target)) latest.current();
    };
    document.addEventListener('pointerdown', dismiss, true);
    return () => document.removeEventListener('pointerdown', dismiss, true);
  }, []);
}
