const listeners = new Set<() => void>();

/** Fires after this phone saves or receives foreground time. */
export function subscribeCompanionForegroundTimeChanged(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function publishCompanionForegroundTimeChanged() {
  for (const listener of listeners) {
    try { listener(); }
    catch { /* A view observer cannot invalidate already saved time. */ }
  }
}
