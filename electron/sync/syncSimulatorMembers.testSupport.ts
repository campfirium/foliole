// Who is in the group and what two members tell each other before a round. These repeat the inner steps of the HTTP
// shells (desktopSyncGroupMemberState.ts, companionSyncGroupMemberState.ts) without the transport.
import { replaceDepartedAdoptionProvider } from '../../lib/core/sync/syncGroupAdoptionSource.js';
import type { SyncGroupMemberStatePayload } from '../../lib/platform/syncGroupMemberStateContract.js';
import { parseSyncGroupMemberState } from '../../lib/platform/syncGroupMemberStateContract.js';
import { createSyncGroupDeviceIdentity } from '../../lib/platform/syncGroupUnifiedContract.js';
import { applyCompanionSyncGroupMemberState, isCompanionSyncGroupDeviceBlocked, loadCompanionSyncGroupMemberState }
  from '../../src/shared/platform/companion/sync/syncGroupMemberStateStore.js';
import type { FixtureMember } from '../database/requestSyncRestoreRecovery.testSupport.js';
import { applyDesktopSyncGroupMemberState, isDesktopSyncGroupDeviceBlocked, loadDesktopSyncGroupMemberState }
  from '../database/syncGroupMemberStateStore.js';

import { desktopRuntime, phoneRuntime } from './syncDesktopRuntime.testSupport.js';
import { asDesktop } from './syncDesktopSwitch.testSupport.js';
import { isMember, type SimDevice } from './syncSimulatorWorld.testSupport.js';

const JOINED_AT = '2026-09-01T00:00:00.000Z';

function member(id: string, index: number, platform: string): FixtureMember {
  const anchor = `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
  const libraryPath = `/sim/${id}`;
  const deviceId = createSyncGroupDeviceIdentity({ device_anchor: anchor, group_id: 'group', library_path: libraryPath,
    path_flavor: 'posix' }).identity_key;
  return { id, deviceId, anchor, libraryPath, platform, joinedAt: JOINED_AT };
}

/** Two computers and a phone start in the group; the second phone starts outside it. */
export const SIM_MEMBERS = [member('source', 1, 'desktop'), member('target', 2, 'desktop'),
  member('observer', 3, 'android-capacitor')];
export const SIM_OUTSIDER = { ...member('pocket', 4, 'android-capacitor'), outside: true };

export const simMember = (id: string) => [...SIM_MEMBERS, SIM_OUTSIDER].find(entry => entry.id === id)!;

export const simIdentity = (id: string) => {
  const entry = simMember(id);
  return createSyncGroupDeviceIdentity({ device_anchor: entry.anchor, group_id: 'group', library_path: entry.libraryPath,
    path_flavor: 'posix' });
};

/** The app on this phone: its database owner stands for this library until another phone is used. */
export function usePhone(device: SimDevice) {
  Object.assign(phoneRuntime, { db: device.peer.db, databasePath: device.peer.file });
}

/** Run production code as this device: a computer on its own library, a phone behind its database owner. */
export async function onDevice<T>(device: SimDevice, work: () => T | Promise<T>): Promise<T> {
  if (!device.desktop) {
    usePhone(device);
    return work();
  }
  let result: T | undefined;
  desktopRuntime.identity = simIdentity(device.id);
  await asDesktop(device.peer, async () => { result = await work(); });
  return result as T;
}

export const inGroup = isMember;

const metadata = (device: SimDevice, key: string) => device.peer.sqlite
  .prepare('SELECT value FROM sync_group_metadata WHERE key = ?').pluck().get(key) as string | undefined;

export const adoptionOf = (device: SimDevice) => {
  const value = metadata(device, 'sync_group_local_adoption');
  return value ? JSON.parse(value) as { providerDeviceId: string; libraryEpoch: string } : null;
};

/** A restore this device heard of and has not applied yet. */
export const pendingRestoreOf = (device: SimDevice) => device.peer.sqlite.prepare(
  `SELECT restore_id, source_device_identity_key AS source FROM sync_group_restore_events
   WHERE applied_at IS NULL ORDER BY restored_at DESC LIMIT 1`).get() as { restore_id: string; source: string } | undefined;

/** The wire: what the other side receives is parsed the way the production reader parses it. */
const sent = (state: SyncGroupMemberStatePayload) => parseSyncGroupMemberState(JSON.parse(JSON.stringify(state)));

export const loadState = (device: SimDevice) => onDevice(device, async () => sent(device.desktop
  ? loadDesktopSyncGroupMemberState() : await loadCompanionSyncGroupMemberState()));

export function applyState(device: SimDevice, incoming: SyncGroupMemberStatePayload) {
  const from = incoming.sender_device_identity_key;
  return onDevice(device, async () => {
    if (device.desktop) {
      const applied = applyDesktopSyncGroupMemberState(incoming, from);
      return { exited: applied.localExited, ready: applied.normalSyncReady, state: sent(applied.state),
        blocked: isDesktopSyncGroupDeviceBlocked(incoming.group_id, from) };
    }
    const applied = await applyCompanionSyncGroupMemberState(incoming, from);
    return { exited: applied.local_exited, ready: applied.normal_sync_ready, state: sent(applied.state),
      blocked: await isCompanionSyncGroupDeviceBlocked(incoming.group_id, from) };
  });
}

/**
 * A device still receiving from a member that is gone goes on from the one it just met. A phone asks around when its
 * provider no longer answers; a computer hears it from any member it exchanges with.
 */
async function takeOverAdoption(receiver: SimDevice, incoming: SyncGroupMemberStatePayload, from: SimDevice) {
  if (!adoptionOf(receiver) || adoptionOf(receiver)!.providerDeviceId === from.peer.deviceId) return false;
  return Boolean(await receiver.peer.db.transaction(tx =>
    replaceDepartedAdoptionProvider(tx, incoming, `http://${from.id}.local`)));
}

/** The dialing device sends its state, the other answers with its own after applying, as one HTTP exchange does. */
export async function exchangeMemberState(initiator: SimDevice, responder: SimDevice) {
  const first = await exchangeOnce(initiator, responder);
  if (await takeOverAdoption(initiator, first.responderState, responder)) return exchangeOnce(initiator, responder);
  // A computer may never dial this member by itself: it takes over when the member reports, and dials it afterwards.
  if (responder.desktop) await takeOverAdoption(responder, first.initiatorState, initiator);
  return first;
}

async function exchangeOnce(initiator: SimDevice, responder: SimDevice) {
  const answered = await applyState(responder, await loadState(initiator));
  const incoming = answered.state;
  const mine = await applyState(initiator, incoming);
  const restore = mine.state.restore;
  return {
    exited: mine.exited || answered.exited,
    // An answering side that will serve an ordinary round reclaims history before it answers.
    responderCollects: answered.ready && !answered.exited,
    blocked: mine.blocked || answered.blocked,
    // The answering side only serves an ordinary round once it counts the caller as ready itself.
    ready: mine.ready && answered.ready && !incoming.adopting_from,
    restoreFromPeer: restore && !restore.applied && incoming.restore?.applied
      && incoming.restore.event.restore_id === restore.event.restore_id
      && restore.event.source_device_identity_key === responder.peer.deviceId ? restore.event.restore_id : null,
    initiatorState: mine.state,
    responderState: incoming
  };
}
