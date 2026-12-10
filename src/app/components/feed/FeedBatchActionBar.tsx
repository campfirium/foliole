import { useState } from 'react';

import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppButton } from '../../../shared/ui';

import {
  batchMoveFeedsToGroup,
  batchRefreshFeeds,
  batchSetFeedAutoFullText,
  batchUnsubscribeFeeds
} from './feedBatchActions';

/** Contextual bar above the subscription table while at least one row is checked; takes no space when nothing is selected. */
export function FeedBatchActionBar({ onClear, selectedIds }: {
  onClear: () => void;
  selectedIds: readonly string[];
}) {
  const { t } = useLocalization();
  const [busy, setBusy] = useState(false);
  if (selectedIds.length === 0) return null;
  const run = async (task: () => Promise<unknown>, clearAfter = false) => {
    setBusy(true);
    try {
      const done = await task();
      if (clearAfter && done !== false) onClear();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-foreground/[0.1] bg-foreground/[0.025] px-3 py-1.5 text-ui-sm"
      data-testid="feed-batch-bar"
    >
      <div className="flex items-center gap-3">
        <span className="font-medium tabular-nums" data-testid="feed-batch-count">{t('desktop.feed.manage.batch.selected', { count: selectedIds.length })}</span>
        <button className="text-foreground/55 hover:text-foreground" data-testid="feed-batch-clear" disabled={busy} onClick={onClear} type="button">
          {t('desktop.feed.manage.batch.clear')}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <AppButton data-testid="feed-batch-fulltext-on" disabled={busy} onClick={() => void run(() => batchSetFeedAutoFullText(selectedIds, true, t))} size="sm" variant="default">
          {t('desktop.feed.manage.batch.fullTextOn')}
        </AppButton>
        <AppButton data-testid="feed-batch-fulltext-off" disabled={busy} onClick={() => void run(() => batchSetFeedAutoFullText(selectedIds, false, t))} size="sm" variant="default">
          {t('desktop.feed.manage.batch.fullTextOff')}
        </AppButton>
        <AppButton data-testid="feed-batch-move" disabled={busy} onClick={() => void run(() => batchMoveFeedsToGroup(selectedIds, t))} size="sm" variant="default">
          {t('desktop.feed.manage.batch.moveGroup')}
        </AppButton>
        <AppButton data-testid="feed-batch-refresh" disabled={busy} onClick={() => void run(() => batchRefreshFeeds(selectedIds, t))} size="sm" variant="default">
          {t('desktop.feed.refreshNow')}
        </AppButton>
        <AppButton className="text-destructive/80" data-testid="feed-batch-unsubscribe" disabled={busy} onClick={() => void run(() => batchUnsubscribeFeeds(selectedIds, t), true)} size="sm" variant="ghost">
          {t('desktop.feed.unsubscribe')}
        </AppButton>
      </div>
    </div>
  );
}
