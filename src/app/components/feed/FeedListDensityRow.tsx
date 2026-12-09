import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppSwitch, SettingsRow } from '../../../shared/ui';

import { setFeedListDensity, useFeedListDensity } from './feedListDensity';

/** Settings → Feed → Display: regular or compact rows in the Feed post list. */
export function FeedListDensityRow() {
  const { t } = useLocalization();
  const density = useFeedListDensity();
  return (
    <SettingsRow controlLayout="inline" description={t('desktop.feed.display.compactListDescription')} title={t('desktop.feed.display.compactList')}>
      <AppSwitch
        aria-label={t('desktop.feed.display.compactList')}
        checked={density === 'compact'}
        data-testid="feed-compact-list-switch"
        onCheckedChange={(compact) => setFeedListDensity(compact ? 'compact' : 'regular')}
      />
    </SettingsRow>
  );
}
