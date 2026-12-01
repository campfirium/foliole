import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import type { FramedSyncFilePort } from '../../../../../../lib/core/sync/framedSyncFilePort.js';
import { FRAMED_SYNC_CONTENT_TYPE, FRAMED_SYNC_DEVICE_ID_HEADER, FRAMED_SYNC_LIBRARY_EPOCH_HEADER } from '../../../../../../lib/core/sync/framedSyncHttpContract.js';
import { syncWireDeviceId } from '../../../../../../lib/platform/syncWireDeviceId.js';

import { respondCompanionRequestSync } from './companionRequestSyncResponse.js';
import { touchCompanionSyncPeerRound } from './companionSyncPeerRounds.js';

const CHUNK_BYTES = 512 * 1024;
const FORWARDED_QUERY = ['initiator_device_id', 'initiator_library_epoch', 'responder_device_id',
  'responder_library_epoch', 'peer_round_id', 'peer_round_mode'];

export type PhoneRouteLog = { mode: string; roundMode: string; roundId: string; error?: string }[];

/** Stands in for the native phone route (FolioleRequestSyncRoute); request signatures are not checked here. */
export async function startPhoneRoute(files: FramedSyncFilePort, owner: { library_key: string; generation_id: string },
  knownIdentities: readonly string[]) {
  const log: PhoneRouteLog = [];
  const server = createServer((request, response) => {
    void route(files, owner, knownIdentities, log, request, response).catch(error => response.destroy(error as Error));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('phone_route_address_missing');
  return { log, endpointUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>(resolve => server.close(() => resolve())) };
}

async function route(files: FramedSyncFilePort, owner: { library_key: string; generation_id: string },
  knownIdentities: readonly string[], log: PhoneRouteLog, request: IncomingMessage, response: ServerResponse) {
  const query = new URL(request.url!, 'http://phone').searchParams;
  const entry: PhoneRouteLog[number] = { mode: query.get('request')!,
    roundMode: query.get('peer_round_mode')!, roundId: query.get('peer_round_id')! };
  log.push(entry);
  // As the native route does, work with full identities behind the wire IDs in the query.
  const identityOf = (key: string) =>
    knownIdentities.find(identity => syncWireDeviceId(identity) === query.get(key)) ?? query.get(key);
  const initiator = identityOf('initiator_device_id');
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const bytes = Buffer.concat(chunks);
  const directory = `requests/${crypto.randomUUID()}`;
  for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
    await files.write(`${directory}/http-in-${offset / CHUNK_BYTES}`, bytes.subarray(offset, offset + CHUNK_BYTES));
  }
  try {
    const result = await respondCompanionRequestSync({ ...owner, directory, mode: entry.mode, group_id: 'group',
      request_chunk_count: Math.ceil(bytes.length / CHUNK_BYTES), request_byte_length: bytes.length,
      ...Object.fromEntries(FORWARDED_QUERY.map(key => [key, query.get(key)])),
      initiator_device_id: initiator, responder_device_id: identityOf('responder_device_id') });
    const reply: Uint8Array[] = [];
    for (let index = 0; index < result.response_chunk_count; index++) {
      reply.push((await files.read(`${directory}/http-out-${index}`))!);
    }
    if (entry.roundMode === 'single' || entry.roundMode === 'finish') {
      await touchCompanionSyncPeerRound({ ...owner, peer_device_id: initiator,
        peer_round_id: entry.roundId, direction: 'inbound', finish_round: true });
    }
    response.writeHead(200, { 'Content-Type': FRAMED_SYNC_CONTENT_TYPE,
      [FRAMED_SYNC_DEVICE_ID_HEADER]: query.get('responder_device_id')!,
      [FRAMED_SYNC_LIBRARY_EPOCH_HEADER]: query.get('responder_library_epoch')! });
    response.end(Buffer.concat(reply));
  } catch (error) {
    entry.error = error instanceof Error ? error.message : String(error);
    response.writeHead(400, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: entry.error }));
  } finally {
    await files.remove(directory);
  }
}
