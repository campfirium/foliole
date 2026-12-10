import { useEffect, useState } from 'react';

import type { CloudFetchingErrorKind } from '../../../../lib/core/feed/cloudFetchingRules';
import type { CloudFetchingSettingsInput, CloudFetchingSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { type Translate, useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { notifyFeedDataChanged } from './feedViewStore';
import { useCloudFetchingDeployment } from './useCloudFetchingDeployment';

export function cloudFetchingErrorText(t: Translate, kind: CloudFetchingErrorKind | null, message: string) {
  return kind && kind !== 'other' ? t(`desktop.feed.cloudFetching.error.${kind}`) : message;
}

function showSyncSuccess(t: Translate, received: number) {
  showAppRuntimeNotice(received
    ? t('desktop.feed.cloudFetching.syncedWithPosts', { count: received })
    : t('desktop.feed.cloudFetching.synced'), 'success');
}

function useCloudFetchingSettingsView() {
  const [view, setView] = useState<CloudFetchingSettingsView | null>(null);
  useEffect(() => {
    let active = true;
    void getFeedRepository()?.loadCloudFetchingSettings().then((next) => {
      if (active) setView(next);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  return { view, setView };
}

export function useCloudFetching() {
  const { t } = useLocalization();
  const { view, setView } = useCloudFetchingSettingsView();
  const [busy, setBusy] = useState(false);
  const cloud = useCloudFetchingDeployment(setView);
  const fail = (error: unknown) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
  const save = async (input: CloudFetchingSettingsInput) => {
    setBusy(true);
    try {
      const result = await getFeedRepository()!.saveCloudFetchingSettings(input);
      setView(result.view);
      if (result.failure) {
        const message = cloudFetchingErrorText(t, result.failure.kind, result.failure.message);
        showAppRuntimeNotice(t('desktop.feed.cloudFetching.checkFailed', { message }));
        return false;
      }
      showAppRuntimeNotice(t('desktop.feed.cloudFetching.saved'), 'success');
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
      const result = await repository.syncCloudFetching();
      const next = await repository.loadCloudFetchingSettings();
      setView(next);
      notifyFeedDataChanged();
      if (result.status === 'failed') {
        const message = next.managed && result.errorKind === 'outdated'
          ? t('desktop.feed.cloudFetching.updateRequired')
          : cloudFetchingErrorText(t, result.errorKind, result.error ?? '');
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
