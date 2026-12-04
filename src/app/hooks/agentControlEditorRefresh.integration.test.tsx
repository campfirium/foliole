import '../../test/ambientWorkspaceRefresh.testSupport';

import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { updateAgentControlMaterial } from '../../../electron/agentControl/agentControlMaterialMutations.js';
import { openDatabaseConnection } from '../../../electron/database/connection.js';
import { notifyWorkspaceContentChanged } from '../../../electron/ipc/workspaceContentChangedEvents.js';
import { hasUnconfirmedNodeContent } from '../../store/workspaceNodeContentVersionGuard';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { drainPendingNodeContentRuntimePersist } from '../../store/workspaceStoreContentRuntimePersist';

import { useWorkspaceContentChangedRefresh } from './useWorkspaceSyncAppliedRefresh';

const stored = () => openDatabaseConnection().sqlite
  .prepare("SELECT content, updated_at FROM nodes WHERE id = 'topic'").get() as { content: string; updated_at: string };
const shown = () => useWorkspaceStore.getState().nodesById.topic!.content;

async function agentWrites(content: string) {
  updateAgentControlMaterial({ id: 'topic', content, expectedUpdatedAt: stored().updated_at });
  notifyWorkspaceContentChanged(null, { workspaceScope: { kind: 'nodes', nodeIds: ['topic'], structure: true } });
  await expect.poll(shown, { timeout: 5000 }).toBe(content);
}

it('keeps saving and refreshing a topic that is edited between Agent Control writes', async () => {
  const hook = renderHook(() => useWorkspaceContentChangedRefresh());
  await agentWrites('Agent first\n');

  useWorkspaceStore.getState().updateNodeContent('topic', 'Agent first\ntyped\n', { baseContent: 'Agent first\n' });
  expect(await drainPendingNodeContentRuntimePersist('topic')).toBe(true);
  expect(stored().content).toBe('Agent first\ntyped\n');
  expect(hasUnconfirmedNodeContent('topic')).toBe(false);

  await agentWrites('Agent second\n');
  hook.unmount();
}, 20000);
