import { SYNC_GROUP_UNKNOWN_JOINED_AT, type SyncGroupDevicePayload } from '../../platform/syncGroupContract.js';

/**
 * A departing member says so once, whether or not the two are ready for ordinary sync: a member that never
 * finished joining would otherwise stay listed and keep the group line from forming. Only its own word about
 * the membership held here, or a newer one, counts.
 */
export function selfReportsDeparture(existing: Pick<SyncGroupDevicePayload, 'joined_at'> | undefined,
  own: Pick<SyncGroupDevicePayload, 'joined_at' | 'left_at' | 'state'> | undefined) {
  return Boolean(existing && own?.state === 'left' && (own.left_at ?? '') >= own.joined_at &&
    (existing.joined_at === SYNC_GROUP_UNKNOWN_JOINED_AT || own.joined_at >= existing.joined_at));
}
