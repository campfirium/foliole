import { readDiveNode } from '../../lib/core/nodes/dive';
import { diveTargetSchema } from '../../lib/core/nodes/diveTarget';
import type { DiveRepository } from '../shared/platform/desktop/diveRepository';
import { rememberDiveTarget } from '../shared/platform/desktop/diveTargetStore';

import type { WorkspaceState } from './workspaceStoreTypes';

type Store = { getState(): WorkspaceState; setState(patch: Partial<WorkspaceState>): void };

/** A browser workspace offers only the target date of its Dives, kept in the workspace archive. */
export function createBrowserDiveRepository(store: Store): DiveRepository {
  return {
    loadTarget: async diveId => store.getState().diveTargets?.[diveId] ?? null,
    saveTarget: async (diveId, target) => {
      const next = diveTargetSchema.nullable().parse(target);
      const { diveTargets, nodesById, trashedNodeIds } = store.getState();
      if (trashedNodeIds.includes(diveId) || !readDiveNode(nodesById[diveId])) throw new Error('Dive not found');
      const others = Object.fromEntries(Object.entries(diveTargets ?? {}).filter(([id]) => id !== diveId));
      store.setState({ diveTargets: next ? { ...others, [diveId]: next } : others });
      rememberDiveTarget(diveId, next);
      return next;
    }
  };
}
