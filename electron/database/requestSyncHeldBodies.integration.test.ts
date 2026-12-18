// @vitest-environment node
import { hexToBytes } from '@noble/hashes/utils.js';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { hashTextBody } from '../../lib/core/database/textBodyHash.js';
import { FRAMED_SYNC_FRAME_TYPES } from '../../lib/core/sync/framedSyncContract.js';
import { resolveFramedSyncDifferenceRequest } from '../../lib/core/sync/framedSyncDifferenceRequest.js';
import { compareFramedSyncInventories, type FramedSyncInventoryDifference } from '../../lib/core/sync/framedSyncInventory.js';
import { readFramedSyncInventoryEntry } from '../../lib/core/sync/framedSyncInventoryRead.js';
import { decodeAndValidateProtocolMessage, encodeValidatedProtocolMessage,
  type ValidatedProtocolMessage } from '../../lib/core/sync/framedSyncProtocolCodec.js';
import { receiveRequestSyncBatch } from '../../lib/core/sync/requestSyncBatchReceiver.js';
import { requestSyncBatchMessages, withRequestSyncBatchSnapshot } from '../../lib/core/sync/requestSyncBatchSnapshot.js';
import { requestSyncDifferenceMessages, readRequestSyncDifference } from '../../lib/core/sync/requestSyncDifferenceWire.js';
import { HELD_BODY_UNAVAILABLE, rememberHeldBodyUnavailable, restoreHeldBodies,
  withoutUnavailableHeldBodies } from '../../lib/core/sync/requestSyncHeldBodies.js';
import { isRequestSyncObjectFailure } from '../../lib/core/sync/requestSyncObjectFailure.js';
import { prepareRequestSyncWire } from '../../lib/core/sync/requestSyncWire.js';
import { hashText } from '../../lib/core/sync/syncNodeResolution.js';
import type { NativeSyncNodeRecord } from '../../lib/platform/nativeSyncContract.js';

import { activateBatchReceiver, batchFixture, batchId, context, groupKey, peerState } from './requestSyncBatch.testSupport.js';
import { textBranch } from './topicTextState.testSupport.js';

type Fixture = Awaited<ReturnType<typeof batchFixture>>;
let sender: Fixture;
let receiver: Fixture;

beforeEach(async () => {
  sender = await batchFixture();
  receiver = await batchFixture();
  activateBatchReceiver(receiver);
});
afterEach(async () => { await sender.close(); await receiver.close(); });

const requestId = new Uint8Array(16).fill(1);
const bodyA = `Body A ${'a'.repeat(5_000)}`;
const bodyB = `Body B ${'b'.repeat(5_000)}`;

function retitled(id: string, parent: NativeSyncNodeRecord, title: string, body = parent.body_text!) {
  const record = textBranch(id, body, parent);
  return { ...record, content_hash: hashText(`${id}\n${title}\n${body}`), snapshot: { ...record.snapshot, title } };
}

async function entry(fixture: Fixture) {
  const value = await readFramedSyncInventoryEntry(fixture.device.db, { objectType: 'node', globalId: 'topic' });
  if (!value) throw new Error('test_entry_missing');
  return value;
}

async function outgoing() {
  const difference = compareFramedSyncInventories({ local: [await entry(sender)], remote: [await entry(receiver)] })
    .find(value => value.direction === 'local_to_remote');
  if (!difference) throw new Error('test_difference_missing');
  return difference;
}

async function transfer(difference: FramedSyncInventoryDifference,
  options: { need?: FramedSyncInventoryDifference['need']; rejectOmittedBodies?: boolean } = {}) {
  let chunks = 0;
  const identity = { requestId, objectType: 'node', globalId: 'topic' };
  const selection = { ...identity, resolve: async () => difference };
  const results = await withRequestSyncBatchSnapshot(sender.host, [selection], undefined, async objects => {
    const wire = await prepareRequestSyncWire({ context, groupKey, messages: async function* (contextId) {
      for await (const message of requestSyncBatchMessages(objects, contextId, batchId)) {
        if (message.payloadCase === 'blob_chunk') chunks++;
        yield message;
      }
    } });
    const received = await receiveRequestSyncBatch(receiver.host, { ...wire, context, groupKey, peerState,
      author: 'initiator', requestId: batchId,
      expected: [{ ...identity, ...(options.need ? { need: options.need } : {}) }],
      ...(options.rejectOmittedBodies ? { rejectOmittedBodies: true } : {}) });
    return received.results;
  });
  return { chunks, result: results[0]! };
}

async function seed(...records: NativeSyncNodeRecord[]) {
  await sender.device.receive(records);
  await receiver.device.receive(records);
}

