import type { DiveTarget } from '../../../../lib/core/nodes/diveTarget';
import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import { getRuntimeInvoke } from '../runtimeInvoke';

let targets: ReadonlyMap<string, DiveTarget> = new Map();
let scope: string | undefined;
let revision = 0;
let browserTargets: (() => Record<string, DiveTarget>) | null = null;
const listeners = new Set<() => void>();

function publish(next: ReadonlyMap<string, DiveTarget>) {
  targets = next;
  listeners.forEach(listener => listener());
}

export function subscribeDiveTargets(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Dive target dates of the open library, kept for new items created without waiting on the host. */
export function getDiveTargets() {
  return targets;
}

/** A browser workspace holds its dates in memory, so they are read without a host. */
export function installBrowserDiveTargets(read: (() => Record<string, DiveTarget>) | null) {
  browserTargets = read;
}

/** Loads the dates after startup, a library switch or a change made elsewhere. */
export async function hydrateDiveTargets(libraryScope: string | undefined) {
  if (scope !== libraryScope) {
    scope = libraryScope;
    publish(new Map());
  }
  const readRevision = ++revision;
  const invoke = getRuntimeInvoke();
  if ((!invoke && !browserTargets) || !libraryScope) return;
  const result = invoke ? await invoke(NATIVE_COMMANDS.listDiveTargets) : browserTargets!();
  if (readRevision === revision) publish(new Map(Object.entries(result ?? {})));
}

export function rememberDiveTarget(diveId: string, target: DiveTarget | null) {
  revision += 1;
  const next = new Map(targets);
  if (target) next.set(diveId, target);
  else next.delete(diveId);
  publish(next);
}
