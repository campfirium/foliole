import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Node } from '../features/nodes/model/nodeTypes';

import {
  createBrowserLocalWorkspaceMutationRepository,
  installWorkspaceMutationRepository,
  resetWorkspaceMutationRepository
} from './workspaceMutationRepository';
import type { WorkspaceState } from './workspaceStore';
import { createStructureRenameEntry } from './workspaceStructureHistoryEntries';
import { applyWorkspaceStructureRenameHistory } from './workspaceStructureRenameHistoryApply';

const loadDocument = vi.hoisted(() => vi.fn());
vi.mock('../shared/platform/workspaceRuntimeDocumentRepository', () => ({
  loadWorkspaceNodeDocumentFromRuntime: loadDocument
}));
vi.mock('./workspaceRuntimeSync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./workspaceRuntimeSync')>()),
  hasWorkspaceNodeMutationRuntime: () => true
}));

const repository = createBrowserLocalWorkspaceMutationRepository();
const save = vi.spyOn(repository, 'syncNodeMutation');

// An unopened Topic as list state holds it: the body exists only in the database.
const unopened = {
  anchorLink: null, content: '', createdAt: '2026-01-01T00:00:00.000Z', hasContent: true, id: 'topic-1',
  kind: 'topic', parentNodeId: null, reveal: null, title: 'Renamed', updatedAt: '2026-01-01T00:00:00.000Z'
} as Node;
const entry = createStructureRenameEntry({
  afterTitle: 'Renamed', beforeTitle: 'Original', kind: 'topic', nodeId: 'topic-1'
});
const get = () => ({ nodesById: { 'topic-1': unopened } }) as unknown as WorkspaceState;

beforeEach(() => installWorkspaceMutationRepository(repository));
afterEach(() => { resetWorkspaceMutationRepository(); save.mockClear(); loadDocument.mockReset(); });

it('keeps the saved body when a rename is undone on an unopened topic', async () => {
  loadDocument.mockResolvedValue({
    content: '# Renamed\n\nBody text', hideTitleHeading: false, kind: 'topic', reveal: null
  });

  await applyWorkspaceStructureRenameHistory(get, entry, 'undo');

  expect(save).toHaveBeenCalledWith(expect.objectContaining({ content: '# Original\n\nBody text' }));
});

it('writes nothing when the saved body cannot be read', async () => {
  loadDocument.mockResolvedValue(null);

  await expect(applyWorkspaceStructureRenameHistory(get, entry, 'undo')).resolves.toBeNull();

  expect(save).not.toHaveBeenCalled();
});
