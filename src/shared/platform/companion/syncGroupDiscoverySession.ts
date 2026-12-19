import type { SyncGroupDiscoverySnapshot } from '../../../../lib/platform/syncGroupDiscoveryContract';
import {
  evaluateSyncProtocolVersionHint,
  parseSyncProtocolTxt
} from '../../../../lib/platform/syncProtocolContract';
import { isNativeCompanionNetworkRuntime } from '../companionWorkspaceRuntimeRepository';
import type { CompanionNativeDiscoveryEvent } from '../companionWorkspaceSyncPluginTypes';

import { acquireCompanionDiscovery } from './network/companionDiscoveryLease';
import { createDiscoveryQueries, type DiscoveryAnswers } from './syncGroupDiscoveryQueries';

function isDesktopProvider(platform: string) {
  return ['darwin', 'macos', 'win32', 'windows'].includes(platform.toLowerCase());
}

function searchingSnapshot(event: CompanionNativeDiscoveryEvent): SyncGroupDiscoverySnapshot {
  const incompatible = event.candidates.some((candidate) =>
    evaluateSyncProtocolVersionHint(parseSyncProtocolTxt(candidate.protocol_txt)).status === 'incompatible');
  const status = incompatible ? 'incompatible' : 'no_devices';
  return { candidates: [], change: event.change,
    error_code: incompatible ? 'protocol_incompatible' : null, status };
}

function uniqueSyncGroups<T extends {
  discovery: { group_id: string; group_tag: string; provider_platform: string };
}>(candidates: T[]) {
  const groups = new Map<string, T>();
  for (const candidate of candidates) {
    const identity = `${candidate.discovery.group_id}:${candidate.discovery.group_tag}`;
    const current = groups.get(identity);
    if (!current || (!isDesktopProvider(current.discovery.provider_platform)
      && isDesktopProvider(candidate.discovery.provider_platform))) groups.set(identity, candidate);
  }
  return [...groups.values()];
}

function discoveryErrorCode(status: SyncGroupDiscoverySnapshot['status']) {
  return status === 'incompatible' ? 'protocol_incompatible'
    : status === 'results' ? null : status;
}

/** Android reports one service it could not resolve while the ones it already lists stay valid. */
function listedEvent(event: CompanionNativeDiscoveryEvent): CompanionNativeDiscoveryEvent {
  if (!event.error_code?.startsWith('nsd_resolve_') || event.candidates.length === 0) return event;
  return { ...event, change: 'changed', error_code: null, status: 'results' };
}

function answeredSnapshot({ answered, event, settled }: DiscoveryAnswers): SyncGroupDiscoverySnapshot | null {
  const compatible = uniqueSyncGroups(
    answered.filter((candidate) => candidate.compatibility.status === 'compatible')
  );
  // A failure is only known once every advertised endpoint has answered.
  if (compatible.length === 0 && !settled) return null;
  const status = compatible.length > 0
    ? 'results'
    : answered.length > 0 ? 'incompatible' : 'connection_failed';
  return {
    candidates: compatible.map((candidate) => ({
      endpoint_url: candidate.endpointUrl,
      group_display_name: candidate.discovery.group_display_name,
      group_id: candidate.discovery.group_id,
      group_tag: candidate.discovery.group_tag,
      provider_device_id: candidate.discovery.provider_device_id,
      provider_device_name: candidate.discovery.provider_device_name,
      provider_platform: candidate.discovery.provider_platform
    })),
    change: status === 'results' ? event.change : 'failed',
    error_code: discoveryErrorCode(status),
    status
  };
}

export async function startCompanionSyncGroupDiscoverySession(
  onSnapshot: (snapshot: SyncGroupDiscoverySnapshot) => void
) {
  if (!isNativeCompanionNetworkRuntime()) {
    onSnapshot({ candidates: [], change: 'failed', error_code: 'bridge_incompatible', status: 'incompatible' });
    return async () => undefined;
  }
  let active = true;
  const queries = createDiscoveryQueries((answers) => {
    if (!active) return;
    const snapshot = answeredSnapshot(answers);
    if (snapshot) onSnapshot(snapshot);
  });
  const publish = (nativeEvent: CompanionNativeDiscoveryEvent) => {
    if (!active) return;
    const event = listedEvent(nativeEvent);
    if (event.status === 'results' && event.candidates.length > 0) return queries.update(event);
    queries.clear();
    if (event.status === 'results') return onSnapshot(searchingSnapshot(event));
    onSnapshot({ candidates: [], change: event.change, error_code: event.error_code, status: event.status });
  };
  const deactivate = () => { active = false; queries.clear(); };
  let release: (() => Promise<void>) | null = null;
  try {
    release = await acquireCompanionDiscovery(publish);
  } catch {
    deactivate();
    onSnapshot({ candidates: [], change: 'failed', error_code: 'bridge_incompatible', status: 'incompatible' });
    return async () => undefined;
  }
  return async () => {
    deactivate();
    await release().catch(() => undefined);
  };
}
