import { diveTargetSchema } from '../../lib/core/nodes/diveTarget';

import type { WorkspacePersistedState } from './workspaceStoreTypes';

/** Keeps the well-formed entries; an archive saved before Dive dates has none. */
export function parsePersistedDiveTargets(value: unknown): WorkspacePersistedState['diveTargets'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return Object.fromEntries(Object.entries(value).flatMap(([diveId, entry]) => {
    const target = diveTargetSchema.safeParse(entry);
    return target.success ? [[diveId, target.data] as const] : [];
  }));
}
