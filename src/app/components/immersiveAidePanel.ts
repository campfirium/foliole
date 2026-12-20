import { useSyncExternalStore } from 'react';

// Reading mode shows Aide in a split column beside the text; this flag lives outside React so
// the reading-mode keydown handler and the workspace grid read the same state.
let isOpen = false;
let isReadingModeActive = false;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

function setOpen(next: boolean) {
  if (isOpen === next) return;
  isOpen = next;
  notify();
}

// The selection toolbar offers Aide only in reading mode; the reading-mode hook reports it here.
export function setImmersiveReadingActive(next: boolean) {
  if (isReadingModeActive === next) return;
  isReadingModeActive = next;
  if (!next) isOpen = false;
  notify();
}

function getImmersiveReadingActive() {
  return isReadingModeActive;
}

export function isImmersiveAideOpen() {
  return isOpen;
}

export function openImmersiveAide() {
  setOpen(true);
}

export function closeImmersiveAide() {
  setOpen(false);
}

export function toggleImmersiveAide() {
  setOpen(!isOpen);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useImmersiveAideOpen() {
  return useSyncExternalStore(subscribe, isImmersiveAideOpen, isImmersiveAideOpen);
}

export function useImmersiveReadingActive() {
  return useSyncExternalStore(subscribe, getImmersiveReadingActive, getImmersiveReadingActive);
}
