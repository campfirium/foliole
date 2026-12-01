import type http from 'node:http';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { framedSyncPathWithIdentity } from '../../lib/core/sync/framedSyncHttpContract.js';
import { syncDeviceAlias } from '../../lib/platform/syncDeviceAlias.js';

// Stands in an alias for the identity, so every boundary that skips translation fails here.
vi.mock('../../lib/platform/syncWireDeviceId.js', async () => ({
  syncWireDeviceId: (await import('../../lib/platform/syncDeviceAlias.js')).syncDeviceAlias
}));
const group = vi.hoisted(() => ({
  devices: [] as Array<{ device_identity_key: string; device_name: string; state: 'active' | 'left' }>
}));
vi.mock('../database/backupRestorePendingSync.js', () => ({ loadBackupRestorePendingSync: () => null }));
vi.mock('../database/syncGroupMemberStateStore.js', () => ({ isDesktopSyncGroupDeviceBlocked: () => false }));
vi.mock('../database/syncGroupStore.js', () => ({
  loadDesktopSyncGroup: () => ({ group_id: 'group-1', devices: group.devices })
}));
vi.mock('./desktopSyncGroupMemberStateReadiness.js', () => ({ isDesktopSyncGroupMemberStateReady: () => true }));
vi.mock('./workgroupKeyStore.js', () => ({
  consumeDesktopWorkgroupNonce: () => true,
  loadDesktopWorkgroupKey: () => ({ group_key: 'group-secret' })
}));

import {
  authenticateCompanionRequest,
  clearCompanionRequestNonceCache,
  companionMemberStateSender
} from './companionRequestAuth.js';
import { createDesktopSyncGroupSignedHeaders } from './desktopSyncGroupSignedHeaders.js';

const PATH = '/companion/workspace-version';
const IDENTITY = 'identity-/Users/张三/foliole.db';
const device = (state: 'active' | 'left') => ({ device_identity_key: IDENTITY, device_name: 'Mac', state });
const body = (sender: string) => JSON.stringify({ sender_device_identity_key: sender });

afterEach(() => {
  clearCompanionRequestNonceCache();
  group.devices = [];
});

function signedRequest() {
  const headers = createDesktopSyncGroupSignedHeaders({
    groupId: 'group-1', localDeviceId: IDENTITY, method: 'GET', pathWithQuery: PATH, secret: 'group-secret'
  });
  return {
    headers: Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value])),
    method: 'GET',
    url: PATH
  } as unknown as http.IncomingMessage;
}

describe('Sync Group wire device ID', () => {
  it('signs with the wire ID and names the device by its identity', () => {
    group.devices = [device('active')];
    const request = signedRequest();
    expect(request.headers['x-device-id']).toBe(syncDeviceAlias(IDENTITY));
    expect(authenticateCompanionRequest({ request })).toMatchObject({
      device_id: IDENTITY, ok: true, unresolved: false, wire_device_id: syncDeviceAlias(IDENTITY)
    });
  });

  it('rejects an unknown or left device and two rows with one wire ID', () => {
    expect(authenticateCompanionRequest({ request: signedRequest() }))
      .toMatchObject({ error: 'sync_group_device_not_active' });
    group.devices = [device('left')];
    expect(authenticateCompanionRequest({ request: signedRequest() }))
      .toMatchObject({ error: 'sync_group_device_not_active' });
    group.devices = [device('active'), device('active')];
    expect(authenticateCompanionRequest({ request: signedRequest() }))
      .toMatchObject({ error: 'sync_device_alias_ambiguous' });
  });

  it('accepts an unknown member state sender only when its identity gives the wire ID', () => {
    const auth = authenticateCompanionRequest({ allowUnknownDevice: true, request: signedRequest() });
    if (!auth.ok) throw new Error(auth.error);
    expect(auth.unresolved).toBe(true);
    expect(companionMemberStateSender(auth, body(IDENTITY))).toBe(IDENTITY);
    expect(() => companionMemberStateSender(auth, body('someone-else')))
      .toThrow('sync_group_member_state_identity_mismatch');
  });

  it('puts only wire IDs into framed sync query parameters', () => {
    const path = framedSyncPathWithIdentity({
      initiatorDeviceId: IDENTITY, initiatorLibraryEpoch: 'a',
      responderDeviceId: 'responder', responderLibraryEpoch: 'b'
    });
    const params = new URL(path, 'http://127.0.0.1').searchParams;
    expect(params.get('initiator_device_id')).toBe(syncDeviceAlias(IDENTITY));
    expect(params.get('responder_device_id')).toBe(syncDeviceAlias('responder'));
  });
});
