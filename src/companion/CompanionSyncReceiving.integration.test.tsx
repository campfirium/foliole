// @vitest-environment node
import Database from 'better-sqlite3';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';

import { createBetterSqliteDbPort } from '../../electron/database/betterSqliteDbPort.js';
import { materializeDesktopSettingRecord } from '../../electron/database/desktopSettingMaterializer.js';
import { textBranch } from '../../electron/database/topicTextState.testSupport.js';
import { computeSyncContentHash } from '../../lib/core/database/syncState.js';
import { buildCanonicalSettingSyncPayload } from '../../lib/core/sync/canonicalPrivateStatePayload.js';
import { loadSyncGroupLocalAdoption } from '../../lib/core/sync/syncGroupLocalAdoption.js';
import { applyConvergentSyncNodesWithDbPort } from '../../lib/core/sync/syncNodeConvergence.js';
import { applySyncObjectInTransaction } from '../../lib/core/sync/syncObjectApplyExecutor.js';
import { loadSyncUnsyncedItems } from '../../lib/core/sync/syncUnsyncedItems.js';
import { syncWireDeviceId } from '../../lib/platform/syncWireDeviceId.js';
import { createJoiningMobile, mobile, syncJoinedMobile } from '../test/companionJoinedMobile.testSupport.js';

const { LocalizationProvider } = await import('../shared/localization/LocalizationProvider');
const { readCompanionSyncGroupAdoptionRun, runPendingCompanionSyncGroupAdoption } =
  await import('../shared/platform/companion/sync/companionSyncGroupAdoptionRun');
const { completeCompanionSyncGroupJoin, requestCompanionSyncGroupJoin } =
  await import('../shared/platform/companionSyncGroupJoinClient');
const { ReceivingGroupDataState } = await import('./CompanionSyncSetupStates');

let host: Awaited<ReturnType<typeof createJoiningMobile>> | undefined;
afterEach(async () => { await host?.close(); host = undefined; });

function renderCard() {
  const run = readCompanionSyncGroupAdoptionRun();
  return run.phase === 'none' ? '' : renderToStaticMarkup(
    <LocalizationProvider initialLanguagePreference="en">
      <ReceivingGroupDataState run={run} onLeave={vi.fn()} onRetry={vi.fn()} />
    </LocalizationProvider>
  );
}

async function approveJoin(provider: Awaited<ReturnType<typeof createJoiningMobile>>) {
  const args = { databasePath: provider.local.database, endpointUrl: provider.peer.origin,
    groupId: provider.groupId, mode: 'use-group' as const };
  const pending = await requestCompanionSyncGroupJoin(args);
  await provider.provider.send('joinAccept', { requestId: pending.request_id });
  return () => completeCompanionSyncGroupJoin({ ...args,
    providerDeviceId: syncWireDeviceId(provider.peer.identity), requestId: pending.request_id });
}

async function seedOversizedTopic({ provider, peer }: Awaited<ReturnType<typeof createJoiningMobile>>) {
  await provider.send('batch', { nodes: [{ id: 'a', content: 'Alpha' }, { id: 'c', content: 'Charlie' }] });
  const source = new Database(peer.database);
  const oversized = textBranch('b-v1', 'x'.repeat(1_048_577));
  try {
    await applyConvergentSyncNodesWithDbPort(createBetterSqliteDbPort(source),
      [{ ...oversized, object_id: 'b', snapshot: { ...oversized.snapshot, id: 'b' } }]);
  } finally {
    source.close();
  }
}

async function seedSharedSetting(file: string) {
  const payload = buildCanonicalSettingSyncPayload({ form_factor: 'desktop', host_name: '*',
    key: 'search_aliases_document', platform: 'windows', scope: 'user_space', value_json: '{"version":1,"text":"a | b\\n"}' });
  const source = new Database(file);
  try {
    await createBetterSqliteDbPort(source).transaction(tx => applySyncObjectInTransaction(tx, {
      object_type: 'setting', object_id: 'user_space:windows:desktop:*:search_aliases_document',
      content_hash: computeSyncContentHash('setting', payload), deleted_at: null,
      payload_json: JSON.stringify(payload), updated_at: '2026-10-07'
    }, { hostName: 'Provider', onPayloadAppliedInTransaction: materializeDesktopSettingRecord }));
  } finally { source.close(); }
}

it('finishes joining without a topic the Mac cannot send and receives it once it is repaired', {
  meta: { calibratedMs: 20000 }
}, async () => {
  host = await createJoiningMobile();
  const { provider, db } = host;
  await seedOversizedTopic(host);
  const join = await approveJoin(host);
  await join();
  expect(await loadSyncGroupLocalAdoption(db)).toBeNull();
  expect(renderCard()).toBe('');
  const unsynced = async () => (await loadSyncUnsyncedItems(db)).flatMap(record => record.items.map(item => item.globalId));
  expect(await unsynced()).toEqual(['b']);

  await provider.send('seed', { id: 'b', content: 'Repaired body' });
  await syncJoinedMobile(host);
  expect(await db.query("SELECT id, content FROM nodes WHERE id IN ('a','b','c') ORDER BY id")).toEqual([
    { id: 'a', content: 'Alpha' }, { id: 'b', content: 'Repaired body' }, { id: 'c', content: 'Charlie' }]);
  expect(await unsynced()).toEqual([]);
});

