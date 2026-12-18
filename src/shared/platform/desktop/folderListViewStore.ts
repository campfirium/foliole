import { useSyncExternalStore } from 'react';

import {
  DEFAULT_FOLDER_LIST_VIEW_ID,
  EMPTY_FOLDER_LIST_VIEWS,
  parseFolderListViewPayload,
  withFolderListView,
  type FolderListViewPayload
} from '../../../../lib/platform/folderListViewContract';
import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import { getRuntimeInvoke } from '../runtimeInvoke';

const DEMO_STORAGE_KEY = 'foliole-demo-folder-list-views-v1';
type LibraryContext = { demo: boolean; libraryScope?: string | undefined };

const listeners = new Set<() => void>();
let snapshot: FolderListViewPayload = EMPTY_FOLDER_LIST_VIEWS;
let pendingSave: Promise<unknown> = Promise.resolve();
let context: LibraryContext = { demo: false };
let revision = 0;

function publish(next: FolderListViewPayload) {
  if (JSON.stringify(next) === JSON.stringify(snapshot)) return;
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function readDemoPayload() {
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    return parseFolderListViewPayload(raw ? JSON.parse(raw) : null);
  } catch {
    return EMPTY_FOLDER_LIST_VIEWS;
  }
}

/** Loads the choices after startup, a library switch or an incoming view setting. */
export async function hydrateFolderListViews(options: LibraryContext) {
  if (context.demo !== options.demo || context.libraryScope !== options.libraryScope) {
    context = options;
    pendingSave = Promise.resolve();
    publish(EMPTY_FOLDER_LIST_VIEWS);
  }
  const readRevision = ++revision;
  if (options.demo) {
    publish(readDemoPayload());
    return;
  }
  const invoke = getRuntimeInvoke();
  const { libraryScope } = options;
  if (!invoke || !libraryScope) return;

  await pendingSave;
  if (readRevision !== revision) return;
  const result = await invoke(NATIVE_COMMANDS.loadFolderListViews, { libraryScope });
  if (readRevision === revision) publish(parseFolderListViewPayload(result));
}

/** Applies the choice at once and saves it behind any earlier save, so quick changes keep their order. */
export function chooseFolderListView(listId: string, viewId: string) {
  const target = context;
  const { demo, libraryScope } = target;
  const invoke = getRuntimeInvoke();
  if (invoke && !demo && !libraryScope) return;

  const next = withFolderListView(snapshot, listId, viewId);
  const writeRevision = ++revision;
  publish(next);
  if (demo) {
    try {
      window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // The demo keeps the choice for this session when storage is unavailable.
    }
    return;
  }
  if (!invoke || !libraryScope) return;
  pendingSave = pendingSave.then(async () => {
    if (context !== target) return;
    const result = await invoke(NATIVE_COMMANDS.saveFolderListView, { libraryScope, listId, viewId });
    if (writeRevision === revision) publish(parseFolderListViewPayload(result));
  }).catch((error: unknown) => console.warn('[folder-list-views] save failed', error));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => snapshot;

export function useFolderListViewId(listId: string | null | undefined) {
  const { viewByListId } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return (listId && viewByListId[listId]) || DEFAULT_FOLDER_LIST_VIEW_ID;
}

export function resetFolderListViewsForTests() {
  snapshot = EMPTY_FOLDER_LIST_VIEWS;
  pendingSave = Promise.resolve();
  context = { demo: false };
  revision++;
  listeners.clear();
}
