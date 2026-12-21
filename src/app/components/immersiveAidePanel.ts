import { useSyncExternalStore } from 'react';

// Reading mode shows Aide in a split column beside the text; this flag lives outside React so
// the reading-mode keydown handler and the workspace grid read the same state.
export interface ImmersiveAideQuote {
  from?: number;
  text: string;
  to?: number;
}

let isOpen = false;
let isReadingModeActive = false;
// A highlight opened into Aide is quoted by the next message only; later ones quote the reading guide.
let pendingQuote: ImmersiveAideQuote | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

function setOpen(next: boolean) {
  if (!next) pendingQuote = null;
  if (isOpen === next) return;
  isOpen = next;
  notify();
}

// The selection toolbar offers Aide only in reading mode; the reading-mode hook reports it here.
export function setImmersiveReadingActive(next: boolean) {
  if (isReadingModeActive === next) return;
  isReadingModeActive = next;
  if (!next) {
    isOpen = false;
    pendingQuote = null;
  }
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

export function openImmersiveAideWithQuote(quote: ImmersiveAideQuote) {
  pendingQuote = quote.text.trim() ? quote : null;
  setOpen(true);
}

export function takeImmersiveAideQuote() {
  const quote = pendingQuote;
  pendingQuote = null;
  return quote;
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
