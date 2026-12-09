import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import {
  AppSwitch,
  SETTINGS_RANGE_WIDTH_CLASS_NAME,
  SETTINGS_VALUE_WIDTH_CLASS_NAME,
  settingsControlValueClassName,
  SettingsControlSlot,
  settingsRangeClassName,
  SettingsRow
} from '../../../shared/ui';

import {
  FEED_READING_PADDING_MAX,
  FEED_READING_PADDING_MIN,
  FEED_READING_PADDING_START,
  FEED_READING_PADDING_STEP,
  setFeedReadingInlinePadding,
  useFeedReadingInlinePadding
} from './feedReadingPadding';

/** Settings → Feed: the reader's own left and right margin, or following Main. */
export function FeedReadingPaddingRow() {
  const { t } = useLocalization();
  const padding = useFeedReadingInlinePadding();
  return (
    <SettingsRow description={t('desktop.feed.display.paddingDescription')} title={t('desktop.feed.display.padding')}>
      <SettingsControlSlot>
        {padding === null ? null : (
          <>
            <input
              aria-label={t('desktop.feed.display.padding')}
              className={settingsRangeClassName(SETTINGS_RANGE_WIDTH_CLASS_NAME)}
              data-testid="feed-reading-padding"
              max={FEED_READING_PADDING_MAX}
              min={FEED_READING_PADDING_MIN}
              onChange={(event) => setFeedReadingInlinePadding(Number(event.target.value))}
              step={FEED_READING_PADDING_STEP}
              type="range"
              value={padding}
            />
            <span className={settingsControlValueClassName(SETTINGS_VALUE_WIDTH_CLASS_NAME)}>{padding}px</span>
          </>
        )}
        <label className="flex items-center gap-2 text-ui-md text-foreground/72">
          {t('desktop.feed.display.paddingFollow')}
          <AppSwitch
            aria-label={t('desktop.feed.display.paddingFollow')}
            checked={padding === null}
            onCheckedChange={(follow) => setFeedReadingInlinePadding(follow ? null : FEED_READING_PADDING_START)}
          />
        </label>
      </SettingsControlSlot>
    </SettingsRow>
  );
}
