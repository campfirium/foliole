import { useEffect } from 'react';

import {
  invalidateRuntimeRemovedSources,
  refreshRuntimeRemovedSourceCaches
} from '../../shared/platform/removedSourcesRuntimeRepository';

/**
 * Keeps removed-source caches (and so search) current after the workspace loads, without
 * moving any bodies to the renderer. The list itself is read when the panel opens.
 */
export function useRemovedSourcesWarmup(isWorkspaceHydrated: boolean) {
  useEffect(() => {
    if (isWorkspaceHydrated) {
      invalidateRuntimeRemovedSources();
      void refreshRuntimeRemovedSourceCaches().catch(() => undefined);
    }
  }, [isWorkspaceHydrated]);
}
