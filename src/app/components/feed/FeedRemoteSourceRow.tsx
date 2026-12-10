import type { FeedRemoteSource } from '../../../../lib/core/feed/feedRemoteSources';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { AppButton, requestAppConfirmation, SettingsRow, SettingsSection } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { notifyFeedDataChanged } from './feedViewStore';

interface RemoteFetcherGroup {
  deviceKey: string | null;
  deviceName: string | null;
  fetcherGone: boolean;
  key: string;
  sources: FeedRemoteSource[];
}

function groupRemoteSources(sources: FeedRemoteSource[]): RemoteFetcherGroup[] {
  const byKey = new Map<string, RemoteFetcherGroup>();
  for (const source of sources) {
    const key = source.fetcherDeviceKey ?? `name:${source.fetcherDeviceName ?? ''}:${source.fetcherGone ? 'gone' : 'active'}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.sources.push(source);
      existing.fetcherGone = existing.fetcherGone && source.fetcherGone;
    } else {
      byKey.set(key, {
        deviceKey: source.fetcherDeviceKey,
        deviceName: source.fetcherDeviceName,
        fetcherGone: source.fetcherGone,
        key,
        sources: [source]
      });
    }
  }
  return [...byKey.values()];
}

function RemoteSourceList({ sources }: { sources: FeedRemoteSource[] }) {
  const { t } = useLocalization();
  return (
    <ul className="divide-y divide-border/35 pl-2">
      {sources.map((source) => (
        <li
          className="flex items-center justify-between gap-3 py-1.5 text-ui-sm text-foreground/82"
          data-feed-remote-source={source.id}
          key={source.id}
        >
          <span className="min-w-0 truncate">{source.title}</span>
          <span className="shrink-0 text-ui-xs text-foreground/52">
            {source.handoffRequested ? t('desktop.feed.takeOverPending') : source.groupName ?? ''}
          </span>
        </li>
      ))}
    </ul>
  );
}

function RemoteFetcherGroupBlock({ group, onImportOpml }: { group: RemoteFetcherGroup; onImportOpml?: (() => void) | undefined }) {
  const { t } = useLocalization();
  const device = group.deviceName ?? t('desktop.feed.fetchedByUnknown');
  const count = group.sources.length;
  const pendingCount = group.sources.filter((source) => source.handoffRequested).length;
  const allPending = count > 0 && pendingCount === count;
  const summary = count === 1
    ? t('desktop.feed.remoteGroupSummaryOne', { device })
    : t('desktop.feed.remoteGroupSummary', { count, device });

  const takeOverAll = async () => {
    const confirmed = await requestAppConfirmation({
      confirmLabel: t('desktop.feed.takeOverAll'),
      description: t('desktop.feed.takeOverAllDescription', { count, device }),
      title: t('desktop.feed.takeOverAllTitle', { count })
    });
    if (!confirmed) return;
    try {
      await getFeedRepository()!.requestHandoffAll(group.deviceKey ?? undefined);
      notifyFeedDataChanged();
      showAppRuntimeNotice(t('desktop.feed.takeOverAllRequested', { count, device }), 'success');
    } catch (error) {
      showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
    }
  };

  return (
    <div className="border-b border-border/50 pb-2 last:border-b-0" data-feed-remote-group={group.key}>
      <SettingsRow
        controlLayout="inline"
        description={group.fetcherGone
          ? <span className="block text-destructive" data-feed-status="fetcher-gone">{t('desktop.feed.fetcherGone', { device })}</span>
          : undefined}
        title={summary}
      >
        {group.fetcherGone ? (
          onImportOpml ? <AppButton onClick={onImportOpml} variant="subtle">{t('desktop.feed.opml.import')}</AppButton> : null
        ) : (
          <AppButton disabled={allPending} onClick={() => void takeOverAll()} variant="subtle">
            {allPending
              ? (pendingCount > 1 ? t('desktop.feed.takeOverAllPending', { count: pendingCount }) : t('desktop.feed.takeOverPending'))
              : t('desktop.feed.takeOverAll')}
          </AppButton>
        )}
      </SettingsRow>
      <RemoteSourceList sources={group.sources} />
    </div>
  );
}

/** Subscriptions fetched by other computers, grouped by fetcher for whole-computer takeover or OPML claim. */
export function FeedRemoteSourcesSection({ onImportOpml, sources }: {
  onImportOpml?: (() => void) | undefined;
  sources: FeedRemoteSource[];
}) {
  const { t } = useLocalization();
  if (sources.length === 0) return null;
  const groups = groupRemoteSources(sources);
  return (
    <SettingsSection description={t('desktop.feed.remoteSourcesDescription')} title={t('desktop.feed.remoteSources')}>
      {groups.map((group) => <RemoteFetcherGroupBlock group={group} key={group.key} onImportOpml={onImportOpml} />)}
    </SettingsSection>
  );
}
