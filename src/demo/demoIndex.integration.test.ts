// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { buildVirtualNodeResultIndex } from '../features/nodes/model/virtualNodeDetail';
import { installBrowserDailyFlowRuntime } from '../shared/platform/runtime/dailyFlowBrowserRuntime';
import { installWorkspaceBrowserCommit } from '../store/workspaceBrowserCommit';
import { createBrowserLocalWorkspaceMutationRepository, installWorkspaceMutationRepository, resetWorkspaceMutationRepository } from '../store/workspaceMutationRepository';
import { createInitialWorkspaceState, useWorkspaceStore as store, WORKSPACE_STORAGE_KEY } from '../store/workspaceStore';

import { DEMO_TOPICS_BY_LOCALE, getDemoTopicNodeId } from './demoContent';
import { DEMO_DIVE_NODE_ID } from './demoDive';
import { createDemoIndexNode, DEMO_INDEX_NODE_ID } from './demoIndex';
import { DEMO_DIVE_CAPTURED_VERSION } from './demoLocalStorage';
import { syncDemoWorkspaceSnapshotLocale } from './demoWorkspaceReset';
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
});
afterEach(() => { reset(); resetWorkspaceMutationRepository(); });

const results = () => buildVirtualNodeResultIndex(store.getState()).resultIdsByVirtualId.get(DEMO_INDEX_NODE_ID) ?? [];
const savedWithout = (ids: string[], version: string) => {
  const old = createDemoWorkspaceSnapshot('/en/demo/', new Date(now));
  for (const id of ids) delete old.nodesById[id];
  old.nodeOrder = old.nodeOrder.filter(id => !ids.includes(id));
  old.capturedWorkspaceVersion = version;
  return JSON.stringify({ version: 0, state: old });
};

it.each(Object.keys(DEMO_TOPICS_BY_LOCALE))('matches the %s cloze guide with the sample index', locale => {
  const topics = DEMO_TOPICS_BY_LOCALE[locale]!;
  const state = createDemoWorkspaceSnapshot(`/${locale}/demo/`, new Date(now));
  const ids = buildVirtualNodeResultIndex(state).resultIdsByVirtualId.get(DEMO_INDEX_NODE_ID);
  const cloze = topics.find(topic => topic.id.endsWith('cloze-create-a-test-item'))!;
  expect(ids).toContain(getDemoTopicNodeId(cloze));
  expect(ids!.length).toBeLessThan(topics.length);
});

it('adds the sample index once to an older saved library and keeps a later deletion', async () => {
  await installDemoWorkspaceSnapshot('/en/demo/');
  localStorage.setItem(WORKSPACE_STORAGE_KEY, savedWithout([DEMO_INDEX_NODE_ID, DEMO_DIVE_NODE_ID], 'demo:2026-06-25-guide-paragraph-blocks'));
  await installDemoWorkspaceSnapshot('/en/demo/');
  expect(results().length).toBeGreaterThan(0);
  expect(store.getState().nodesById[DEMO_DIVE_NODE_ID]).toBeDefined();

  store.getState().deleteNode(DEMO_INDEX_NODE_ID);
  await vi.waitFor(() => expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toContain(`"trashedNodeIds":["${DEMO_INDEX_NODE_ID}"]`));
  await installDemoWorkspaceSnapshot('/en/demo/');
  expect(store.getState().trashedNodeIds).toContain(DEMO_INDEX_NODE_ID);
});

it('does not bring back a Dive removed for good while adding the index', async () => {
  await installDemoWorkspaceSnapshot('/en/demo/');
  localStorage.setItem(WORKSPACE_STORAGE_KEY, savedWithout([DEMO_INDEX_NODE_ID, DEMO_DIVE_NODE_ID], DEMO_DIVE_CAPTURED_VERSION));
  await installDemoWorkspaceSnapshot('/en/demo/');
  expect(store.getState().nodesById[DEMO_INDEX_NODE_ID]).toBeDefined();
  expect(store.getState().nodesById[DEMO_DIVE_NODE_ID]).toBeUndefined();
});

it('follows the locale until the visitor renames the sample index', async () => {
  await installDemoWorkspaceSnapshot('/en/demo/');
  syncDemoWorkspaceSnapshotLocale('/zh-hans/demo/');
  expect(store.getState().nodesById[DEMO_INDEX_NODE_ID]).toMatchObject({ title: '挖空', virtualFilter: createDemoIndexNode('zh-hans', now).virtualFilter });
  await store.getState().updateNodeTitle(DEMO_INDEX_NODE_ID, 'Mine');
  syncDemoWorkspaceSnapshotLocale('/en/demo/');
  expect(store.getState().nodesById[DEMO_INDEX_NODE_ID]?.title).toBe('Mine');
});
