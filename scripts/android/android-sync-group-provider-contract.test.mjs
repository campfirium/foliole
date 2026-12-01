// @vitest-environment node

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const javaRoot = path.join(root, 'android/app/src/main/java/com/foliole/android');
const readJava = (name) => readFile(path.join(javaRoot, name), 'utf8');

it('serves one active Group/Device provider surface on the stable LAN port', async () => {
  const server = await readJava('FolioleCompanionSyncGroupServer.java');
  expect(server).toContain('private static final int SYNC_PORT = BuildConfig.FOLIOLE_COMPANION_SYNC_PORT;');
  for (const route of [
    '/companion/discovery', '/sync-group/join-requests', '/sync-group/join-acceptance',
    '/sync-group/member-state', '/companion/framed-sync'
  ]) expect(server).toContain(`path.equals("${route}")`);
  for (const retiredRoute of [
    '/companion/sync-pack', '/companion/content-blobs', '/companion/content-blob',
    '/companion/attachment-resource'
  ]) expect(server).not.toContain(`path.equals("${retiredRoute}")`);
  expect(server).toMatch(/FolioleCompanionFramedSyncRoute\.handle[\s\S]*auth\.authenticate\(request\)/u);
  expect(server).not.toMatch(/pairing|authorization_id|timeline_id/iu);
  expect(server).toMatch(/joins\.receive[\s\S]*stateChanged\.run\(\)/u);
});

it('authenticates provider reads with the group key and an active Device fact', async () => {
  const auth = await readJava('FolioleCompanionSyncGroupRequestAuth.java');
  expect(auth).toContain('FolioleCompanionCurrentGroupCredential.load(');
  expect(auth).toContain('bridge.request("verify_device"');
  expect(auth).toContain('sync_group_device_not_active');
  expect(auth).toContain('replayed_nonce');
  expect(auth).not.toMatch(/Pairing|Member|authorization_id/u);
});

it('routes inventory and objects through the authenticated request boundary', async () => {
  const route = await readJava('FolioleCompanionFramedSyncRoute.java');
  const respond = await readJava('FolioleRequestSyncRoute.java');
  expect(route).toContain('authenticatedPeer.wireDeviceId.equals(identity.get("initiator_device_id"))');
  expect(route).toContain('framed_sync_responder_identity_mismatch');
  expect(route).toContain('request_sync_required');
  expect(route).toContain('request.signatureBodySha256()');
  expect(route).toContain('FolioleRequestSyncRoute.respond(');
  expect(respond).toContain('bridge.request("respond_request_sync", payload, owner)');
  expect(respond).toContain('FolioleRequestSyncHttpChunks.read(');
  expect(respond).toContain('FolioleRequestSyncHttpChunks.write(');
  expect(respond).toContain('finally {\n            try { files.remove(directory); }');
});

it('publishes Device discovery facts and waits for NSD retirement', async () => {
  const advertisement = await readJava('FolioleCompanionNsdAdvertisement.java');
  for (const key of [
    'device_id', 'group_id', 'group_tag', 'provider_platform', 'runtime_instance_id'
  ]) expect(advertisement).toContain(`put(info, "${key}"`);
  expect(advertisement).toContain('unregistered.await(5, TimeUnit.SECONDS)');
  expect(advertisement).not.toMatch(/peer_id|provider_device_|timeline_id|authorization_id/u);
});

it('keeps provider lifecycle state complete and owned by one active bridge', async () => {
  const bridge = await readJava('FolioleCompanionSyncGroupDataBridge.java');
  const plugin = await readJava('FolioleCompanionSyncPlugin.java');
  const provider = await readJava('FolioleCompanionSyncGroupProvider.java');
  expect(plugin).toContain('FolioleCompanionSyncGroupDataBridge.install(getContext(), this, this::dispatchDataRequest)');
  expect(bridge).toContain('active.replaceDispatcher(dispatcher)');
  expect(provider).not.toContain('replaceDispatcher');
  expect(provider).toContain('FolioleCompanionSyncGroupDataBridge.beginProviderStart(owner, document)');
  expect(provider).toContain('FolioleCompanionSyncGroupDataBridge.isProviderStartCurrent(request)');
  expect(provider).toContain('activeOwner = owner; dataBridge = bridge;');
  expect(provider).toContain('server = new FolioleCompanionSyncGroupServer');
  expect(provider).toContain('advertisement = FolioleCompanionNsdAdvertisement.start');
  expect(provider).toContain('advertisement = null; server = null;');
  expect(bridge).toContain('private static Object activeOwner;');
  expect(plugin).toContain('fileExecutor.execute(() -> FolioleCompanionSyncGroupProvider.pause(this))');
  expect(plugin).toContain('fileExecutor.shutdown();');
  expect(plugin).not.toContain('fileExecutor.shutdownNow();');
});
