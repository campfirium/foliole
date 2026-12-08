import { useCallback, useEffect, useState } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../shared/platform/desktop/feedRepository';

import { FeedPreviewDialog, type FeedPreviewDialogState } from './FeedPreviewDialog';
import { subscribeFeedPreviewDialogOpen } from './feedPreviewDialogRequests';

const INITIAL_STATE: FeedPreviewDialogState = { allowPrivateNetwork: false, busy: false, current: null, items: [], message: '', url: '' };

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function FeedPreviewDialogHost() {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState(INITIAL_STATE);
  useEffect(() => subscribeFeedPreviewDialogOpen(() => setOpen(true)), []);

  const reload = useCallback(async (message = '') => {
    const repository = getFeedRepository();
    if (!repository) return;
    const items = await repository.listItems();
    setState((previous) => ({ ...previous, busy: false, items, message }));
  }, []);

  useEffect(() => {
    if (!open) return;
    reload().catch((error: unknown) => setState((previous) => ({ ...previous, message: t('desktop.feed.preview.failed', { message: errorMessage(error) }) })));
  }, [open, reload, t]);

  const run = (task: (repository: NonNullable<ReturnType<typeof getFeedRepository>>) => Promise<string>) => {
    const repository = getFeedRepository();
    if (!repository) return;
    setState((previous) => ({ ...previous, busy: true, message: t('desktop.feed.preview.working') }));
    task(repository).then(reload).catch((error: unknown) => setState((previous) => ({
      ...previous, busy: false, message: t('desktop.feed.preview.failed', { message: errorMessage(error) })
    })));
  };

  return (
    <FeedPreviewDialog
      onAllowPrivateNetworkChange={(allowPrivateNetwork) => setState((previous) => ({ ...previous, allowPrivateNetwork }))}
      onClose={() => setOpen(false)}
      onRefresh={() => run(async (repository) => {
        const results = await repository.refreshAll();
        const inserted = results.reduce((total, result) => total + result.inserted, 0);
        const failures = results.filter((result) => result.error).map((result) => result.error);
        return failures.length > 0
          ? t('desktop.feed.preview.failed', { message: failures.join('; ') })
          : t('desktop.feed.preview.refreshed', { count: inserted });
      })}
      onSelect={(itemId) => {
        void getFeedRepository()?.getItem(itemId).then((current) => setState((previous) => ({ ...previous, current })));
      }}
      onSubmit={() => run(async (repository) => {
        const result = await repository.addSubscription(state.url, state.allowPrivateNetwork);
        setState((previous) => ({ ...previous, url: '' }));
        return t('desktop.feed.preview.added', { count: result.inserted, title: result.subscription.title });
      })}
      onUrlChange={(url) => setState((previous) => ({ ...previous, url }))}
      open={open}
      state={state}
    />
  );
}
