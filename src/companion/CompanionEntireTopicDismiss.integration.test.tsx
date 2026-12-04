// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { LocalizationProvider } from '../shared/localization/LocalizationProvider';
import { refreshCompanionWorkspaceAfterMutation } from '../shared/platform/companion/companionWorkspaceRepository';
import { saveCompanionFlowResume } from '../shared/platform/companion/runtime/companionFlowResume';
import { createSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';

import { useDailyFlowSurface } from './companionFlowDay.testSupport';
import { ReadingActionsSheet } from './CompanionReadingSheets';
import { CompanionWorkspaceActionsProvider } from './CompanionWorkspaceActions';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});

let library: Awaited<ReturnType<typeof createSearchLibrary>>;
beforeEach(async () => {
  library = await createSearchLibrary(0);
  const insert = library.database.prepare(`INSERT INTO nodes (id, parent_id, title, kind, content, current_version_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const add = (id: string, parent: string | null, kind: string, day: string) =>
    insert.run(id, parent, id, kind, kind === 'folder' ? '' : 'Body', `v-${id}`, `2026-10-${day}T00:00:00Z`, `2026-10-${day}T00:00:00Z`);
  add('Shelf', null, 'folder', '01');
  add('Book', 'Shelf', 'topic', '02');
  add('Chapter', 'Book', 'topic', '03');
  add('Extract', 'Chapter', 'topic', '04');
  add('Other chapter', 'Book', 'topic', '05');
  add('Other book', 'Shelf', 'topic', '06');
});
afterEach(async () => { flush = async () => {}; cleanup(); await library.close(); });

const dismissed = () => library.database.prepare("SELECT node_id FROM node_reading WHERE state = 'dismissed' ORDER BY node_id").pluck().all();

let flush: () => Promise<void> = async () => {};

function Reader({ initial, menuFor }: { initial: WorkspaceSnapshot; menuFor?: string }) {
  const { surface, snapshot, workspace } = useDailyFlowSurface(initial);
  const current = surface.effectiveReviewSession.currentCard?.nodeId;
  const nodeId = menuFor ?? current;
  return <CompanionWorkspaceActionsProvider snapshot={snapshot} refresh={workspace.refreshAfterMutation} flush={() => flush()}
    restoreFlow={surface.restoreFlowHistorySession} leaveDismissedFlowCard={surface.leaveDismissedFlowCard}
    captureFlow={surface.captureFlowHistoryContext} flowActive={false} applyFlow={async () => {}}>
    <output data-testid="current">{current ?? 'none'}</output>
    {nodeId && <ReadingActionsSheet open nodeId={nodeId} title={`Menu ${nodeId}`} onOpenChange={() => {}}
      onFindInDocument={() => {}} onOpenReadingSheet={() => {}} />}
  </CompanionWorkspaceActionsProvider>;
}

async function openReader(menuFor?: string) {
  const initial = (await refreshCompanionWorkspaceAfterMutation())!;
  render(<LocalizationProvider initialLanguagePreference="en"><Reader initial={initial} {...(menuFor ? { menuFor } : {})} /></LocalizationProvider>);
  await waitFor(() => expect(screen.getByTestId('current')).not.toHaveTextContent('none'));
}
const button = (name: string) => screen.getByRole('button', { name, hidden: true });

it('dismisses the whole book from an extract only after confirming, and undoes it in one step', async () => {
  await openReader('Extract');
  fireEvent.click(button('Dismiss entire topic'));
  // The confirmation names the book, not the extract or its chapter.
  const confirm = within(await screen.findByRole('dialog', { name: 'Book' }));
  expect(dismissed()).toEqual([]);
  fireEvent.click(confirm.getByRole('button', { name: 'Dismiss entire topic' }));
  await waitFor(() => expect(dismissed()).toEqual(['Book', 'Chapter', 'Extract', 'Other chapter']));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Book' })).toBeNull());
  // Nothing is left to dismiss, so the row goes away.
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Dismiss entire topic', hidden: true })).toBeNull());
  await waitFor(() => expect(button('Undo Dismiss')).toBeEnabled());
  fireEvent.click(button('Undo Dismiss'));
  await waitFor(() => expect(dismissed()).toEqual([]));
});

it('does not offer it on the book itself, where Dismiss topic already covers everything', async () => {
  await openReader('Book');
  expect(button('Dismiss topic')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Dismiss entire topic', hidden: true })).toBeNull();
});

it('moves Flow from an extract of the dismissed book to the next book', async () => {
  const { libraryScope } = (await refreshCompanionWorkspaceAfterMutation())!;
  await saveCompanionFlowResume(libraryScope!, 'Extract');
  await openReader();
  expect(screen.getByTestId('current')).toHaveTextContent(/^Extract$/);
  fireEvent.click(button('Dismiss entire topic'));
  fireEvent.click(within(await screen.findByRole('dialog', { name: 'Book' })).getByRole('button', { name: 'Dismiss entire topic' }));
  await waitFor(() => expect(dismissed()).toEqual(['Book', 'Chapter', 'Extract', 'Other chapter']));
  await waitFor(() => expect(screen.getByTestId('current')).toHaveTextContent(/^Other book$/));
});

async function confirmEntireTopic() {
  fireEvent.click(button('Dismiss entire topic'));
  fireEvent.click(within(await screen.findByRole('dialog', { name: 'Book' })).getByRole('button', { name: 'Dismiss entire topic' }));
}
const entireTopicRow = () => screen.queryByRole('button', { name: 'Dismiss entire topic', hidden: true });

it('closes at once and shows the book dismissed while the write is still waiting', async () => {
  let release = () => {};
  flush = () => new Promise<void>(done => { release = done; });
  await openReader('Extract');
  await confirmEntireTopic();
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Book' })).toBeNull());
  // Nothing is left to dismiss in the library shown, although nothing is stored yet.
  await waitFor(() => expect(entireTopicRow()).toBeNull());
  expect(dismissed()).toEqual([]);
  release();
  await waitFor(() => expect(dismissed()).toEqual(['Book', 'Chapter', 'Extract', 'Other chapter']));
  await waitFor(() => expect(button('Undo Dismiss')).toBeEnabled());
  expect(entireTopicRow()).toBeNull();
});

it('withdraws the shown dismissal and reports when it cannot be saved', async () => {
  let fail = () => {};
  flush = () => new Promise<void>((_done, reject) => { fail = () => reject(new Error('flush_failed')); });
  await openReader('Extract');
  await confirmEntireTopic();
  await waitFor(() => expect(entireTopicRow()).toBeNull());
  fail();
  await waitFor(() => expect(entireTopicRow()).not.toBeNull());
  expect(screen.getByText(/could not/i)).toBeInTheDocument();
  expect(dismissed()).toEqual([]);
});

it('moves Flow to the next book when the write waits behind the early dismissal', async () => {
  let release = () => {};
  flush = () => new Promise<void>(done => { release = done; });
  await openReader('Extract');
  await confirmEntireTopic();
  await waitFor(() => expect(entireTopicRow()).toBeNull());
  release();
  await waitFor(() => expect(screen.getByTestId('current')).toHaveTextContent(/^Other book$/));
});
