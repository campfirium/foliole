// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { writeFolioleWebBinding } from '../../lib/core/foliolePublish/folioleWebPublishFrontmatter';
import { LocalizationProvider } from '../shared/localization/LocalizationProvider';
import { readCompanionContentSource, saveCompanionContentEdit } from '../shared/platform/companion/editing/companionContentEditing';
import { createSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { mutateCompanionWorkspace } from '../shared/platform/companion/runtime/companionWorkspaceMutations';
import { loadCompanionWorkspaceSyncState } from '../shared/platform/companionWorkspaceSync';

import { CompanionWorkspaceActionsProvider, useCompanionWorkspaceActions } from './CompanionWorkspaceActions';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});

const AT = '2026-12-03T00:00:00.000Z';
const PUBLISHED_MESSAGE = 'A Topic is published to your site. Unpublish it on desktop first.';

let library: Awaited<ReturnType<typeof createSearchLibrary>>;
let snapshot: WorkspaceSnapshot;
const stored = async () => (await loadCompanionWorkspaceSyncState()).workspace_snapshot!;

beforeEach(async () => {
  library = await createSearchLibrary(2, 16);
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'shelf', kind: 'folder', parentNodeId: null, title: 'Shelf' });
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'live', kind: 'topic', parentNodeId: 'shelf', title: 'Live' });
  const source = await readCompanionContentSource('live');
  await saveCompanionContentEdit({ nodeId: 'live', baseVersionId: source.versionId, versionId: 'live-published', updatedAt: AT,
    content: 'Body', frontmatter: writeFolioleWebBinding('', {
      fields: [], lastPublishedAt: AT, pageId: '1', site: 'https://example.com', url: 'https://example.com/1'
    }) });
  snapshot = await stored();
});
afterEach(async () => { cleanup(); await library.close(); });

function TrashButtons() {
  const actions = useCompanionWorkspaceActions()!;
  const version = snapshot.nodesById.shelf!.currentVersionId!;
  return <>
    <button onClick={() => void actions.execute({ type: 'delete', nodeId: 'live' })}>Trash one</button>
    <button onClick={() => void actions.moveBatchToTrash([{ id: 'shelf', version }], () => {})}>Trash batch</button>
  </>;
}

function renderActions() {
  render(<LocalizationProvider initialLanguagePreference="en"><CompanionWorkspaceActionsProvider snapshot={snapshot}
    refresh={stored} flush={async () => {}} restoreFlow={() => {}} flowActive={false} applyFlow={async () => {}}>
    <TrashButtons />
  </CompanionWorkspaceActionsProvider></LocalizationProvider>);
}

it.each(['Trash one', 'Trash batch'])('explains that a published topic must be unpublished first: %s', async name => {
  renderActions();
  fireEvent.click(screen.getByRole('button', { name }));
  expect(await screen.findByRole('status')).toHaveTextContent(PUBLISHED_MESSAGE);
  expect((await stored()).nodesById.live?.deletedAt ?? null).toBeNull();
});

it('keeps the general batch message for a selection that changed', async () => {
  snapshot = { ...snapshot, nodesById: { ...snapshot.nodesById, shelf: { ...snapshot.nodesById.shelf!, currentVersionId: 'stale' } } };
  renderActions();
  fireEvent.click(screen.getByRole('button', { name: 'Trash batch' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Could not apply the batch. Refresh the list and try again.');
});
