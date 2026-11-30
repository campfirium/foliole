import type { DesktopSyncGroupPeer } from './desktopSyncGroupRoutes.js';

/**
 * Where phones of this group were last advertised. They are no route and no upstream: only an explicit
 * "sync now" dials them, while Foliole is open on them.
 */
const phones = new Map<string, DesktopSyncGroupPeer>();

export function rememberDesktopSyncGroupPhone(peer: DesktopSyncGroupPeer) {
  phones.set(peer.peer_device_id, peer);
}

export function forgetDesktopSyncGroupPhone(deviceId?: string) {
  if (deviceId === undefined) phones.clear();
  else phones.delete(deviceId);
}

export function loadDesktopSyncGroupPhoneEndpoints(groupId: string) {
  return [...phones.values()].filter((peer) => peer.group_id === groupId);
}
