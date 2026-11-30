import { useCallback } from 'react';

import type { DesktopSyncGroupOverviewPayload } from '../../../../lib/platform/nativeCompanionSyncContract';
import { isMobileSyncPlatform } from '../../../../lib/platform/syncSchedulingPlatform';
import { useTranslation } from '../../localization/LocalizationProvider';
import { chooseSyncGroupJoinMode } from '../../ui/chooseSyncGroupJoinMode';
import {
  completeDesktopSyncGroupJoin,
  discoverDesktopSyncGroups,
  loadDesktopSyncGroupOverview,
  onDesktopSyncGroupDiscoveryChanged,
  requestDesktopSyncGroupJoin,
  stopDiscoveringDesktopSyncGroups
} from '../desktopSyncGroupRuntimeRepository';

const JOIN_ACCEPTANCE_POLL_MS = 1_000;

async function waitForJoinAcceptance(expiresAt: string) {
  const deadline = new Date(expiresAt).getTime();
  let lastError: unknown = new Error('sync_group_join_request_expired');
  while (Date.now() < deadline) {
    try { return await completeDesktopSyncGroupJoin(); }
    catch (error) { lastError = error; }
    await new Promise((resolve) => window.setTimeout(resolve, JOIN_ACCEPTANCE_POLL_MS));
  }
  // A replacement from a phone goes on after this window; the settings page says so instead of an error code.
  if (String(lastError).includes('sync_group_sync_incomplete')) {
    const overview = await loadDesktopSyncGroupOverview();
    if (overview.replacing_from_phone) return overview;
  }
  throw lastError;
}

export function useDesktopSyncGroupJoinActions(args: {
  setError(value: string | null): void;
  setIsLoading(value: boolean): void;
  overview: DesktopSyncGroupOverviewPayload;
  setOverview(value: DesktopSyncGroupOverviewPayload): void;
  setPendingActionId(value: string | null): void;
}) {
  const t = useTranslation();
  const { setError, setIsLoading, setOverview, setPendingActionId } = args;
  const run = useCallback(async (id: string, action: () => Promise<DesktopSyncGroupOverviewPayload | null>) => {
    setPendingActionId(id);
    try {
      const overview = await action();
      if (overview) setOverview(overview);
      setError(null);
      return overview;
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Failed to join Sync Group.');
      throw error;
    } finally {
      setPendingActionId(null);
      setIsLoading(false);
    }
  }, [setError, setIsLoading, setOverview, setPendingActionId]);
  return {
    completeJoin: () => run('complete-sync-group-join', completeDesktopSyncGroupJoin),
    discoverGroups: async () => {
      setPendingActionId('discover-sync-groups');
      try {
        const snapshot = await discoverDesktopSyncGroups();
        setError(null);
        return snapshot;
      } finally {
        setPendingActionId(null);
        setIsLoading(false);
      }
    },
    onDiscoveryChanged: onDesktopSyncGroupDiscoveryChanged,
    requestJoin: async (endpointUrl: string) => {
      const candidate = args.overview.join_candidates?.find((value) => value.endpoint_url === endpointUrl);
      if (!candidate) throw new Error('sync_group_discovery_candidate_missing');
      // Replacing the whole group runs between computers only.
      const mode = await chooseSyncGroupJoinMode(t, candidate.group_display_name,
        { allowGroupOverwrite: !isMobileSyncPlatform(candidate.provider_platform) });
      if (!mode) return;
      return run('request-sync-group-join', async () => {
        const overview = await requestDesktopSyncGroupJoin(endpointUrl, mode);
        await stopDiscoveringDesktopSyncGroups();
        setOverview(overview);
        const expiresAt = overview.join_request?.expires_at;
        if (!expiresAt) throw new Error('sync_group_join_not_pending');
        return waitForJoinAcceptance(expiresAt);
      });
    }
  };
}
