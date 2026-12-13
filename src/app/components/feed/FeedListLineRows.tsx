import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import {
  SETTINGS_SELECT_WIDTH_CLASS_NAME,
  settingsFieldClassName,
  SettingsRow,
  SettingsSegmentedControl
} from '../../../shared/ui';

import {
  FEED_SUMMARY_LINE_CHOICES,
  FEED_TITLE_LINE_CHOICES,
  feedSummaryLines,
  feedTitleLines
} from './feedListLines';

/** Settings → Feed: how many lines the post list gives to titles and summaries. */
export function FeedListLineRows() {
  const { t } = useLocalization();
  const titleLines = feedTitleLines.useValue();
  const summaryLines = feedSummaryLines.useValue();
  const label = (count: number) => {
    if (count === 0) return t('desktop.feed.display.linesHidden');
    return count === 1 ? t('desktop.feed.display.oneLine') : t('desktop.feed.display.lineCount', { count });
  };
  return (
    <>
      <SettingsRow controlLayout="inline" title={t('desktop.feed.display.titleLines')}>
        <SettingsSegmentedControl
          ariaLabel={t('desktop.feed.display.titleLines')}
          onChange={(value) => feedTitleLines.set(Number(value))}
          options={FEED_TITLE_LINE_CHOICES.map((count) => ({ label: label(count), value: String(count) }))}
          value={String(titleLines)}
        />
      </SettingsRow>
      <SettingsRow controlLayout="inline" title={t('desktop.feed.display.summaryLines')}>
        <select
          aria-label={t('desktop.feed.display.summaryLines')}
          className={settingsFieldClassName(SETTINGS_SELECT_WIDTH_CLASS_NAME)}
          onChange={(event) => feedSummaryLines.set(Number(event.target.value))}
          value={summaryLines}
        >
          {FEED_SUMMARY_LINE_CHOICES.map((count) => <option key={count} value={count}>{label(count)}</option>)}
        </select>
      </SettingsRow>
    </>
  );
}
