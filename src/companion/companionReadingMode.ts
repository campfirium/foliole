import { useSyncExternalStore } from 'react';

export type CompanionReadingMode = 'continuous' | 'paged';
/** `sides`: left edge goes back, right goes forward. `single-hand`: either edge, upper third back. */
export type CompanionPageTapLayout = 'sides' | 'single-hand';
const STORAGE_KEY = 'foliole-companion-reading-mode';
const PAGE_TAP_STORAGE_KEY = 'foliole-companion-page-tap-layout';
const listeners = new Set<() => void>();

export function loadCompanionReadingMode(): CompanionReadingMode {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'continuous' ? 'continuous' : 'paged';
  } catch {
    return 'paged';
  }
}

export function loadCompanionPageTapLayout(): CompanionPageTapLayout {
  try {
    return window.localStorage.getItem(PAGE_TAP_STORAGE_KEY) === 'single-hand' ? 'single-hand' : 'sides';
  } catch {
    return 'sides';
  }
}

function savePreference(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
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
  return () => {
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
