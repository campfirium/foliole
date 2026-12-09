import { useCallback, useEffect, useState } from 'react';

import type { FeedFetchSettings } from '../../../../lib/core/feed/feedSchedule';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { setFeedEnabled } from './feedViewStore';

export function useFeedFetchSettings() {
  const { t } = useLocalization();
  const [value, setValue] = useState<FeedFetchSettings | null>(null);
  useEffect(() => {
    let active = true;
    void getFeedRepository()?.loadFetchSettings().then((next) => {
      if (active) setValue(next);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  const save = useCallback((next: FeedFetchSettings) => {
    setValue(next);
    setFeedEnabled(next.enabled);
    void getFeedRepository()?.saveFetchSettings(next).then(setValue).catch((error: unknown) => {
      showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
    });
  }, [t]);
  return { save, value };
}
