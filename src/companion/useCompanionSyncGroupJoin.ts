import { useCallback, useEffect, useRef, useState } from 'react';

import type { NativeCompanionBootstrapState } from '../../lib/platform/nativeCompanionContract';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import { publishCompanionSyncMembershipChanged } from '../shared/platform/companion/sync/companionSyncApplied';
import { hydrateCompanionSyncGroupAdoptionRun } from '../shared/platform/companion/sync/companionSyncGroupAdoptionRun';
import { createCompanionOwnSyncGroup } from '../shared/platform/companion/sync/companionSyncGroupCreateClient';
import { loadCompanionSyncGroup } from '../shared/platform/companion/sync/syncGroupStore';
import { startCompanionSyncGroupDiscoverySession } from '../shared/platform/companion/syncGroupDiscoverySession';
import {
  cancelCompanionSyncGroupJoin,
  completeCompanionSyncGroupJoin,
  requestCompanionSyncGroupJoin
} from '../shared/platform/companionSyncGroupJoinClient';
import { chooseSyncGroupJoinMode } from '../shared/ui/chooseSyncGroupJoinMode';

import type {
  CompanionSyncGroupDiscovery,
  PendingSyncGroupJoinRequest
} from './companionSyncGroupJoinModel';
import { useCompanionSyncGroupAdoptionRun } from './useCompanionSyncGroupAdoptionRun';

export type CompanionSyncGroupJoinStatus = 'idle' | 'discovering' | 'requesting' | 'awaiting-acceptance' | 'adopting';

interface SyncGroupJoinArgs {
  bootstrapState: NativeCompanionBootstrapState;
  onError(message: string | null): void;
  onSaveEndpoint(endpointUrl: string): Promise<unknown>;
}

function mapCandidates(snapshot: Parameters<Parameters<typeof startCompanionSyncGroupDiscoverySession>[0]>[0]) {
  return snapshot.candidates.map((candidate): CompanionSyncGroupDiscovery => ({
    appVersion: '',
    compatibility: { missing_capabilities: [], negotiated_version: null, reason: null, status: 'compatible' },
    endpointUrl: candidate.endpoint_url,
    groupDisplayName: candidate.group_display_name,
    groupId: candidate.group_id,
    groupTag: candidate.group_tag,
    providerDeviceId: candidate.provider_device_id,
    providerDeviceName: candidate.provider_device_name,
    providerPlatform: candidate.provider_platform
  }));
}

function pendingFromCandidate(
  result: Awaited<ReturnType<typeof requestCompanionSyncGroupJoin>>,
  candidate: CompanionSyncGroupDiscovery
): PendingSyncGroupJoinRequest {
  return { endpointUrl: result.endpoint_url, expiresAt: result.expires_at,
    groupId: result.group_id, providerDeviceId: candidate.providerDeviceId, requestId: result.request_id };
}

function matchesPending(candidate: Parameters<typeof mapCandidates>[0]['candidates'][number], pending: PendingSyncGroupJoinRequest) {
  return candidate.group_id === pending.groupId
    && candidate.provider_device_id === pending.providerDeviceId
    && candidate.endpoint_url === pending.endpointUrl;
}

function useJoinCompletion(args: {
  config: SyncGroupJoinArgs;
  pendingRequest: PendingSyncGroupJoinRequest | null;
  pendingRequestRef: React.MutableRefObject<PendingSyncGroupJoinRequest | null>;
  setJoined(value: boolean): void;
  setPendingRequest(value: PendingSyncGroupJoinRequest | null): void;
  setStatus(value: CompanionSyncGroupJoinStatus): void;
}) {
  const completionRef = useRef<Promise<unknown> | null>(null);
  const onErrorRef = useRef(args.config.onError);
  onErrorRef.current = args.config.onError;
  const databasePath = args.config.bootstrapState.database_path;
  const { pendingRequest, pendingRequestRef, setJoined, setPendingRequest, setStatus } = args;
  return useCallback(async (request = pendingRequest) => {
    if (!request || !databasePath) return null;
    completionRef.current ??= completeCompanionSyncGroupJoin({
      databasePath,
      endpointUrl: request.endpointUrl,
      providerDeviceId: request.providerDeviceId,
      onAccepted: () => {
        if (pendingRequestRef.current?.requestId === request.requestId) setStatus('adopting');
      },
      requestId: request.requestId
    }).then((group) => {
      setPendingRequest(null); setStatus('idle'); onErrorRef.current(null);
      setJoined(true);
      publishCompanionSyncMembershipChanged();
      return group;
    }, async (error: unknown) => {
      // Membership already written: the scheduler continues the interrupted adoption.
      if (await loadCompanionSyncGroup().catch(() => null)) { setPendingRequest(null); setStatus('idle'); setJoined(true); }
      throw error;
    }).finally(() => { completionRef.current = null; });
    return completionRef.current;
  }, [databasePath, pendingRequest, pendingRequestRef, setJoined, setPendingRequest, setStatus]);
}

