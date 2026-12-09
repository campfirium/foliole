import { useSyncExternalStore } from 'react';

export type WorkspaceSurfaceTarget = 'feed' | 'main';

let activeTarget: WorkspaceSurfaceTarget = 'main';
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getActiveWorkspaceSurfaceTarget(): WorkspaceSurfaceTarget {
  return activeTarget;
}

export function setActiveWorkspaceSurfaceTarget(nextTarget: WorkspaceSurfaceTarget) {
  if (activeTarget === nextTarget) {
    return;
  }
  activeTarget = nextTarget;
  listeners.forEach((listener) => listener());
}

export function useActiveWorkspaceSurfaceTarget(): WorkspaceSurfaceTarget {
  return useSyncExternalStore(subscribe, getActiveWorkspaceSurfaceTarget, () => 'main');
}
