import { Palette, Rss } from 'lucide-react';

import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppButton, AppSwitch } from '../../../shared/ui';

import { openFeedManagement } from './feedViewStore';
import { useFeedFetchSettings } from './useFeedFetchSettings';

/** Settings → Feed title row: the master switch. */
export function FeedEnabledSwitch() {
  const { t } = useLocalization();
  const { save, value } = useFeedFetchSettings();
  if (!value) return null;
  return (
    <AppSwitch
      aria-label={t('desktop.feed.enabled.title')}
      checked={value.enabled}
      data-testid="feed-enabled"
      onCheckedChange={(enabled) => save({ ...value, enabled })}
    />
  );
}

/** Under the Settings → Feed header: subscription management and Feed's workspace colors. */
export function FeedSettingsQuickLinks({ onCloseSettings, onOpenAppearance }: {
  onCloseSettings?: (() => void) | undefined;
  onOpenAppearance?: (() => void) | undefined;
}) {
  const { t } = useLocalization();
  const { value } = useFeedFetchSettings();
  if (value && !value.enabled) return null;
  return (
    <div className="mt-3.5 flex flex-wrap items-center gap-2" data-testid="feed-settings-quick-links">
      <AppButton
        onClick={() => {
          openFeedManagement();
          onCloseSettings?.();
        }}
      >
        <Rss aria-hidden="true" className="size-3.5 text-muted-foreground" strokeWidth={1.8} />
        {t('desktop.feed.manage.open')}
      </AppButton>
      {onOpenAppearance ? (
        <AppButton onClick={onOpenAppearance}>
          <Palette aria-hidden="true" className="size-3.5 text-muted-foreground" strokeWidth={1.8} />
          {t('desktop.feed.appearance.open')}
        </AppButton>
      ) : null}
    </div>
  );
}