async function assertSameCurrent() {
  const [source, target] = [await sender.device.current(), await receiver.device.current()];
  expect(target.version_id).toBe(source.version_id);
  expect(target.body_text).toBe(source.body_text);
  expect(target.snapshot.title).toBe(source.snapshot.title);
  expect(await receiver.device.wholeBodies()).toEqual(await sender.device.wholeBodies());
}

it('sends no body bytes for a metadata-only change, and still sends a changed body', async () => {
  const first = textBranch('first', bodyA);
  await seed(first);
  const renamed = retitled('renamed', first, 'Renamed');
  await sender.device.receive([renamed]);
  expect(await transfer(await outgoing())).toMatchObject({ chunks: 0, result: { error: '' } });
  await assertSameCurrent();
  await sender.device.receive([retitled('edited', renamed, 'Renamed', bodyB)]);
  const edited = await transfer(await outgoing());
  expect(edited.result.error).toBe('');
  expect(edited.chunks).toBeGreaterThan(0);
  await assertSameCurrent();
});

it.each([
  ['released', 'NULL'], ['recorded hash disagreeing with the stored text', "'other text'"]
])('defers the object when a held body is %s, then sends it in full', async (_label, stored) => {
  const first = textBranch('first', bodyA);
  await seed(first);
  await sender.device.receive([retitled('renamed', first, 'Renamed')]);
  const stale = await outgoing();
  expect(stale.need.heldBodyHashes).toHaveLength(1);
  receiver.device.sqlite.prepare(`UPDATE node_sync_versions SET body_text = ${stored} WHERE version_id = 'first'`).run();
  const deferred = await transfer(stale);
  expect(deferred.result.error).toBe(HELD_BODY_UNAVAILABLE);
  expect(isRequestSyncObjectFailure(deferred.result.error)).toBe(false);
  expect(receiver.device.sqlite.prepare("SELECT current_version_id AS id FROM nodes WHERE id = 'topic'").get()).toEqual({ id: 'first' });
  rememberHeldBodyUnavailable('topic');
  const retried = await transfer(withoutUnavailableHeldBodies(await outgoing()));
  expect(retried.result.error).toBe('');
  expect(retried.chunks).toBeGreaterThan(0);
  expect((await receiver.device.current()).body_text).toBe(bodyA);
});

it('reads an alternative body kept in a version snapshot', async () => {
  await seed(textBranch('first', bodyA));
  const data = new TextEncoder().encode(bodyB);
  receiver.device.sqlite.prepare(`UPDATE node_sync_versions SET snapshot_json =
    json_set(snapshot_json, '$.text_alternative_bodies', json(?)) WHERE version_id = 'first'`)
    .run(JSON.stringify([{ hash: hashTextBody(bodyB), text: bodyB }]));
  const restored: Uint8Array[] = [];
  const blob = { byteLength: BigInt(data.byteLength), required: true, role: 1, sha256: hexToBytes(hashTextBody(bodyB)) };
  expect(await restoreHeldBodies(receiver.device.db, 'topic', [blob], async (_blob, bytes) => { restored.push(bytes); })).toBe(true);
  expect(restored).toEqual([data]);
  expect(await restoreHeldBodies(receiver.device.db, 'another', [blob], async () => {})).toBe(false);
});

it('carries the held hashes through a pull request and accepts nothing unrequested', async () => {
  const first = textBranch('first', bodyA);
  await seed(first);
  await sender.device.receive([retitled('renamed', first, 'Renamed')]);
  const wanted = compareFramedSyncInventories({ local: [await entry(receiver)], remote: [await entry(sender)] })
    .find(value => value.direction === 'remote_to_local')!;
  const messages: ValidatedProtocolMessage[] = [];
  for await (const message of requestSyncDifferenceMessages(wanted)) {
    messages.push(decodeAndValidateProtocolMessage(
      encodeValidatedProtocolMessage(message.payloadCase, message.payload), FRAMED_SYNC_FRAME_TYPES.sessionControl));
  }
  const request = await readRequestSyncDifference((async function* () { yield* messages; })());
  const resolved = resolveFramedSyncDifferenceRequest(await entry(sender), request);
  expect(resolved.need.heldBodyHashes).toEqual(wanted.need.heldBodyHashes);
  const unrequested = { ...wanted.need };
  delete (unrequested as { heldBodyHashes?: unknown }).heldBodyHashes;
  await expect(transfer(resolved, { need: unrequested })).rejects.toThrow('request_sync_body_omission_unrequested');
  await expect(transfer(resolved, { rejectOmittedBodies: true })).rejects.toThrow('request_sync_body_omission_unrequested');
  expect(await transfer(resolved, { need: wanted.need })).toMatchObject({ chunks: 0, result: { error: '' } });
  await assertSameCurrent();
});
