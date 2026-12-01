import type { NativeCompanionBootstrapState } from '../../lib/platform/nativeCompanionContract';
import type { NativeCompanionSyncEvent } from '../../lib/platform/nativeCompanionSyncContract';
import type { SyncGroupPayload } from '../../lib/platform/syncGroupContract';
import { useFeaturePreviewVisible } from '../shared/config/featurePreviews';
import { useTranslation, type Translate } from '../shared/localization/LocalizationProvider';
import { runPendingCompanionSyncGroupAdoption } from '../shared/platform/companion/sync/companionSyncGroupAdoptionRun';
import type { CompanionDesktopSyncProgress } from '../shared/platform/companionDesktopSyncObjects';
import { isNativeCompanionSyncParticipationRuntime } from '../shared/platform/companionWorkspaceRuntimeRepository';

import { isCompanionManualSyncFailureCurrent, type CompanionManualSyncAction } from './companionManualSyncAction';
import { CompanionSyncDiscoveryDialog } from './CompanionSyncDiscoveryDialog';
import type { CompanionSyncGroupDiscovery, PendingSyncGroupJoinRequest } from './companionSyncGroupJoinModel';
import { CompanionSyncNowButton } from './CompanionSyncNowButton';
import { CompanionSyncParticipationControls } from './CompanionSyncParticipationControls';
import { useCompanionSyncProtocolNoticeRetry } from './CompanionSyncProtocolNotice';
import { AwaitingApprovalState, EmptyDiscoveryState, ReceivingGroupDataState } from './CompanionSyncSetupStates';
import { CompanionSyncStatusDetails } from './CompanionSyncStatusDetails';
import { CompanionWebDavRelayStatus } from './CompanionWebDavRelayStatus';
import { useCompanionSyncGroupAdoptionRun } from './useCompanionSyncGroupAdoptionRun';
import type { CompanionSyncGroupJoinStatus } from './useCompanionSyncGroupJoin';
import type { CompanionSettingsPage } from './useCompanionSyncSettingsPage';

type CompanionSyncPanelProps = {
  bootstrapState: NativeCompanionBootstrapState;
  discoveries: CompanionSyncGroupDiscovery[];
  endpointUrl: string | null;
  error: string | null;
  joinRequest: PendingSyncGroupJoinRequest | null;
  joinStatus: CompanionSyncGroupJoinStatus;
  lastSyncedAt: string | null;
  manualSyncAction?: CompanionManualSyncAction | null;
  rememberedTargets: string[];
  syncConflictCount: number;
  syncEvents: NativeCompanionSyncEvent[];
  syncProgress: CompanionDesktopSyncProgress | null;
  syncGroup: SyncGroupPayload | null;
  onCancelJoin(): void;
  onClearError(): void;
  onCreateGroup(): Promise<unknown>;
  onDiscover(): Promise<unknown>;
  onLeaveSyncGroup(): Promise<unknown>;
  onPull(endpointUrl: string): Promise<unknown>;
  onRemoveRememberedTarget(endpointUrl: string): Promise<unknown>;
  onRequestJoin(endpointUrl: string): Promise<unknown>;
  onSaveEndpoint(endpointUrl: string): Promise<unknown>;
  onOpenSettingsPage(page: CompanionSettingsPage): void;
  page: CompanionSettingsPage;
  status: 'idle' | 'loading' | 'syncing';
};

const EMULATOR_DEFAULT_ENDPOINT = 'http://10.0.2.2:38641';

function formatSyncPanelError(message: string, t: Translate) {
  if (message === 'webdav_relay_authentication_required') return t('settings.companionSync.webdav.credentialPhoneRejected');
  if (message === 'webdav_relay_permission_denied') return t('settings.companionSync.webdav.credentialPermissionDenied');
  if (message === 'sync_group_local_adoption_failed') return t('companion.syncSetup.receiving.failed');
  if (message === 'discovery_permission_required') return t('companion.sync.discovery.permissionRequired');
  if (message === 'sync_display_unavailable') return t('companion.sync.displayUnavailable');
  if (message === 'sync_activity_unavailable') return t('companion.sync.activityUnavailable');
  if (message === 'discovery_unavailable') return t('companion.sync.discovery.unavailable');
  if (message === 'discovery_incompatible') return t('companion.sync.discovery.incompatible');
  if (message === 'discovery_no_devices') return t('companion.sync.discovery.noDevices');
  if (message === 'discovery_connection_failed') return t('companion.sync.discovery.connectionFailed');
  if (message.includes('sync_participation_inactive')) return t('companion.sync.participation.inactive');
  if (message.includes('sync_group_join_request_not_found')) return t('companion.sync.discovery.error.joinExpired');
  if (message.includes('sync_group_join_request_rejected')) return t('companion.sync.discovery.error.joinRejected');
  if (message.includes('protocol_incompatible')) return t('companion.sync.discovery.error.incompatible');
  return message;
}

