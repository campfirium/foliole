// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { refreshCompanionWorkspaceAfterMutation } from '../shared/platform/companion/companionWorkspaceRepository';
import { readCompanionContentSource, saveCompanionContentEdit } from '../shared/platform/companion/editing/companionContentEditing';
import { createSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { unshelveCompanionBatch } from '../shared/platform/companion/runtime/companionWorkspaceBatchLearning';
import { moveCompanionBatch } from '../shared/platform/companion/runtime/companionWorkspaceBatchMove';
import { mutateCompanionWorkspace } from '../shared/platform/companion/runtime/companionWorkspaceMutations';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});

// A done topic in a Sequential Reading folder still holds the folder's slot while a topic below it can be read.
const now = '2026-11-21T00:00:00.000Z';
let library: Awaited<ReturnType<typeof createSearchLibrary>>;

async function topic(id: string, parentNodeId: string) {
  await mutateCompanionWorkspace({ type: 'create', nodeId: id, kind: 'topic', parentNodeId, title: id });
  // Only topics with text take part in Sequential Reading.
  const source = await readCompanionContentSource(id);
  await saveCompanionContentEdit({ nodeId: id, baseVersionId: source.versionId, versionId: `text-${id}`, content: 'text', updatedAt: now });
}

async function setUp(holderParent: 'inbox' | 'shelf') {
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'inbox', kind: 'folder', parentNodeId: null, title: 'Inbox' });
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'shelf', kind: 'folder', parentNodeId: null, title: 'Shelf' });
  await topic('alpha', holderParent);
  await topic('page', 'alpha');
  await topic('beta', 'shelf');
  const db = library.database;
  db.prepare("UPDATE nodes SET sequential_reading_enabled = 1 WHERE id = 'shelf'").run();
  const insert = db.prepare('INSERT INTO node_reading (node_id, last_handled_at, next_at, state) VALUES (?, ?, ?, ?)');
  insert.run('alpha', now, now, 'done');
  insert.run('page', now, now, 'active');
  insert.run('beta', now, now, 'active');
}

async function alphaTarget() {
  const snapshot = (await refreshCompanionWorkspaceAfterMutation())!;
  return [{ id: 'alpha', version: snapshot.nodesById.alpha!.currentVersionId! }];
}

const beta = () => library.database.prepare("SELECT state FROM node_reading WHERE node_id = 'beta'").get();

beforeEach(async () => { library = await createSearchLibrary(20, 16); });
afterEach(async () => { await library.close(); });

it.each(['single', 'batch'])('locks the later topic when a done topic with a page to read moves into the folder: %s', async mode => {
  await setUp('inbox');
  if (mode === 'single') await mutateCompanionWorkspace({ type: 'move', nodeId: 'alpha', parentNodeId: 'shelf' });
  else await moveCompanionBatch(await alphaTarget(), 'shelf');
  expect(beta()).toEqual({ state: 'locked' });
});

it.each(['single', 'batch'])('locks the later topic when a done topic with a page to read is unshelved: %s', async mode => {
  await setUp('shelf');
  library.database.prepare("UPDATE nodes SET shelved_at = ? WHERE id = 'alpha'").run(now);
  if (mode === 'single') await mutateCompanionWorkspace({ type: 'unshelve', nodeId: 'alpha' });
  else await unshelveCompanionBatch(await alphaTarget());
  expect(beta()).toEqual({ state: 'locked' });
});

it.each(['single', 'batch'])('locks the later topic when a topic to read moves below a done topic: %s', async mode => {
  await setUp('shelf');
  // `group` has no text of its own; only the topic below it can be read.
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'group', kind: 'topic', parentNodeId: 'inbox', title: 'group' });
  await topic('inner', 'group');
  library.database.prepare("UPDATE node_reading SET state = 'done' WHERE node_id = 'page'").run();
  if (mode === 'single') await mutateCompanionWorkspace({ type: 'move', nodeId: 'group', parentNodeId: 'alpha' });
  else {
    const snapshot = (await refreshCompanionWorkspaceAfterMutation())!;
    await moveCompanionBatch([{ id: 'group', version: snapshot.nodesById.group!.currentVersionId! }], 'alpha');
  }
  expect(beta()).toEqual({ state: 'locked' });
});
