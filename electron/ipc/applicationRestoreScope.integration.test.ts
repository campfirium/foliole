// @vitest-environment node
import { expect, it, vi } from 'vitest';

import './applicationHistory.test-support.js';

import { openDatabaseConnection } from '../database/connection.js';

import { applicationActions, harness } from './applicationHistory.test-support.js';

const state = () => harness.getState();
const deletedAt = (id: string) =>
  openDatabaseConnection().driver.queryOne<{ deleted_at: string | null }>('SELECT deleted_at FROM nodes WHERE id = ?', [id])!.deleted_at;
const trashed = (ids: string[]) => ids.filter(id => deletedAt(id) !== null);
const settled = async () => {
  await vi.waitFor(() => expect(state().appActionHistory.application?.requests).toEqual([]));
  await vi.waitFor(() => expect(state().appActionHistory.pendingAction).toBeNull());
};

async function remove(ids: string[]) {
  // Deletions in one millisecond would look like a single one.
  await new Promise(resolve => setTimeout(resolve, 5));
  await state().deleteNodes(ids);
  await settled();
  expect(trashed(ids)).toEqual(ids);
}

async function createFolder() {
  const folder: string = await state().createRootNode('Folder', 'folder');
  const first: string = await state().createChildNode(folder, 'First');
  const second: string = await state().createChildNode(folder, 'Second');
  return { folder, first, second };
}

it('keeps a separately deleted topic in Trash when its folder is restored, undone and redone', async () => {
  const { folder, first, second } = await createFolder();
  const all = [folder, first, second];
  await remove([first]);
  const earlier = deletedAt(first);
  await remove([folder]);

  expect(await state().restoreNode(folder)).toBe(folder);
  expect(trashed(all)).toEqual([first]);
  expect(state().trashedNodeIds).toEqual([first]);

  expect(applicationActions.undoApplicationOperation()).toBe(true);
  await settled();
  expect(trashed(all)).toEqual(all);
  expect(deletedAt(first)).toBe(earlier);

  expect(applicationActions.redoApplicationOperation()).toBe(true);
  await settled();
  expect(trashed(all)).toEqual([first]);
  expect(await state().restoreNode(first)).toBe(first);
  expect(trashed(all)).toEqual([]);
});

it('restores only the chosen topic after several were deleted together', async () => {
  const { folder, first, second } = await createFolder();
  await remove([first, second]);

  expect(await state().restoreNode(second)).toBe(second);
  expect(trashed([folder, first, second])).toEqual([first]);
  expect(await state().restoreNode(first)).toBe(first);
  expect(trashed([folder, first, second])).toEqual([]);
});

it('brings back the whole deletion from the notice shown after deleting', async () => {
  const { first, second } = await createFolder();
  await remove([first, second]);

  expect(await state().restoreApplicationNode(first, [first, second])).toBe(first);
  expect(trashed([first, second])).toEqual([]);
});

it('restores a topic inside a deleted folder with its path and leaves the rest', async () => {
  const { folder, first, second } = await createFolder();
  await remove([folder]);

  expect(await state().restoreNode(second)).toBe(second);
  expect(trashed([folder, first, second])).toEqual([first]);
  expect(state().trashedNodeIds).toEqual([first]);
});
