import { createDesktopWorkgroupPost, readDesktopWorkgroupResponse } from './desktopSyncGroupHttp.js';
import { exchangeDesktopSyncGroupMemberState } from './desktopSyncGroupMemberState.js';
import { assertDesktopSyncGroupPeerCompatible } from './desktopSyncGroupPeerCompatibility.js';
import type { DesktopSyncGroupPeer } from './desktopSyncGroupRoutes.js';
import { lanPeerHttp } from './lanPeerHttp.js';
import type { ReadwiseHandoffLibrary } from './readwiseHandoffLibrary.js';
import { handleReadwiseOwnerStop, READWISE_OWNER_STOP_PATH, type ReadwiseStopRequest } from './readwiseOwnerStop.js';
import { loadDesktopWorkgroupKey } from './workgroupKeyStore.js';

const STOP_WAIT_MS = 30_000;

async function requestRemoteStop(peer: DesktopSyncGroupPeer, request: ReadwiseStopRequest, library: ReadwiseHandoffLibrary) {
  const encrypted = await library.run(() => {
    const key = loadDesktopWorkgroupKey(request.groupId);
    if (!key) throw new Error('readwise_group_key_missing');
    return createDesktopWorkgroupPost({ body: JSON.stringify(request), groupId: request.groupId,
      localDeviceId: request.targetId, pathWithQuery: READWISE_OWNER_STOP_PATH,
      secret: key.group_key });
  });
  let response: Response;
  try {
    response = await lanPeerHttp.fetch(`${peer.endpoint_url}${READWISE_OWNER_STOP_PATH}`, {
      body: encrypted.body, headers: encrypted.headers, method: 'POST',
      signal: AbortSignal.timeout(5_000)
    });
  } catch { throw new Error('readwise_member_unreachable'); }
  const body = await readDesktopWorkgroupResponse({ assertCurrent: library.assertCurrent, contentType: 'application/json; charset=utf-8',
    groupId: request.groupId, method: 'POST', pathWithQuery: READWISE_OWNER_STOP_PATH, response });
  return JSON.parse(body.toString('utf8')) as Record<string, unknown>;
}

function validStopAck(value: Record<string, unknown>, request: ReadwiseStopRequest, deviceId: string) {
  return value.status === 'stopped' && value.groupId === request.groupId &&
    value.completionId === request.completionId && value.epoch === request.epoch &&
    value.ownerId === request.ownerId && value.requestId === request.requestId &&
    value.targetId === request.targetId && value.oldDeviceId === deviceId;
}

/** A computer that has just gone offline keeps its known address for a while, so the request itself fails. */
async function reachMember<T>(request: () => Promise<T>) {
  try { return await request(); }
  catch (error) {
    const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : '';
    const offline = ['AbortError', 'TimeoutError', 'TypeError'].includes(name);
    throw offline ? new Error('readwise_member_unreachable', { cause: error }) : error;
  }
}

/** Resolves only once the computer has confirmed, for this exact request, that it stopped importing. */
export async function waitForReadwiseStop(deviceId: string, peer: DesktopSyncGroupPeer | null,
  request: ReadwiseStopRequest, library: ReadwiseHandoffLibrary) {
  if (peer) {
    const membership = await reachMember(async () => {
      await assertDesktopSyncGroupPeerCompatible(peer);
      return exchangeDesktopSyncGroupMemberState(peer, library.assertCurrent);
    });
    if (membership.localExited || membership.peerBlocked) throw new Error('readwise_member_unavailable');
  }
  const deadline = Date.now() + STOP_WAIT_MS;
  while (Date.now() < deadline) {
    const response = peer
      ? await requestRemoteStop(peer, request, library)
      : await library.run(() => handleReadwiseOwnerStop(JSON.stringify(request), request.targetId));
    if (validStopAck(response, request, deviceId)) return;
    if (response.status === 'settings-behind') throw new Error('readwise_settings_behind');
    if (response.status !== 'pending' || response.requestId !== request.requestId) {
      throw new Error('readwise_stop_ack_invalid');
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('readwise_stop_pending_retry');
}
