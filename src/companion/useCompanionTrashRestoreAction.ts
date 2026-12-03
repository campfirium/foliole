import { useEffect, useRef, useState } from 'react';

import type { TrashRestorePlacement } from '../features/nodes/model/trashRestorePlan';

import { CompanionTrashRestoreRefreshError } from './companionTrashController';
import { useCompanionWorkspaceActions } from './CompanionWorkspaceActions';

export function useCompanionTrashRestoreAction(props: {
  nodeId?: string | undefined;
  open: boolean;
  onOpenChange(open: boolean): void;
  onRestoreFromTrash?: ((placement?: TrashRestorePlacement) => Promise<void> | void) | undefined;
}) {
  const workspace = useCompanionWorkspaceActions();
  const [error, setError] = useState<'write' | 'refresh' | null>(null);
  const [pending, setPending] = useState(false);
  const lifetime = useRef({ generation: 0, busy: false });
  useEffect(() => {
    lifetime.current.generation++;
    return () => { lifetime.current.generation++; };
  }, [props.open]);
  async function restore() {
    if (lifetime.current.busy) return;
    const generation = lifetime.current.generation;
    lifetime.current.busy = true;
    setPending(true);
    try {
      // A saved restore only refreshes again, so it never asks for a place twice.
      const placement = error === 'refresh' || !workspace || !props.nodeId ? 'path'
        : await workspace.chooseRestorePlacement([props.nodeId]);
      if (!placement) return;
      await props.onRestoreFromTrash?.(placement);
      if (generation === lifetime.current.generation) { setError(null); props.onOpenChange(false); }
    } catch (failure) {
      if (generation === lifetime.current.generation) {
        setError(failure instanceof CompanionTrashRestoreRefreshError ? 'refresh' : 'write');
      }
    } finally {
      lifetime.current.busy = false;
      setPending(false);
    }
  }
  return { error, pending, restore };
}
