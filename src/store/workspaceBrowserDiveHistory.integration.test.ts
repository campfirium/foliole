// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { DIVE_NODE_FILTER } from '../../lib/core/nodes/dive';
import { installBrowserDiveRepository } from '../shared/platform/desktop/diveRepository';
import { installBrowserDiveTargets } from '../shared/platform/desktop/diveTargetStore';
import { emptyBrowserDailyFlow } from '../shared/platform/runtime/browserDailyFlowState';
import { installBrowserDailyFlowRuntime } from '../shared/platform/runtime/dailyFlowBrowserRuntime';

import { installBrowserWorkspace } from './installBrowserWorkspace';
import { installWorkspaceBrowserCommit } from './workspaceBrowserCommit';
import { createEmptyReviewSession } from './workspaceReviewReading';
import { createInitialWorkspaceState, useWorkspaceStore as store } from './workspaceStore';

const now = '2026-10-28T08:00:00.000Z';
const scope = { id: 'dive', topicIds: ['one', 'two', 'three'] };
const state = () => store.getState();
const current = () => state().reviewSession.currentNodeId;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(now));
  localStorage.clear();
  const node = (id: string, extra = {}) => ({ id, kind: 'topic', parentNodeId: null, title: id, content: `Body ${id}`,
    reveal: null, review: null, createdAt: now, updatedAt: now, ...extra });
  const nodes = [node('outside'), ...scope.topicIds.map(id => node(id)),
    node('dive', { kind: 'folder', content: '', virtualFilter: DIVE_NODE_FILTER, manualChildOrder: scope.topicIds })];
  store.setState({ ...createInitialWorkspaceState(new Date(now)), browserDailyFlow: emptyBrowserDailyFlow(),
    libraryScope: 'browser-workspace', nodeOrder: nodes.map(entry => entry.id),
    nodesById: Object.fromEntries(nodes.map(entry => [entry.id, entry])) as never, reviewSession: createEmptyReviewSession() });
  installBrowserWorkspace(store, localStorage, state());
  await state().startReviewSession(now);
  await state().startReviewSession(now, { dive: scope });
});
afterEach(() => {
  vi.useRealTimers();
  installWorkspaceBrowserCommit(null);
  installBrowserDailyFlowRuntime(null);
  installBrowserDiveRepository(null);
  installBrowserDiveTargets(null);
});

it.each([
  ['read', () => state().readReviewTopic(now)],
  ['later', () => state().postponeReviewTopic(now)],
  ['soon', () => state().revisitReviewTopicSoon(now)],
  ['dismiss', () => state().dismissReviewTopic(now)],
  ['postpone', () => state().setReviewTopicDelay(current()!, 2, now)]
] as const)('undoes and redoes %s inside a Dive', async (_name, act) => {
  const first = current();
  const reading = state().nodesById[first!]!.reading ?? null;
  expect(await act()).toBe(true);
  const second = current();
  const handled = state().nodesById[first!]!.reading ?? null;
  expect(second).not.toBe(first);
  expect(await state().undoWorkspaceAction()).toBe(true);
  await vi.waitFor(() => expect(current()).toBe(first));
  expect(state().nodesById[first!]!.reading ?? null).toEqual(reading);
  expect(state().reviewSession.dive).toMatchObject({ id: 'dive', phase: 'initial', stop: null });
  await vi.waitFor(() => expect(state().appActionHistory.applying).toBeNull());
  expect(await state().redoWorkspaceAction()).toBe(true);
  await vi.waitFor(() => expect(current()).toBe(second));
  expect(state().nodesById[first!]!.reading ?? null).toEqual(handled);
  await vi.waitFor(() => expect(state().appActionHistory.applying).toBeNull());
  expect(await state().readReviewTopic(now)).toBe(true);
});

it('undoes the last Topic of a part from its checkpoint', async () => {
  let last: string | null = null;
  while (current()) {
    last = current();
    expect(await state().readReviewTopic(now)).toBe(true);
  }
  expect(state().reviewSession.dive?.stop).toBe('finished');
  expect(await state().undoWorkspaceAction()).toBe(true);
  await vi.waitFor(() => expect(current()).toBe(last));
  expect(state().reviewSession.dive?.stop).toBeNull();
});

it.each([
  ['dismissed', () => state().dismissNode(current()!, now)],
  ['shelved', () => state().shelveNode(current()!, now)]
] as const)('leaves the current Dive Topic once it is %s from a menu', async (_name, act) => {
  const first = current();
  expect(act()).toBe(true);
  await vi.waitFor(() => expect(current()).not.toBe(first));
  expect(state().reviewSession.dive).toMatchObject({ id: 'dive', stop: null });
});
