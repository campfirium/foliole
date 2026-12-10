import { type FormEvent, useId, useState } from 'react';

import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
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
  AppDialogTitle
} from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { patchSubscription } from './feedSubscriptionActions';
import { type FeedEditDraft, draftOfSubscription, feedDraftPatch } from './feedSubscriptionDraft';
import { FeedSubscriptionFields } from './FeedSubscriptionFields';
import { useFeedBufferView } from './useFeedManagementData';

function EditDialogContent({ groupNames, onClose, subscription }: {
  groupNames: readonly string[];
  onClose: () => void;
  subscription: FeedSubscription;
}) {
  const { t } = useLocalization();
  const bufferView = useFeedBufferView();
  const formId = useId();
  const [draft, setDraft] = useState<FeedEditDraft>(() => draftOfSubscription(subscription));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void patchSubscription(subscription.id, feedDraftPatch(draft)).then(onClose)
      .catch((error: unknown) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) })));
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
              <FeedSubscriptionFields
                cloudFetching={bufferView?.enabled === true}
                draft={draft}
                groupNames={groupNames}
                update={(patch) => setDraft({ ...draft, ...patch })}
              />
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

/** One subscription's own settings in a dialog: name, group, refresh interval, automatic full text and, while cloud fetching is on, whether the cloud may fetch it. */
export function FeedSubscriptionEditDialog({ groupNames, onClose, subscription }: {
  groupNames: readonly string[];
  onClose: () => void;
  subscription: FeedSubscription | null;
}) {
  if (!subscription) return null;
  return <EditDialogContent groupNames={groupNames} onClose={onClose} subscription={subscription} />;
}
