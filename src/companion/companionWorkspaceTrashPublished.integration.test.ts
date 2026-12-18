// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { removeFolioleWebBinding, writeFolioleWebBinding } from '../../lib/core/foliolePublish/folioleWebPublishFrontmatter';
import { readCompanionContentSource, saveCompanionContentEdit } from '../shared/platform/companion/editing/companionContentEditing';
import { createSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { mutateCompanionWorkspace } from '../shared/platform/companion/runtime/companionWorkspaceMutations';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});

const AT = '2026-12-03T00:00:00.000Z';
const published = writeFolioleWebBinding('', {
  fields: [], lastPublishedAt: AT, pageId: '1', site: 'https://example.com', url: 'https://example.com/1'
});

let library: Awaited<ReturnType<typeof createSearchLibrary>>;
beforeEach(async () => {
  library = await createSearchLibrary(2, 16);
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'shelf', kind: 'folder', parentNodeId: null, title: 'Shelf' });
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'live', kind: 'topic', parentNodeId: 'shelf', title: 'Live' });
  await saveFrontmatter('live', published, 'live-published');
});
afterEach(async () => { await library.close(); });

async function saveFrontmatter(nodeId: string, frontmatter: string, versionId: string) {
  const source = await readCompanionContentSource(nodeId);
  await saveCompanionContentEdit({ nodeId, baseVersionId: source.versionId, versionId, content: 'Body', frontmatter, updatedAt: AT });
}

const trashed = () => library.database.prepare("SELECT id FROM nodes WHERE id IN ('shelf', 'live') AND deleted_at IS NOT NULL ORDER BY id").all();

it.each([['the published topic', 'live'], ['a folder holding a published topic', 'shelf']])('keeps %s out of Trash', async (_name, nodeId) => {
  await expect(mutateCompanionWorkspace({ type: 'delete', nodeId })).rejects.toThrow('node_delete_published_topic');
  expect(trashed()).toEqual([]);
});

it('moves the topic to Trash once it is unpublished', async () => {
  await saveFrontmatter('live', removeFolioleWebBinding(published), 'live-unpublished');
  await mutateCompanionWorkspace({ type: 'delete', nodeId: 'live' });
  expect(trashed()).toEqual([{ id: 'live' }]);
});
