// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { useMemo, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { readDiveTarget } from '../../lib/core/database/diveTargets';
import { toWorkspaceNativeNodeVersion } from '../../lib/core/database/workspaceNodeSyncVersion';
import { applySyncNodesWithDbPort } from '../../lib/core/sync/syncNodeApplyExecutor';
import type { NativeCompanionWorkspaceSyncState } from '../../lib/platform/nativeCompanionSyncContract';
import { renderWithLocalization } from '../shared/localization/testLocalization';
import { loadCompanionDiveTarget, saveCompanionDiveTarget } from '../shared/platform/companion/runtime/companionDiveTarget';
import { subscribeCompanionDiveTargetsChanged } from '../shared/platform/companion/runtime/companionDiveTargetChanges';
import { createSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { mutateCompanionWorkspace } from '../shared/platform/companion/runtime/companionWorkspaceMutations';
import { writeIosCompanionDatabase } from '../shared/platform/companion/runtime/iosCompanionActiveDatabase';
import { currentCompanionRequestSyncDatabaseHost } from '../shared/platform/companion/sync/framed/companionRequestSyncDatabaseHost';
import { saveCompanionSyncNodeReviewRecord } from '../shared/platform/companionSyncObjects';
import { runCompanionSyncWriterTask } from '../shared/platform/companionSyncWriterQueue';
import { loadCompanionWorkspaceSyncState } from '../shared/platform/companionWorkspaceSync';
import { connectCompanionPeer } from '../test/companionDailySync.testSupport';

import { CompanionBrowseTopActions } from './CompanionBrowseTopActions';
import { CompanionDiveFlowChoice } from './CompanionDiveFlowChoice';
import { createCompanionDiveEntry } from './companionDiveFlowControls';
import { CompanionReadingActivity } from './companionReadingActivity';
import { CompanionWorkspaceActionsProvider } from './CompanionWorkspaceActions';
import { createWorkspaceSnapshotActions } from './companionWorkspaceSyncActions';
import { createFloatingBar } from './useCompanionArticleSurfaceTestSupport';
import { useCompanionFlowSession } from './useCompanionFlowSession';
import { useCompanionSurfaceActions } from './useCompanionSurfaceActions';
import type { useCompanionWorkspaceSync } from './useCompanionWorkspaceSync';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});

const now = '2026-10-26T08:00:00.000Z';
const later = '2026-11-20T12:00:00.000Z';
const scope = { id: 'dive', topicIds: ['folder'] };
const learned = { difficulty: 5, elapsedDays: 0, scheduledDays: 5, stability: 5, state: 2 as const, reps: 1, lapses: 0 };
let library: Awaited<ReturnType<typeof createSearchLibrary>>;
const reviewLogs = (nodeId: string) => (library.database.prepare('SELECT COUNT(*) AS count FROM review_log WHERE node_id=?')
  .get(nodeId) as { count: number }).count;

beforeEach(async () => {
  library = await createSearchLibrary(0);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(now));
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'folder', kind: 'folder', parentNodeId: null, title: 'Folder' });
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'source', kind: 'topic', parentNodeId: 'folder', title: 'Source' });
  const records = await Promise.all(['a', 'b', 'c'].map(id => toWorkspaceNativeNodeVersion({
    id, kind: 'item', parentNodeId: 'source', title: id, content: 'Question', reveal: 'Answer', anchorLink: null,
    reading: null, review: null, isTitleManual: true, hideTitleHeading: false, createdAt: now, updatedAt: now
  }, 'remote')));
  await writeIosCompanionDatabase(db => applySyncNodesWithDbPort(db, records, { enqueueSearchInvalidations: false }), { kind: 'business' });
  await saveCompanionSyncNodeReviewRecord({ nodeId: 'a', review: { ...learned, due: now, lastReviewAt: '2026-10-20T08:00:00.000Z' } });
  for (const id of ['b', 'c']) await saveCompanionSyncNodeReviewRecord({ nodeId: id,
    review: { ...learned, state: 0, reps: 0, stability: 0, scheduledDays: 0, due: later, lastReviewAt: null } });
  // Undo rebuilds a card from its review history, which for an unreviewed one is its first scheduled time.
  library.database.prepare(`UPDATE nodes SET initial_review_due = ? WHERE id IN ('b', 'c')`).run(later);
  await mutateCompanionWorkspace({ type: 'create-dive', nodeId: 'dive', title: 'Dive', sourceId: 'folder' });
});
afterEach(async () => {
  cleanup();
  await runCompanionSyncWriterTask(async () => undefined);
  await library.close();
  vi.useRealTimers();
});

