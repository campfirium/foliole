// @vitest-environment node
import { afterEach, beforeEach, expect, it } from 'vitest';

import { deleteNodesPermanently } from '../../lib/core/database/nodePermanentDeleteMutations.js';
import { initializeWorkspaceSearchSidecar } from '../../lib/core/database/workspaceSearchSidecar.js';

import { closeLibraries, createPeer, edit, startLibraries } from './syncLibrary.testSupport.js';

beforeEach(startLibraries);
afterEach(closeLibraries);

it('drops the position records of a permanently deleted note and keeps those of surviving notes', () => {
  const peer = createPeer('original');
  edit(peer, 'Body');
  peer.db.exec("ATTACH DATABASE ':memory:' AS search");
  initializeWorkspaceSearchSidecar({ sqlite: peer.db, driver: peer.driver });
  const other = peer.db.prepare("SELECT id FROM nodes WHERE id <> 'topic' LIMIT 1").pluck().get() as string | undefined;
  const insert = peer.db.prepare(`INSERT INTO node_view_state (node_id, host_name, scroll_top, source, updated_at)
    VALUES (?, ?, 10, 'user-scroll', '2026-12-12T00:00:00.000Z')`);
  insert.run('topic', 'host-a');
  insert.run('topic', 'host-b');
  if (other) insert.run(other, 'host-a');

  deleteNodesPermanently(peer.driver, { nodeIds: ['topic'], deletedAt: '2026-12-12T00:00:00.000Z' });

  expect(peer.db.prepare("SELECT COUNT(*) FROM node_view_state WHERE node_id = 'topic'").pluck().get()).toBe(0);
  if (other) {
    expect(peer.db.prepare('SELECT COUNT(*) FROM node_view_state WHERE node_id = ?').pluck().get(other)).toBe(1);
  }
});
