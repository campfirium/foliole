// @vitest-environment node
// A library path is part of the device identity. Nothing a device puts on the LAN may carry it, or depend on it
// being short or ASCII.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { expect, it, vi } from 'vitest';

import { syncDeviceAlias } from '../../lib/platform/syncDeviceAlias.js';
import { createSyncGroupDeviceIdentity } from '../../lib/platform/syncGroupUnifiedContract.js';

const register = vi.hoisted(() => vi.fn(
  (_details: { txt: Record<string, string> }, listener: (event: { kind: 'registered' }) => void) => {
    queueMicrotask(() => listener({ kind: 'registered' }));
    return { cancel: vi.fn() };
  }));
vi.mock('@foliole/desktop-dnssd', () => ({ register }));
vi.mock('./desktopDnsSdDiagnostics.js', () => ({ logDesktopDnsSdDiagnostic: vi.fn() }));
vi.mock('./syncGroupRuntimeInstance.js', () => ({ loadSyncGroupRuntimeInstanceId: () => 'runtime-instance' }));

import { startCompanionMdnsAdvertisement, stopCompanionMdnsAdvertisement } from './companionMdnsAdvertisement.js';
import { createDesktopSyncGroupSignedHeaders } from './desktopSyncGroupSignedHeaders.js';
import { lanPeerHttp } from './lanPeerHttp.js';

const identity = createSyncGroupDeviceIdentity({
  device_anchor: '11111111-1111-4111-8111-111111111111', group_id: 'group-1',
  library_path: `/Users/张三/${'很长的资料库目录/'.repeat(12)}foliole.db`, path_flavor: 'posix'
}).identity_key;

it('signs requests from a library in a Chinese directory with headers HTTP can carry', async () => {
  let received = '';
  const server = createServer((request, response) => {
    received = String(request.headers['x-device-id']);
    response.end('{}');
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address() as AddressInfo;
    await lanPeerHttp.fetch(`http://127.0.0.1:${port}/sync-group/member-state`, {
      headers: createDesktopSyncGroupSignedHeaders({ groupId: 'group-1', localDeviceId: identity,
        method: 'GET', pathWithQuery: '/sync-group/member-state', secret: 'secret' })
    });
  } finally {
    server.close();
  }
  expect(received).toBe(syncDeviceAlias(identity));
});

it('advertises a deeply nested library within the TXT entry limit and without its path', async () => {
  await startCompanionMdnsAdvertisement({ appVersion: '1.0.0', deviceId: identity, groupDisplayName: 'Library',
    groupId: 'group-1', groupTag: 'tag', port: 38641 });
  stopCompanionMdnsAdvertisement();
  const txt = register.mock.calls[0]![0].txt;
  for (const [key, value] of Object.entries(txt)) {
    expect(Buffer.byteLength(`${key}=${value}`)).toBeLessThanOrEqual(255);
  }
  expect(JSON.stringify(txt)).not.toContain('foliole.db');
});
