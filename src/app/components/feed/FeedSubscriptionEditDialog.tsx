import { type FormEvent, useEffect, useId, useState } from 'react';

import { FEED_REFRESH_INTERVAL_CHOICES } from '../../../../lib/core/feed/feedSchedule';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import {
  AppButton,
  AppDialog,
  AppDialogActions,
  AppDialogBody,
  AppDialogClose,
  AppDialogContent,
  AppDialogDescription,
  AppDialogOverlay,
  AppDialogPortal,
  AppDialogTitle,
  AppInput,
  AppSwitch,
  settingsFieldClassName
} from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { formatFeedInterval } from './feedManagementModel';
import { patchSubscription } from './feedSubscriptionActions';

interface EditDraft {
  autoFullText: boolean;
  groupName: string;
  interval: string;
  localOnly: boolean;
  title: string;
}

function draftOf(subscription: FeedSubscription): EditDraft {
  return {
    autoFullText: subscription.autoFullText,
    groupName: subscription.groupName ?? '',
    interval: subscription.refreshIntervalMinutes === null ? '' : String(subscription.refreshIntervalMinutes),
    localOnly: subscription.localOnly,
    title: subscription.title
  };
}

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

function FieldRow({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <label className="flex items-center justify-between gap-4 text-ui-sm text-foreground/80">
      <span className="shrink-0">{label}</span>
      {children}
    </label>
  );
}

function EditFields({ defaultInterval, draft, groupNames, update }: {
  defaultInterval: number | null;
  draft: EditDraft;
  groupNames: readonly string[];
  update: (patch: Partial<EditDraft>) => void;
}) {
  const { t } = useLocalization();
  return (
    <>
    <FieldRow label={t('desktop.feed.renameLabel')}>
      <AppInput className="w-60" onChange={(event) => update({ title: event.target.value })} value={draft.title} />
    </FieldRow>
    <FieldRow label={t('desktop.feed.groupLabel')}>
      <AppInput className="w-60" list="feed-edit-groups" onChange={(event) => update({ groupName: event.target.value })} placeholder={t('desktop.feed.ungrouped')} value={draft.groupName} />
    </FieldRow>
    <datalist id="feed-edit-groups">{groupNames.map((name) => <option key={name} value={name} />)}</datalist>
    <FieldRow label={t('desktop.feed.fetch.interval')}>
      <select className={settingsFieldClassName('w-60')} onChange={(event) => update({ interval: event.target.value })} value={draft.interval}>
        <option value="">{t('desktop.feed.interval.default', { interval: defaultInterval === null ? '' : formatFeedInterval(t, defaultInterval) })}</option>
        {FEED_REFRESH_INTERVAL_CHOICES.map((minutes) => <option key={minutes} value={minutes}>{formatFeedInterval(t, minutes)}</option>)}
      </select>
    </FieldRow>
    <FieldRow label={t('desktop.feed.fullText.auto')}>
      <AppSwitch checked={draft.autoFullText} onCheckedChange={(autoFullText) => update({ autoFullText })} />
    </FieldRow>
    <FieldRow label={t('desktop.feed.buffer.localOnly')}>
      <AppSwitch checked={draft.localOnly} onCheckedChange={(localOnly) => update({ localOnly })} />
    </FieldRow>
    </>
  );
}

/** One subscription's own settings: name, group, refresh interval, automatic full text, this computer only. */
export function FeedSubscriptionEditDialog({ groupNames, onClose, subscription }: {
  groupNames: readonly string[];
  onClose: () => void;
  subscription: FeedSubscription | null;
}) {
  const { t } = useLocalization();
  const defaultInterval = useDefaultInterval();
  const formId = useId();
  const [draft, setDraft] = useState<EditDraft | null>(null);
  useEffect(() => setDraft(subscription ? draftOf(subscription) : null), [subscription]);
  if (!subscription || !draft) return null;
  const update = (patch: Partial<EditDraft>) => setDraft({ ...draft, ...patch });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void patchSubscription(subscription.id, {
      autoFullText: draft.autoFullText,
      groupName: draft.groupName,
      localOnly: draft.localOnly,
      refreshIntervalMinutes: draft.interval === '' ? null : Number(draft.interval),
      title: draft.title
    }).then(onClose).catch((error: unknown) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) })));
  };
  return (
    <AppDialog onOpenChange={(open) => (!open ? onClose() : undefined)} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent className="w-[min(440px,calc(100vw-32px))]" data-testid="feed-subscription-edit" layout="task">
          <div className="min-w-0 shrink-0 px-6 pt-5">
            <AppDialogTitle className="truncate text-ui-lg font-medium">{t('desktop.feed.editTitle', { title: subscription.title })}</AppDialogTitle>
            <AppDialogDescription className="mt-1 truncate text-ui-sm text-foreground/50">{subscription.feedUrl}</AppDialogDescription>
          </div>
          <AppDialogBody className="!pt-5">
            <form className="flex flex-col gap-3" id={formId} noValidate onSubmit={submit}>
              <EditFields defaultInterval={defaultInterval} draft={draft} groupNames={groupNames} update={update} />
            </form>
          </AppDialogBody>
          <AppDialogActions>
            <AppDialogClose asChild><AppButton type="button" variant="ghost">{t('common.cancel')}</AppButton></AppDialogClose>
            <AppButton form={formId} type="submit" variant="emphasis">{t('desktop.feed.editSave')}</AppButton>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}
