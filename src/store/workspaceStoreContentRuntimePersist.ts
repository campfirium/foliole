import type { LocalContentEdit } from '../../lib/core/sync/localContentEdit';
import type { RuntimeNodeContentMutationDiagnostics } from '../shared/platform/workspaceRuntimeRepository';

import { createNodeContentPersistQueue } from './nodeContentPersistQueue';
import { hasPendingAnnotationSaves, savePendingAnnotations } from './pendingAnnotationSaves';
import { listUnsavedContentNodeIds, markContentSaveFailed, markContentSaveSettled } from './unsavedContentStatus';
import { acknowledgeContentEdit, captureContentEdit, subscribeContentEditAcknowledgements } from './workspaceContentEditAcknowledgements';
import { continuePendingContentEdit, readContentEditContinuation } from './workspaceContentEditContinuation';
import { readWorkspaceContentEditingSessionReady } from './workspaceContentEditingSession';
import { readEditorInputDiagnosticTime } from './workspaceEditorInputDiagnostics';
import {
  createUpdateNodeContentMetrics,
  applyRuntimeMutationDiagnostics,
  logUpdateNodeContentDiagnostic,
  type UpdateNodeContentLocalState,
  type UpdateNodeContentMetrics
} from './workspaceNodeContentUpdateDiagnostics';
import {
  isNodeCreatePending,
  markNodeCreateConfirmed,
  markNodeContentPersisted,
  markNodeRevealPersisted,
  waitForNodeCreateConfirmations
} from './workspaceNodeContentVersionGuard';
import { syncWorkspaceNodeDocumentCacheFromNode } from './workspaceNodeDocumentCache';
import { applyRuntimeAnchorAcknowledgements } from './workspaceRuntimeAnchorAcknowledgements';
import {
  hasWorkspaceNodeMutationRuntime,
  syncNodeContentWithAnchorsMutationToRuntime
} from './workspaceRuntimeSync';
import type { WorkspaceState } from './workspaceStore';

type WorkspaceSet = (partial: WorkspaceState | Partial<WorkspaceState> | ((state: WorkspaceState) => WorkspaceState | Partial<WorkspaceState>)) => void;
type WorkspaceNode = WorkspaceState['nodesById'][string];

// Trashed topics stay in the store, so only a permanently deleted one reads as gone.
function isWorkspaceNodeLoaded(args: { nextNodeForSync: WorkspaceNode; set: WorkspaceSet }) {
  let loaded = true;
  args.set(state => {
    loaded = Boolean(state.nodesById[args.nextNodeForSync.id]);
    return state;
  });
  return loaded;
}

const contentPersistQueue = createNodeContentPersistQueue({
  delayMs: 0,
  isBlocked: isNodeCreatePending,
  isAbandoned: args => args.isCurrent?.() === false || !isWorkspaceNodeLoaded(args),
  persist: runNodeContentRuntimePersist,
  readContinuation: readContentEditContinuation,
  continue: continuePendingContentEdit,
  scope: args => args.libraryScope,
  onSaveFailed: markContentSaveFailed,
  onSaveSettled: markContentSaveSettled
});

subscribeContentEditAcknowledgements((event) => {
  if (event.type !== 'created') return;
  contentPersistQueue.updatePending(event.nodeId, (args) => {
    if (!args.nextNodeForSync.currentVersionId) args.nextNodeForSync = { ...args.nextNodeForSync, currentVersionId: event.versionId };
  });
});

