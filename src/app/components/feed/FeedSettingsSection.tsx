import { FEED_REFRESH_INTERVAL_CHOICES, type FeedFetchSettings } from '../../../../lib/core/feed/feedSchedule';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import {
  AppButton,
  AppSwitch,
  SETTINGS_SELECT_WIDTH_CLASS_NAME,
  settingsFieldClassName,
  SettingsRow,
  SettingsSection
} from '../../../shared/ui';

import { CloudFetchingSection, useCloudFetching } from './CloudFetchingSection';
import { FeedListDensityRow } from './FeedListDensityRow';
import { formatFeedInterval } from './feedManagementModel';
import { setFeedRailUnreadDot, useFeedRailUnreadDot } from './feedRailUnreadDot';
import { FeedReadingPaddingRow } from './FeedReadingPaddingRow';
import { openFeedManagement } from './feedViewStore';
import { useFeedFetchSettings } from './useFeedFetchSettings';

/** Settings → Feed: automatic fetching, the cloud buffer, OPML, each subscription and the ones other computers fetch. */
export function FeedSettingsSection(props: { onCloseSettings?: () => void; onOpenAppearance?: () => void } = {}) {
  const { t } = useLocalization();
  const settings = useFeedFetchSettings();
  const buffer = useCloudFetching();
  const master = settings.value ? <FeedMasterSwitch onChange={settings.save} value={settings.value} /> : null;
  if (settings.value && !settings.value.enabled) {
    return <div data-testid="feed-settings">{master}</div>;
  }
  return (
    <div data-testid="feed-settings">
      <div>
        {master}
        {props.onOpenAppearance ? (
          <SettingsSection>
            <SettingsRow
              controlLayout="inline"
              description={t('desktop.feed.appearance.description')}
              title={t('desktop.feed.appearance.title')}
            >
              <AppButton onClick={props.onOpenAppearance} variant="subtle">
                {t('desktop.feed.appearance.open')}
              </AppButton>
            </SettingsRow>
          </SettingsSection>
        ) : null}
        <FeedDisplaySettingsSection />
        {settings.value ? <FeedFetchSettingsSection onChange={settings.save} value={settings.value} /> : null}
        <CloudFetchingSection buffer={buffer} />
        <SettingsSection>
          <SettingsRow
            controlLayout="inline"
            description={t('desktop.feed.manage.inSettingsDescription')}
            title={t('desktop.feed.manage.inSettingsTitle')}
          >
            <AppButton
              onClick={() => {
                openFeedManagement();
                props.onCloseSettings?.();
              }}
              variant="subtle"
            >
              {t('desktop.feed.manage.open')}
            </AppButton>
          </SettingsRow>
        </SettingsSection>
      </div>
    </div>
  );
}

function FeedMasterSwitch({ onChange, value }: { onChange: (next: FeedFetchSettings) => void; value: FeedFetchSettings }) {
  const { t } = useLocalization();
  return (
    <SettingsSection>
      <SettingsRow
        controlLayout="inline"
        description={value.enabled ? t('desktop.feed.enabled.description') : t('desktop.feed.enabled.offDescription')}
        title={t('desktop.feed.enabled.title')}
      >
        <AppSwitch
          aria-label={t('desktop.feed.enabled.title')}
          checked={value.enabled}
          data-testid="feed-enabled"
          onCheckedChange={(enabled) => onChange({ ...value, enabled })}
        />
      </SettingsRow>
    </SettingsSection>
  );
}

/** How the Feed button in the left rail shows unread posts. */
function FeedDisplaySettingsSection() {
  const { t } = useLocalization();
  const railDot = useFeedRailUnreadDot();
  return (
    <SettingsSection title={t('desktop.feed.display.title')}>
      <FeedReadingPaddingRow />
      <FeedListDensityRow />
      <SettingsRow controlLayout="inline" description={t('desktop.feed.display.railDotDescription')} title={t('desktop.feed.display.railDot')}>
        <AppSwitch aria-label={t('desktop.feed.display.railDot')} checked={railDot} onCheckedChange={setFeedRailUnreadDot} />
      </SettingsRow>
    </SettingsSection>
  );
}

/** Automatic fetching and which addresses may be fetched at all. */
export function FeedFetchSettingsSection({ onChange, value }: { onChange: (next: FeedFetchSettings) => void; value: FeedFetchSettings }) {
  const { t } = useLocalization();
  return (
    <SettingsSection description={t('desktop.feed.fetch.description')} title={t('desktop.feed.fetch.title')}>
      <SettingsRow controlLayout="inline" description={t('desktop.feed.fetch.onLaunchDescription')} title={t('desktop.feed.fetch.onLaunch')}>
        <AppSwitch
          aria-label={t('desktop.feed.fetch.onLaunch')}
          checked={value.refreshOnLaunch}
          onCheckedChange={(refreshOnLaunch) => onChange({ ...value, refreshOnLaunch })}
        />
      </SettingsRow>
      <SettingsRow controlLayout="inline" description={t('desktop.feed.fetch.intervalDescription')} title={t('desktop.feed.fetch.interval')}>
        <select
          aria-label={t('desktop.feed.fetch.interval')}
          className={settingsFieldClassName(SETTINGS_SELECT_WIDTH_CLASS_NAME)}
          onChange={(event) => onChange({ ...value, intervalMinutes: Number(event.target.value) })}
          value={value.intervalMinutes}
        >
          {FEED_REFRESH_INTERVAL_CHOICES.map((minutes) => <option key={minutes} value={minutes}>{formatFeedInterval(t, minutes)}</option>)}
        </select>
      </SettingsRow>
      <SettingsRow controlLayout="inline" description={t('desktop.feed.fetch.allowLocalDescription')} title={t('desktop.feed.fetch.allowLocal')}>
        <AppSwitch
          aria-label={t('desktop.feed.fetch.allowLocal')}
          checked={value.allowPrivateNetwork}
          onCheckedChange={(allowPrivateNetwork) => onChange({ ...value, allowPrivateNetwork })}
        />
      </SettingsRow>
    </SettingsSection>
  );
}
