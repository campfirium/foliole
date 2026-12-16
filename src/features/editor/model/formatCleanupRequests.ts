import type { EditorAdapter } from '../adapters/EditorAdapter';

export type FormatCleanupRequest = 'clean' | 'configure';

type FormatCleanupListener = (request: FormatCleanupRequest, target: EditorAdapter | null) => void;

const listeners = new Set<FormatCleanupListener>();

/** Without a target the request acts on the current Topic editor. */
export function requestFormatCleanup(request: FormatCleanupRequest, target: EditorAdapter | null = null) {
  for (const listener of listeners) listener(request, target);
}

export function subscribeFormatCleanupRequests(listener: FormatCleanupListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
