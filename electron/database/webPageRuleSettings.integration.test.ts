// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { readWebPageRules } from '../../lib/core/database/webPageRules.js';
import { clearRestoreWorkspaceSettings } from '../../lib/core/sync/syncGroupRestoreSettings.js';

import { closeLibraries, createPeer, joinPeers, startLibraries, type Peer } from './syncLibrary.testSupport.js';
import { syncRequestLibrary } from './syncRequestLibrary.testSupport.js';
import { deleteWebPageRule, listWebPageRules, saveWebPageRule } from './webPageRuleSettings.js';

const library = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('./connection.js', async importOriginal => ({
  ...await importOriginal<typeof import('./connection.js')>(),
  openDatabaseConnection: () => library.current
}));

beforeEach(startLibraries);
afterEach(closeLibraries);

function use(peer: Peer) { library.current = { driver: peer.driver, sqlite: peer.db }; }

it('syncs a rule and its deletion, and leaves it behind when the library is overwritten', async () => {
  const desktop = createPeer('source');
  const receiver = createPeer('target');
  joinPeers(desktop, receiver);
  use(desktop);
  const rule = { content: '.post', scope: 'blog.example:8443/a' };
  saveWebPageRule(rule, '2026-12-19T08:00:00.000Z');
  await syncRequestLibrary(desktop, receiver);
  expect(readWebPageRules(receiver.driver)).toEqual([rule]);

  deleteWebPageRule(rule.scope, '2026-12-19T09:00:00.000Z');
  await syncRequestLibrary(desktop, receiver);
  expect(readWebPageRules(receiver.driver)).toEqual([]);

  saveWebPageRule(rule, '2026-12-19T10:00:00.000Z');
  await clearRestoreWorkspaceSettings(desktop.port, new Set(['settings', 'setting_records', 'sync_object_state']));
  expect(listWebPageRules()).toEqual([]);
});
