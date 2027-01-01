import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { FeedItemWithLibraryMatch } from '../../../lib/platform/nativeFeedContract';
import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { makeFeedModeValue, makeItem } from './feed/feedMode.testSupport';
import { closeFeedView, openFeedManagement } from './feed/feedViewStore';
import { WorkspaceRightSidebarAssistantPanel } from './WorkspaceRightSidebarAssistantPanel';
import {
  createAssistantPanelNode as createNode,
  createAssistantPanelThread,
  createReadyAssistantStatus
} from './WorkspaceRightSidebarAssistantPanel.testUtils';

const assistantRuntime = vi.hoisted(() => ({
  listAssistantThreadIndex: vi.fn(),
  listAssistantThreadMessages: vi.fn(),
  loadAssistantStatus: vi.fn(),
  removeAssistantThreadFromHistory: vi.fn(),
  sendAssistantMessage: vi.fn(),
  subscribeAssistantTurnEvents: vi.fn()
}));
const feedMode = vi.hoisted(() => ({ value: null as unknown }));
const feedRepository = vi.hoisted(() => ({ getItemByTopic: vi.fn() }));
const openFeedPost = vi.hoisted(() => vi.fn());

vi.mock('../../shared/platform/assistantRuntime', () => assistantRuntime);
vi.mock('../../shared/platform/desktop/feedRepository', () => ({ getFeedRepository: () => feedRepository }));
vi.mock('./feed/FeedModeContext', () => ({ useFeedMode: () => feedMode.value }));
vi.mock('./feed/feedViewStore', async (importOriginal) => ({ ...await importOriginal<object>(), openFeedPost }));

beforeEach(() => {
  vi.clearAllMocks();
  act(closeFeedView);
  feedMode.value = null;
  window.localStorage.clear();
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.folioleAideEnabled, 'true');
  assistantRuntime.loadAssistantStatus.mockResolvedValue(createReadyAssistantStatus());
  assistantRuntime.listAssistantThreadIndex.mockResolvedValue([]);
  assistantRuntime.listAssistantThreadMessages.mockResolvedValue([]);
  assistantRuntime.subscribeAssistantTurnEvents.mockReturnValue(() => undefined);
  assistantRuntime.sendAssistantMessage.mockResolvedValue({
    message: { text: 'Answer', threadId: 'thread-new', turnId: 'turn-1' }, provider: 'codex-app-server', state: 'ready'
  });
});

function makePost(overrides: Partial<FeedItemWithLibraryMatch> = {}): FeedItemWithLibraryMatch {
  return {
    ...makeItem(), autoFullText: false, content: 'Body', fetchedHere: true, readwiseNodeId: null, scrollRatio: null,
    updatedAt: '2026-12-08T10:00:00.000Z', ...overrides
  };
}

function readInFeed(post: FeedItemWithLibraryMatch) {
  const reader = { getContent: () => 'Alpha Beta Gamma', getSelection: () => ({ from: 6, to: 10 }) };
  feedMode.value = { ...makeFeedModeValue(), current: post, readerRef: { current: reader } };
}

// The library keeps its own open Topic behind Feed, with its own editor and selection.
function renderPanel(nodes: Record<string, ReturnType<typeof createNode>> = {}, trashedNodeIds: string[] = []) {
  const onSelectNode = vi.fn();
  renderWithLocalization(
    <WorkspaceRightSidebarAssistantPanel
      activeNodeId={null}
      editorAdapterRef={{ current: { getContent: () => 'Library text', getSelection: () => ({ from: 0, to: 7 }) } as never }}
      nodesById={{ 'node-1': createNode({ id: 'node-1' }), ...nodes }}
      onSelectNode={onSelectNode}
      trashedNodeIds={trashedNodeIds}
    />
  );
  return { onSelectNode };
}

async function send() {
  fireEvent.change(await screen.findByLabelText('Foliole Aide message'), { target: { value: 'Explain this' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(assistantRuntime.sendAssistantMessage).toHaveBeenCalled());
  return assistantRuntime.sendAssistantMessage.mock.calls[0]![0];
}

it('links the post being read in Feed, with the text selected in it', async () => {
  readInFeed(makePost());
  const { onSelectNode } = renderPanel();
  const tag = await screen.findByRole('button', { name: 'Open material: Local-first storage' });
  expect(tag).toHaveTextContent('This material');
  fireEvent.click(tag);
  expect(onSelectNode).not.toHaveBeenCalled();
  expect(openFeedPost).not.toHaveBeenCalled();
  expect(await send()).toMatchObject({
    openingLocation: { nodeId: 'node-feed-1', type: 'node' },
    workspaceContext: {
      activeNodeId: 'node-feed-1',
      conversationMaterials: [{ nodeId: 'node-feed-1', title: 'Local-first storage' }],
      scope: 'node',
      selection: { text: 'Beta' }
    }
  });
});

it('links the library Topic of a post that is already in the library', async () => {
  readInFeed(makePost({ readwiseNodeId: 'node-readwise' }));
  renderPanel({ 'node-readwise': createNode({ id: 'node-readwise', title: 'Imported copy' }) });
  expect(await send()).toMatchObject({ workspaceContext: {
    activeNodeId: 'node-readwise', conversationMaterials: [{ nodeId: 'node-readwise', title: 'Imported copy' }]
  } });
});

it('links the post itself while its Topic is in the trash', async () => {
  readInFeed(makePost({ libraryState: 'trash' }));
  renderPanel({ 'node-feed-1': createNode({ id: 'node-feed-1', title: 'Old copy' }) }, ['node-feed-1']);
  expect(await send()).toMatchObject({ workspaceContext: {
    activeNodeId: 'node-feed-1', conversationMaterials: [{ nodeId: 'node-feed-1', title: 'Local-first storage' }]
  } });
});

it('links nothing while the subscription page is open', async () => {
  act(() => openFeedManagement());
  readInFeed(makePost());
  renderPanel();
  expect((await send()).openingLocation).toEqual({ type: 'workspace' });
});

it('names and reopens the post a saved conversation is about after Feed is closed', async () => {
  assistantRuntime.listAssistantThreadIndex.mockResolvedValue([
    createAssistantPanelThread({ location: { nodeId: 'node-feed-2', type: 'node' } })
  ]);
  feedRepository.getItemByTopic.mockResolvedValue(makePost({ id: 'item-2', title: 'An older post', topicNodeId: 'node-feed-2' }));
  const { onSelectNode } = renderPanel();
  fireEvent.click(await screen.findByRole('button', { name: 'Open material: An older post' }));
  expect(openFeedPost).toHaveBeenCalledWith(expect.objectContaining({ itemId: 'item-2', sourceId: 's1' }));
  expect(onSelectNode).not.toHaveBeenCalled();
});
