import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';

import './app-smoke.shared';

import { App } from '../app/App';
import { recordRecentMoveFolder } from '../app/components/moveFolderRecents';
import { useWorkspaceStore } from '../store/workspaceStore';

import { createNode, getCurrentFolderPanel } from './app-smoke.shared';

const RELEASE_GATE_TEST_TIMEOUT_MS = 15_000;
const RELEASE_GATE_WAIT_OPTIONS = { timeout: RELEASE_GATE_TEST_TIMEOUT_MS };

async function openCommandPaletteByShortcut() {
  fireEvent.click(screen.getByRole('button', { name: 'Command Palette' }));
  return screen.findByRole('dialog', { name: 'Command palette' }, RELEASE_GATE_WAIT_OPTIONS);
}

async function openCommandPalette() {
  const commandDialog = await openCommandPaletteByShortcut();
  return {
    commandDialog,
    commandInput: within(commandDialog).getByLabelText('Search commands')
  };
}

function seedActiveTopicMoveContext() {
  useWorkspaceStore.setState((state) => ({
    activeNodeId: 'node-2',
    browseRootNodeId: 'folder-a',
    nodeOrder: ['folder-a', 'node-2', 'node-3', 'next-topic', 'folder-b'],
    nodesById: {
      ...state.nodesById,
      'folder-a': createNode({
        id: 'folder-a',
        kind: 'folder',
        title: 'Source Folder',
        content: ''
      }),
      'node-2': createNode({
        id: 'node-2',
        parentNodeId: 'folder-a',
        kind: 'topic',
        title: 'Article A',
        content: 'Current article'
      }),
      'node-3': createNode({
        id: 'node-3',
        parentNodeId: 'node-2',
        kind: 'topic',
        title: 'Article Child',
        content: 'Descendant should never be a move target'
      }),
      'next-topic': createNode({ id: 'next-topic', kind: 'topic', parentNodeId: 'folder-a', title: 'Next topic', content: 'Keep reading' }),
      'folder-b': createNode({
        id: 'folder-b',
        kind: 'folder',
        title: 'Destination Folder',
        content: ''
      })
    }
  }));
}

it.each([
  { input: 'Enter', follow: false },
  { input: 'folder click', follow: false },
  { input: 'Shift+Enter', follow: true },
  { input: 'footer click', follow: true }
])('moves the active topic with $input and follows only on request', { meta: { calibratedMs: RELEASE_GATE_TEST_TIMEOUT_MS } }, async ({ input, follow }) => {
  seedActiveTopicMoveContext();

  render(<App />);

  const { commandDialog, commandInput } = await openCommandPalette();

  fireEvent.change(commandInput, { target: { value: 'move to' } });
  await waitFor(() => {
    expect(within(commandDialog).getByRole('button', { name: 'Move to...' })).toBeInTheDocument();
  });

  fireEvent.keyDown(commandInput, { key: 'Enter' });

  const moveDialog = await screen.findByRole('dialog', { name: 'Move to' });
  const moveInput = within(moveDialog).getByRole('textbox', { name: 'Search folders…' });
  fireEvent.change(moveInput, { target: { value: 'Article' } });

  await waitFor(() => {
    expect(within(moveDialog).queryByRole('button', { name: /Article A/i })).not.toBeInTheDocument();
    expect(within(moveDialog).queryByRole('button', { name: /Article Child/i })).not.toBeInTheDocument();
  });

  fireEvent.change(moveInput, { target: { value: 'Destination' } });

  await waitFor(() => {
    expect(within(moveDialog).getByRole('button', { name: /Destination Folder/i })).toBeInTheDocument();
  });

  if (input === 'folder click') {
    fireEvent.click(within(moveDialog).getByRole('button', { name: 'Destination Folder' }));
  } else if (input === 'footer click') {
    fireEvent.click(within(moveDialog).getByRole('button', { name: 'Move & Go' }));
  } else {
    fireEvent.keyDown(moveInput, { key: 'Enter', shiftKey: input === 'Shift+Enter' });
  }

  await waitFor(() => {
    expect(useWorkspaceStore.getState().nodesById['node-2']?.parentNodeId).toBe('folder-b');
  });
  expect(useWorkspaceStore.getState()).toMatchObject({
    activeNodeId: follow ? 'node-2' : 'folder-a',
    browseRootNodeId: follow ? 'folder-b' : 'folder-a'
  });
  expect(screen.queryByRole('dialog', { name: 'Move to' })).not.toBeInTheDocument();
  const sourceRow = within(getCurrentFolderPanel()).queryByRole('treeitem', { name: 'Article A' });
  if (follow) {
    expect(sourceRow).toBeInTheDocument();
  } else {
    expect(sourceRow).not.toBeInTheDocument();
    fireEvent.click(within(getCurrentFolderPanel()).getByRole('treeitem', { name: 'Next topic' }));
    await waitFor(() => expect(useWorkspaceStore.getState()).toMatchObject({ activeNodeId: 'next-topic', browseRootNodeId: 'folder-a' }));
  }
});

