const completedListeners = new Set<() => void>();

export function subscribeDesktopSyncCompleted(listener: () => void) {
  completedListeners.add(listener);
  return () => completedListeners.delete(listener);
}

export function notifyDesktopSyncCompleted() {
  for (const listener of completedListeners) listener();
}
