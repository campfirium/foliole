import { removeExcerptAnnotation, replaceExcerptAnnotation } from '../../lib/core/annotations/textAnnotationContent';
import { getHighlightAnnotationPrefix } from '../features/editor/model/highlightAnnotationPrefixSetting';
import { canCreateSelectionAnnotation } from '../shared/selectionAnnotationEligibility';
import { canSaveNodeText } from '../shared/ui/nodeTextSaveBudget';

import { RETRY_DELAYS_MS } from './nodeContentPersistQueue';
import { trackPendingAnnotationSave, untrackPendingAnnotationSave } from './pendingAnnotationSaves';
import { markContentSaveFailed, markContentSaveSettled } from './unsavedContentStatus';
import { ensureWorkspaceNodeDocumentReady } from './workspaceNodePreparation';
import { isNodeDocumentLoaded } from './workspaceRendererBoundary';
import { useWorkspaceStore } from './workspaceStore';

const UPDATE_DELAY_MS = 500;

/** Returned by a create function when the passage has no place to be marked, so trying again is pointless. */
export const UNPLACED_ANNOTATION = '';

/** Makes the highlight with its first note and returns its id, or null when it could not be saved. */
export type CreateAnnotation = (note: string) => Promise<string | null> | string | null;

type SaveResult = 'failed' | 'refused' | 'saved';

function normalizeNote(note: string) {
  return note.replace(/\r\n?/g, '\n').trim();
}

async function storeNote(nodeId: string, note: string): Promise<SaveResult> {
  const known = useWorkspaceStore.getState().nodesById[nodeId];
  // Writing into a body that is not loaded would replace the excerpt itself.
  if (known && !isNodeDocumentLoaded(known)) {
    await ensureWorkspaceNodeDocumentReady(nodeId, { includeTrashed: true, keepWarm: true });
  }
  const { nodesById, updateNodeContent } = useWorkspaceStore.getState();
  const node = nodesById[nodeId];
  if (!node) return 'refused';
  if (!isNodeDocumentLoaded(node)) return 'failed';
  const source = { content: node.content, notePrefix: getHighlightAnnotationPrefix() };
  const content = note ? replaceExcerptAnnotation({ ...source, note }) : removeExcerptAnnotation(source);
  if (content === node.content) return 'saved';
  if (!canSaveNodeText({ ...node, content })) return 'refused';
  return await updateNodeContent(nodeId, content, { preserveTitle: true }) ? 'saved' : 'failed';
}

/**
 * Keeps one annotation saved while it is written. The first text makes the highlight, later text
 * updates it, and a failed save is tried again until it is stored, also after its panel is gone.
 */
class AnnotationAutosave {
  private readonly key = `annotation:${crypto.randomUUID()}`;
  private readonly libraryScope = useWorkspaceStore.getState().libraryScope;
  private create: CreateAnnotation = () => null;
  private failures = 0;
  private latest: string;
  private nodeId: string | null;
  /** A Feed post gets its Topic only with its first note, so a missing parent matters only if it was there. */
  private readonly parentWasOpen: boolean;
  private running: Promise<boolean> | null = null;
  private stored: string;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly target: { nodeId?: string | null; note?: string | null; parentNodeId?: string | null }) {
    this.nodeId = target.nodeId ?? null;
    this.latest = this.stored = normalizeNote(target.note ?? '');
    this.parentWasOpen = this.isParentOpen();
  }

  change(note: string, create: CreateAnnotation) {
    this.latest = normalizeNote(note);
    this.create = create;
    if (this.latest === this.stored && !this.running) {
      this.settle();
      return;
    }
    trackPendingAnnotationSave(this.key, this.flush);
    if (this.running || this.failures) return;
    if (this.nodeId === null) void this.run();
    else this.arm(UPDATE_DELAY_MS);
  }

  /** Saves the newest text now; true once nothing is left to save. */
  flush = async (): Promise<boolean> => {
    while (this.running || this.latest !== this.stored) {
      if (!await this.run()) return false;
    }
    return true;
  };

  private arm(delayMs: number) {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.run(); }, delayMs);
  }

  private settle() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.failures = 0;
    untrackPendingAnnotationSave(this.key);
    markContentSaveSettled(this.key);
  }

  private run() {
    this.running ??= this.save().finally(() => {
      this.running = null;
      if (this.latest !== this.stored && this.timer === null) this.arm(0);
    });
    return this.running;
  }

  private async save() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const note = this.latest;
    const result = await this.saveNote(note).catch((): SaveResult => 'failed');
    if (result === 'failed') {
      markContentSaveFailed(this.key);
      this.arm(RETRY_DELAYS_MS[Math.min(this.failures, RETRY_DELAYS_MS.length - 1)]!);
      this.failures += 1;
      return false;
    }
    this.stored = note;
    this.failures = 0;
    if (this.latest === note) this.settle();
    return true;
  }

  private async saveNote(note: string): Promise<SaveResult> {
    if (useWorkspaceStore.getState().libraryScope !== this.libraryScope) return 'refused';
    if (this.nodeId !== null) return storeNote(this.nodeId, note);
    if (!note) return 'saved';
    if (!canSaveNodeText({ content: note, kind: 'item' })) return 'refused';
    const created = await this.create(note);
    if (created) this.nodeId = created;
    if (created) return 'saved';
    return created === UNPLACED_ANNOTATION || (this.parentWasOpen && !this.isParentOpen()) ? 'refused' : 'failed';
  }

  private isParentOpen() {
    const { nodesById, trashedNodeIds } = useWorkspaceStore.getState();
    const parentNodeId = this.target.parentNodeId;
    return Boolean(parentNodeId) && canCreateSelectionAnnotation(nodesById[parentNodeId!]) && !trashedNodeIds.includes(parentNodeId!);
  }
}

export function createAnnotationAutosave(target: ConstructorParameters<typeof AnnotationAutosave>[0]) {
  return new AnnotationAutosave(target);
}