function useGroupCreation(config: SyncGroupJoinArgs, setJoined: (value: boolean) => void) {
  return useCallback(async () => {
    const databasePath = config.bootstrapState.database_path;
    if (!databasePath) return;
    config.onError(null);
    try {
      await createCompanionOwnSyncGroup(databasePath);
    } catch (error) {
      config.onError(error instanceof Error ? error.message : String(error));
      return;
    }
    setJoined(true);
    publishCompanionSyncMembershipChanged();
  }, [config, setJoined]);
}

function useJoinCancellation(args: {
  config: SyncGroupJoinArgs;
  pendingRequest: PendingSyncGroupJoinRequest | null;
  pendingRequestRef: React.MutableRefObject<PendingSyncGroupJoinRequest | null>;
  setPendingRequest(value: PendingSyncGroupJoinRequest | null): void;
  setStatus(value: CompanionSyncGroupJoinStatus): void;
}) {
  return useCallback(() => {
    if (args.pendingRequest) cancelCompanionSyncGroupJoin(args.pendingRequest.requestId);
    args.pendingRequestRef.current = null;
    args.setPendingRequest(null); args.setStatus('idle'); args.config.onError(null);
  }, [args]);
}

function useJoinAcceptancePolling(
  pendingRequest: PendingSyncGroupJoinRequest | null,
  complete: (request?: PendingSyncGroupJoinRequest | null) => Promise<unknown>
) {
  useEffect(() => {
    if (!pendingRequest) return;
    let active = true;
    let timer: number | null = null;
    const poll = async () => {
      if (!active) return;
      try {
        if (Date.now() >= new Date(pendingRequest.expiresAt).getTime()) {
          const group = await loadCompanionSyncGroup();
          if (!active || group?.group_id !== pendingRequest.groupId) return;
        }
        await complete(pendingRequest);
      }
      catch { if (active) timer = window.setTimeout(poll, 1_000); }
    };
    timer = window.setTimeout(poll, 250);
    return () => {
      active = false;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [complete, pendingRequest]);
}

function useJoinRequest(args: { config: SyncGroupJoinArgs; discoveries: CompanionSyncGroupDiscovery[];
  pendingRequestRef: React.MutableRefObject<PendingSyncGroupJoinRequest | null>;
  setPendingRequest(value: PendingSyncGroupJoinRequest | null): void;
  setStatus(value: CompanionSyncGroupJoinStatus): void;
}) {
  const t = useTranslation();
  const { discoveries, pendingRequestRef, setPendingRequest, setStatus } = args;
  return useCallback(async (endpointUrl: string) => {
    const databasePath = args.config.bootstrapState.database_path;
    if (!databasePath) throw new Error('companion_database_unavailable');
    const candidate = discoveries.find((value) => value.endpointUrl === endpointUrl);
    if (!candidate) throw new Error('sync_group_discovery_candidate_missing');
    // A computer never fetches from a phone, so a phone cannot offer to overwrite the group.
    const mode = await chooseSyncGroupJoinMode(t, candidate.groupDisplayName, { allowGroupOverwrite: false, backsUpLibrary: false });
    if (!mode) return null;
    setStatus('requesting'); args.config.onError(null);
    try {
      const result = await requestCompanionSyncGroupJoin({
        databasePath,
        endpointUrl: candidate.endpointUrl,
        groupId: candidate.groupId,
        mode
      });
      const next = pendingFromCandidate(result, candidate);
      pendingRequestRef.current = next;
      setPendingRequest(next); setStatus('awaiting-acceptance');
      await args.config.onSaveEndpoint(result.endpoint_url);
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setStatus('idle'); args.config.onError(message);
      throw error;
    }
  }, [args, discoveries, t]);
}

/** Search results and errors from the old membership would otherwise stand in for the create/connect page. */
function useLeaveReset(reset: () => void) {
  const resetRef = useRef(reset);
  resetRef.current = reset;
  return useCallback(() => resetRef.current(), []);
}

export function useCompanionSyncGroupJoin(args: SyncGroupJoinArgs) {
  const [discoveries, setDiscoveries] = useState<CompanionSyncGroupDiscovery[]>([]);
  const [pendingRequest, setPendingRequest] = useState<PendingSyncGroupJoinRequest | null>(null);
  const [status, setStatus] = useState<CompanionSyncGroupJoinStatus>('idle');
  const [joined, setJoined] = useState(false);
  const pendingRequestRef = useRef<PendingSyncGroupJoinRequest | null>(null);
  const onResumeErrorRef = useRef(args.onError);
  onResumeErrorRef.current = args.onError;
  const stopRef = useRef<null | (() => Promise<void>)>(null);
  const complete = useJoinCompletion({ config: args, pendingRequest, pendingRequestRef,
    setJoined, setPendingRequest, setStatus });
  const cancel = useJoinCancellation({ config: args, pendingRequest, pendingRequestRef, setPendingRequest, setStatus });
  const stopDiscovery = useCallback(async () => {
    const stop = stopRef.current;
    stopRef.current = null;
    await stop?.();
  }, []);
  const discover = useCallback(async () => {
    await stopDiscovery();
    setStatus('discovering'); args.onError(null);
    let discoveryFailed = false;
    stopRef.current = await startCompanionSyncGroupDiscoverySession((snapshot) => {
      setDiscoveries(mapCandidates(snapshot));
      if (snapshot.status === 'permission_required' || snapshot.status === 'unavailable'
        || snapshot.status === 'incompatible' || snapshot.status === 'connection_failed'
        || snapshot.status === 'no_devices') {
        discoveryFailed = true;
        args.onError(snapshot.error_code === 'protocol_incompatible'
          ? 'protocol_incompatible' : `discovery_${snapshot.status}`); setStatus('idle');
      } else if (snapshot.status === 'results' && discoveryFailed) {
        discoveryFailed = false;
        args.onError(null);
      }
      const pending = pendingRequestRef.current;
      if (pending && snapshot.candidates.some((candidate) => matchesPending(candidate, pending))) {
        void complete(pending).catch(() => undefined);
      }
    });
  }, [args, complete, stopDiscovery]);
  const create = useGroupCreation(args, setJoined);
  const request = useJoinRequest({ config: args, discoveries, pendingRequestRef, setPendingRequest, setStatus });

  useEffect(() => () => { void stopRef.current?.(); }, []);
  useEffect(() => { pendingRequestRef.current = pendingRequest; }, [pendingRequest]);
  useEffect(() => {
    void loadCompanionSyncGroup().then(async (group) => {
      if (group) await hydrateCompanionSyncGroupAdoptionRun();
      setJoined(Boolean(group));
    }).catch(() => {
      setJoined(false);
      onResumeErrorRef.current('sync_group_local_adoption_failed');
    });
  }, [args.bootstrapState.database_path]);
  useJoinAcceptancePolling(pendingRequest, complete);
  const adoption = useCompanionSyncGroupAdoptionRun();
  const markLeft = useLeaveReset(() => { void stopDiscovery(); setDiscoveries([]); setJoined(false); setStatus('idle'); args.onError(null); });
  const adopting = joined && adoption.phase !== 'none';
  return { cancel, complete, create, discoveries, discover, joined: joined && !adopting, member: joined, markLeft, pendingRequest, request,
    status: adopting ? 'adopting' as const : status };
}
