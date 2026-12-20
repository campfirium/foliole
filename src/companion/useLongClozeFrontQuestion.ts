import { useRef } from 'react';

import { shouldRemindLongClozeFront } from '../shared/selectionClozeGuard';
import { confirmLongClozeFront } from '../shared/ui/longClozeConfirmation';

/** Asks once per opened sheet. Backing out leaves the sheet and its drawn regions open; a retry after a failed save does not ask again. */
export function useLongClozeFrontQuestion() {
  const accepted = useRef(false);
  return {
    reset: () => { accepted.current = false; },
    allows: async (front = '') => {
      if (!accepted.current && shouldRemindLongClozeFront(front)) accepted.current = await confirmLongClozeFront();
      else accepted.current = true;
      return accepted.current;
    }
  };
}
