/**
 * The view a person chose for one folder's content list. It is a library setting kept once per form factor, like the
 * remembered sort order, so desktops share one set.
 */
export const FOLDER_LIST_VIEW_SETTING_KEY = 'folder_list_views';
export const FOLDER_LIST_VIEW_PAYLOAD_VERSION = 1;
export const FOLDER_LIST_VIEW_MAX_ENTRIES = 2000;

export const BUILT_IN_FOLDER_LIST_VIEW_IDS = ['list', 'cards'] as const;
export type BuiltInFolderListViewId = (typeof BUILT_IN_FOLDER_LIST_VIEW_IDS)[number];
export const DEFAULT_FOLDER_LIST_VIEW_ID: BuiltInFolderListViewId = 'list';

export type FolderListViewEdit = { libraryScope: string; listId: string; viewId: string };

export type FolderListViewPayload = {
  version: typeof FOLDER_LIST_VIEW_PAYLOAD_VERSION;
  viewByListId: Record<string, string>;
};

export const EMPTY_FOLDER_LIST_VIEWS: FolderListViewPayload = Object.freeze({
  version: FOLDER_LIST_VIEW_PAYLOAD_VERSION,
  viewByListId: Object.freeze({}) as Record<string, string>
});

function trimEntries(viewByListId: Record<string, string>) {
  return Object.fromEntries(Object.entries(viewByListId).slice(-FOLDER_LIST_VIEW_MAX_ENTRIES));
}

export function parseFolderListViewPayload(value: unknown): FolderListViewPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return EMPTY_FOLDER_LIST_VIEWS;
  const { version, viewByListId } = value as Record<string, unknown>;
  if (version !== FOLDER_LIST_VIEW_PAYLOAD_VERSION) return EMPTY_FOLDER_LIST_VIEWS;
  if (!viewByListId || typeof viewByListId !== 'object' || Array.isArray(viewByListId)) return EMPTY_FOLDER_LIST_VIEWS;
  const entries = Object.entries(viewByListId).filter(
    (entry): entry is [string, string] => Boolean(entry[0]) && typeof entry[1] === 'string' && Boolean(entry[1])
  );
  return { version: FOLDER_LIST_VIEW_PAYLOAD_VERSION, viewByListId: trimEntries(Object.fromEntries(entries)) };
}

/** Choosing the default removes the record; the newest choice moves to the end so trimming drops the oldest first. */
export function withFolderListView(payload: FolderListViewPayload, listId: string, viewId: string): FolderListViewPayload {
  const viewByListId = { ...payload.viewByListId };
  delete viewByListId[listId];
  if (viewId !== DEFAULT_FOLDER_LIST_VIEW_ID) viewByListId[listId] = viewId;
  return { version: FOLDER_LIST_VIEW_PAYLOAD_VERSION, viewByListId: trimEntries(viewByListId) };
}

/** Image source by node id; null when neither the whole work nor the node itself has a usable image. */
export type FolderListImages = Record<string, string | null>;
export const FOLDER_LIST_IMAGES_MAX_NODES = 200;

export const NATIVE_FOLDER_LIST_VIEW_COMMANDS = {
  loadFolderListImages: 'load_folder_list_images',
  loadFolderListViews: 'load_folder_list_views',
  saveFolderListView: 'save_folder_list_view'
} as const;
