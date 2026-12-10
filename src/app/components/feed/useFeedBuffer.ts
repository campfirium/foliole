import { useEffect, useState } from 'react';

import type { FeedBufferErrorKind } from '../../../../lib/core/feed/feedBufferRules';
import type { FeedBufferSettingsInput, FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { type Translate, useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { notifyFeedDataChanged } from './feedViewStore';
import { useFeedBufferCloud } from './useFeedBufferCloud';

export function feedBufferErrorText(t: Translate, kind: FeedBufferErrorKind | null, message: string) {
  return kind && kind !== 'other' ? t(`desktop.feed.buffer.error.${kind}`) : message;
}

function showSyncSuccess(t: Translate, received: number) {
  showAppRuntimeNotice(received
    ? t('desktop.feed.buffer.cloud.syncedWithPosts', { count: received })
    : t('desktop.feed.buffer.cloud.synced'), 'success');
}

function useBufferSettingsView() {
  const [view, setView] = useState<FeedBufferSettingsView | null>(null);
  useEffect(() => {
    let active = true;
    void getFeedRepository()?.loadBufferSettings().then((next) => {
      if (active) setView(next);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  return { view, setView };
}

export function useFeedBuffer() {
  const { t } = useLocalization();
  const { view, setView } = useBufferSettingsView();
  const [busy, setBusy] = useState(false);
  const cloud = useFeedBufferCloud(setView);
  const fail = (error: unknown) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
  const save = async (input: FeedBufferSettingsInput) => {
    setBusy(true);
    try {
      const result = await getFeedRepository()!.saveBufferSettings(input);
      setView(result.view);
      if (result.failure) {
        const message = feedBufferErrorText(t, result.failure.kind, result.failure.message);
        showAppRuntimeNotice(t('desktop.feed.buffer.checkFailed', { message }));
        return false;
      }
      showAppRuntimeNotice(t('desktop.feed.buffer.saved'), 'success');
      return true;
    } catch (error) {
      fail(error);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const syncNow = async () => {
    setBusy(true);
    try {
      const repository = getFeedRepository()!;
      const result = await repository.syncBuffer();
      const next = await repository.loadBufferSettings();
      setView(next);
      notifyFeedDataChanged();
      if (result.status === 'failed') {
        const message = next.managed && result.errorKind === 'outdated'
          ? t('desktop.feed.buffer.cloud.updateRequired')
          : feedBufferErrorText(t, result.errorKind, result.error ?? '');
        fail(new Error(message));
      } else {
        showSyncSuccess(t, result.inserted);
      }
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };
  return {
    busy, cloud, view, syncNow,
    saveEnabled: (enabled: boolean) => save({ enabled, url: view?.url ?? '' }),
    saveManual: (url: string, token: string) => save({
      url: url.trim(), enabled: view?.url ? view.enabled : true, ...(token.trim() ? { token: token.trim() } : {})
    })
  };
}