export async function applyNodeContentRuntimePatch(args: {
  diagnosticsEnabled: boolean;
  locatorUpdatedNodesForSync: WorkspaceNode[];
  metrics: UpdateNodeContentMetrics;
  nextNodeForSync: WorkspaceNode;
  nodeOrderForSync: string[];
}) {
  const applyStartedAt = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() : 0;
  const mutationStartedAt = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() : 0;
  const runtimeDiagnostics: RuntimeNodeContentMutationDiagnostics | undefined = args.diagnosticsEnabled ? {} : undefined;
  const result = args.diagnosticsEnabled
    ? await syncNodeContentWithAnchorsMutationToRuntime(
      args.nextNodeForSync,
      args.locatorUpdatedNodesForSync,
      args.nodeOrderForSync,
      true,
      runtimeDiagnostics
    )
    : await syncNodeContentWithAnchorsMutationToRuntime(
      args.nextNodeForSync,
      args.locatorUpdatedNodesForSync,
      args.nodeOrderForSync
    );
  args.metrics.runtimeMutationMs = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() - mutationStartedAt : 0;
  if (args.diagnosticsEnabled) {
    args.metrics.runtimeInvokeMs = runtimeDiagnostics?.invokeMs ?? 0;
    args.metrics.runtimeResultCheckMs = runtimeDiagnostics?.resultCheckMs ?? 0;
    args.metrics.runtimeSnapshotMs = runtimeDiagnostics?.snapshotMs ?? 0;
    applyRuntimeMutationDiagnostics(args.metrics, result);
  }
  args.metrics.runtimeApplyTotalMs = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() - applyStartedAt : 0;
  return result;
}

async function runNodeContentRuntimePersist(args: {
  historySave?: import('../features/editor/model/editorTextReplaySave').EditorTextReplaySave | undefined;
  field?: 'content' | 'reveal';
  libraryScope?: string | undefined;
  isCurrent?: (() => boolean) | undefined;
  baseContent?: string | undefined;
  frontmatter?: string | null | undefined;
  keptText?: LocalContentEdit['keptText'];
  edit?: LocalContentEdit | undefined;
  inputBaseVersionId?: string | undefined;
  submittedVersionId?: string | undefined;
  contentLength: number;
  diagnosticsEnabled: boolean;
  localState: UpdateNodeContentLocalState;
  metrics: UpdateNodeContentMetrics;
  nextNodeForSync: WorkspaceNode;
  set: WorkspaceSet;
  version: number;
}) {
  const editingReady = readWorkspaceContentEditingSessionReady(args.libraryScope, args.nextNodeForSync.id);
  if (editingReady) await editingReady;
  if (!args.edit) args.edit = captureContentEdit(args.nextNodeForSync, args.baseContent);
  args.inputBaseVersionId ??= args.edit?.baseVersionId;
  if (args.frontmatter !== undefined && args.edit) args.edit.frontmatter = args.frontmatter;
  if (args.keptText && args.edit) args.edit.keptText = args.keptText;
  if (args.field === 'reveal' && args.edit) {
    args.edit.field = 'reveal';
    args.edit.reveal = args.nextNodeForSync.reveal;
  }
  const runtimeMetrics = args.diagnosticsEnabled ? createUpdateNodeContentMetrics(true) : args.metrics;
  const runtimeResult = await applyNodeContentRuntimePatch({
    ...args.localState,
    // The store may still wait for the anchors of earlier typing, so a moved passage is placed by the database alone.
    ...(args.edit?.keptText ? { locatorUpdatedNodesForSync: [] } : {}),
    diagnosticsEnabled: args.diagnosticsEnabled,
    metrics: runtimeMetrics,
    nextNodeForSync: Object.assign({}, args.nextNodeForSync, args.edit ? { contentEdit: args.edit } : {})
  });
  const runtimeAccepted = Boolean(runtimeResult) || !hasWorkspaceNodeMutationRuntime();
  if (args.isCurrent?.() === false) { args.historySave?.confirm(runtimeAccepted); return runtimeAccepted; }
  applyRuntimeAnchorAcknowledgements(args.set, runtimeResult);
  if (args.diagnosticsEnabled) {
    logUpdateNodeContentDiagnostic({
      applied: runtimeAccepted,
      contentLength: args.contentLength,
      event: 'update-node-content-runtime-persist',
      localState: args.localState,
      metrics: runtimeMetrics,
      nodeId: args.nextNodeForSync.id
    });
  }
  if (runtimeAccepted) {
    args.submittedVersionId = runtimeResult?.contentEdit?.submittedVersionId;
    acknowledgeContentEdit({ ...args, edit: args.edit, node: args.nextNodeForSync, result: runtimeResult });
    if (args.field === 'reveal') markNodeRevealPersisted(args.nextNodeForSync.id, args.version);
    else markNodeContentPersisted(args.nextNodeForSync.id, args.version);
  }
  args.historySave?.confirm(runtimeAccepted);
  return runtimeAccepted;
}

