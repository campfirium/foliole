// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let tempRoot = '';
let releaseBody: () => void = () => {};
let bodyGate: Promise<void> = Promise.resolve();
let flowOpens = 0;
vi.mock('../../electron/deviceAnchorStore.js', () => ({
  loadDesktopLibraryWriterBinding: (libraryPath: string) => ({ deviceAnchor: 'prepared-flow', libraryPath })
}));
vi.mock('../../electron/ipc/paths.js', () => ({ resolveAppPaths: () => ({ app_data_dir: tempRoot,
  app_cache_dir: path.join(tempRoot, 'cache'), app_config_dir: path.join(tempRoot, 'config'), app_log_dir: path.join(tempRoot, 'logs') }) }));
vi.mock('../shared/platform/runtimeInvoke', () => ({ getRuntimeInvoke: () => async (command: string, args: unknown) => {
  const { openDesktopDailyFlow, commitDesktopDailyFlow } = await import('../../electron/database/dailyFlow');
  if (command === 'load_node_learning') {
    const { readWorkspaceNodeLearning } = await import('../../lib/core/database/workspaceNodeLearning');
    return readWorkspaceNodeLearning(openDatabaseConnection().driver, (args as { nodeIds: string[] }).nodeIds);
  }
  if (command === 'open_daily_flow') {
    const opened = await openDesktopDailyFlow(args);
    flowOpens += 1;
    return opened;
  }
  if (command === 'commit_daily_flow') return commitDesktopDailyFlow(args);
  if (command === 'load_node_document') {
    await bodyGate;
    return { content: `${(args as { nodeId: string }).nodeId} body`, hideTitleHeading: false, kind: bodyKind, reveal: null, virtualFilter: null };
  }
  return null;
} }));

import { closeDatabaseConnection, openDatabaseConnection } from '../../electron/database/connection';
import { initializeDatabase } from '../../electron/database/migrate';
import { upsertNodeSnapshot } from '../../electron/database/nodeMutations';
import { createLocalReviewSchedulerAdapter } from '../features/review/model/localReviewSchedulerAdapter';
import { installTopicImagePreparer } from '../shared/lib/documents/topicImagePreparation';

import { resetWorkspaceNodeDocumentPrefetchForTest } from './workspaceNodeDocumentPrefetch';
import { isNodeDocumentLoaded } from './workspaceRendererBoundary';
import { useWorkspaceStore } from './workspaceStore';
import { createWorkspaceReviewActions } from './workspaceStoreReviewActions';
import { createQaNode, createWorkspaceFixture } from './workspaceStoreReviewActions.test-support';