type Phone = ReturnType<typeof usePhone>;

function usePhone(initial: NativeCompanionWorkspaceSyncState) {
  const [state, setState] = useState(initial);
  const actions = createWorkspaceSnapshotActions({ state, setState, setError: () => {}, setStatus: () => {},
    setSyncConflictCount: () => {}, setSyncProgress: () => {} });
  const snapshot = state.workspace_snapshot!;
  const flow = useCompanionFlowSession({ snapshot, ready: true, active: true, libraryScope: snapshot.libraryScope ?? 'test' });
  const activity = useMemo(() => new CompanionReadingActivity(flow.view.currentCard?.nodeId ?? null, () => {}),
    [flow.view.currentCard?.nodeId]);
  const handlers = useCompanionSurfaceActions({ floatingBar: createFloatingBar(), flow, activity, active: true, snapshot,
    workspaceSync: { ...actions, state } as ReturnType<typeof useCompanionWorkspaceSync> });
  return { flow, handlers, snapshot, refresh: actions.refreshAfterMutation,
    openDiveFlow: createCompanionDiveEntry(flow.openDive, activity, { isSubmittingReadingAction: false, handleTabAction: () => {} }) };
}

/** The Dive page menu beside the Flow checkpoint, both driven by the same phone Flow session. */
function PhoneViews({ phone }: { phone: Phone }) {
  const { flow, snapshot } = phone;
  return <CompanionWorkspaceActionsProvider snapshot={snapshot} refresh={phone.refresh} flush={async () => {}}
    restoreFlow={() => {}} flowActive applyFlow={async () => {}}>
    <CompanionBrowseTopActions page={{ kind: 'dive', nodeId: 'dive' }}
      diveActions={{ dive: { id: 'dive', title: 'Dive', directSourceIds: ['folder'] } }}
      onChangeSortDirection={() => {}} onChangeSortKey={() => {}} onOpenCapture={() => {}} sortDirection="asc" sortKey="name" />
    {flow.dive?.stop && !flow.view.currentCard ? <CompanionDiveFlowChoice dive={flow.dive} snapshot={snapshot}
      surface={{ openDiveFlow: phone.openDiveFlow, flowError: flow.error, handleTabAction: () => {},
        refreshDiveCheckpoint: flow.refreshDiveCheckpoint }} /> : null}
  </CompanionWorkspaceActionsProvider>;
}

function Harness({ initial, onPhone }: { initial: NativeCompanionWorkspaceSyncState; onPhone(phone: Phone): void }) {
  const phone = usePhone(initial);
  onPhone(phone);
  return <PhoneViews phone={phone} />;
}

async function openPhone() {
  const latest = { current: null as Phone | null };
  renderWithLocalization(<Harness initial={await loadCompanionWorkspaceSyncState()} onPhone={phone => { latest.current = phone; }} />);
  const phone = () => latest.current!;
  await waitFor(() => expect(phone().flow.ready).toBe(true));
  const cardId = () => phone().flow.view.currentCard?.nodeId ?? null;
  const grade = async (rating: 1 | 3 | 4) => {
    const nodeId = cardId()!;
    act(() => phone().flow.reveal());
    await act(() => phone().handlers.handleGradeReview(rating));
    expect(phone().handlers.reviewError).toBeNull();
    return nodeId;
  };
  return { phone, cardId, grade };
}

const settle = (check: () => void) => waitFor(check, { timeout: 5000 });

async function clearRegularRound(ui: Awaited<ReturnType<typeof openPhone>>) {
  await act(async () => { await ui.phone().openDiveFlow(scope, undefined, 'review-first'); });
  expect(ui.cardId()).toBe('a');
  await ui.grade(3);
  await act(async () => { await ui.phone().openDiveFlow(scope, 'continue'); });
  await settle(() => expect(screen.getByRole('heading', { name: 'Dive Clear for Now' })).toBeVisible());
}

