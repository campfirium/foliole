import { useSyncExternalStore } from 'react';

/** Long enough for the first automatic retries, so a save that only stumbled is never announced. */
const ANNOUNCE_AFTER_MS = 2_500;

const firstFailureAt = new Map<string, number>();
const announced = new Set<string>();
const subscribers = new Set<() => void>();

function emitChange() {
  subscribers.forEach(subscriber => subscriber());
}

function subscribe(subscriber: () => void) {
  subscribers.add(subscriber);
  return () => { subscribers.delete(subscriber); };
}

/** Timed from the topic's first failure: typing on replaces the failed draft, but not how long it has gone unsaved. */
export function markContentSaveFailed(nodeId: string) {
  const since = firstFailureAt.get(nodeId);
  if (since === undefined) {
    firstFailureAt.set(nodeId, Date.now());
    return;
  }
  if (announced.has(nodeId) || Date.now() - since < ANNOUNCE_AFTER_MS) return;
  announced.add(nodeId);
  emitChange();
}

export function markContentSaveSettled(nodeId: string) {
  firstFailureAt.delete(nodeId);
  if (announced.delete(nodeId)) emitChange();
}

export function listUnsavedContentNodeIds() {
  return [...announced];
}

export function useHasUnsavedContent() {
  return useSyncExternalStore(subscribe, () => announced.size > 0, () => false);
}
