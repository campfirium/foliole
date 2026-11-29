// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import net from 'node:net';
import path from 'node:path';

import { afterEach, expect, it } from 'vitest';

import { buildRestoreFixture, completeJoinWithDiagnostics, startRestoreFixture } from './backupRestoreSyncGroup.testSupport.js';

let root = '';
const workers: ReturnType<typeof startRestoreFixture>[] = [];
afterEach(async () => {
  await Promise.allSettled(workers.splice(0).map((worker) => worker.close()));
  if (root) await fs.rm(root, { recursive: true, force: true });
});

async function port() {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as net.AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return address.port;
}

it.each([false, true])('keeps both libraries when a computer that never joined merges into a group, restored before: %s',
  { meta: { calibratedMs: 90000 } }, async (restoredBefore) => {
  await fs.mkdir('.tmp/artifacts/sync-join', { recursive: true });
  root = await fs.mkdtemp(path.resolve('.tmp/artifacts/sync-join/merge-'));
  await fs.symlink(path.resolve('node_modules'), path.join(root, 'node_modules'), 'dir');
  const script = path.join(root, 'fixture.mjs');
  await buildRestoreFixture(script);
  const groupId = `group-${randomUUID()}`;
  const joining = startRestoreFixture(script, path.join(root, 'Joining'), await port());
  const provider = startRestoreFixture(script, path.join(root, 'Provider'), await port());
  workers.push(joining, provider);
  const peer = await provider.send('init', { groupId, name: 'Provider' });
  await provider.send('seed', { id: 'group-note', content: 'Group body' });
  await provider.send('seed', { id: 'delete-me', content: 'Still in the group' });
  await provider.send('seed', { id: 'gone-parent', content: 'Removed by the group' });
  await provider.send('seed', { id: 'gone-child', parentId: 'gone-parent', content: 'Removed by the group too' });
  await provider.send('delete', { permanently: true, nodeIds: ['gone-parent', 'gone-child'] });
  if (restoredBefore) {
    const backup = await provider.send('backup') as unknown as { destinationPath: string };
    await provider.send('restore', { file: backup.destinationPath });
  }
  await joining.send('initLocal');
  await joining.send('seed', { id: 'own-parent', content: 'Own parent' });
  await joining.send('seed', { id: 'own-child', parentId: 'own-parent', content: 'Own child' });
  await joining.send('seed', { id: 'delete-me', content: 'Deleted before joining' });
  await joining.send('delete', { permanently: true });
  await joining.send('seed', { id: 'gone-parent', content: 'Held parent' });
  await joining.send('seed', { id: 'gone-child', parentId: 'gone-parent', content: 'Held child' });
  await provider.send('joinProviderEnable');
  await expect.poll(async () => {
    const overview = await provider.send('joinOverview') as unknown as { server_status: { state: string } };
    return overview.server_status.state;
  }, { timeout: 15000 }).toBe('running');
  const request = await joining.send('joinRequest', { origin: peer.origin, mode: 'merge' }) as unknown as {
    join_request: { request_id: string }
  };
  await provider.send('joinAccept', { requestId: request.join_request.request_id });
  await completeJoinWithDiagnostics(joining, provider);
  await expect.poll(async () => joining.send('sync', { ...peer }).catch((error: Error) => {
    if (!error.message.includes('sync_group_sync_incomplete')) throw error;
    return { status: 'pending' };
  }), { timeout: 20000 }).toMatchObject({ status: 'completed' });
  // The kept copies are made while receiving the deletions, so a second round carries them to the group.
  await expect(joining.send('sync', { ...peer })).resolves.toMatchObject({ status: 'completed' });

  for (const worker of [joining, provider]) {
    const { nodesById } = (await worker.send('reopen')).library;
    expect(nodesById['group-note']?.content).toBe('Group body');
    expect(nodesById['delete-me']?.content).toBe('Still in the group');
    expect(nodesById['own-parent']?.content).toBe('Own parent');
    expect(nodesById['own-child']).toMatchObject({ content: 'Own child', parentNodeId: 'own-parent' });
    expect(nodesById['gone-parent']).toBeUndefined();
    expect(nodesById['gone-child']).toBeUndefined();
    const held = Object.values(nodesById).filter((node) => node?.content?.startsWith('Held '));
    const parent = held.find((node) => node!.content === 'Held parent')!;
    expect(held.find((node) => node!.content === 'Held child')?.parentNodeId).toBe(parent.id);
  }
  const restore = (await provider.send('snapshot')).restore;
  if (restoredBefore) expect(restore).toMatchObject({ applied: true });
  else expect(restore).toBeNull();
  expect((await joining.send('snapshot')).restore).toEqual(restore);
});
