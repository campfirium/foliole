import { z } from 'zod';

import { resolveFolderListImages, type FolderListImageNode } from '../../lib/core/nodes/folderListImage.js';
import {
  FOLDER_LIST_IMAGES_MAX_NODES,
  FOLDER_LIST_SCHEDULE_MAX_NODES,
  FOLDER_LIST_VIEW_SETTING_KEY,
  parseFolderListViewPayload,
  withFolderListView,
  withFolderListViewLook,
  withManagedFolderListView,
  type FolderListImages,
  type FolderListSchedule,
  type FolderListViewEdit,
  type FolderListViewPayload
} from '../../lib/platform/folderListViewContract.js';
import { normalizeFolderListViewLook } from '../../lib/platform/folderListViewLook.js';

import { currentLibraryScope } from './attachmentResourceDescription.js';
import { openDatabaseConnection } from './connection.js';
import { loadJsonSetting, writeJsonSetting } from './settingsStore.js';

const viewEdit = z.object({
  libraryScope: z.string().min(1), listId: z.string().min(1), viewId: z.string().min(1).max(100)
}).strict();
const lookEdit = z.object({
  libraryScope: z.string().min(1),
  look: z.record(z.string(), z.unknown()),
  viewId: z.string().min(1).max(100)
}).strict();
const manageEdit = z.object({
  action: z.enum(['remove', 'setDefault']), libraryScope: z.string().min(1), viewId: z.string().min(1).max(100)
}).strict();
const imageRequest = z.object({
  nodeIds: z.array(z.string().min(1)).max(FOLDER_LIST_IMAGES_MAX_NODES),
  source: z.enum(['body', 'property']).optional()
}).strict();
const scheduleRequest = z.object({ nodeIds: z.array(z.string().min(1)).max(FOLDER_LIST_SCHEDULE_MAX_NODES) }).strict();

function assertLibraryScope(libraryScope: string) {
  if (libraryScope !== currentLibraryScope()) throw new Error('folder_list_views_library_changed');
}

export function loadFolderListViews(libraryScope: string): FolderListViewPayload {
  assertLibraryScope(libraryScope);
  return parseFolderListViewPayload(loadJsonSetting(FOLDER_LIST_VIEW_SETTING_KEY));
}

function updateFolderListViews(libraryScope: string, update: (current: FolderListViewPayload) => FolderListViewPayload) {
  assertLibraryScope(libraryScope);
  return openDatabaseConnection().driver.transaction((driver) => {
    const current = loadFolderListViews(libraryScope);
    const next = update(current);
    if (JSON.stringify(current) !== JSON.stringify(next)) writeJsonSetting(driver, FOLDER_LIST_VIEW_SETTING_KEY, next);
    return next;
  });
}

export function saveFolderListView(value: unknown) {
  const { libraryScope, listId, viewId }: FolderListViewEdit = viewEdit.parse(value);
  return updateFolderListViews(libraryScope, (current) => withFolderListView(current, listId, viewId));
}

export function saveFolderListViewLook(value: unknown) {
  const { libraryScope, look, viewId } = lookEdit.parse(value);
  return updateFolderListViews(libraryScope, (current) => withFolderListViewLook(
    current, viewId, normalizeFolderListViewLook(viewId, look)
  ));
}

export function manageFolderListView(value: unknown) {
  const { action, libraryScope, viewId } = manageEdit.parse(value);
  return updateFolderListViews(libraryScope, (current) => withManagedFolderListView(current, action, viewId));
}

/** Reads only the requested rows, so the work follows what is on screen and not the size of the folder. */
export function loadFolderListImages(value: unknown): FolderListImages {
  const { nodeIds, source } = imageRequest.parse(value);
  const { driver } = openDatabaseConnection();
  const nodes = new Map<string, FolderListImageNode | null>();
  return resolveFolderListImages(nodeIds, {
    ...(source === 'property' ? {
      readProperty: (nodeId: string) => driver.queryOne<{ frontmatter: string | null }>(
        'SELECT frontmatter FROM nodes WHERE id = ? AND deleted_at IS NULL', [nodeId]
      )?.frontmatter ?? ''
    } : {}),
    readBody: (nodeId) => driver.queryOne<{ body: string }>(
      `SELECT substr(content, instr(content, '![')) AS body FROM nodes
       WHERE id = ? AND deleted_at IS NULL AND instr(content, '![') > 0`,
      [nodeId]
    )?.body ?? '',
    readNode: (nodeId) => {
      const known = nodes.get(nodeId);
      if (known !== undefined) return known;
      const node = driver.queryOne<{ kind: string; parentId: string | null }>(
        'SELECT kind, parent_id AS parentId FROM nodes WHERE id = ? AND deleted_at IS NULL', [nodeId]
      ) ?? null;
      nodes.set(nodeId, node);
      return node;
    }
  });
}

export function loadFolderListSchedule(value: unknown): FolderListSchedule {
  const { nodeIds } = scheduleRequest.parse(value);
  if (nodeIds.length === 0) return {};
  const { driver } = openDatabaseConnection();
  const rows = driver.queryAll<{ lastHandledAt: string | null; nextAt: string | null; nodeId: string }>(
    `SELECT node_id AS nodeId, last_handled_at AS lastHandledAt, next_at AS nextAt FROM node_reading
     WHERE node_id IN (${nodeIds.map(() => '?').join(', ')})`,
    nodeIds
  );
  return Object.fromEntries(rows.map(({ lastHandledAt, nextAt, nodeId }) => [nodeId, { lastHandledAt, nextAt }]));
}
