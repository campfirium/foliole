import { useMemo, useState } from 'react';

import {
  listFolderListViews,
  resolveFolderListView,
  type FolderListViewPayload
} from '../../../lib/platform/folderListViewContract';
import type { FolderListField, FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import type { Node } from '../../features/nodes/model/nodeTypes';
import {
  chooseFolderListView,
  saveFolderListViewLook,
  useFolderListViews
} from '../../shared/platform/desktop/folderListViewStore';

/** Counts the folders that show a view, including those that follow the default one. */
export function countFoldersUsingView(
  payload: FolderListViewPayload, viewId: string, nodesById: Record<string, Node>, trashedNodeIds: readonly string[]
) {
  const trashed = new Set(trashedNodeIds);
  const usable = new Set(listFolderListViews(payload).map((view) => view.id));
  let count = 0;
  for (const node of Object.values(nodesById)) {
    if (node?.kind !== 'folder' || trashed.has(node.id)) continue;
    const chosen = payload.viewByListId[node.id];
    if ((chosen && usable.has(chosen) ? chosen : payload.defaultViewId) === viewId) count += 1;
  }
  return count;
}

function withResizedColumnWidth(look: FolderListViewLook, field: FolderListField, width: number | null) {
  const columnWidths = { ...look.columnWidths };
  if (width === null) delete columnWidths[field];
  else columnWidths[field] = width;
  return { ...look, columnWidths };
}

/** The list's view with any unsaved edit applied, and the ways to change it. */
export function useFolderListViewDraft(args: {
  listId: string;
  nodesById: Record<string, Node>;
  /** A folder that gets another view also gets that view's sort. */
  onViewChange: () => void;
  trashedNodeIds: readonly string[];
}) {
  const { listId, nodesById, trashedNodeIds } = args;
  const payload = useFolderListViews();
  const current = resolveFolderListView(payload, listId);
  const [draft, setDraft] = useState<{ id: string; isNew: boolean; look: FolderListViewLook } | null>(null);
  const draftId = draft && !draft.isNew ? draft.id : null;
  const folderCount = useMemo(
    () => draftId ? countFoldersUsingView(payload, draftId, nodesById, trashedNodeIds) : 0,
    [draftId, nodesById, payload, trashedNodeIds]
  );
  return {
    cancel: () => setDraft(null),
    change: (patch: Partial<FolderListViewLook>) => (
      setDraft((editing) => editing ? { ...editing, look: { ...editing.look, ...patch } } : editing)
    ),
    choose: (viewId: string) => {
      setDraft(null);
      if (viewId === current.id) return;
      chooseFolderListView(listId, viewId);
      args.onViewChange();
    },
    create: (name: string) => setDraft({ id: crypto.randomUUID(), isNew: true, look: { ...current.look, name } }),
    edit: () => setDraft({ ...current, isNew: false }),
    /** How many folders a save changes. */
    folderCount,
    isEditing: draft !== null,
    isNew: draft?.isNew ?? false,
    payload,
    resizeColumn: (field: FolderListField, width: number | null) => {
      if (draft) setDraft((editing) => editing ? { ...editing, look: withResizedColumnWidth(editing.look, field, width) } : editing);
      else saveFolderListViewLook(current.id, withResizedColumnWidth(current.look, field, width));
    },
    save: () => {
      if (!draft) return;
      saveFolderListViewLook(draft.id, draft.look);
      if (draft.isNew) {
        chooseFolderListView(listId, draft.id);
        args.onViewChange();
      }
      setDraft(null);
    },
    saveAs: (name: string) => {
      if (!draft) return;
      const nextId = crypto.randomUUID();
      saveFolderListViewLook(nextId, { ...draft.look, name });
      chooseFolderListView(listId, nextId);
      args.onViewChange();
      setDraft(null);
    },
    view: draft ?? current
  };
}
export type FolderListViewDraft = ReturnType<typeof useFolderListViewDraft>;
