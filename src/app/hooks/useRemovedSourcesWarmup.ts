import { useEffect } from 'react';

import { invalidateRuntimeRemovedSources } from '../../shared/platform/removedSourcesRuntimeRepository';

/** Marks a Removed list read for an earlier workspace as outdated; the panel re-reads it when it opens. */
export function useRemovedSourcesWarmup(isWorkspaceHydrated: boolean) {
  useEffect(() => {
    if (isWorkspaceHydrated) {
      invalidateRuntimeRemovedSources();
    }
  }, [isWorkspaceHydrated]);
}
