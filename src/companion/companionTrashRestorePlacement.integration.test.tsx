// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { toWorkspaceNativeNodeVersion } from '../../lib/core/database/workspaceNodeSyncVersion';
import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { LocalizationProvider } from '../shared/localization/LocalizationProvider';
import { replayCompanionFlowHistory } from '../shared/platform/companion/runtime/companionFlowHistory';
import { companionFlowHistoryKey } from '../shared/platform/companion/runtime/companionFlowHistoryStore';
import { createSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { restoreCompanionBatchFromTrash } from '../shared/platform/companion/runtime/companionWorkspaceBatchRestore';
import { mutateCompanionWorkspace } from '../shared/platform/companion/runtime/companionWorkspaceMutations';
import { applyCompanionLocalNodeVersions } from '../shared/platform/companionSyncObjects';
import { loadCompanionWorkspaceSyncState } from '../shared/platform/companionWorkspaceSync';
import { createEmptyReviewSession } from '../store/workspaceReviewReading';

import { restoreCompanionTrashNode } from './companionTrashActions';
import { CompanionWorkspaceActionsProvider, useCompanionWorkspaceActions } from './CompanionWorkspaceActions';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});

let library: Awaited<ReturnType<typeof createSearchLibrary>>;
const key = companionFlowHistoryKey('Search');
const stored = async () => (await loadCompanionWorkspaceSyncState()).workspace_snapshot!;
const replay = (mode: 'undo' | 'redo') => replayCompanionFlowHistory(key, mode, createEmptyReviewSession());
const create = (nodeId: string, kind: 'folder' | 'topic' | 'item', parentNodeId: string | null) =>
  mutateCompanionWorkspace({ type: 'create', nodeId, kind, parentNodeId, title: nodeId });

async function live() {
  const { nodesById } = await stored();
  return ['shelf', 'box', 'topic', 'question', 'early', 'sibling'].filter(id => !nodesById[id]!.deletedAt);
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-10-25T08:00:00.000Z');
  library = await createSearchLibrary(0);
  await create('shelf', 'folder', null);
  await create('box', 'folder', 'shelf');
  await create('topic', 'topic', 'box');
  await create('question', 'item', 'topic');
  await create('early', 'topic', 'topic');
  await create('sibling', 'topic', 'box');
  await mutateCompanionWorkspace({ type: 'delete', nodeId: 'early' });
  vi.setSystemTime('2026-10-26T08:00:00.000Z');
  await mutateCompanionWorkspace({ type: 'delete', nodeId: 'shelf' });
});
afterEach(async () => { cleanup(); vi.useRealTimers(); await library.close(); });

it.each([
  ['batch', async () => { await restoreCompanionBatchFromTrash([{ id: 'topic' }]); }],
  ['menu', async () => { await mutateCompanionWorkspace({ type: 'restore', nodeId: 'topic' }); }],
  ['reading page', async () => { await restoreCompanionTrashNode({ deviceId: 'Search', nodeId: 'topic', snapshot: await stored() }); }]
])('restores the topic, what went with it and only the folders above it (%s)', async (_name, restore) => {
  await restore();
  expect(await live()).toEqual(['shelf', 'box', 'topic', 'question']);
  expect((await stored()).nodeOrder).toEqual(expect.arrayContaining(['shelf', 'box', 'topic', 'question']));
  await replay('undo');
  expect(await live()).toEqual([]);
  await replay('redo');
  expect(await live()).toEqual(['shelf', 'box', 'topic', 'question']);
});

it('stamps a reading page restore with the time its caller gives', async () => {
  const now = '2026-07-21T00:03:30.000Z';
  await restoreCompanionTrashNode({ deviceId: 'Search', nodeId: 'topic', now, snapshot: await stored() });
  expect((await stored()).nodesById.topic?.updatedAt).toBe(now);
});

it.each([
  ['batch', async () => { await restoreCompanionBatchFromTrash([{ id: 'topic' }], { placement: 'inbox' }); }],
  ['reading page', async () => {
    await restoreCompanionTrashNode({ deviceId: 'Search', nodeId: 'topic', snapshot: await stored(), placement: 'inbox' });
  }]
])('moves only the topic and what went with it to Inbox (%s)', async (_name, restore) => {
  await restore();
  expect(await live()).toEqual(['topic', 'question']);
  expect((await stored()).nodesById.topic?.parentNodeId).toBe('special-inbox');
  expect((await stored()).nodeOrder).toEqual(expect.arrayContaining(['topic', 'question']));
  await replay('undo');
  expect(await live()).toEqual([]);
  expect((await stored()).nodesById.topic?.parentNodeId).toBe('box');
  await replay('redo');
  expect(await live()).toEqual(['topic', 'question']);
  expect((await stored()).nodesById.topic?.parentNodeId).toBe('special-inbox');
});

it('refuses an undo that would hide a topic another device added to the restored path', async () => {
  await restoreCompanionBatchFromTrash([{ id: 'topic' }]);
  const at = '2026-10-27T08:00:00.000Z';
  await applyCompanionLocalNodeVersions([await toWorkspaceNativeNodeVersion({ id: 'added', kind: 'topic', title: 'Added', content: 'Body',
    parentNodeId: 'box', createdAt: at, updatedAt: at, deletedAt: null, isTitleManual: true, hideTitleHeading: false,
    anchorLink: null, reveal: null, reading: null, review: null }, 'Other', 'added-version')]);
  await expect(replay('undo')).rejects.toThrow('workspace_history_subtree_changed');
  expect(await live()).toEqual(['shelf', 'box', 'topic', 'question']);
});

function RestoreButtons({ snapshot }: { snapshot: WorkspaceSnapshot }) {
  const actions = useCompanionWorkspaceActions()!;
  return <>
    <button onClick={() => void actions.execute({ type: 'restore', nodeId: 'topic' })}>Restore topic</button>
    <button onClick={() => void actions.restoreBatch([{ id: 'shelf', version: snapshot.nodesById.shelf!.currentVersionId! }], () => {})}>
      Restore shelf</button>
  </>;
}

async function renderActions() {
  const snapshot = await stored();
  render(<LocalizationProvider initialLanguagePreference="en"><CompanionWorkspaceActionsProvider snapshot={snapshot}
    refresh={async () => true} flush={async () => {}} restoreFlow={() => {}} flowActive={false} applyFlow={async () => {}}>
    <RestoreButtons snapshot={snapshot} />
  </CompanionWorkspaceActionsProvider></LocalizationProvider>);
}

it('asks where to restore and follows the choice', async () => {
  await renderActions();
  fireEvent.click(screen.getByText('Restore topic'));
  await screen.findByText('Restore its path');
  fireEvent.click(screen.getByText('Move to Inbox'));
  await waitFor(async () => expect(await live()).toEqual(['topic', 'question']));
  expect(screen.queryByText('Move to Inbox')).toBeNull();
});

it('writes nothing when the choice is cancelled', async () => {
  await renderActions();
  fireEvent.click(screen.getByText('Restore topic'));
  await screen.findByText('Restore its path');
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByText('Restore its path')).toBeNull());
  expect(await live()).toEqual([]);
});

it('restores a folder directly when nothing above it is in Trash', async () => {
  await renderActions();
  fireEvent.click(screen.getByText('Restore shelf'));
  await waitFor(async () => expect(await live()).toEqual(['shelf', 'box', 'topic', 'question', 'sibling']));
  expect(screen.queryByText('Restore its path')).toBeNull();
});
