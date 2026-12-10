import { type ReactNode, useEffect, useId, useState } from 'react';

import { FEED_REFRESH_INTERVAL_CHOICES } from '../../../../lib/core/feed/feedSchedule';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { AppInput, AppSwitch, settingsFieldClassName } from '../../../shared/ui';

import { formatFeedInterval } from './feedManagementModel';
import type { FeedEditDraft } from './feedSubscriptionDraft';

function useDefaultInterval() {
  const [minutes, setMinutes] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    void getFeedRepository()?.loadFetchSettings().then((settings) => {
      if (active) setMinutes(settings.intervalMinutes);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return minutes;
}

function FieldRow({ children, description, label }: { children: ReactNode; description?: string; label: string }) {
  return (
    <label className="flex items-center justify-between gap-4 text-ui-sm text-foreground/80">
      <span className="min-w-0 shrink-0">
        <span className="block">{label}</span>
        {description ? <span className="block text-foreground/50">{description}</span> : null}
      </span>
      {children}
    </label>
  );
}

/**
 * One subscription's own settings as a single column of label and control: name, group, refresh
 * interval, automatic full text and, only while cloud fetching is on, whether the cloud may fetch it.
 */
export function FeedSubscriptionFields({ cloudFetching, draft, groupNames, update }: {
  cloudFetching: boolean;
  draft: FeedEditDraft;
  groupNames: readonly string[];
  update: (patch: Partial<FeedEditDraft>) => void;
}) {
  const { t } = useLocalization();
  const defaultInterval = useDefaultInterval();
  const listId = useId();
  return (
    <>
      <FieldRow label={t('desktop.feed.renameLabel')}>
        <AppInput className="w-60" onChange={(event) => update({ title: event.target.value })} value={draft.title} />
      </FieldRow>
      <FieldRow label={t('desktop.feed.groupLabel')}>
        <AppInput className="w-60" list={listId} onChange={(event) => update({ groupName: event.target.value })} placeholder={t('desktop.feed.ungrouped')} value={draft.groupName} />
      </FieldRow>
      <datalist id={listId}>{groupNames.map((name) => <option key={name} value={name} />)}</datalist>
      <FieldRow label={t('desktop.feed.fetch.interval')}>
        <select className={settingsFieldClassName('w-60')} onChange={(event) => update({ interval: event.target.value })} value={draft.interval}>
          <option value="">{t('desktop.feed.interval.default', { interval: defaultInterval === null ? '' : formatFeedInterval(t, defaultInterval) })}</option>
          {FEED_REFRESH_INTERVAL_CHOICES.map((minutes) => <option key={minutes} value={minutes}>{formatFeedInterval(t, minutes)}</option>)}
        </select>
      </FieldRow>
      <FieldRow label={t('desktop.feed.fullText.auto')}>
        <AppSwitch checked={draft.autoFullText} data-testid="feed-edit-auto-full-text" onCheckedChange={(autoFullText) => update({ autoFullText })} />
      </FieldRow>
      {cloudFetching ? (
        <FieldRow description={t('desktop.feed.cloudFetching.allowCloudFetchingDescription')} label={t('desktop.feed.cloudFetching.allowCloudFetching')}>
          <AppSwitch checked={!draft.localOnly} data-testid="feed-edit-allow-cloud" onCheckedChange={(allow) => update({ localOnly: !allow })} />
        </FieldRow>
      ) : null}
    </>
  );
}
