// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { readDiveNode } from '../../lib/core/nodes/dive';
import { resolveDiveFlowMemberIds } from '../shared/diveMembership';
import { getDiveRepository } from '../shared/platform/desktop/diveRepository';
import { getDiveTargets } from '../shared/platform/desktop/diveTargetStore';
import { installBrowserDailyFlowRuntime } from '../shared/platform/runtime/dailyFlowBrowserRuntime';
import { installWorkspaceBrowserCommit } from '../store/workspaceBrowserCommit';
import { createBrowserLocalWorkspaceMutationRepository, installWorkspaceMutationRepository, resetWorkspaceMutationRepository } from '../store/workspaceMutationRepository';
import { createInitialWorkspaceState, useWorkspaceStore as store, WORKSPACE_STORAGE_KEY } from '../store/workspaceStore';

import { DEMO_DIVE_NODE_ID } from './demoDive';
import { resetDemoWorkspaceSnapshot } from './demoWorkspaceReset';
import { createDemoWorkspaceSnapshot, installDemoWorkspaceSnapshot } from './demoWorkspaceSnapshot';

const now = '2026-06-17T00:10:00.000Z';
const reset = () => { installWorkspaceBrowserCommit(null); installBrowserDailyFlowRuntime(null); };
beforeEach(() => {
  reset();
  installWorkspaceMutationRepository(createBrowserLocalWorkspaceMutationRepository());
  installWorkspaceBrowserCommit({ save() {} });
  store.setState(createInitialWorkspaceState(new Date(now)));
  installWorkspaceBrowserCommit(null);
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(now));
});
afterEach(() => { reset(); resetWorkspaceMutationRepository(); vi.useRealTimers(); });

const dive = () => readDiveNode(store.getState().nodesById[DEMO_DIVE_NODE_ID]);

it('offers the welcome guide as a Dive that survives a reload', async () => {
  await installDemoWorkspaceSnapshot('/en/demo/');
  expect(dive()).toMatchObject({ title: 'Welcome to Foliole', directSourceIds: ['demo-welcome-to-foliole'] });
  expect(resolveDiveFlowMemberIds(store.getState(), dive()!).length).toBeGreaterThan(1);
  await store.getState().startReviewSession(now);
  await installDemoWorkspaceSnapshot('/en/demo/');
  expect(dive()?.directSourceIds).toEqual(['demo-welcome-to-foliole']);
});

it('adds the Dive once to an older saved library and keeps a later deletion', async () => {
  const old = createDemoWorkspaceSnapshot('/en/demo/', new Date(now));
  delete old.nodesById[DEMO_DIVE_NODE_ID];
  old.nodeOrder = old.nodeOrder.filter(id => id !== DEMO_DIVE_NODE_ID);
  old.capturedWorkspaceVersion = 'demo:2026-06-25-guide-paragraph-blocks';
  old.nodesById['demo-welcome-to-foliole']!.title = 'My own title';
  await installDemoWorkspaceSnapshot('/en/demo/');
  localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ version: 0, state: old }));

  await installDemoWorkspaceSnapshot('/en/demo/');
  expect(dive()?.title).toBe('Welcome to Foliole');
  expect(store.getState().nodesById['demo-welcome-to-foliole']?.title).toBe('My own title');

  store.getState().deleteNode(DEMO_DIVE_NODE_ID);
  await vi.waitFor(() => expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toContain('"trashedNodeIds":["demo-dive-welcome"]'));
  await installDemoWorkspaceSnapshot('/en/demo/');
  expect(store.getState().trashedNodeIds).toContain(DEMO_DIVE_NODE_ID);
  expect(store.getState().nodeOrder.filter(id => id === DEMO_DIVE_NODE_ID).length).toBeLessThanOrEqual(1);
});

it('clears the Dive target date when the sample library is reset', async () => {
  await installDemoWorkspaceSnapshot('/en/demo/');
  await getDiveRepository()!.saveTarget!(DEMO_DIVE_NODE_ID, { targetDate: '2026-07-01', leadDays: 14 });
  resetDemoWorkspaceSnapshot('/en/demo/');
  expect(await getDiveRepository()!.loadTarget!(DEMO_DIVE_NODE_ID)).toBeNull();
  expect(getDiveTargets().size).toBe(0);
});
