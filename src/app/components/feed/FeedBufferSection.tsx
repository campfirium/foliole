import type { FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppButton, AppSwitch, SettingsRow, SettingsSection } from '../../../shared/ui';

import { FeedBufferCloudCard } from './FeedBufferCloudCard';
import { FeedBufferManualSection } from './FeedBufferManualSection';
import { feedBufferNotices } from './feedManagementModel';
import { feedBufferErrorText, useFeedBuffer } from './useFeedBuffer';

export { useFeedBuffer } from './useFeedBuffer';

/** Settings target for advice about missed posts. */
export const FEED_BUFFER_SWITCH_ID = 'feed-buffer-enabled';

function formatBufferRunTime(value: string | null, locale: string) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function FeedBufferSection({ buffer }: { buffer: ReturnType<typeof useFeedBuffer> }) {
  const { locale, t } = useLocalization();
  const { busy, cloud, saveEnabled, syncNow, view } = buffer;
  if (!view) return null;
  return (
    <SettingsSection description={t('desktop.feed.buffer.description')} title={t('desktop.feed.buffer.title')}>
      <FeedBufferCloudCard anchorId={view.url ? undefined : FEED_BUFFER_SWITCH_ID} cloud={cloud} disabled={busy} view={view} />
      {view.url ? (
        <>
          <SettingsRow controlLayout="inline" description={t('desktop.feed.buffer.enabledDescription')} title={t('desktop.feed.buffer.enabled')}>
            <AppSwitch
              aria-label={t('desktop.feed.buffer.enabled')}
              checked={view.enabled}
              data-testid="feed-buffer-enabled"
              id={FEED_BUFFER_SWITCH_ID}
              disabled={busy || cloud.busy}
              onCheckedChange={(enabled) => void saveEnabled(enabled)}
            />
          </SettingsRow>
          <SettingsRow controlLayout="inline" description={(
            <>
              <FeedBufferStatus locale={locale} view={view} />
              {view.enabled ? <span className="mt-1 block">{t('desktop.feed.buffer.syncDescription')}</span> : null}
            </>
          )} title={t('desktop.feed.buffer.status')}>
            <AppButton disabled={busy || cloud.busy || !view.enabled} onClick={() => void syncNow()} variant="default">
              {t('desktop.feed.buffer.syncNow')}
            </AppButton>
          </SettingsRow>
        </>
      ) : null}
      <FeedBufferManualSection disabled={busy || cloud.busy} save={buffer.saveManual} view={view} />
    </SettingsSection>
  );
}

/** The last collection, then what needs attention: a stopped buffer, a full one, posts still waiting. */
export function FeedBufferStatus({ locale, view }: { locale: string; view: FeedBufferSettingsView }) {
  const { t } = useLocalization();
  return (
    <>
      <FeedBufferLastCollection locale={locale} view={view} />
      {feedBufferNotices(view).map((notice) => (
        <span className={notice === 'backlog' ? 'block' : 'block text-destructive'} data-feed-buffer-notice={notice} key={notice}>
          {notice === 'stalled'
            ? t('desktop.feed.buffer.stalled', { date: formatBufferRunTime(view.lastRunAt, locale) })
            : t(`desktop.feed.buffer.${notice}`)}
        </span>
      ))}
    </>
  );
}

function FeedBufferLastCollection({ locale, view }: { locale: string; view: FeedBufferSettingsView }) {
  const { t } = useLocalization();
  if (!view.lastSyncAt) return <span className="block" data-feed-buffer-status="never">{t('desktop.feed.buffer.never')}</span>;
  const date = formatBufferRunTime(view.lastSyncAt, locale);
  if (view.lastError) {
    const message = view.managed && view.lastErrorKind === 'outdated'
      ? t('desktop.feed.buffer.cloud.updateRequired')
      : feedBufferErrorText(t, view.lastErrorKind, view.lastError);
    return <span className="block text-destructive" data-feed-buffer-status="failed">{t('desktop.feed.buffer.lastFailed', { date, message })}</span>;
  }
  return <span className="block" data-feed-buffer-status="synced">{date}</span>;
}
