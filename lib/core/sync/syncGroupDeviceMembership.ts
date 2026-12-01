import { SYNC_GROUP_UNKNOWN_JOINED_AT, type SyncGroupDevicePayload } from '../../platform/syncGroupContract.js';
import type { SyncGroupRemovalDecisionPayload } from '../../platform/syncGroupMemberStateContract.js';

type DeviceState = SyncGroupDevicePayload['state'];
type Membership = Pick<SyncGroupDevicePayload, 'joined_at' | 'state'>;

/**
 * Every join starts a new membership, which only the joining device dates: another device's `joined_at`
 * for it comes from that device's clock. A newer membership the member reports itself replaces what is
 * stored, and any date replaces an unknown one. A departure from an older one is late, unless it was
 * made after the stored membership began. Otherwise a departure sticks until a removal is superseded.
 */
export function mergedSyncGroupDeviceMembership(input: {
  existing: (Membership & { left_at?: string | null }) | undefined;
  incoming: Membership & Pick<SyncGroupDevicePayload, 'left_at'>;
  isLocal: boolean; isSelfReport: boolean;
  blocked: boolean; removalSupersededAt: string | null; staleRemoval: boolean;
}) {
  const { existing, incoming } = input;
  const dated = !existing || existing.joined_at === SYNC_GROUP_UNKNOWN_JOINED_AT
    || (input.isSelfReport && !input.blocked);
  return { joinedAt: dated ? incoming.joined_at : existing.joined_at, state: mergedState(input) };
}

/**
 * A member that joined again says so itself, and is believed before it is ready for ordinary sync: a departure
 * heard from its earlier membership would otherwise keep it out of the very restore that makes the two ready.
 */
export function selfReportsNewerMembership(existing: Pick<Membership, 'joined_at'> | undefined, own: Membership) {
  return Boolean(existing && own.state === 'active' && own.joined_at > existing.joined_at);
}

/**
 * A removal another member saw superseded is passed on before the two are ready: until then a member still holding
 * it refuses the returning device's restore. The removed device's own word does not count.
 */
export function supersededRemovalStatements(groupId: string, senderId: string,
  removals: readonly SyncGroupRemovalDecisionPayload[]) {
  return removals.filter(removal => removal.superseded_at && removal.target_device_identity_key !== senderId)
    .map(removal => ({
      sql: `UPDATE sync_group_removal_decisions SET superseded_at = ?
        WHERE group_id = ? AND decision_id = ? AND target_device_identity_key = ? AND superseded_at IS NULL`,
      params: [removal.superseded_at!, groupId, removal.decision_id, removal.target_device_identity_key]
    }));
}

function mergedState(input: Parameters<typeof mergedSyncGroupDeviceMembership>[0]): DeviceState {
  const { existing, incoming, blocked } = input;
  if (input.isLocal) return 'active';
  if (!existing) return incoming.state;
  if (existing.state === 'active' && input.staleRemoval) return 'active';
  if (!blocked) {
    if (input.isSelfReport && incoming.joined_at > existing.joined_at) return incoming.state;
    const earlierDeparture = incoming.state === 'left' && incoming.joined_at < existing.joined_at
      && (incoming.left_at ?? '') <= existing.joined_at;
    if (earlierDeparture) return existing.state;
  }
  // A superseded removal undoes only a departure made before it was superseded, never one that followed.
  const canRevive = !blocked && incoming.state === 'active' && input.removalSupersededAt !== null
    && input.removalSupersededAt >= (existing.left_at ?? '');
  return existing.state === 'left' && !canRevive ? 'left' : incoming.state;
}

/** Membership dates only move forward, and a newer membership brings its own departure time. */
export const SYNC_GROUP_DEVICE_MEMBERSHIP_UPDATE_SQL = `state = excluded.state,
      joined_at = MAX(sync_group_devices.joined_at, excluded.joined_at),
      left_at = CASE WHEN excluded.state = 'active' THEN NULL
        WHEN excluded.joined_at > sync_group_devices.joined_at THEN excluded.left_at
        ELSE COALESCE(sync_group_devices.left_at, excluded.left_at) END`;