async function saveTargetFromMenu(date: string) {
  fireEvent.click(screen.getByRole('button', { name: 'More' }));
  fireEvent.click(screen.getByRole('button', { name: 'Deep Dive' }));
  await settle(() => expect(screen.getByRole('switch', { name: 'Deep Dive' })).toBeEnabled());
  fireEvent.click(screen.getByRole('switch', { name: 'Deep Dive' }));
  fireEvent.change(screen.getByLabelText('Target date'), { target: { value: date } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
}

it('offers Deep Dive after a date is set from the Dive menu, grades cards before they are due, and undoes the last one', async () => {
  const ui = await openPhone();
  await clearRegularRound(ui);
  const phase = ui.phone().flow.dive!.phase;
  expect(screen.queryByRole('button', { name: 'Deep Dive' })).not.toBeInTheDocument();

  await saveTargetFromMenu('2026-11-01');
  await settle(() => expect(screen.getByRole('button', { name: 'Deep Dive' })).toBeVisible());
  expect(ui.phone().flow.dive!.phase).toBe(phase);
  await expect(loadCompanionDiveTarget('dive')).resolves.toEqual({ targetDate: '2026-11-01', leadDays: 21 });

  fireEvent.click(screen.getByRole('button', { name: 'Deep Dive' }));
  await settle(() => expect(['b', 'c']).toContain(ui.cardId()));
  expect(ui.phone().flow.dive!.phase).toBe('deep');
  const first = await ui.grade(3);
  expect(reviewLogs(first)).toBe(1);
  const second = ui.cardId()!;
  expect(['b', 'c']).toContain(second);
  expect(second).not.toBe(first);
  await ui.grade(3);
  expect(ui.cardId()).toBeNull();
  await settle(() => expect(screen.getByRole('heading', { name: 'Deep Dive Complete for Today' })).toBeVisible());

  await act(() => ui.phone().handlers.handleFlowHistory('undo'));
  expect(ui.cardId()).toBe(second);
  expect(ui.phone().flow.dive!.phase).toBe('deep');
  await ui.grade(1);
  // The failed card comes back the same day: nothing is ready until its retry time.
  expect(ui.cardId()).toBeNull();
  await settle(() => expect(screen.getByRole('button', { name: 'Deep Dive' })).toBeVisible());
  fireEvent.click(screen.getByRole('button', { name: 'Deep Dive' }));
  await settle(() => expect(screen.getByText('Nothing is ready in this Dive yet.')).toBeVisible());
  vi.setSystemTime(new Date('2026-10-26T09:00:00.000Z'));
  fireEvent.click(screen.getByRole('button', { name: 'Deep Dive' }));
  await settle(() => expect(ui.cardId()).toBe(second));
});

it('replaces Deep Dive with the passed-date notice and clears the date from it', async () => {
  await saveCompanionDiveTarget('dive', { targetDate: '2026-10-25', leadDays: 21 });
  const ui = await openPhone();
  await clearRegularRound(ui);
  await settle(() => expect(screen.getByText(/target date has passed/)).toBeVisible());
  expect(screen.queryByRole('button', { name: 'Deep Dive' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Change date' }));
  await settle(() => expect(screen.getByLabelText('Target date')).toHaveValue('2026-10-25'));
  expect(screen.getByRole('switch', { name: 'Deep Dive' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  fireEvent.click(screen.getByRole('button', { name: 'Clear date' }));
  await settle(() => expect(screen.queryByText(/target date has passed/)).not.toBeInTheDocument());
  await expect(loadCompanionDiveTarget('dive')).resolves.toBeNull();
});

it('syncs the target date with desktop and rereads the checkpoint when a synced date is applied', async () => {
  const peers = await connectCompanionPeer(library);
  await peers.exchange();
  await saveCompanionDiveTarget('dive', { targetDate: '2026-11-01', leadDays: 7 });
  await peers.exchange();
  expect(readDiveTarget(peers.desktop.driver, 'dive')).toEqual({ targetDate: '2026-11-01', leadDays: 7 });

  const row = library.database.prepare("SELECT object_id FROM sync_object_state WHERE object_id LIKE '%dive_target/%'")
    .get() as { object_id: string };
  const changed = vi.fn();
  const unsubscribe = subscribeCompanionDiveTargetsChanged(changed);
  const host = await currentCompanionRequestSyncDatabaseHost();
  await host.objectApplied!({ objectType: 'setting', globalId: row.object_id, workspaceScope: { kind: 'nodes', nodeIds: [] } } as never);
  unsubscribe();
  expect(changed).toHaveBeenCalledTimes(1);
});
