import type { EditorAdapter } from '../adapters/EditorAdapter';

type EditorIdentity = { debugId: string | undefined; nodeId: string | null };
type RemountPosition = EditorIdentity & { content: string; position: number | null };

let pending: RemountPosition[] = [];

/**
 * Display mode and appearance settings rebuild the editor, which would open the same document at its start.
 * React removes the old editor and mounts its replacement in one synchronous commit, so the reading line only
 * has to survive until the next microtask.
 */
export function rememberEditorRemountPosition(adapter: EditorAdapter, host: HTMLElement, identity: EditorIdentity) {
  // An outer surface keeps its own scroll position, and a document at its start has nothing to restore.
  const scrolled = host.dataset.scrollContainer !== 'outer' && adapter.getScrollTop() > 0;
  if (pending.length === 0) queueMicrotask(() => { pending = []; });
  // Unscrolled editors are recorded too: several editors of one node are matched in document order.
  pending.push({ ...identity, content: adapter.getContent(),
    position: scrolled ? adapter.getPrimaryVisiblePosition?.() ?? null : null });
}

export function restoreEditorRemountPosition(adapter: EditorAdapter, identity: EditorIdentity) {
  if (pending.length === 0) return;
  const content = adapter.getContent();
  const index = pending.findIndex(entry => entry.debugId === identity.debugId && entry.nodeId === identity.nodeId &&
    // Documents outside the library have no node id, so only their text tells them apart.
    (identity.nodeId !== null || entry.content === content));
  if (index < 0) return;
  const [entry] = pending.splice(index, 1);
  if (entry && entry.position !== null) adapter.revealReadingPosition?.(entry.position);
}
