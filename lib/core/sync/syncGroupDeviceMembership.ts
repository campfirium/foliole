import type { SyncGroupDevicePayload } from '../../platform/syncGroupContract.js';

type DeviceState = SyncGroupDevicePayload['state'];
type Membership = Pick<SyncGroupDevicePayload, 'joined_at' | 'state'>;

/**
 * Every join starts a new membership, which only the joining device dates: another device's `joined_at`
 * for it comes from that device's clock. A newer membership the member reports itself replaces what is
 * stored. A departure from an older one is late, unless it was made after the stored membership began.
 * Otherwise a departure sticks until a removal is superseded.
 */
export function mergedSyncGroupDeviceMembership(input: {
  existing: Membership | undefined;
  incoming: Membership & Pick<SyncGroupDevicePayload, 'left_at'>;
  isLocal: boolean; isSelfReport: boolean;
  blocked: boolean; removalSuperseded: boolean; staleRemoval: boolean;
}) {
  const { existing, incoming } = input;
  const dated = !existing || (input.isSelfReport && !input.blocked);
  return { joinedAt: dated ? incoming.joined_at : existing.joined_at, state: mergedState(input) };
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
  const canRevive = !blocked && incoming.state === 'active' && input.removalSuperseded;
  return existing.state === 'left' && !canRevive ? 'left' : incoming.state;
}

/** Membership dates only move forward, and a newer membership brings its own departure time. */
export const SYNC_GROUP_DEVICE_MEMBERSHIP_UPDATE_SQL = `state = excluded.state,
      joined_at = MAX(sync_group_devices.joined_at, excluded.joined_at),
      left_at = CASE WHEN excluded.state = 'active' THEN NULL
        WHEN excluded.joined_at > sync_group_devices.joined_at THEN excluded.left_at
        ELSE COALESCE(sync_group_devices.left_at, excluded.left_at) END`;