it('keeps received objects and shows the Mac preparation failure until the same reception completes', {
  meta: { calibratedMs: 20000 }
}, async () => {
  host = await createJoiningMobile();
  const { provider, db } = host;
  await seedOversizedTopic(host);
  // A setting this phone cannot store keeps reception open; the topic alone would be left out.
  await seedSharedSetting(host.peer.database);
  const blockSettings = `CREATE TRIGGER reject_setting BEFORE INSERT ON setting_records
    WHEN NEW.key = 'search_aliases_document' BEGIN SELECT RAISE(ABORT, 'setting_rejected'); END`;
  await db.run(blockSettings);
  const join = await approveJoin(host);
  expect(renderCard()).toBe('');

  await join();
  expect(await db.query("SELECT id FROM nodes WHERE id IN ('a','b','c') ORDER BY id")).toEqual([{ id: 'a' }, { id: 'c' }]);
  expect(await loadSyncGroupLocalAdoption(db)).not.toBeNull();
  expect(readCompanionSyncGroupAdoptionRun()).toMatchObject({ phase: 'receiving' });
  expect(renderCard()).toMatch(/Received [1-9]\d* of \d+/u);
  expect(renderCard()).toContain('Provider · Preparing to send');
  expect(renderCard()).toContain('request_sync_body_too_large</code>');
  expect(renderCard()).toContain('Continue after shortening the body');
  expect(renderCard()).not.toContain('Try again');

  await provider.send('seed', { id: 'b', content: 'Repaired body' });
  await db.run('DROP TRIGGER reject_setting');
  await expect(runPendingCompanionSyncGroupAdoption()).resolves.toBe(true);
  expect(await loadSyncGroupLocalAdoption(db)).toBeNull();
  expect(await db.query("SELECT id FROM nodes WHERE id IN ('a','b','c') ORDER BY id"))
    .toEqual([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
  expect(renderCard()).toBe('');
});

it('shows a safe code for a session failure and completes normally when the provider is reachable', {
  meta: { calibratedMs: 20000 }
}, async () => {
  host = await createJoiningMobile();
  const { db } = host;
  const join = await approveJoin(host);
  const privateDetail = 'https://user:secret@host/private/library';
  const send = mobile.http.getMockImplementation()!;
  mobile.http.mockImplementation(async request => {
    if (request.url.endsWith('/sync-group/member-state')) throw new Error(privateDetail);
    return send(request);
  });
  await expect(join()).rejects.toThrow(privateDetail);
  mobile.http.mockImplementation(send);
  expect(renderCard()).toContain('sync_receive_failed</code>');
  expect(renderCard()).toContain('Unknown device · Unknown stage');
  expect(renderCard()).not.toMatch(/secret|private\/library|Provider Mac/u);
  expect(renderCard()).toContain('[url]</code>');
  expect(await loadSyncGroupLocalAdoption(db)).not.toBeNull();

  await expect(runPendingCompanionSyncGroupAdoption()).resolves.toBe(true);
  expect(await loadSyncGroupLocalAdoption(db)).toBeNull();
  expect(renderCard()).toBe('');
});

it('shows the underlying message of an unlisted failure with file paths removed', {
  meta: { calibratedMs: 20000 }
}, async () => {
  host = await createJoiningMobile();
  const join = await approveJoin(host);
  const send = mobile.http.getMockImplementation()!;
  mobile.http.mockImplementation(async request => {
    if (request.url.endsWith('/sync-group/member-state')) {
      throw new Error('sync_group_member_state_failed_500 at /data/data/app/library.db');
    }
    return send(request);
  });
  await expect(join()).rejects.toThrow('sync_group_member_state_failed_500');
  expect(renderCard()).toContain('sync_group_member_state_failed_500 at [path]</code>');
});

it('waits for an unreachable provider and finishes on the next scheduled run', {
  meta: { calibratedMs: 20000 }
}, async () => {
  host = await createJoiningMobile();
  const { db } = host;
  const join = await approveJoin(host);
  const nativeFailure = Object.assign(new Error('Failed to connect to /192.168.0.2:38643'), { code: 'E_PEER_UNREACHABLE' });
  const send = mobile.http.getMockImplementation()!;
  mobile.http.mockImplementation(async request => {
    if (request.url.endsWith('/sync-group/member-state')) throw nativeFailure;
    return send(request);
  });
  await expect(join()).rejects.toThrow('Failed to connect');
  mobile.http.mockImplementation(send);
  expect(readCompanionSyncGroupAdoptionRun()).toMatchObject({ phase: 'receiving', error: 'sync_peer_unreachable' });
  expect(renderCard()).toContain('continues automatically once it is reachable');
  expect(renderCard()).not.toContain('Failed to connect');
  expect(renderCard()).toContain('Try again');

  await expect(runPendingCompanionSyncGroupAdoption()).resolves.toBe(true);
  expect(await loadSyncGroupLocalAdoption(db)).toBeNull();
  expect(renderCard()).toBe('');
});

it('shows an expired receive round while retry remains possible', {
  meta: { calibratedMs: 20000 }
}, async () => {
  host = await createJoiningMobile();
  const { db } = host;
  const join = await approveJoin(host);
  const send = mobile.http.getMockImplementation()!;
  mobile.http.mockImplementation(async request => {
    if (request.url.endsWith('/sync-group/member-state')) throw new Error('sync_round_expired');
    return send(request);
  });
  await expect(join()).rejects.toThrow('sync_round_expired');
  expect(await loadSyncGroupLocalAdoption(db)).not.toBeNull();
  expect(readCompanionSyncGroupAdoptionRun()).toMatchObject({ phase: 'receiving' });
  expect(renderCard()).toContain('sync_round_expired</code>');

  mobile.http.mockImplementation(send);
  await expect(runPendingCompanionSyncGroupAdoption()).resolves.toBe(true);
  expect(await loadSyncGroupLocalAdoption(db)).toBeNull();
  expect(renderCard()).toBe('');
});
