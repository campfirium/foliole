// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { DIVE_NODE_FILTER } from '../../lib/core/nodes/dive';
import { emptyBrowserDailyFlow } from '../shared/platform/runtime/browserDailyFlowState';
import { installBrowserDailyFlowRuntime } from '../shared/platform/runtime/dailyFlowBrowserRuntime';
import { loadDailyFlowViewRuntime } from '../shared/platform/runtime/dailyFlowRuntimeRepository';

import { installBrowserWorkspace } from './installBrowserWorkspace';
import { installWorkspaceBrowserCommit } from './workspaceBrowserCommit';
import { createEmptyReviewSession } from './workspaceReviewReading';
import { createInitialWorkspaceState, useWorkspaceStore as store } from './workspaceStore';

const now = '2026-10-28T08:00:00.000Z';
const scope = { id: 'dive', topicIds: ['source', 'child'] };
beforeEach(() => {
  installWorkspaceBrowserCommit(null);
  installBrowserDailyFlowRuntime(null);
  localStorage.clear();
  const node = (id: string, parentNodeId: string | null, extra = {}) => ({ id, kind: 'topic', parentNodeId, title: id,
    content: `Body ${id}`, reveal: null, review: null, createdAt: now, updatedAt: now, ...extra });
  const nodes = [node('outside', null), node('source', null), node('child', 'source'),
    node('dive', null, { kind: 'folder', content: '', virtualFilter: DIVE_NODE_FILTER, manualChildOrder: ['source'] })];
  store.setState({ ...createInitialWorkspaceState(new Date(now)), browserDailyFlow: emptyBrowserDailyFlow(),
    libraryScope: 'browser-workspace', nodeOrder: nodes.map(entry => entry.id),
    nodesById: Object.fromEntries(nodes.map(entry => [entry.id, entry])) as never, reviewSession: createEmptyReviewSession() });
  installBrowserWorkspace(store, localStorage, store.getState());
});
afterEach(() => { installWorkspaceBrowserCommit(null); installBrowserDailyFlowRuntime(null); });

it('stays inside the Dive when the current topic is dismissed', async () => {
  await store.getState().startReviewSession(now);
  await store.getState().startReviewSession(now, { dive: scope });
  const first = store.getState().reviewSession.currentNodeId!;
  expect(await store.getState().dismissReviewTopic(now)).toBe(true);
  await vi.waitFor(() => expect(store.getState().reviewSession.currentNodeId).not.toBe(first));
  expect(store.getState().reviewSession.dive?.id).toBe('dive');
  expect(scope.topicIds).toContain(store.getState().reviewSession.currentNodeId);
});

it('reads only the Dive to its checkpoint, then returns to the daily Flow', async () => {
  await store.getState().startReviewSession(now);
  expect(await store.getState().startReviewSession(now, { dive: scope })).toBe(true);
  const read: string[] = [];
  while (store.getState().reviewSession.currentNodeId) {
    read.push(store.getState().reviewSession.currentNodeId!);
    expect(await store.getState().readReviewTopic(now)).toBe(true);
  }
  expect(read.sort()).toEqual(['child', 'source']);
  expect(store.getState().reviewSession.dive?.stop).toBe('finished');
  const session = store.getState().reviewSession;
  const view = await loadDailyFlowViewRuntime({ now, mode: 'recommended', includeEntries: true,
    dive: { id: 'dive', mode: session.dive!.mode, phase: session.dive!.phase, position: session.dive!.position,
      limit: session.dive!.limit, currentNodeId: null, revisitIds: [], stopped: true } }, session, store.getState().nodesById);
  expect(view.view.status).toBe('ready');
  installBrowserWorkspace(store, localStorage);
  expect(store.getState().reviewSession.dive?.stop).toBe('finished');
  expect(await store.getState().startReviewSession(now, { returnFromDive: true })).toBe(true);
  expect(store.getState().reviewSession.currentNodeId).toBe('outside');
});