it('offers folders but excludes the current parent and topics from move destinations', async () => {
  useWorkspaceStore.setState((state) => ({
    activeNodeId: 'node-2',
    nodeOrder: ['node-1', 'node-2', 'node-3', 'node-4', 'node-5'],
    nodesById: {
      ...state.nodesById,
      'node-1': createNode({ id: 'node-1', kind: 'folder', title: 'Article Inbox', content: '' }),
      'node-2': createNode({ id: 'node-2', kind: 'topic', parentNodeId: 'node-1', title: 'Source Article', content: 'Current article' }),
      'node-3': createNode({ id: 'node-3', kind: 'topic', title: 'Plain Article', content: 'No child nodes here' }),
      'node-4': createNode({ id: 'node-4', kind: 'folder', title: 'Article Archive', content: '' }),
      'node-5': createNode({ id: 'node-5', kind: 'topic', title: 'Another Empty', content: '' })
    }
  }));

  render(<App />);

  const { commandInput } = await openCommandPalette();
  fireEvent.change(commandInput, { target: { value: 'move to' } });
  fireEvent.keyDown(commandInput, { key: 'Enter' });

  const moveDialog = await screen.findByRole('dialog', { name: 'Move to' });
  const moveInput = within(moveDialog).getByRole('textbox', { name: 'Search folders…' });
  fireEvent.change(moveInput, { target: { value: 'Article' } });

  await waitFor(() => {
    expect(within(moveDialog).getByRole('button', { name: 'Article Archive' })).toBeInTheDocument();
    expect(within(moveDialog).queryByRole('button', { name: 'Plain Article' })).not.toBeInTheDocument();
    expect(within(moveDialog).queryByRole('button', { name: 'Article Inbox' })).not.toBeInTheDocument();
  });
});

it('puts recent destinations first in browse and ranks a folder name above a recent path-only match', async () => {
  seedActiveTopicMoveContext();
  useWorkspaceStore.setState((state) => ({
    nodeOrder: [...state.nodeOrder, 'project-folder', 'project-child'],
    nodesById: {
      ...state.nodesById,
      'project-folder': createNode({ id: 'project-folder', kind: 'folder', title: 'Projects', content: '' }),
      'project-child': createNode({ id: 'project-child', kind: 'folder', parentNodeId: 'project-folder', title: 'Notes', content: '' })
    }
  }));
  recordRecentMoveFolder('folder-b');
  recordRecentMoveFolder('project-child');
  recordRecentMoveFolder('folder-a');
  render(<App />);

  const { commandInput } = await openCommandPalette();
  fireEvent.change(commandInput, { target: { value: 'move to' } });
  fireEvent.keyDown(commandInput, { key: 'Enter' });

  const dialog = within(await screen.findByRole('dialog', { name: 'Move to' }));
  const destinations = () => within(dialog.getByRole('list')).getAllByRole('button').map(button => button.textContent);
  expect(destinations()).toEqual(['Projects / Notes', 'Destination Folder', 'Inbox', 'Projects']);
  fireEvent.change(dialog.getByRole('textbox', { name: 'Search folders…' }), { target: { value: 'Projects' } });
  expect(destinations()).toEqual(['Projects', 'Projects / Notes']);
});
