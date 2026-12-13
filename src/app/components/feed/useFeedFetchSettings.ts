import { useCallback, useEffect, useState } from 'react';

import type { FeedFetchSettings } from '../../../../lib/core/feed/feedSchedule';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { setFeedEnabled } from './feedViewStore';

/** The settings page header and body read these separately, so a change in one reaches the others. */
const listeners = new Set<(next: FeedFetchSettings) => void>();

function publish(next: FeedFetchSettings) {
  listeners.forEach((listener) => listener(next));
}

export function useFeedFetchSettings() {
  const { t } = useLocalization();
  const [value, setValue] = useState<FeedFetchSettings | null>(null);
  useEffect(() => {
    let active = true;
    listeners.add(setValue);
    void getFeedRepository()?.loadFetchSettings().then((next) => {
      if (active) setValue(next);
    }).catch(() => undefined);
    return () => {
      active = false;
      listeners.delete(setValue);
    };
  }, []);
  const save = useCallback((next: FeedFetchSettings) => {
    publish(next);
    setFeedEnabled(next.enabled);
    void getFeedRepository()?.saveFetchSettings(next).then(publish).catch((error: unknown) => {
      showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
    });
  }, [t]);
  return { save, value };
}
