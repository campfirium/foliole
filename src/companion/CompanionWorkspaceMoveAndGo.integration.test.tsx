// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { LocalizationProvider } from '../shared/localization/LocalizationProvider';
import { createSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { loadCompanionWorkspaceSyncState } from '../shared/platform/companionWorkspaceSync';

import { CompanionTopicListMenu } from './CompanionTopicListMenu';
import { CompanionWorkspaceActionsProvider, CompanionWorkspaceCreateChoices, useCompanionWorkspaceActions } from './CompanionWorkspaceActions';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});
const goToNode = vi.fn();
let library: Awaited<ReturnType<typeof createSearchLibrary>>;
let initial: WorkspaceSnapshot;
const stored = async () => (await loadCompanionWorkspaceSyncState()).workspace_snapshot!;
beforeEach(async () => { library = await createSearchLibrary(0); initial = await stored(); goToNode.mockClear(); });
afterEach(async () => { cleanup(); await library.close(); });

function Menu() {
  const actions = useCompanionWorkspaceActions()!;
  return <>
    <CompanionWorkspaceCreateChoices onSelect={() => {}} />
    {Object.values(actions.snapshot?.nodesById ?? {}).filter(node => !node.id.startsWith('special-') && !node.deletedAt).map(node =>
      <div key={node.id}><button>{node.title}</button><CompanionTopicListMenu nodeId={node.id} title={node.title} /></div>)}
  </>;
}
function Harness() {
  const [snapshot, setSnapshot] = useState(initial);
  return <LocalizationProvider initialLanguagePreference="en"><CompanionWorkspaceActionsProvider snapshot={snapshot}
    flush={async () => {}} restoreFlow={() => {}} flowActive={false} applyFlow={async () => {}} goToNode={goToNode}
    refresh={async () => { const next = await stored(); setSnapshot(next); return next; }}><Menu /></CompanionWorkspaceActionsProvider></LocalizationProvider>;
}
async function createFolder(title: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Create Folder' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: title } });
  fireEvent.click(within(screen.getByRole('textbox', { name: 'Name' }).closest('form')!).getByRole('button', { name: 'Done' }));
  await screen.findByRole('button', { name: title });
}

it('moves a folder and follows it to the destination only when asked', async () => {
  render(<Harness />);
  await createFolder('Target');
  await createFolder('Mover');
  const idOf = (title: string) => (library.database.prepare('SELECT id FROM nodes WHERE title = ?').get(title) as { id: string }).id;
  const parentOf = (title: string) => (library.database.prepare('SELECT parent_id FROM nodes WHERE title = ?').get(title) as { parent_id: string | null }).parent_id;
  const openMove = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'More: Mover' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Move to...' }));
    const sheet = within(screen.getByRole('dialog'));
    fireEvent.change(sheet.getByRole('searchbox'), { target: { value: 'Target' } });
    fireEvent.click(await sheet.findByRole('button', { name: 'Target' }));
    return sheet;
  };
  // Plain move stays where it is.
  fireEvent.click((await openMove()).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(parentOf('Mover')).toBe(idOf('Target')));
  expect(goToNode).not.toHaveBeenCalled();
  // Move & Go to the library root: same write, then the shell is asked to show the destination.
  fireEvent.click(screen.getByRole('button', { name: 'More: Mover' }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Move to...' }));
  const sheet = within(screen.getByRole('dialog'));
  fireEvent.click(sheet.getByRole('button', { name: 'Root directory' }));
  fireEvent.click(sheet.getByRole('button', { name: 'Move & Go' }));
  await waitFor(() => expect(goToNode).toHaveBeenCalledWith(null));
  expect(parentOf('Mover')).toBeNull();
});

