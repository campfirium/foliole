import {
  BUILT_IN_FOLDER_LIST_VIEW_IDS,
  BUILT_IN_FOLDER_LIST_VIEWS,
  DEFAULT_FOLDER_LIST_VIEW_ID,
  isBuiltInFolderListView,
  normalizeFolderListViewLook,
  type FolderListViewLook
} from './folderListViewLook.js';

/**
 * The views a person set up for folder contents, and the view each folder uses. It is a library setting kept once per
 * form factor, like the remembered sort order, so desktops share one set.
 */
export const FOLDER_LIST_VIEW_SETTING_KEY = 'folder_list_views';
export const FOLDER_LIST_VIEW_PAYLOAD_VERSION = 1;
export const FOLDER_LIST_VIEW_MAX_ENTRIES = 2000;
export const FOLDER_LIST_VIEW_MAX_VIEWS = 100;
const FIRST_DEFAULT_VIEW_ID = DEFAULT_FOLDER_LIST_VIEW_ID;

export type FolderListViewEdit = { libraryScope: string; listId: string; viewId: string };
export type FolderListViewLookEdit = { libraryScope: string; look: FolderListViewLook; viewId: string };
export type FolderListViewAction = 'remove' | 'setDefault';
export type FolderListViewManageEdit = { action: FolderListViewAction; libraryScope: string; viewId: string };

export type FolderListViewPayload = {
  /** Folders without their own choice use this view. */
  defaultViewId: string;
  /** Built-in views the person deleted. */
  removedViewIds: string[];
  version: typeof FOLDER_LIST_VIEW_PAYLOAD_VERSION;
  viewByListId: Record<string, string>;
  /** Views the person made, and built-in views they changed. */
  views: Record<string, FolderListViewLook>;
};

export const EMPTY_FOLDER_LIST_VIEWS: FolderListViewPayload = Object.freeze({
  defaultViewId: FIRST_DEFAULT_VIEW_ID,
  removedViewIds: Object.freeze([]) as unknown as string[],
  version: FOLDER_LIST_VIEW_PAYLOAD_VERSION,
  viewByListId: Object.freeze({}) as Record<string, string>,
  views: Object.freeze({}) as Record<string, FolderListViewLook>
});

function trimEntries(viewByListId: Record<string, string>) {
  return Object.fromEntries(Object.entries(viewByListId).slice(-FOLDER_LIST_VIEW_MAX_ENTRIES));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseViews(value: unknown) {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value)
    .filter(([viewId]) => viewId)
    .map(([viewId, look]) => [viewId, normalizeFolderListViewLook(viewId, look)] as const)
    .filter(([viewId, look]) => !isBuiltInFolderListView(viewId)
      || JSON.stringify(look) !== JSON.stringify(normalizeFolderListViewLook(viewId, BUILT_IN_FOLDER_LIST_VIEWS[viewId])))
    .slice(0, FOLDER_LIST_VIEW_MAX_VIEWS));
}

export function parseFolderListViewPayload(value: unknown): FolderListViewPayload {
  if (!isRecord(value) || value.version !== FOLDER_LIST_VIEW_PAYLOAD_VERSION) return EMPTY_FOLDER_LIST_VIEWS;
  const { defaultViewId, removedViewIds, viewByListId } = value;
  const views = parseViews(value.views);
  const entries = Object.entries(isRecord(viewByListId) ? viewByListId : {}).filter(
    (entry): entry is [string, string] => Boolean(entry[0]) && typeof entry[1] === 'string' && Boolean(entry[1])
  );
  const removed = BUILT_IN_FOLDER_LIST_VIEW_IDS.filter((id) => Array.isArray(removedViewIds) && removedViewIds.includes(id));
  const isUsable = (id: unknown): id is string => typeof id === 'string'
    && (isBuiltInFolderListView(id) ? !removed.includes(id) : Object.hasOwn(views, id));
  const fallback = BUILT_IN_FOLDER_LIST_VIEW_IDS.find(isUsable) ?? Object.keys(views).find(isUsable);
  return {
    defaultViewId: isUsable(defaultViewId) ? defaultViewId : fallback ?? FIRST_DEFAULT_VIEW_ID,
    removedViewIds: fallback || isUsable(defaultViewId) ? removed : [],
    version: FOLDER_LIST_VIEW_PAYLOAD_VERSION,
    viewByListId: trimEntries(Object.fromEntries(entries)),
    views
  };
}

