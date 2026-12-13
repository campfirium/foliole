import { useCallback, useEffect, useRef, useState } from 'react';

import {
  onWindowKeydownCapture,
  onWindowPriorityEscape
} from '../../../shared/platform/keyboard';
import { useDismissibleSurface } from '../../../shared/ui/useDismissibleSurface';

export function useSettingsPreviewMode() {
  const [isPreviewActive, setIsPreviewActive] = useState(false);
  const restorePreviewRef = useRef<(() => void) | null>(null);

  const restorePreview = useCallback(() => {
    const restore = restorePreviewRef.current;
    restorePreviewRef.current = null;
    restore?.();
  }, []);

  const enterPreview = useCallback((onRestore?: (() => void) | void) => {
    restorePreview();
    restorePreviewRef.current = onRestore ?? null;
    setIsPreviewActive(true);
  }, [restorePreview]);

  useEffect(() => () => restorePreview(), [restorePreview]);

  useEffect(() => {
    if (!isPreviewActive) {
      return undefined;
    }
    const stopPreview = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      setIsPreviewActive(false);
    };
    const unlistenKeydown = onWindowKeydownCapture(stopPreview);
    const unlistenEscape = onWindowPriorityEscape(stopPreview);
    window.addEventListener('pointerdown', stopPreview, { once: true, capture: true });
    return () => {
      unlistenKeydown();
      unlistenEscape();
      window.removeEventListener('pointerdown', stopPreview, true);
      restorePreview();
    };
  }, [isPreviewActive, restorePreview]);

  return { enterPreview, isPreviewActive, setIsPreviewActive };
}

export function useSettingsPanelEscape(
  isPreviewActive: boolean,
  searchQueryRef: { current: string },
  onClose: () => void
) {
  useDismissibleSurface({
    onDismiss: onClose,
    // With a search query the dialog stays open, and nothing below it may answer.
    shouldDismiss: () => (searchQueryRef.current.trim().length > 0 ? 'native' : !isPreviewActive)
  });
}
