import { useCallback, useEffect, useRef, useState } from 'react';

import type { NativeReadwiseHostAssignment } from '../../../lib/platform/nativeReadwiseHostContract';
import { onDesktopSyncGroupOverviewChanged } from '../../shared/platform/desktopSyncGroupRuntimeRepository';
import {
  activateReadwiseOnThisHostInRuntime,
  loadReadwiseHostAssignmentFromRuntime
} from '../../shared/platform/import/readwiseHostAssignmentRuntimeRepository';

/**
 * `waiting`: another computer still has to stop. `settling`: the group's settings have not arrived here.
 * `ready`: the wait is over, and the user can enable API mode.
 */
export type ReadwiseEnableOwnershipStatus = 'checking' | 'failed' | 'ready' | 'settling' | 'waiting';

export function isReadwiseGroupSettling(error: unknown) {
  return error instanceof Error && error.message.includes('readwise_group_setup_settling');
}

function pendingStatus(assignment: NativeReadwiseHostAssignment): ReadwiseEnableOwnershipStatus {
  return assignment.handoff_waiting_for === 'settings' ? 'settling' : 'waiting';
}

/** Makes this computer the group's import computer before API mode is enabled, and reports the wait. */
export function useReadwiseEnableOwnership() {
  const [status, setStatus] = useState<ReadwiseEnableOwnershipStatus | null>(null);
  const handoffPending = useRef(false);
  const showPending = useCallback((assignment: NativeReadwiseHostAssignment) => {
    handoffPending.current = true;
    setStatus(pendingStatus(assignment));
  }, []);

  useEffect(() => {
    let active = true;
    void loadReadwiseHostAssignmentFromRuntime().then((assignment) => {
      if (active && assignment?.handoff_pending) showPending(assignment);
    }).catch(() => undefined);
    const unsubscribe = onDesktopSyncGroupOverviewChanged(() => {
      if (!handoffPending.current) return;
      void loadReadwiseHostAssignmentFromRuntime().then((assignment) => {
        if (!active || !assignment || !handoffPending.current) return;
        if (assignment.handoff_pending) return showPending(assignment);
        handoffPending.current = false;
        setStatus(assignment.is_active ? 'ready' : 'failed');
      }).catch(() => undefined);
    });
    return () => { active = false; unsubscribe?.(); };
  }, [showPending]);

  const acquire = useCallback(async () => {
    handoffPending.current = false;
    try {
      const assignment = await activateReadwiseOnThisHostInRuntime();
      if (assignment?.is_active) return true;
      if (assignment?.handoff_pending) showPending(assignment);
      else setStatus('failed');
    } catch (error) {
      setStatus(isReadwiseGroupSettling(error) ? 'settling' : 'failed');
    }
    return false;
  }, [showPending]);

  return { acquire, setStatus, status };
}
