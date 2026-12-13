import { useEffect } from 'react';

import { onWindowPriorityEscape } from '../../shared/platform/keyboard';

import { blurImmersiveActiveElement, clearParagraphMarker } from './immersiveReadingMarker';
import type { ImmersiveReadingModeSource } from './immersiveReadingModeTypes';

// The editor also leaves its focus on Escape; reading mode has to leave editing in the same press.
export function useImmersiveEditingEscape(
  props: Pick<ImmersiveReadingModeSource, 'editorAdapterRef' | 'isImmersiveMode'>,
  isImmersiveEditing: boolean,
  setIsImmersiveEditing: (value: boolean) => void
) {
  const { editorAdapterRef, isImmersiveMode } = props;
  useEffect(() => {
    if (!isImmersiveMode || !isImmersiveEditing) return undefined;
    return onWindowPriorityEscape(() => {
      if (document.querySelector('[role="dialog"], [role="menu"]')) return false;
      clearParagraphMarker(editorAdapterRef);
      blurImmersiveActiveElement();
      setIsImmersiveEditing(false);
      return true;
    });
  }, [editorAdapterRef, isImmersiveEditing, isImmersiveMode, setIsImmersiveEditing]);
}
