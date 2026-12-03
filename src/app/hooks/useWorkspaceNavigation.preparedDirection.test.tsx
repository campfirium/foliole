import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { installTopicImagePreparer } from '../../shared/lib/documents/topicImagePreparation';
import { getRuntimeInvoke } from '../../shared/platform/runtimeInvoke';
import { loadWorkspaceNodeDocument } from '../../store/workspaceNodeDocumentLoader';
import { resetWorkspaceNodeDocumentPrefetchForTest } from '../../store/workspaceNodeDocumentPrefetch';
import { isNodeDocumentLoaded } from '../../store/workspaceRendererBoundary';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { useWorkspaceNavigation } from './useWorkspaceNavigation';
import { navigationTestNodes, resetWorkspaceNavigationTestState } from './useWorkspaceNavigation.testSupport';

vi.mock('../../shared/platform/runtimeInvoke', () => ({ getRuntimeInvoke: vi.fn() }));

const IDS = ['first', 'second', 'current'];
const body = (nodeId: string) => ({ content: `${nodeId} body`, hideTitleHeading: false, kind: 'topic', reveal: null, virtualFilter: null });

function setup() {
  const reads = new Map<string, () => void>();
  vi.mocked(getRuntimeInvoke).mockReturnValue(vi.fn((command: string, args: { nodeId: string }) =>
    command === 'load_node_document'
      ? new Promise((resolve) => { reads.set(args.nodeId, () => resolve(body(args.nodeId))); })
      : Promise.resolve(null)) as never);
  useWorkspaceStore.setState({
    ...useWorkspaceStore.getState(),
    activeNodeId: 'current',
    navigation: { backStack: ['first', 'second'], forwardStack: [] },
    nodeOrder: IDS,
    nodesById: Object.fromEntries(IDS.map((id) => [id, {
      ...navigationTestNodes['node-1'], id, title: id, hasContent: true, hasReveal: false,
      content: id === 'current' ? 'current body' : ''
    }])),
    trashedNodeIds: []
  });
  const store = useWorkspaceStore.getState();
  const { result } = renderHook(() => useWorkspaceNavigation({
    activeNodeContent: 'current body', activeNodeId: 'current', activeNodeParentId: null,
    backStackSize: 2, closeContextMenu: vi.fn(), editorRef: { current: null },
    flushPendingEditorDraft: vi.fn(), flushPendingEditorDraftImmediately: async () => true,
    forwardStackSize: 0, goBack: store.goBack, goForward: store.goForward, goToParent: store.goToParent,
    jumpToAncestorNode: vi.fn(() => null), nodesById: store.nodesById, openNode: store.openNode, saveActiveNodeView: vi.fn()
  }));
  return { navigation: result.current, reads };
}

const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const active = () => useWorkspaceStore.getState().activeNodeId;

beforeEach(() => {
  vi.useFakeTimers();
  resetWorkspaceNodeDocumentPrefetchForTest();
  resetWorkspaceNavigationTestState();
});

afterEach(() => {
  installTopicImagePreparer(null);
  vi.useRealTimers();
});

it('keeps the current topic on screen until the body behind Back is ready', async () => {
  const { navigation, reads } = setup();
  navigation.handleGoBack();
  await settle(50);
  expect(active()).toBe('current');

  reads.get('second')!();
  await settle();
  expect(active()).toBe('second');
  expect(isNodeDocumentLoaded(useWorkspaceStore.getState().nodesById.second)).toBe(true);
});

it('goes back with the loading state when the body takes too long', async () => {
  const { navigation } = setup();
  navigation.handleGoBack();
  await settle(1000);
  expect(active()).toBe('second');
});

it('moves two steps when Back is pressed again while the first body is loading', async () => {
  const { navigation, reads } = setup();
  navigation.handleGoBack();
  await settle(50);
  navigation.handleGoBack();
  await settle(50);
  reads.get('first')!();
  await settle();
  expect(active()).toBe('first');
  expect(useWorkspaceStore.getState().navigation.forwardStack).toEqual(['second', 'current']);
});

it('drops a waiting Back when the user opens another topic', async () => {
  const { navigation, reads } = setup();
  navigation.handleGoBack();
  await settle(50);
  navigation.handleSelectNode('first');
  await settle();
  reads.get('first')!();
  await settle();
  reads.get('second')!();
  await settle(1000);
  expect(active()).toBe('first');
});

it.each(['Back', 'a list click'])('waits for the first images of the topic behind %s', async (entry) => {
  let releaseImages = () => {};
  installTopicImagePreparer(() => new Promise<void>((resolve) => { releaseImages = resolve; }));
  const { navigation, reads } = setup();
  if (entry === 'Back') navigation.handleGoBack();
  else navigation.handleSelectNode('second');
  await settle();
  reads.get('second')!();
  await settle(50);
  expect(active()).toBe('current');

  releaseImages();
  await settle();
  expect(active()).toBe('second');
});

it.each(['Back', 'a list click'])('keeps a body that was read ahead of time when opening it with %s', async (entry) => {
  const prepareImages = vi.fn(async () => {});
  installTopicImagePreparer(prepareImages);
  const { navigation, reads } = setup();
  const readAhead = loadWorkspaceNodeDocument('second', {});
  await settle();
  reads.get('second')!();
  await readAhead;

  if (entry === 'Back') navigation.handleGoBack();
  else navigation.handleSelectNode('second');
  await settle();
  expect(prepareImages).toHaveBeenCalledWith('second body');
  expect(active()).toBe('second');
  expect(isNodeDocumentLoaded(useWorkspaceStore.getState().nodesById.second)).toBe(true);
});
