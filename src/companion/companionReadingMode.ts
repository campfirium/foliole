import { useSyncExternalStore } from 'react';

import { companionReadingKey, readCompanionReadingItem, subscribeCompanionReadingScope } from './companionReadingScope';

export type CompanionReadingMode = 'continuous' | 'paged';
/** `sides`: left edge goes back, right goes forward. `top-bottom`: either side, upper third back. */
export type CompanionPageTapLayout = 'sides' | 'top-bottom';
const STORAGE_KEY = 'foliole-companion-reading-mode';
const PAGE_TAP_STORAGE_KEY = 'foliole-companion-page-tap-layout';
const listeners = new Set<() => void>();

export function loadCompanionReadingMode(): CompanionReadingMode {
  try {
    return readCompanionReadingItem(STORAGE_KEY) === 'continuous' ? 'continuous' : 'paged';
  } catch {
    return 'paged';
  }
}

export function loadCompanionPageTapLayout(): CompanionPageTapLayout {
  try {
    return readCompanionReadingItem(PAGE_TAP_STORAGE_KEY) === 'sides' ? 'sides' : 'top-bottom';
  } catch {
    return 'top-bottom';
  }
}

function savePreference(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(companionReadingKey(key), value);
    listeners.forEach(listener => listener());
    return true;
  } catch {
    return false;
  }
}

export const saveCompanionReadingMode = (mode: CompanionReadingMode) => savePreference(STORAGE_KEY, mode);
export const saveCompanionPageTapLayout = (layout: CompanionPageTapLayout) => savePreference(PAGE_TAP_STORAGE_KEY, layout);

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  const leaveScope = subscribeCompanionReadingScope(listener);
  return () => {
    leaveScope();
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export function useCompanionReadingMode() {
  return useSyncExternalStore(subscribe, loadCompanionReadingMode);
}

export function useCompanionPageTapLayout() {
  return useSyncExternalStore(subscribe, loadCompanionPageTapLayout);
}
