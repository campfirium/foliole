/**
 * The view a person chose for each folder's content list, and how each view looks. It is a library setting kept once per
 * form factor, like the remembered sort order, so desktops share one set.
 */
export const FOLDER_LIST_VIEW_SETTING_KEY = 'folder_list_views';
export const FOLDER_LIST_VIEW_PAYLOAD_VERSION = 1;
export const FOLDER_LIST_VIEW_MAX_ENTRIES = 2000;

export const BUILT_IN_FOLDER_LIST_VIEW_IDS = ['list', 'cards'] as const;
export type BuiltInFolderListViewId = (typeof BUILT_IN_FOLDER_LIST_VIEW_IDS)[number];
export const DEFAULT_FOLDER_LIST_VIEW_ID: BuiltInFolderListViewId = 'list';

export const CARDS_PER_ROW_OPTIONS = [2, 3, 4, 5] as const;
export const DEFAULT_CARDS_PER_ROW = 4;

/** How a view looks. A missing field means its default, so an unchanged view keeps no record. */
export type FolderListViewLook = { cardsPerRow?: number };
export type FolderListViewLookEdit = { libraryScope: string; look: FolderListViewLook; viewId: string };

export type FolderListViewEdit = { libraryScope: string; listId: string; viewId: string };

export type FolderListViewPayload = {
  version: typeof FOLDER_LIST_VIEW_PAYLOAD_VERSION;
  viewByListId: Record<string, string>;
  views: Record<string, FolderListViewLook>;
};

export const EMPTY_FOLDER_LIST_VIEWS: FolderListViewPayload = Object.freeze({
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

function parseLook(value: unknown): FolderListViewLook {
  const perRow = isRecord(value) ? value.cardsPerRow : undefined;
  const known = CARDS_PER_ROW_OPTIONS.find((option) => option === perRow);
  return known === undefined || known === DEFAULT_CARDS_PER_ROW ? {} : { cardsPerRow: known };
}

function parseViews(value: unknown) {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value)
    .map(([viewId, look]) => [viewId, parseLook(look)] as const)
    .filter(([viewId, look]) => viewId && Object.keys(look).length > 0));
}

export function parseFolderListViewPayload(value: unknown): FolderListViewPayload {
  if (!isRecord(value)) return EMPTY_FOLDER_LIST_VIEWS;
  const { version, viewByListId, views } = value;
  if (version !== FOLDER_LIST_VIEW_PAYLOAD_VERSION) return EMPTY_FOLDER_LIST_VIEWS;
  if (!isRecord(viewByListId)) return EMPTY_FOLDER_LIST_VIEWS;
  const entries = Object.entries(viewByListId).filter(
    (entry): entry is [string, string] => Boolean(entry[0]) && typeof entry[1] === 'string' && Boolean(entry[1])
  );
  return {
    version: FOLDER_LIST_VIEW_PAYLOAD_VERSION,
    viewByListId: trimEntries(Object.fromEntries(entries)),
    views: parseViews(views)
  };
}

/** Choosing the default removes the record; the newest choice moves to the end so trimming drops the oldest first. */
export function withFolderListView(payload: FolderListViewPayload, listId: string, viewId: string): FolderListViewPayload {
  const viewByListId = { ...payload.viewByListId };
  delete viewByListId[listId];
  if (viewId !== DEFAULT_FOLDER_LIST_VIEW_ID) viewByListId[listId] = viewId;
  return { ...payload, viewByListId: trimEntries(viewByListId) };
}

/** Changes how one view looks, for every folder that uses it. */
export function withFolderListViewLook(
  payload: FolderListViewPayload, viewId: string, look: FolderListViewLook
): FolderListViewPayload {
  return { ...payload, views: parseViews({ ...payload.views, [viewId]: look }) };
}

/** Image source by node id; null when neither the whole work nor the node itself has a usable image. */
export type FolderListImages = Record<string, string | null>;
export const FOLDER_LIST_IMAGES_MAX_NODES = 200;

export const NATIVE_FOLDER_LIST_VIEW_COMMANDS = {
  loadFolderListImages: 'load_folder_list_images',
  loadFolderListViews: 'load_folder_list_views',
  saveFolderListView: 'save_folder_list_view',
  saveFolderListViewLook: 'save_folder_list_view_look'
} as const;
