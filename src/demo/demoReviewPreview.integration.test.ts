// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { installBrowserDailyFlowRuntime } from '../shared/platform/runtime/dailyFlowBrowserRuntime';
import { openDemoReviewPreview } from '../store/demoReviewPreview';
import { installWorkspaceBrowserCommit } from '../store/workspaceBrowserCommit';
import { createBrowserLocalWorkspaceMutationRepository, installWorkspaceMutationRepository, resetWorkspaceMutationRepository } from '../store/workspaceMutationRepository';
import { createInitialWorkspaceState, useWorkspaceStore as store, WORKSPACE_STORAGE_KEY } from '../store/workspaceStore';

import { DEMO_DIVE_NODE_ID } from './demoDive';
import { installDemoWorkspaceSnapshot } from './demoWorkspaceSnapshot';

// Local midday keeps the test on the same review day in every time zone.
const now = new Date(2026, 5, 17, 12, 10).toISOString();
const laterToday = new Date(2026, 5, 17, 12, 20).toISOString();
const nextDay = new Date(2026, 5, 18, 12, 10).toISOString();
const reset = () => { installWorkspaceBrowserCommit(null); installBrowserDailyFlowRuntime(null); };
beforeEach(async () => {
  reset();
  installWorkspaceMutationRepository(createBrowserLocalWorkspaceMutationRepository());
  installWorkspaceBrowserCommit({ save() {} });
  store.setState(createInitialWorkspaceState(new Date(now)));
  installWorkspaceBrowserCommit(null);
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(now));
  await installDemoWorkspaceSnapshot('/en/demo/');
});
afterEach(() => { reset(); resetWorkspaceMutationRepository(); vi.useRealTimers(); });

const node = (id: string) => store.getState().nodesById[id]!;
async function createFutureItem() {
  const id = await store.getState().createChildNode('demo-welcome-to-foliole', 'The capital of France is [...]', 'item');
  store.setState(state => ({ nodesById: { ...state.nodesById, [id!]: { ...state.nodesById[id!]!, reveal: 'Paris' } } }));
  // The edit above refreshes Flow in the background.
  await vi.waitFor(() => expect(store.getState().browserDailyFlow?.state?.invalidated ?? 0).toBe(0));
  expect(Date.parse(node(id!).review!.due)).toBeGreaterThan(Date.parse(now));
  return id!;
}
async function expectShownAndGraded(id: string, at: string) {
  expect(await openDemoReviewPreview(store, id, at)).toBe(true);
  expect(store.getState().reviewSession).toMatchObject({ currentNodeId: id, isAnswerRevealed: false });
  expect(store.getState().activeNodeId).toBe(id);
  store.getState().revealReviewAnswer();
  expect(await store.getState().gradeReviewCard(3, at)).toBe(true);
  expect(Date.parse(node(id).review!.due)).toBeGreaterThan(Date.parse(at));
  expect(node(id).review!.lastReviewAt).toBe(at);
  expect(store.getState().reviewSession.currentNodeId).not.toBe(id);
}

it('shows a new Item in Flow before its day, and grading schedules it as usual', async () => {
  const id = await createFutureItem();
  await expectShownAndGraded(id, now);
  expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toContain(node(id).review!.due);
});

it('shows a formula Item', async () => {
  const rect = { x: 0.2, y: 0.2, width: 0.4, height: 0.4 };
  const id = await store.getState().createFormulaClozeNode('demo-welcome-to-foliole', {
    display: 'block', formulaRange: { from: 0, to: 9 }, formulaSource: '$$\na=b\n$$', occurrenceKey: 'block:0:9:a=b',
    selection: { algorithm: 'katex-dom-leaf-v1', fallbackRect: rect, leaves: [{ path: [0], structureFingerprint: 's', textFingerprint: 't' }] }
  }, { promptContent: '$$\na=b\n$$', revealContent: '$$\na=b\n$$' });
  expect(Date.parse(node(id!).review!.due)).toBeGreaterThan(Date.parse(now));
  await expectShownAndGraded(id!, now);
});

it('shows an Item again after it was already graded today', async () => {
  const id = await createFutureItem();
  await expectShownAndGraded(id, now);
  await expectShownAndGraded(id, laterToday);
});

it('interrupts a running Flow and returns to the same place', async () => {
  const id = await createFutureItem();
  await store.getState().startReviewSession(now);
  const interrupted = store.getState().reviewSession.currentNodeId;
  expect(interrupted).not.toBe(id);
  await expectShownAndGraded(id, now);
  expect(store.getState().reviewSession).toMatchObject({ currentNodeId: interrupted, completedAt: null });
  expect(store.getState().reviewSession.cycle?.clearedAt).toBeNull();
});

it('shows the Item when Flow was last opened on an earlier day', async () => {
  const id = await createFutureItem();
  await store.getState().startReviewSession(now);
  await expectShownAndGraded(id, nextDay);
});

it('leaves a Dive and the reading only mode', async () => {
  const id = await createFutureItem();
  await store.getState().startReviewSession(now, { dive: { id: DEMO_DIVE_NODE_ID, topicIds: ['demo-welcome-to-foliole'] } });
  expect(store.getState().reviewSession.dive).toBeTruthy();
  await store.getState().setReviewSessionMode('reading-only', now);
  store.setState({ reviewSessionMode: 'reading-only', reviewSessionModeExpiresAt: nextDay });
  await expectShownAndGraded(id, now);
  expect(store.getState().reviewSession.dive).toBeFalsy();
  expect(store.getState().reviewSessionMode).toBe('recommended');
});

it('changes nothing when Flow cannot show the Item', async () => {
  const id = await createFutureItem();
  store.getState().deleteNode(id);
  await vi.waitFor(() => expect(node(id).deletedAt).toBeTruthy());
  const before = node(id);
  expect(await openDemoReviewPreview(store, id, now)).toBe(false);
  expect(node(id)).toEqual(before);
});
