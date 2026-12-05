const listeners = new Set<() => void>();

/** Fires after this phone saves or receives a Dive target date. */
export function subscribeCompanionDiveTargetsChanged(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function publishCompanionDiveTargetsChanged() {
  for (const listener of listeners) {
    try { listener(); }
    catch { /* A view observer cannot invalidate an already saved target date. */ }
  }
}
