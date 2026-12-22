// @vitest-environment node
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createBetterSqliteDbPort } from '../../../../../electron/database/betterSqliteDbPort.js';
import { loadSyncGroupHistoryHorizon } from '../../../../../lib/core/sync/syncGroupCoverageStore.js';
import { serializeSyncProtocolTxt } from '../../../../../lib/platform/syncProtocolContract.js';
import { approveJoiningMobile, createJoiningMobile, mobile } from '../../../../test/companionJoinedMobile.testSupport.js';
import { FolioleCompanionSync } from '../../companionWorkspaceRuntimeRepository.js';

import { leaveCompanionSyncGroupAfterAdoptionStops } from './companionSyncGroupAdoptionRun.js';
import { loadCompanionSyncGroup } from './syncGroupStore.js';

type Host = Awaited<ReturnType<typeof createJoiningMobile>>;
let host: Host | undefined;

beforeEach(() => vi.stubGlobal('window', globalThis));
afterEach(async () => { await host?.close(); host = undefined; vi.unstubAllGlobals(); });

function memberState(database: string, identity: string) {
  const db = new Database(database, { readonly: true });
  try {
    return db.prepare('SELECT state FROM sync_group_devices WHERE device_identity_key = ?').pluck().get(identity);
  } finally { db.close(); }
}

async function historyHorizon(database: string, groupId: string) {
  const db = new Database(database, { readonly: true });
  try { return await loadSyncGroupHistoryHorizon(createBetterSqliteDbPort(db), groupId); }
  finally { db.close(); }
}

/** Moves the departure and all rounds so far into the past, as if days had gone by. */
function passDaysSinceDeparture(database: string, identity: string) {
  const older = (at: string) => new Date(Date.parse(at) - 2 * 24 * 60 * 60 * 1000).toISOString();
  const db = new Database(database);
  try {
    db.function('older', older);
    db.function('older_rounds', (value: string) => value.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, older));
    db.prepare('UPDATE sync_group_devices SET left_at = older(left_at) WHERE device_identity_key = ?').run(identity);
    db.exec("UPDATE sync_group_metadata SET value = older_rounds(value) WHERE key LIKE 'sync_group_coverage:%'");
  } finally { db.close(); }
}

async function advertisement(origin: string) {
  const discovery = await (await fetch(`${origin}/companion/discovery`)).json() as Record<string, string>;
  return { endpoint_url: origin, source: 'nsd', protocol_txt: { ...serializeSyncProtocolTxt(),
    group_id: discovery.group_id, group_tag: discovery.group_tag, device_id: discovery.provider_device_id } };
}

/** The phone's native discovery, announcing the given members. */
function announce(candidates: unknown[]) {
  const status = { candidates, status: 'searching' };
  Object.assign(FolioleCompanionSync, {
    loadSyncParticipationState: async () => ({ sync_enabled: true, sync_paused: false }),
    startDiscoverySession: async () => status, stopDiscoverySession: async () => status
  });
}

/** Signing needs the group key, and Android needs it again to read a reply. */
function requireGroupKeyLikeAndroid() {
  const sign = mobile.sign.getMockImplementation()!;
  mobile.sign.mockImplementation(async input => {
    if (!await loadCompanionSyncGroup()) throw new Error('sync_group_current_credential_missing');
    return sign(input);
  });
  const http = mobile.http.getMockImplementation()!;
  mobile.http.mockImplementation(async input => {
    const response = await http(input);
    if (input.method === 'POST' && !await loadCompanionSyncGroup()) throw new Error('workgroup_key_missing');
    return response;
  });
}

it('tells reachable members a phone that never synced has left, and the group line forms once past it', { meta: { calibratedMs: 90000 } }, async () => {
  host = await createJoiningMobile();
  const provider = host.peer;
  const { member: other, info } = await host.startMember('Other');
  await host.provider.send('register', { members: [{ device: info.device, name: 'Other' }] });
  await other.send('register', { members: [{ device: provider.device, name: 'Provider' }] });
  await other.send('memberExchange', { origin: provider.origin, identity: provider.identity });
  await other.send('sync', { origin: provider.origin, identity: provider.identity });
  await approveJoiningMobile(host);
  await other.send('memberExchange', { origin: provider.origin, identity: provider.identity });
  const phone = host.local.identity;
  expect(memberState(provider.database, phone)).toBe('active');
  expect(memberState(info.database, phone)).toBe('active');
  expect(await historyHorizon(provider.database, host.groupId)).toBeNull();
  expect(await historyHorizon(info.database, host.groupId)).toBeNull();

  announce([await advertisement(provider.origin), await advertisement(info.origin)]);
  requireGroupKeyLikeAndroid();
  await leaveCompanionSyncGroupAfterAdoptionStops();

  expect(await loadCompanionSyncGroup()).toBeNull();
  await vi.waitFor(() => {
    expect(memberState(provider.database, phone)).toBe('left');
    // This member is not the one the phone was receiving from, so the two were never ready to sync.
    expect(memberState(info.database, phone)).toBe('left');
  }, { timeout: 10_000 });
  await other.send('sync', { origin: provider.origin, identity: provider.identity });
  // An unfinished round may have handed over a deletion only one of them has, so the line waits to pass the departure.
  for (const { database } of [provider, info]) {
    expect(await historyHorizon(database, host.groupId)).toBeNull();
    passDaysSinceDeparture(database, phone);
  }
  await other.send('sync', { origin: provider.origin, identity: provider.identity });
  expect(await historyHorizon(provider.database, host.groupId)).not.toBeNull();
  expect(await historyHorizon(info.database, host.groupId)).not.toBeNull();
});

it.each(['unreachable', 'silent', 'undiscoverable'] as const)('leaves although the only member is %s', { meta: { calibratedMs: 60000 }, timeout: 15_000 }, async kind => {
  host = await createJoiningMobile();
  await approveJoiningMobile(host);
  const announced = await advertisement(host.peer.origin);
  announce([kind === 'unreachable' ? { ...announced, endpoint_url: 'http://127.0.0.1:9' } : announced]);
  if (kind === 'silent') mobile.http.mockImplementation(() => new Promise(() => undefined));
  if (kind === 'undiscoverable') {
    Object.assign(FolioleCompanionSync, { startDiscoverySession: () => new Promise(() => undefined) });
  }
  const startedAt = Date.now();
  await leaveCompanionSyncGroupAfterAdoptionStops();
  expect(Date.now() - startedAt).toBeLessThan(8_000);
  expect(await loadCompanionSyncGroup()).toBeNull();
  expect(memberState(host.peer.database, host.local.identity)).toBe('active');
});
