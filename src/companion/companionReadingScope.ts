import { useLayoutEffect, useState, useSyncExternalStore } from 'react';

/** Feed posts keep their own reading appearance, apart from the library's. */
export type CompanionReadingScope = 'library' | 'feed';

let current: CompanionReadingScope = 'library';
const listeners = new Set<() => void>();

function setScope(next: CompanionReadingScope) {
  if (current === next) return;
  current = next;
  listeners.forEach(listener => listener());
}

export function subscribeCompanionReadingScope(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const companionReadingScope = () => current;

export function useCompanionReadingScope() {
  return useSyncExternalStore(subscribeCompanionReadingScope, companionReadingScope);
}

/** Where a reading preference is saved for the reader that is open. */
export function companionReadingKey(key: string) {
  return current === 'feed' ? `${key}-feed` : key;
}

/** Until Feed saves a value of its own it follows the library's. */
export function readCompanionReadingItem(key: string, storage: Storage = window.localStorage) {
  return storage.getItem(companionReadingKey(key)) ?? storage.getItem(key);
}

/** Holds the Feed appearance while a post is open; false until the reader may mount with it. */
export function useCompanionFeedReadingScope() {
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    setScope('feed');
    setReady(true);
    return () => setScope('library');
  }, []);
  return ready;
}
