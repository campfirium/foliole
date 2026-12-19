import type { MouseEvent as ReactMouseEvent } from 'react';

import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { requestWebPageRepair, subscriptionRepairTarget } from '../../../features/webPageRepair/webPageRepairRequest';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { openExternalUrl } from '../../../shared/platform/runtimeExternalNavigation';
import { AppSelectionDropdownMenu, AppSelectionDropdownMenuItem } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { markFeedScopeRead, patchSubscription, refreshFeedSubscriptions, renameFeedGroup, useFeedSubscriptionActions } from './feedSubscriptionActions';

export type FeedTreeMenuState =
  | { kind: 'group'; left: number; name: string; subscriptions: readonly FeedSubscription[]; top: number }
  | { kind: 'source'; left: number; subscription: FeedSubscription; top: number };

type FeedTreeMenuTarget =
  | { kind: 'group'; name: string; subscriptions: readonly FeedSubscription[] }
  | { kind: 'source'; subscription: FeedSubscription };

export function openFeedTreeMenu(event: ReactMouseEvent<HTMLElement>, target: FeedTreeMenuTarget, setMenu: (menu: FeedTreeMenuState) => void) {
  event.preventDefault();
  setMenu({ ...target, left: event.clientX, top: event.clientY } as FeedTreeMenuState);
}

function Item({ action, children, onClose }: { action: () => unknown; children: string; onClose: () => void }) {
  return (
    <AppSelectionDropdownMenuItem onClick={() => { onClose(); void action(); }}>{children}</AppSelectionDropdownMenuItem>
  );
}

function SourceMenuItems({ onClose, onEdit, subscription }: { onClose: () => void; onEdit: (subscription: FeedSubscription) => void; subscription: FeedSubscription }) {
  const { t } = useLocalization();
  const actions = useFeedSubscriptionActions(subscription);
  const repairTarget = subscriptionRepairTarget(subscription.feedUrl);
  const copyFeedUrl = async () => {
    await navigator.clipboard.writeText(subscription.feedUrl);
    showAppRuntimeNotice(t('desktop.feed.copiedFeedUrl'), 'success');
  };
  return (
    <>
      <Item action={() => markFeedScopeRead({ sourceId: subscription.id }, t)} onClose={onClose}>{t('desktop.feed.markAllRead')}</Item>
      <Item action={actions.retry} onClose={onClose}>{t('desktop.feed.refreshNow')}</Item>
      <Item action={() => onEdit(subscription)} onClose={onClose}>{t('desktop.feed.edit')}</Item>
      <Item action={() => patchSubscription(subscription.id, { localOnly: !subscription.localOnly }).catch(actions.fail)} onClose={onClose}>
        {subscription.localOnly ? t('desktop.feed.cloudFetching.allowCloudFetching') : t('desktop.feed.cloudFetching.localOnly')}
      </Item>
      <Item action={actions.moveToGroup} onClose={onClose}>{t('desktop.feed.moveToGroup')}</Item>
      {subscription.siteUrl ? <Item action={() => openExternalUrl(subscription.siteUrl!)} onClose={onClose}>{t('desktop.feed.openSite')}</Item> : null}
      <Item action={() => copyFeedUrl().catch(actions.fail)} onClose={onClose}>{t('desktop.feed.copyFeedUrl')}</Item>
      {repairTarget ? <Item action={() => requestWebPageRepair(repairTarget)} onClose={onClose}>{t('desktop.webPageRepair.action')}</Item> : null}
      <Item action={actions.unsubscribe} onClose={onClose}>{t('desktop.feed.unsubscribe')}</Item>
    </>
  );
}

function GroupMenuItems({ name, onClose, subscriptions }: { name: string; onClose: () => void; subscriptions: readonly FeedSubscription[] }) {
  const { t } = useLocalization();
  return (
    <>
      <Item action={() => markFeedScopeRead({ groupName: name }, t)} onClose={onClose}>{t('desktop.feed.markAllRead')}</Item>
      <Item action={() => refreshFeedSubscriptions(subscriptions.map((subscription) => subscription.id), t)} onClose={onClose}>{t('desktop.feed.refreshNow')}</Item>
      <Item action={() => renameFeedGroup(subscriptions, name, t)} onClose={onClose}>{t('desktop.feed.renameGroup')}</Item>
    </>
  );
}

/** Right-click menu of a Feed tree row: a subscription or an OPML group. */
export function FeedTreeContextMenu({ menu, onClose, onEdit }: {
  menu: FeedTreeMenuState | null;
  onClose: () => void;
  onEdit: (subscription: FeedSubscription) => void;
}) {
  if (!menu) return null;
  return (
    <AppSelectionDropdownMenu left={menu.left} onClose={onClose} top={menu.top}>
      {menu.kind === 'source'
        ? <SourceMenuItems key={menu.subscription.id} onClose={onClose} onEdit={onEdit} subscription={menu.subscription} />
        : <GroupMenuItems name={menu.name} onClose={onClose} subscriptions={menu.subscriptions} />}
    </AppSelectionDropdownMenu>
  );
}