export function scheduleNodeContentRuntimePersist(args: Parameters<typeof runNodeContentRuntimePersist>[0]) {
  let libraryScope: string | undefined;
  args.set(state => { libraryScope = state.libraryScope; return state; });
  let current = true;
  const scopedSet: WorkspaceSet = update => args.set(state => {
    current = state.libraryScope === libraryScope;
    return current ? (typeof update === 'function' ? update(state) : update) : state;
  });
  const isCurrent = () => { scopedSet(state => state); return current; };
  const cacheStartedAt = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() : 0;
  syncWorkspaceNodeDocumentCacheFromNode(args.nextNodeForSync);
  args.localState.locatorUpdatedNodesForSync.forEach(syncWorkspaceNodeDocumentCacheFromNode);
  args.metrics.runtimeCacheSyncMs = args.diagnosticsEnabled ? readEditorInputDiagnosticTime() - cacheStartedAt : 0;
  const edit = captureContentEdit(args.nextNodeForSync, args.baseContent);
  // A newer full draft can replace an unsaved draft, but its optimistic body is
  // not a new durable base. Carry the original witness into that replacement.
  if (edit && args.field !== 'reveal') contentPersistQueue.updatePending(args.nextNodeForSync.id, previous => {
    const baseVersionId = previous.edit?.baseVersionId ?? previous.nextNodeForSync.currentVersionId;
    if (previous.field !== 'reveal' && previous.libraryScope === libraryScope
      && baseVersionId === edit.baseVersionId && previous.nextNodeForSync.content === args.baseContent) {
      const witness = previous.edit?.baseContent ?? previous.baseContent;
      if (witness !== undefined) edit.baseContent = witness;
    }
  });
  const commit = contentPersistQueue.schedule(args.nextNodeForSync.id,
    { ...args, set: scopedSet, libraryScope, isCurrent, edit, inputBaseVersionId: edit?.baseVersionId },
    // A YAML change is its own commit: a later draft must not replace it before it is stored.
    { fixed: Boolean(args.historySave) || args.field === 'reveal' || args.frontmatter !== undefined
      || args.keptText !== undefined });
  args.historySave?.submit(async () => {
    await waitForNodeCreateConfirmations([args.nextNodeForSync.id]);
    return commit.run();
  });
  return commit;
}

export const deferNodeContentRuntimePersist = contentPersistQueue.defer;
export const resumeNodeContentRuntimePersist = contentPersistQueue.resume;
export const drainPendingNodeContentRuntimePersist = contentPersistQueue.drain;

export function retryUnsavedContentNow() {
  void savePendingAnnotations();
  for (const nodeId of listUnsavedContentNodeIds()) void contentPersistQueue.drain(nodeId);
}

export async function completeNodeCreateRuntimePersist(nodeId: string) {
  markNodeCreateConfirmed(nodeId);
  return drainPendingNodeContentRuntimePersist(nodeId);
}

export function cancelNodeCreateRuntimePersist(nodeId: string) {
  contentPersistQueue.cancel(nodeId);
  markNodeCreateConfirmed(nodeId);
}

export async function drainPendingNodeContentRuntimePersists() {
  const annotationsSaved = !hasPendingAnnotationSaves() || await savePendingAnnotations();
  const nodeIds = contentPersistQueue.nodeIds();
  const blocked = nodeIds.filter(isNodeCreatePending);
  if (blocked.length) await waitForNodeCreateConfirmations(blocked);
  const results = await Promise.all(nodeIds.map(nodeId => contentPersistQueue.drain(nodeId)));
  return annotationsSaved && results.every(Boolean);
}

export function resetPendingNodeContentRuntimePersistsForTests() {
  contentPersistQueue.reset();
}
