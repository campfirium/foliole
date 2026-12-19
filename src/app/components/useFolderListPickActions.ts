import { useEffect, useMemo, useRef, useState } from 'react';

import { nodeReadingSummary } from '../../../lib/core/nodes/nodeLearningSummary';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { requestFoliolePublishedDelete } from '../../shared/platform/runtime/foliolePublishedManagement';
import { requestAppConfirmation } from '../../shared/ui/appConfirmation';
import { useWorkspaceStore, type WorkspaceState } from '../../store/workspaceStore';
import type { CurrentViewTopicSnapshot } from '../currentViewTopicSnapshot';

import { resolvePickTargets, type FolderListPickResult } from './folderListPickTargets';

export type { FolderListPickAction, FolderListPickResult } from './folderListPickTargets';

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

/** Runs per-node store actions sequentially while waiting for workspace action history to settle. */
async function oneByOne(nodeIds: readonly string[], run: (nodeId: string) => boolean | Promise<boolean>, signal: AbortSignal) {
  const done: string[] = [];
  for (const nodeId of nodeIds) {
    await waitForWorkspace(isIdle, signal);
    if (signal.aborted) break;
    if (await run(nodeId)) done.push(nodeId);
  }
  await waitForWorkspace(isIdle, signal);
  return done;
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

function useRemovePicked(pickedIds: string[], begin: PickRun['begin'], finish: PickRun['finish'], onClear?: () => void) {
  const t = useTranslation();
  return () => {
    const signal = begin();
    const ids = resolvePickTargets(pickedIds, store().nodesById).delete;
    if (ids.length === 0) return;
    requestFoliolePublishedDelete({ nodeIds: ids, onAllowed: () => void (async () => {
      const confirmed = await requestAppConfirmation({
        confirmLabel: t('desktop.folderList.pick.delete'),
        title: t('desktop.folderList.pick.deleteConfirm', { count: String(ids.length) })
      });
      if (!confirmed || signal.aborted) return;
      store().deleteNodes(ids);
      await waitForWorkspace((state) => ids.every((id) => state.trashedNodeIds.includes(id)), signal);
      onClear?.();
      finish(signal, { action: 'delete', count: ids.length, ...undoLatest() });
    })() });
  };
}

function createShelveActions(pickedIds: string[], begin: PickRun['begin'], finish: PickRun['finish']) {
  return {
    shelve: async () => {
      const signal = begin();
      const done = await oneByOne(resolvePickTargets(pickedIds, store().nodesById).shelve, (id) => store().shelveNode(id), signal);
      finish(signal, {
        action: 'shelve', count: done.length,
        undo: () => void oneByOne(done, (id) => store().unshelveNode(id), new AbortController().signal)
      });
    },
    unshelve: async () => {
      const signal = begin();
      const done = await oneByOne(resolvePickTargets(pickedIds, store().nodesById).unshelve, (id) => store().unshelveNode(id), signal);
      finish(signal, {
        action: 'unshelve', count: done.length,
        undo: () => void oneByOne(done, (id) => store().shelveNode(id), new AbortController().signal)
      });
    }
  };
}

function createScheduleActions(pickedIds: string[], begin: PickRun['begin'], finish: PickRun['finish']) {
  return {
    ...createShelveActions(pickedIds, begin, finish),
    dismiss: async () => {
      const signal = begin();
      const ids = resolvePickTargets(pickedIds, store().nodesById).dismiss;
      if (ids.length === 0 || !store().dismissNodes(ids)) return;
      await waitForWorkspace((state) => ids.every((id) => nodeReadingSummary(state.nodesById[id])?.state === 'dismissed'), signal);
      finish(signal, { action: 'dismiss', count: ids.length, ...undoLatest() });
    },
    postpone: async (days: number) => {
      const signal = begin();
      const ids = resolvePickTargets(pickedIds, store().nodesById).postpone;
      const now = new Date().toISOString();
      const done = await oneByOne(ids, (id) => store().setReviewTopicDelay(id, days, now, store().nodesById[id]?.reading ?? null, 'days'), signal);
      finish(signal, {
        action: 'postpone', count: done.length,
        undo: () => void oneByOne(done, (id) => store().setReviewTopicDelay(id, 0, now, store().nodesById[id]?.reading ?? null, 'days'), new AbortController().signal)
      });
    },
    relearn: async () => {
      const signal = begin();
      const ids = resolvePickTargets(pickedIds, store().nodesById).relearn;
      const done = await oneByOne(ids, (id) => store().relearnNode(id), signal);
      finish(signal, { action: 'relearn', count: done.length, ...undoLatest() });
    },
    setPriority: (priority: number | null) => {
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
    setSequentialReading: async (enabled: boolean) => {
      const signal = begin();
      const ids = resolvePickTargets(pickedIds, store().nodesById).sequential;
      const before = ids.map((id) => ({ enabled: Boolean(store().nodesById[id]?.sequentialReadingEnabled), id }));
      const done = await oneByOne(ids, (id) => store().setNodeSequentialReading(id, enabled), signal);
      finish(signal, {
        action: 'sequential', count: done.length,
        undo: () => void oneByOne(before.filter((entry) => done.includes(entry.id)).map((entry) => entry.id), (id) => {
          const prev = before.find((entry) => entry.id === id)?.enabled ?? false;
          return store().setNodeSequentialReading(id, prev);
        }, new AbortController().signal)
      });
    }
  };
}

export function useFolderListPickActions(
  pickedIds: string[],
  onOpenMoveToNode: ((snapshots?: CurrentViewTopicSnapshot[]) => void) | undefined,
  onClearSelection?: () => void
) {
  const nodesById = useWorkspaceStore((state) => state.nodesById);
  const targets = useMemo(() => resolvePickTargets(pickedIds, nodesById), [nodesById, pickedIds]);
  const { begin, dismissResult, finish, result } = usePickResult();
  const remove = useRemovePicked(pickedIds, begin, finish, onClearSelection);
  const schedule = createScheduleActions(pickedIds, begin, finish);
  return {
    dismissResult,
    move: onOpenMoveToNode && (async () => {
      const signal = begin();
      const nodes = resolvePickTargets(pickedIds, store().nodesById).move;
      if (nodes.length === 0) return;
      onOpenMoveToNode(nodes.map((node) => ({
        ...(node.anchorLink === undefined ? {} : { anchorLink: node.anchorLink }),
        id: node.id, kind: node.kind, parentNodeId: node.parentNodeId
      })));
      const moved = (state: WorkspaceState) => nodes.filter((node) => state.nodesById[node.id]?.parentNodeId !== node.parentNodeId);
      await waitForWorkspace((state) => moved(state).length > 0, signal);
      onClearSelection?.();
      finish(signal, { action: 'move', count: moved(store()).length, ...undoLatest() });
    }),
    remove,
    result,
    targets,
    ...schedule
  };
}
