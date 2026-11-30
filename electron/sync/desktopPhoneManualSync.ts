import { randomUUID } from 'node:crypto';

import { recordDesktopSyncActivity, type DesktopSyncActivityContext } from './desktopSyncActivityStore.js';
import { desktopSyncChangeSessions } from './desktopSyncChangeSessions.js';
import { loadDesktopSyncGroupPhoneEndpoints } from './desktopSyncGroupPhoneEndpoints.js';
import type { DesktopSyncGroupPeer } from './desktopSyncGroupRoutes.js';
import { continueDesktopSyncGroupSync } from './desktopSyncGroupTransport.js';
import { lanPeerHttp } from './lanPeerHttp.js';

/** Phones already holding a change session sync on their own initiative; the rest can only be reached by dialing. */
export function loadDesktopPhonesToDial(groupId: string) {
  return loadDesktopSyncGroupPhoneEndpoints(groupId)
    .filter((phone) => !desktopSyncChangeSessions().hasSessions(phone.peer_device_id));
}

/**
 * Best effort part of "sync now": a phone that is locked or in the background is ordinary, so nothing here
 * fails the run, marks a route, or continues on its own.
 */
export async function syncDesktopPhonesNow(groupId: string) {
  const phones = loadDesktopPhonesToDial(groupId);
  if (!phones.length) return false;
  const activity: DesktopSyncActivityContext = { runId: randomUUID(), reason: 'manual', startedAt: new Date().toISOString() };
  await recordDesktopSyncActivity(activity, { direction: 'local', kind: 'run_started',
    message: 'Sync started', stage: 'run', status: 'started' });
  let complete = true;
  for (const phone of phones) complete = await syncPhone(phone, activity) && complete;
  await recordDesktopSyncActivity(activity, { direction: 'local', kind: 'run_finished', stage: 'run',
    ...(complete
      ? { message: 'Local sync round completed', result: 'completed', status: 'completed' }
      : { message: 'Sync remains pending.', result: 'partial', status: 'skipped', waiting_for: 'mobile' }) });
  return true;
}

async function syncPhone(phone: DesktopSyncGroupPeer, activity: DesktopSyncActivityContext) {
  let complete = false;
  try {
    const reachable = await lanPeerHttp.fetch(`${phone.endpoint_url}/companion/discovery`,
      { signal: AbortSignal.timeout(2_000) });
    if (reachable.ok) {
      complete = Boolean((await continueDesktopSyncGroupSync(phone, undefined, { manualPhone: true }))?.complete);
    }
  } catch (error) {
    console.info('[sync-group] phone was not synced', {
      error: error instanceof Error ? error.message : String(error), peerDeviceId: phone.peer_device_id
    });
  }
  await recordDesktopSyncActivity(activity, { direction: 'exchange', kind: 'stage_finished', stage: 'sync_pack',
    message: 'sync_pack',
    ...(complete ? { status: 'completed', confirmation: 'saved' } : { status: 'skipped', waiting_for: 'mobile' }) }, phone);
  return complete;
}