function formatManualSyncFailure(message: string | null, t: Translate) {
  if (message === 'discovery_no_devices' || message === 'discovery_unavailable'
    || message === 'discovery_connection_failed') {
    return t('companion.sync.action.failedConnection');
  }
  const formatted = message ? formatSyncPanelError(message, t) : '';
  return formatted && !/^[a-z0-9_]+$/i.test(formatted)
    ? formatted : t('companion.sync.action.failedFallback');
}

function ConnectedContent(props: CompanionSyncPanelProps & {
  endpointUrl: string;
  manualSyncFailureDetail: string;
}) {
  const webDavVisible = useFeaturePreviewVisible('webdavSyncSettings');
  const showWebDav = webDavVisible && props.bootstrapState.runtime_kind === 'android-capacitor';
  if (!props.syncGroup) return null;
  const syncAction = props.page === 'sync' ? (
    <CompanionSyncNowButton failureDetail={props.manualSyncFailureDetail}
      isSyncing={props.status === 'syncing'}
      lastSyncedAt={props.lastSyncedAt}
      manualSyncAction={props.manualSyncAction ?? null}
      onSync={() => void props.onPull(props.endpointUrl)} />
  ) : null;
  return (
    <>
      {syncAction}
      {props.page === 'sync' && showWebDav
        ? <CompanionWebDavRelayStatus key={props.syncGroup.group_id} /> : null}
      {props.page === 'sync' && isNativeCompanionSyncParticipationRuntime()
        ? <CompanionSyncParticipationControls /> : null}
      <CompanionSyncStatusDetails endpointUrl={props.endpointUrl} lastSyncedAt={props.lastSyncedAt}
        onLeaveSyncGroup={props.onLeaveSyncGroup} onOpenPage={props.onOpenSettingsPage}
        page={props.page} status={props.status}
        syncConflictCount={props.syncConflictCount} syncEvents={props.syncEvents}
        syncGroup={props.syncGroup} syncProgress={props.syncProgress} />
    </>
  );
}

export function CompanionSyncPanel(props: CompanionSyncPanelProps) {
  const t = useTranslation();
  const retryProtocolNotice = useCompanionSyncProtocolNoticeRetry();
  const adoptionRun = useCompanionSyncGroupAdoptionRun();
  const endpointUrl = props.joinRequest?.endpointUrl ?? props.discoveries[0]?.endpointUrl
    ?? props.endpointUrl ?? EMULATOR_DEFAULT_ENDPOINT;
  const busy = props.joinStatus === 'requesting';
  const searching = props.joinStatus === 'discovering' || props.discoveries.length > 0;
  const receiving = props.joinStatus === 'adopting' || adoptionRun.phase !== 'none';
  const manualSyncFailed = isCompanionManualSyncFailureCurrent(props.manualSyncAction, props.lastSyncedAt);
  return (
    <section className="mb-8">
      <div className="flex flex-col gap-5">
        {!props.syncGroup && isNativeCompanionSyncParticipationRuntime()
          ? <CompanionSyncParticipationControls /> : null}
        {receiving
          ? <ReceivingGroupDataState run={adoptionRun} onLeave={props.onLeaveSyncGroup}
            onRetry={() => { void runPendingCompanionSyncGroupAdoption().catch(() => undefined); }} />
          : props.syncGroup ? <ConnectedContent {...props} endpointUrl={endpointUrl}
          onPull={(url) => { retryProtocolNotice(); return props.onPull(url); }}
          manualSyncFailureDetail={formatManualSyncFailure(props.manualSyncAction?.failureMessage ?? props.error, t)} />
          : props.joinRequest
            ? <AwaitingApprovalState expiresAt={props.joinRequest.expiresAt} onCancel={props.onCancelJoin} />
            : searching ? null : <EmptyDiscoveryState disabled={busy} onCreate={() => void props.onCreateGroup()}
              onTryAgain={() => void props.onDiscover()} />}
        {props.error && !manualSyncFailed ? <p className="text-sm text-error" data-error-code={props.error}
          data-testid="companion-sync-error">{formatSyncPanelError(props.error, t)}</p> : null}
        {receiving ? null : <CompanionSyncDiscoveryDialog groups={props.syncGroup || props.joinRequest ? [] : props.discoveries}
          disabled={busy} isConnecting={busy} isSearching={!props.syncGroup && !props.joinRequest && searching}
          onJoin={(url) => {
            retryProtocolNotice();
            void props.onRequestJoin(url).catch(() => undefined);
          }}
          onRefresh={() => { retryProtocolNotice(); void props.onDiscover(); }} />}
      </div>
    </section>
  );
}