const now = '2026-10-26T08:00:00.000Z';
let bodyKind: 'item' | 'topic' = 'topic';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-prepared-flow-'));
  initializeDatabase();
  resetWorkspaceNodeDocumentPrefetchForTest();
  bodyGate = Promise.resolve();
});
afterEach(async () => {
  installTopicImagePreparer(null);
  releaseBody();
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

async function startFlow(kind: 'item' | 'topic') {
  bodyKind = kind;
  const nodes = ['first', 'second'].map(id => ({ ...createQaNode(id, now), kind, content: `${id} body`,
    ...(kind === 'topic' ? { review: null, reveal: null } : {}) }));
  for (const node of nodes) upsertNodeSnapshot({ nodeId: node.id, title: node.title, kind: node.kind,
    parentNodeId: null, content: node.content, reveal: node.reveal, review: node.review ?? null,
    isTitleManual: true, anchorLink: null, position: 0, createdAt: node.createdAt, updatedAt: node.updatedAt });
  const { activeNodeId, nodeOrder, nodesById, trashedNodeIds, reviewSession, appActionHistory } = createWorkspaceFixture(nodes);
  useWorkspaceStore.setState({ activeNodeId, nodeOrder, nodesById, trashedNodeIds, reviewSession, appActionHistory,
    ...createWorkspaceReviewActions(useWorkspaceStore.setState, useWorkspaceStore.getState, createLocalReviewSchedulerAdapter()) });
  expect(await useWorkspaceStore.getState().startReviewSession(now)).toBeTruthy();
  const current = useWorkspaceStore.getState().reviewSession.currentNodeId!;
  const next = current === 'first' ? 'second' : 'first';
  return { current, next };
}

async function unloadAndHoldBody(nodeId: string) {
  resetWorkspaceNodeDocumentPrefetchForTest();
  bodyGate = new Promise<void>(resolve => { releaseBody = resolve; });
  const state = useWorkspaceStore.getState();
  const opensBefore = flowOpens;
  useWorkspaceStore.setState({ nodesById: { ...state.nodesById,
    [nodeId]: { ...state.nodesById[nodeId]!, content: '', hasContent: true, reveal: null, hasReveal: false } } });
  // Any topic change makes an open Flow check for a newer queue; let that finish before the action under test.
  await vi.waitFor(() => expect(flowOpens).toBeGreaterThan(opensBefore));
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(isNodeDocumentLoaded(useWorkspaceStore.getState().nodesById[nodeId])).toBe(false);
}

function recordSwitches() {
  const loadedAtSwitch: boolean[] = [];
  const stop = useWorkspaceStore.subscribe((state, previous) => {
    if (state.activeNodeId !== previous.activeNodeId) {
      loadedAtSwitch.push(isNodeDocumentLoaded(state.nodesById[state.activeNodeId!]));
    }
  });
  return { loadedAtSwitch, stop };
}

const advance = {
  topic: () => useWorkspaceStore.getState().readReviewTopic(now),
  item: () => {
    useWorkspaceStore.getState().revealReviewAnswer();
    return useWorkspaceStore.getState().gradeReviewCard(3, now);
  }
};

it.each(['topic', 'item'] as const)('keeps the current %s until the next Flow body is ready', async kind => {
  const { current, next } = await startFlow(kind);
  await unloadAndHoldBody(next);
  const switches = recordSwitches();
  const advancing = advance[kind]();
  await new Promise(resolve => setTimeout(resolve, 100));
  expect(useWorkspaceStore.getState().activeNodeId).toBe(current);
  releaseBody();
  expect(await advancing).toBe(true);
  switches.stop();
  expect(useWorkspaceStore.getState().activeNodeId).toBe(next);
  expect(useWorkspaceStore.getState().reviewSession.currentNodeId).toBe(next);
  expect(switches.loadedAtSwitch).toEqual([true]);
});

it('advances with the loading state when the next body stays slow', async () => {
  const { next } = await startFlow('topic');
  await unloadAndHoldBody(next);
  const switches = recordSwitches();
  expect(await advance.topic()).toBe(true);
  switches.stop();
  expect(useWorkspaceStore.getState().activeNodeId).toBe(next);
  expect(switches.loadedAtSwitch).toEqual([false]);
});

it('enters Flow only once its first body is ready', async () => {
  const { current, next } = await startFlow('topic');
  useWorkspaceStore.setState({ activeNodeId: next });
  await unloadAndHoldBody(current);
  const switches = recordSwitches();
  const entering = useWorkspaceStore.getState().startReviewSession(now);
  await new Promise(resolve => setTimeout(resolve, 100));
  expect(useWorkspaceStore.getState().activeNodeId).toBe(next);
  releaseBody();
  expect(await entering).toBeTruthy();
  switches.stop();
  expect(useWorkspaceStore.getState().activeNodeId).toBe(current);
  expect(switches.loadedAtSwitch).toEqual([true]);
});

it('keeps the current topic until the first images of the next one are ready', async () => {
  const { current, next } = await startFlow('topic');
  await unloadAndHoldBody(next);
  releaseBody();
  let releaseImages = () => {};
  const prepare = vi.fn(() => new Promise<void>(resolve => { releaseImages = resolve; }));
  installTopicImagePreparer(prepare);
  const advancing = advance.topic();
  await vi.waitFor(() => expect(prepare).toHaveBeenCalledWith(`${next} body`));
  expect(useWorkspaceStore.getState().activeNodeId).toBe(current);
  releaseImages();
  expect(await advancing).toBe(true);
  expect(useWorkspaceStore.getState().activeNodeId).toBe(next);
});

it('shows the loaded body after the wait limit even when images never finish', async () => {
  const { next } = await startFlow('topic');
  await unloadAndHoldBody(next);
  releaseBody();
  installTopicImagePreparer(() => new Promise(() => {}));
  const switches = recordSwitches();
  expect(await advance.topic()).toBe(true);
  switches.stop();
  expect(switches.loadedAtSwitch).toEqual([true]);
});
