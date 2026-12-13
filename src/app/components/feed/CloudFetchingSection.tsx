import type { CloudFetchingSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppButton, AppSwitch, SettingsRow, SettingsSection } from '../../../shared/ui';

import { CloudFetchingActions, CloudFetchingOperation } from './CloudFetchingCard';
import { CloudFetchingManualSection } from './CloudFetchingManualSection';
import { cloudFetchingNotices } from './feedManagementModel';
import { cloudFetchingErrorText, useCloudFetching } from './useCloudFetching';

export { useCloudFetching } from './useCloudFetching';

/** Settings target for advice about missed posts. */
export const CLOUD_FETCHING_SWITCH_ID = 'cloud-fetching-enabled';

function formatCloudFetchingRunTime(value: string | null, locale: string) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function CloudFetchingSection({ buffer }: { buffer: ReturnType<typeof useCloudFetching> }) {
  const { locale, t } = useLocalization();
  const { busy, cloud, saveEnabled, syncNow, view } = buffer;
  if (!view) return null;
  return (
    <SettingsSection
      actions={<CloudFetchingActions anchorId={view.url ? undefined : CLOUD_FETCHING_SWITCH_ID} cloud={cloud} disabled={busy} view={view} />}
      actionsAlign={view.url ? 'start' : 'center'}
      description={view.url || t('desktop.feed.cloudFetching.description')}
      title={t('desktop.feed.cloudFetching.title')}
    >
      <CloudFetchingOperation cloud={cloud} />
      {view.url ? (
        <>
          <SettingsRow controlLayout="inline" description={t('desktop.feed.cloudFetching.enabledDescription')} title={t('desktop.feed.cloudFetching.enabled')}>
            <AppSwitch
              aria-label={t('desktop.feed.cloudFetching.enabled')}
              checked={view.enabled}
              data-testid="cloud-fetching-enabled"
              id={CLOUD_FETCHING_SWITCH_ID}
              disabled={busy || cloud.busy}
              onCheckedChange={(enabled) => void saveEnabled(enabled)}
            />
          </SettingsRow>
          <SettingsRow controlLayout="inline" description={(
            <>
              <CloudFetchingStatus locale={locale} view={view} />
              {view.enabled ? <span className="mt-1 block">{t('desktop.feed.cloudFetching.syncDescription')}</span> : null}
            </>
          )} title={t('desktop.feed.cloudFetching.status')}>
            <AppButton disabled={busy || cloud.busy || !view.enabled} onClick={() => void syncNow()} variant="default">
              {t('desktop.feed.cloudFetching.syncNow')}
            </AppButton>
          </SettingsRow>
        </>
      ) : null}
      <CloudFetchingManualSection disabled={busy || cloud.busy} save={buffer.saveManual} view={view} />
    </SettingsSection>
  );
}

/** The last collection, then what needs attention: a stopped buffer, a full one, posts still waiting. */
export function CloudFetchingStatus({ locale, view }: { locale: string; view: CloudFetchingSettingsView }) {
  const { t } = useLocalization();
  return (
    <>
      <CloudFetchingLastCollection locale={locale} view={view} />
      {cloudFetchingNotices(view).map((notice) => (
        <span className={notice === 'backlog' ? 'block' : 'block text-destructive'} data-cloud-fetching-notice={notice} key={notice}>
          {notice === 'stalled'
            ? t('desktop.feed.cloudFetching.stalled', { date: formatCloudFetchingRunTime(view.lastRunAt, locale) })
            : t(`desktop.feed.cloudFetching.${notice}`)}
        </span>
      ))}
    </>
  );
}

function CloudFetchingLastCollection({ locale, view }: { locale: string; view: CloudFetchingSettingsView }) {
  const { t } = useLocalization();
  if (!view.lastSyncAt) return <span className="block" data-cloud-fetching-status="never">{t('desktop.feed.cloudFetching.never')}</span>;
  const date = formatCloudFetchingRunTime(view.lastSyncAt, locale);
  if (view.lastError) {
    const message = view.managed && view.lastErrorKind === 'outdated'
      ? t('desktop.feed.cloudFetching.updateRequired')
      : cloudFetchingErrorText(t, view.lastErrorKind, view.lastError);
    return <span className="block text-destructive" data-cloud-fetching-status="failed">{t('desktop.feed.cloudFetching.lastFailed', { date, message })}</span>;
  }
  return <span className="block" data-cloud-fetching-status="synced">{date}</span>;
}
