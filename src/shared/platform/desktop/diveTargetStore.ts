import type { DiveTarget } from '../../../../lib/core/nodes/diveTarget';
import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import { getRuntimeInvoke } from '../runtimeInvoke';

let targets: ReadonlyMap<string, DiveTarget> = new Map();
let scope: string | undefined;
let revision = 0;

/** Dive target dates of the open library, kept for new items created without waiting on the host. */
export function getDiveTargets() {
  return targets;
}

/** Loads the dates after startup, a library switch or a change made elsewhere. */
export async function hydrateDiveTargets(libraryScope: string | undefined) {
  if (scope !== libraryScope) {
    scope = libraryScope;
    targets = new Map();
  }
  const readRevision = ++revision;
  const invoke = getRuntimeInvoke();
  if (!invoke || !libraryScope) return;
  const result = await invoke(NATIVE_COMMANDS.listDiveTargets);
  if (readRevision === revision) targets = new Map(Object.entries(result ?? {}));
}

export function rememberDiveTarget(diveId: string, target: DiveTarget | null) {
  revision += 1;
  const next = new Map(targets);
  if (target) next.set(diveId, target);
  else next.delete(diveId);
  targets = next;
}
