import { createHash, createHmac } from 'node:crypto';
import type http from 'node:http';

import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { initializeDatabaseSchema } from '../../lib/core/database/migrations.js';
import { createSyncGroupDeviceIdentity } from '../../lib/platform/syncGroupUnifiedContract.js';
import { createBetterSqlite3Driver } from '../database/betterSqlite3Driver.js';
import { createDesktopSyncGroup } from '../database/syncGroupStore.js';

import { authenticateCompanionRequest, clearCompanionRequestNonceCache } from './companionRequestAuth.js';
import { encryptWorkgroupPayloadNode } from './workgroupAeadNode.js';
import { decryptDesktopWorkgroupResponse } from './workgroupHttpCrypto.js';
import { desktopWorkgroupTag } from './workgroupKeyStore.js';

const connection = vi.hoisted(() => ({ current: null as unknown as { driver: unknown } }));
vi.mock('../database/connection.js', () => ({ openDatabaseConnection: () => connection.current }));

const KEY = Buffer.alloc(32, 4).toString('base64url');
const RECEIVED = Date.parse('2026-12-01T01:00:00.000Z');
// The sender clock runs 59 s ahead of the receiver.
const SIGNED = RECEIVED + 59_000;
const identity = createSyncGroupDeviceIdentity({
  device_anchor: '11111111-1111-4111-8111-111111111111',
  group_id: 'group-1', library_path: '/replay-window/1', path_flavor: 'posix'
});
let database: Database.Database;

beforeEach(() => {
  database = new Database(':memory:');
  initializeDatabaseSchema(database);
  connection.current = { driver: createBetterSqlite3Driver(database) };
  createDesktopSyncGroup({ device: identity, deviceName: 'Mac', platform: 'desktop', workgroupKey: KEY });
});

afterEach(() => {
  vi.restoreAllMocks();
  database.close();
  clearCompanionRequestNonceCache();
});

function signedRequest(deviceId: string, nonce: string) {
  const timestamp = new Date(SIGNED).toISOString();
  const path = '/sync-group/member-state';
  const canonical = ['POST', path, timestamp, nonce, createHash('sha256').update('').digest('hex')].join('\n');
  return {
    headers: {
      'x-device-id': deviceId, 'x-sync-group-id': 'group-1', 'x-timestamp': timestamp,
      'x-nonce': nonce, 'x-signature': createHmac('sha256', KEY).update(canonical).digest('hex')
    }, method: 'POST', url: path
  } as unknown as http.IncomingMessage;
}

function authenticate(deviceId: string, nowMs: number) {
  return authenticateCompanionRequest({
    allowUnknownDevice: true, bodyText: '', nowMs, request: signedRequest(deviceId, 'nonce-1')
  });
}

it('rejects a replayed request for as long as its signed timestamp is accepted', () => {
  expect(authenticate('device-a', RECEIVED)).toMatchObject({ ok: true });

  expect(authenticate('device-b', RECEIVED + 61_000)).toMatchObject({ error: 'replayed_nonce' });
  expect(authenticate('device-c', SIGNED + 60_000)).toMatchObject({ error: 'replayed_nonce' });
  expect(authenticate('device-d', SIGNED + 60_001)).toMatchObject({ error: 'expired_timestamp' });
});

const RESPONSE = { contentType: 'application/json', method: 'GET', pathWithQuery: '/companion/workspace-version' };

function responseBody() {
  return Buffer.from(JSON.stringify(encryptWorkgroupPayloadNode({
    context: { ...RESPONSE, direction: 'response', groupTag: desktopWorkgroupTag(KEY) },
    groupKey: KEY, plaintext: Buffer.from('{}'), timestampMs: SIGNED
  })));
}

function decrypt(body: Buffer) {
  return decryptDesktopWorkgroupResponse({ ...RESPONSE, body, groupId: 'group-1' });
}

it('rejects a replayed response for as long as its timestamp is accepted', () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(RECEIVED);
  const body = responseBody();
  expect(decrypt(body).toString()).toBe('{}');

  now.mockReturnValue(RECEIVED + 61_000);
  expect(() => decrypt(body)).toThrow('workgroup_aead_replayed');
  now.mockReturnValue(SIGNED + 60_000);
  expect(() => decrypt(body)).toThrow('workgroup_aead_replayed');
});

it('judges response freshness and replay at the same instant', () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(RECEIVED);
  const body = responseBody();
  decrypt(body);

  // The clock leaves the window between two reads.
  now.mockReturnValue(SIGNED + 60_001).mockReturnValueOnce(SIGNED + 60_000);
  expect(() => decrypt(body)).toThrow('workgroup_aead_replayed');
});
