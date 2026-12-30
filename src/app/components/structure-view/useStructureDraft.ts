import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';
import { useDismissibleSurface } from '../../../shared/ui/useDismissibleSurface';

import { commitStructureDraft, registerStructureDraft } from './structureDraft';
import { setStructureEditing } from './structureViewStore';

/** Finishes an in-place edit once: on Escape, on leaving the surface, or before anything else saves the document. */
export function useStructureDraft(surface: RefObject<HTMLElement | null>, args: { isComposing?: () => boolean; save: () => boolean }) {
  const t = useTranslation();
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  const finish = useCallback(() => commitStructureDraft(), []);

  useEffect(() => {
    let hasFailed = false;
    const commit = () => {
      if (hasFailed || latest.current.save()) return setStructureEditing(null);
      // Stays open so the text can still be copied; the next attempt lets it go.
      hasFailed = true;
      unregister = registerStructureDraft(commit);
      showAppRuntimeNotice(t('desktop.structureView.editFailed'));
    };
    let unregister = registerStructureDraft(commit);
    const leave = (event: Event) => {
      const next = event instanceof FocusEvent ? event.relatedTarget : event.target;
      if (next instanceof Node && surface.current && !surface.current.contains(next)) finish();
    };
    const element = surface.current;
    window.addEventListener('pointerdown', leave, true);
    element?.addEventListener('focusout', leave);
    return () => {
      window.removeEventListener('pointerdown', leave, true);
      element?.removeEventListener('focusout', leave);
      unregister();
    };
  }, [finish, surface, t]);

  // An input method uses Escape to drop what is being composed.
  useDismissibleSurface({
    onDismiss: finish,
    shouldDismiss: event => event.isComposing || latest.current.isComposing?.() ? 'native' : true
  });
  return finish;
}
