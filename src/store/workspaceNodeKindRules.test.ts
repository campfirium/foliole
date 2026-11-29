import { expect, it } from 'vitest';

import { canCreateChildNodeKind } from '../../lib/core/nodes/folderTopicItemCommands';
import { HOME_NODE_ID, VIRTUAL_ROOT_NODE_ID } from '../features/nodes/model/specialNodes';

import { canCreateChildUnderParent, canMoveRootsIntoTarget } from './workspaceNodeKindRules';
import { assertWorkspaceMetadataParent } from './workspaceNodeMetadataHistory';

it('does not allow folders under topics', () => {
  expect(canCreateChildNodeKind('topic', 'folder')).toBe(false);
  expect(canCreateChildNodeKind('topic', 'topic')).toBe(true);
  expect(canCreateChildNodeKind('topic', 'item')).toBe(true);
});

it('does not allow Home as a real child-creation or move target', () => {
  const state = {
    nodesById: {
      [HOME_NODE_ID]: { id: HOME_NODE_ID, kind: 'folder', specialKind: 'home' },
      'topic-1': { id: 'topic-1', kind: 'topic' }
    }
  } as never;

  expect(canCreateChildUnderParent(state, HOME_NODE_ID, 'topic')).toBe(false);
  expect(canMoveRootsIntoTarget(state, ['topic-1'], ['topic-1'], HOME_NODE_ID, 'child')).toBe(false);
});

it('does not move content into a plain folder under the virtual root', () => {
  const holder = { id: 'holder', kind: 'folder', parentNodeId: VIRTUAL_ROOT_NODE_ID, specialKind: 'virtual' };
  const topic = { id: 'topic-1', kind: 'topic', parentNodeId: null };
  const nodesById = { holder, 'topic-1': topic };

  expect(canMoveRootsIntoTarget({ nodesById } as never, ['topic-1'], ['topic-1'], 'holder', 'child')).toBe(false);
  expect(() => assertWorkspaceMetadataParent(topic as never, 'holder', nodesById as never))
    .toThrow('node_parent_unavailable');
});
