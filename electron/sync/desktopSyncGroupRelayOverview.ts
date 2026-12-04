import type { createSlowStepRecorder } from '../diagnostics/slowStepRecorder.js';

import { canQueueDesktopWebDavRotation, desktopWebDavCredentialDeliveryStatus } from './desktopWebDavCredentialDelivery.js';
import { desktopWebDavRelayOverview } from './desktopWebDavRelaySettings.js';
import { loadDesktopWebDavRelayStatus } from './desktopWebDavRelayStatus.js';
import { loadDesktopWebDavUsage } from './desktopWebDavUsage.js';

/** The relay part of the sync group overview, timed step by step: it mixes database reads with a file read. */
export async function loadDesktopSyncGroupRelayOverview(groupId: string,
  timer: ReturnType<typeof createSlowStepRecorder>) {
  const settings = { ...desktopWebDavRelayOverview(groupId),
    credential_delivery: desktopWebDavCredentialDeliveryStatus(groupId),
    credential_offline_rotation_available: canQueueDesktopWebDavRotation(groupId) };
  timer.step('relaySettingsMs');
  const status = await loadDesktopWebDavRelayStatus();
  timer.step('relayStatusMs');
  const usage = await loadDesktopWebDavUsage();
  timer.step('relayUsageMs');
  return { ...settings, ...status, usage };
}
