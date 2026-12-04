import { expect, it } from 'vitest';

import { threadMessagesToAssistantMessages } from './workspaceRightSidebarAssistantMessageModel';
import { createAssistantPanelNode as createNode } from './WorkspaceRightSidebarAssistantPanel.testUtils';
import {
  createFailedMessageAction,
  createReadyMessageAction,
  createStreamingMessageAction,
  messageCacheReducer,
  resolveAssistantLocation
} from './workspaceRightSidebarAssistantPanelModel';

it('uses concrete Foliole nodes as assistant thread locations', () => {
  const nodesById = {
    anchor: createNode({
      anchorLink: { id: 'anchor-1', kind: 'highlight' },
      id: 'anchor',
      parentNodeId: 'topic',
      title: 'Anchor'
    }),
    folder: createNode({ id: 'folder', kind: 'folder', title: 'Folder' }),
    inbox: createNode({ id: 'inbox', kind: 'folder', specialKind: 'inbox', title: 'Inbox' }),
    topic: createNode({ id: 'topic', title: 'Topic' })
  };

  expect(resolveAssistantLocation('topic', nodesById)).toEqual({ nodeId: 'topic', type: 'node' });
  expect(resolveAssistantLocation('folder', nodesById)).toEqual({ nodeId: 'folder', type: 'node' });
  expect(resolveAssistantLocation('inbox', nodesById)).toEqual({ nodeId: 'inbox', type: 'node' });
  expect(resolveAssistantLocation('anchor', nodesById)).toEqual({ nodeId: 'anchor', type: 'node' });
});

it('falls back to workspace when there is no active node', () => {
  expect(resolveAssistantLocation(null, {})).toEqual({ type: 'workspace' });
  expect(resolveAssistantLocation('missing', {})).toEqual({ type: 'workspace' });
});

it('removes cached local messages for a deleted history thread', () => {
  const state = messageCacheReducer({}, {
    key: 'thread-1',
    message: { id: 'message-1', role: 'assistant', state: 'ready', text: 'Cached answer' },
    type: 'append'
  });

  expect(messageCacheReducer(state, { key: 'thread-1', type: 'delete' })).toEqual({});
});

it('keeps process messages beside the reply while streaming, on completion and on failure', () => {
  const progress = ['Looking.'];
  expect(createStreamingMessageAction('t', 'a', 'Part', progress).message).toMatchObject({ progress, text: 'Part' });
  expect(createReadyMessageAction('t', 'a', {
    message: { progress, text: 'Answer' }, provider: 'codex-app-server', state: 'ready'
  }).message).toMatchObject({ progress, text: 'Answer' });
  expect(createFailedMessageAction('t', 'a', 'Check first.', '', progress).message)
    .toMatchObject({ progress, state: 'failed', text: 'Check first.' });
  expect(createStreamingMessageAction('t', 'a', 'Part').message).not.toHaveProperty('progress');
});

it('restores saved process messages when a conversation is reopened', () => {
  const [message] = threadMessagesToAssistantMessages([{
    createdAt: '2026-12-04T00:00:00Z', id: 'turn:assistant', progress: ['Looking.'],
    provider: 'codex-app-server', providerThreadId: 'thread', role: 'assistant', text: 'Answer'
  }]);

  expect(message).toMatchObject({ progress: ['Looking.'], text: 'Answer' });
});
