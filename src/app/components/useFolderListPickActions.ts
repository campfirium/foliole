import { useEffect, useRef, useState } from 'react';

import { nodeReadingSummary } from '../../../lib/core/nodes/nodeLearningSummary';
import { canDismissNode, hasShelveTopicTarget } from '../../features/nodes/components/nodeListContextMenuReview';
import { canNodeBeMoved } from '../../features/nodes/model/nodeMovementRules';
import { toWorkspaceListNodesById } from '../../features/nodes/model/workspaceListNode';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { requestFoliolePublishedDelete } from '../../shared/platform/runtime/foliolePublishedManagement';
import { requestAppConfirmation } from '../../shared/ui/appConfirmation';
import { useWorkspaceStore, type WorkspaceState } from '../../store/workspaceStore';
import type { CurrentViewTopicSnapshot } from '../currentViewTopicSnapshot';

export type FolderListPickResult = {
  action: 'delete' | 'dismiss' | 'move' | 'priority' | 'shelve'; count: number; undo: () => void;
  /** The recorded step `undo` takes back; once anything else is recorded or it is undone, the offer is over. */
  entryId?: string | undefined;
};
const store = () => useWorkspaceStore.getState();

/** Resolves once the workspace is in the wanted state; an abandoned wait never does. */
function waitForWorkspace(isReady: (state: WorkspaceState) => boolean, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) return;
    if (isReady(store())) {
      resolve();
      return;
    }
    const unsubscribe = useWorkspaceStore.subscribe((state) => {
      if (!isReady(state)) return;
      unsubscribe();
      resolve();
    });
    signal.addEventListener('abort', unsubscribe);
  });
}

const isIdle = ({ appActionHistory: history }: WorkspaceState) => (
  !history.applying && !history.pendingAction && !history.pendingCreate
);

const latestEntryId = ({ appActionHistory: history }: WorkspaceState) => (
  history.application
    ? history.application.undo.at(-1)?.id
    : (history.pendingAction ?? history.pendingCreate)?.entry.id ?? history.undoStack.at(-1)?.id
);

function undoLatest() {
  const entryId = latestEntryId(store());
  return {
    entryId,
    undo: () => {
      const state = store();
      if (!entryId || latestEntryId(state) !== entryId) return;
      if (state.appActionHistory.application) state.undoApplicationOperation?.();
      else void state.undoWorkspaceAction(entryId);
    }
  };
}

/** The workspace takes one shelving at a time, so each waits for the one before it to be stored. */
async function oneByOne(nodeIds: readonly string[], run: (nodeId: string) => boolean, signal: AbortSignal) {
  const done: string[] = [];
  for (const nodeId of nodeIds) {
    await waitForWorkspace(isIdle, signal);
    if (run(nodeId)) done.push(nodeId);
  }
  await waitForWorkspace(isIdle, signal);
  return done;
}

/** Which of the picked nodes each action can be applied to. */
function resolvePickTargets(nodeIds: readonly string[]) {
  const { nodesById } = store();
  const nodes = nodeIds.flatMap((id) => nodesById[id] ?? []);
  const listNodes = toWorkspaceListNodesById(nodesById);
  return {
    delete: nodes.filter((node) => !node.specialKind).map((node) => node.id),
    dismiss: nodeIds.filter((id) => canDismissNode(listNodes[id])),
    move: nodes.filter((node) => node.kind === 'topic' && canNodeBeMoved(node)),
    shelve: nodeIds.filter((id) => hasShelveTopicTarget([id], listNodes))
  };
}

function usePickResult() {
  const [result, setResult] = useState<FolderListPickResult | null>(null);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);
  const entryId = result?.entryId;
  useEffect(() => {
    if (!entryId) return undefined;
    return useWorkspaceStore.subscribe((state) => { if (latestEntryId(state) !== entryId) setResult(null); });
  }, [entryId]);
  /** A new action replaces the result of the last one and stops waiting for a move nobody finished. */
  const begin = () => {
    running.current?.abort();
    setResult(null);
    running.current = new AbortController();
    return running.current.signal;
  };
  const finish = (signal: AbortSignal, next: FolderListPickResult) => {
    if (!signal.aborted && next.count > 0) setResult(next);
  };
  return { begin, dismissResult: () => setResult(null), finish, result };
}

type PickRun = ReturnType<typeof usePickResult>;

function useRemovePicked(pickedIds: string[], begin: PickRun['begin'], finish: PickRun['finish']) {
  const t = useTranslation();
  return () => {
    const signal = begin();
    const ids = resolvePickTargets(pickedIds).delete;
    if (ids.length === 0) return;
    requestFoliolePublishedDelete({ nodeIds: ids, onAllowed: () => void (async () => {
      const confirmed = await requestAppConfirmation({
        confirmLabel: t('desktop.folderList.pick.delete'),
        title: t('desktop.folderList.pick.deleteConfirm', { count: String(ids.length) })
      });
      if (!confirmed || signal.aborted) return;
      store().deleteNodes(ids);
      await waitForWorkspace((state) => ids.every((id) => state.trashedNodeIds.includes(id)), signal);
      finish(signal, { action: 'delete', count: ids.length, ...undoLatest() });
    })() });
  };
}

export function useFolderListPickActions(
  pickedIds: string[], onOpenMoveToNode: ((snapshots?: CurrentViewTopicSnapshot[]) => void) | undefined
) {
  const { begin, dismissResult, finish, result } = usePickResult();
  const remove = useRemovePicked(pickedIds, begin, finish);
  return {
    dismissResult,
    move: onOpenMoveToNode && (async () => {
      const signal = begin();
      const nodes = resolvePickTargets(pickedIds).move;
      if (nodes.length === 0) return;
      onOpenMoveToNode(nodes.map((node) => ({
        ...(node.anchorLink === undefined ? {} : { anchorLink: node.anchorLink }),
        id: node.id, kind: node.kind, parentNodeId: node.parentNodeId
      })));
      const moved = (state: WorkspaceState) => nodes.filter((node) => state.nodesById[node.id]?.parentNodeId !== node.parentNodeId);
      await waitForWorkspace((state) => moved(state).length > 0, signal);
      finish(signal, { action: 'move', count: moved(store()).length, ...undoLatest() });
    }),
    remove,
    dismiss: async () => {
      const signal = begin();
      const ids = resolvePickTargets(pickedIds).dismiss;
      if (ids.length === 0 || !store().dismissNodes(ids)) return;
      await waitForWorkspace((state) => ids.every((id) => nodeReadingSummary(state.nodesById[id])?.state === 'dismissed'), signal);
      finish(signal, { action: 'dismiss', count: ids.length, ...undoLatest() });
    },
    result,
    setPriority: (priority: number) => {
      const signal = begin();
      const before = pickedIds.flatMap((id) => {
        const node = store().nodesById[id];
        return node ? [{ enforced: node.enforcePriority, id, priority: node.priority ?? null }] : [];
      });
      for (const { id } of before) store().updateNodePriority(id, priority);
      finish(signal, {
        action: 'priority', count: before.length,
        undo: () => before.forEach((node) => store().updateNodePriority(node.id, node.priority, node.enforced ?? undefined))
      });
    },
    shelve: async () => {
      const signal = begin();
      const done = await oneByOne(resolvePickTargets(pickedIds).shelve, (id) => store().shelveNode(id), signal);
      finish(signal, {
        action: 'shelve', count: done.length,
        undo: () => void oneByOne(done, (id) => store().unshelveNode(id), new AbortController().signal)
      });
    }
  };
}
