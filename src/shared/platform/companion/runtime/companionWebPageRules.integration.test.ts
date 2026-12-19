// @vitest-environment jsdom
import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { closeLibraries, type Peer } from '../../../../../electron/database/syncLibrary.testSupport';
import { deleteWebPageRule, saveWebPageRule } from '../../../../../electron/database/webPageRuleSettings';
import { readWebPageRules } from '../../../../../lib/core/database/webPageRules';
import { webPageRuleKey } from '../../../../../lib/core/import/webPageRule';
import { clearWorkgroupSyncDataForRestore } from '../../../../../lib/core/sync/syncGroupRestoreReset';
import { connectCompanionPeer } from '../../../../test/companionDailySync.testSupport';

import { createSearchLibrary } from './companionSearchSnapshot.testSupport';
import { importCompanionWebLink } from './companionWebLinkImport';
import { writeIosCompanionDatabase } from './iosCompanionActiveDatabase';
import { saveIosSettingWithDb } from './iosCompanionActiveDatabaseWrites';

const computer = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../../../../../electron/database/connection', async importOriginal => ({
  ...await importOriginal<object>(), openDatabaseConnection: () => computer.current
}));
vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('./companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});

const TEXT = 'Incremental reading keeps many articles moving a little every day instead of finishing one at once. ';
const PAGE = `<html><head><title>Reading | Blog</title></head><body>
  <article><h1>Promoted</h1><p>${TEXT.repeat(8)}</p></article>
  <div class="entry"><h1>Short entry</h1><p>Entry body.</p><p class="share">Share this</p></div></body></html>`;
const RULE = { content: '.entry', remove: '.share', scope: 'blog.example/a' };

let library: Awaited<ReturnType<typeof createSearchLibrary>>;
let desktop: Peer;
let mobile: Peer;
let exchange: () => Promise<void>;

beforeEach(async () => {
  library = await createSearchLibrary(0);
  ({ desktop, mobile, exchange } = await connectCompanionPeer(library));
  computer.current = { driver: desktop.driver, sqlite: desktop.db };
});
afterEach(async () => {
  await library.close();
  await closeLibraries();
});

/** Shares a link that redirects to `finalUrl` on the phone, and reads what reached its library. */
async function share(finalUrl: string) {
  const outcome = await importCompanionWebLink(`https://short.example/${randomUUID()}`, undefined, {
    readPage: async ({ url }) => url === finalUrl
      ? { bytesBase64: btoa(PAGE), contentType: 'text/html; charset=utf-8', status: 200 } : { location: finalUrl, status: 302 }
  });
  if (outcome.kind !== 'imported') throw new Error(outcome.kind);
  const row = library.database.prepare('SELECT content FROM nodes WHERE id = ?').get(outcome.nodeId) as { content: string };
  return { content: row.content, notice: outcome.notice };
}

it('imports on the phone by the rules saved on the computer, until they are deleted there', async () => {
  expect((await share('https://blog.example/a/0')).content).toContain('Promoted');

  saveWebPageRule(RULE, '2026-12-19T08:00:00.000Z');
  saveWebPageRule({ content: '.gone', scope: 'blog.example/a/deep' }, '2026-12-19T08:00:00.000Z');
  await exchange();
  const ruled = await share('https://www.blog.example/a/1');
  expect(ruled.content).toMatch(/^# Short entry\s+Entry body\.\s*$/);
  expect(ruled.notice).toBeUndefined();
  expect((await share('https://blog.example/ab/1')).content).toContain('Promoted');
  const missed = await share('https://blog.example/a/deep/1');
  expect(missed.content).toContain('Promoted');
  expect(missed.notice).toBe('rule_missed');

  deleteWebPageRule(RULE.scope, '2026-12-19T09:00:00.000Z');
  await exchange();
  expect((await share('https://blog.example/a/2')).content).toContain('Promoted');
});

it('joins the rules of two libraries, and takes only the computer\'s after an overwrite', async () => {
  const own = { content: 'main', scope: 'other.example' };
  await writeIosCompanionDatabase(db => db.transaction(tx => saveIosSettingWithDb(tx,
    { key: webPageRuleKey(own.scope), scope: 'user_space', value_json: JSON.stringify(own) })), { kind: 'business' });
  saveWebPageRule(RULE, '2026-12-19T08:00:00.000Z');
  await exchange();
  for (const peer of [desktop, mobile]) expect(readWebPageRules(peer.driver)).toEqual([RULE, own]);

  deleteWebPageRule(own.scope, '2099-01-01T00:00:00.000Z');
  await writeIosCompanionDatabase(db => db.transaction(tx => clearWorkgroupSyncDataForRestore(tx, randomUUID())), { kind: 'business' });
  expect(readWebPageRules(mobile.driver)).toEqual([]);
  await exchange();
  expect(readWebPageRules(mobile.driver)).toEqual([RULE]);
  expect((await share('https://blog.example/a/3')).content).toContain('Entry body.');
});
