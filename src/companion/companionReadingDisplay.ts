import { useMemo, useSyncExternalStore } from 'react';

import { companionReadingKey, readCompanionReadingItem, subscribeCompanionReadingScope } from './companionReadingScope';

export interface CompanionReadingDisplay {
  overlayToolbars: boolean;
  hideSystemStatusBar: boolean;
  alwaysShowReviewActions: boolean;
}
const KEY = 'foliole-companion-reading-display';
const listeners = new Set<() => void>();
const defaults: CompanionReadingDisplay = { overlayToolbars: false, hideSystemStatusBar: false,
  alwaysShowReviewActions: false };
function snapshot() {
  try { return readCompanionReadingItem(KEY); } catch { return null; }
}
function parse(value: string | null): CompanionReadingDisplay {
  try {
    const raw = JSON.parse(value ?? 'null');
    return { overlayToolbars: raw?.overlayToolbars === true, hideSystemStatusBar: raw?.hideSystemStatusBar === true,
      alwaysShowReviewActions: raw?.alwaysShowReviewActions === true };
  } catch { return defaults; }
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  const leaveScope = subscribeCompanionReadingScope(listener);
  return () => { listeners.delete(listener); window.removeEventListener('storage', listener); leaveScope(); };
}
export function saveCompanionReadingDisplay(patch: Partial<CompanionReadingDisplay>) {
  try {
    localStorage.setItem(companionReadingKey(KEY), JSON.stringify({ ...parse(snapshot()), ...patch }));
    listeners.forEach(listener => listener());
    return true;
  } catch { return false; }
}
export function useCompanionReadingDisplay() {
  const raw = useSyncExternalStore(subscribe, snapshot);
  return useMemo(() => parse(raw), [raw]);
}