/** Every view that can be chosen, built-in ones first. */
export function listFolderListViews(payload: FolderListViewPayload) {
  const builtIn = BUILT_IN_FOLDER_LIST_VIEW_IDS
    .filter((id) => !payload.removedViewIds.includes(id))
    .map((id): { id: string; look: FolderListViewLook } => ({ id, look: payload.views[id] ?? BUILT_IN_FOLDER_LIST_VIEWS[id] }));
  const own = Object.entries(payload.views)
    .filter(([id]) => !isBuiltInFolderListView(id))
    .map(([id, look]) => ({ id, look }));
  return [...builtIn, ...own];
}

/** The view a folder shows. A view that no longer exists falls back to the default one. */
export function resolveFolderListView(payload: FolderListViewPayload, listId: string) {
  const views = listFolderListViews(payload);
  const find = (id: string | undefined) => views.find((view) => view.id === id);
  return find(payload.viewByListId[listId]) ?? find(payload.defaultViewId) ?? views[0]
    ?? { id: FIRST_DEFAULT_VIEW_ID, look: BUILT_IN_FOLDER_LIST_VIEWS.default };
}

/** Choosing the default removes the record; the newest choice moves to the end so trimming drops the oldest first. */
export function withFolderListView(payload: FolderListViewPayload, listId: string, viewId: string): FolderListViewPayload {
  const viewByListId = { ...payload.viewByListId };
  delete viewByListId[listId];
  if (viewId !== payload.defaultViewId) viewByListId[listId] = viewId;
  return { ...payload, viewByListId: trimEntries(viewByListId) };
}

/** Creates a view or changes how one looks, for every folder that uses it. */
export function withFolderListViewLook(
  payload: FolderListViewPayload, viewId: string, look: FolderListViewLook
): FolderListViewPayload {
  return { ...payload, views: parseViews({ ...payload.views, [viewId]: look }) };
}

function withoutListsUsing(payload: FolderListViewPayload, viewId: string) {
  return Object.fromEntries(Object.entries(payload.viewByListId).filter(([, usedViewId]) => usedViewId !== viewId));
}

export function withManagedFolderListView(
  payload: FolderListViewPayload, action: FolderListViewAction, viewId: string
): FolderListViewPayload {
  if (viewId === payload.defaultViewId || !listFolderListViews(payload).some((view) => view.id === viewId)) return payload;
  const viewByListId = withoutListsUsing(payload, viewId);
  if (action === 'setDefault') return { ...payload, defaultViewId: viewId, viewByListId };
  const views = { ...payload.views };
  delete views[viewId];
  const removedViewIds = isBuiltInFolderListView(viewId) ? [...payload.removedViewIds, viewId] : payload.removedViewIds;
  return { ...payload, removedViewIds, viewByListId, views };
}

/** Image source by node id; null when neither the whole work nor the node itself has a usable image. */
export type FolderListImages = Record<string, string | null>;
export type FolderListImageRequest = { nodeIds: string[]; source?: FolderListViewLook['imageSource'] };
export const FOLDER_LIST_IMAGES_MAX_NODES = 200;

/** When a topic was last handled in Flow and when it is planned to come back; topics Flow never handled are absent. */
export type FolderListSchedule = Record<string, { lastHandledAt: string | null; nextAt: string | null }>;
export const FOLDER_LIST_SCHEDULE_MAX_NODES = 500;

export const NATIVE_FOLDER_LIST_VIEW_COMMANDS = {
  loadFolderListImages: 'load_folder_list_images',
  loadFolderListSchedule: 'load_folder_list_schedule',
  loadFolderListViews: 'load_folder_list_views',
  manageFolderListView: 'manage_folder_list_view',
  saveFolderListView: 'save_folder_list_view',
  saveFolderListViewLook: 'save_folder_list_view_look'
} as const;
