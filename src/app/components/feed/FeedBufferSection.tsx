import { useEffect, useState } from 'react';

import type { FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { AppButton, AppSwitch, settingsFieldClassName, SettingsRow, SettingsSection } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { formatFeedDate } from './FeedArticleReader';
import { notifyFeedDataChanged } from './feedViewStore';

const FIELD_CLASS_NAME = settingsFieldClassName('w-[320px] max-w-full');

/** Buffer settings for the management page; the panel shares them with subscription rows. */
export function useFeedBuffer() {
  const { t } = useLocalization();
  const [view, setView] = useState<FeedBufferSettingsView | null>(null);
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void getFeedRepository()?.loadBufferSettings().then((next) => {
      if (!active) return;
      setView(next);
      setUrl(next.url);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  const fail = (error: unknown) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
  const save = async (enabled: boolean) => {
    setBusy(true);
    try {
      const next = await getFeedRepository()!.saveBufferSettings({ enabled, url: url.trim(), ...(token.trim() ? { token: token.trim() } : {}) });
      setView(next);
      setToken('');
      showAppRuntimeNotice(t('desktop.feed.buffer.saved'), 'success');
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };
  const syncNow = async () => {
    setBusy(true);
    try {
      const result = await getFeedRepository()!.syncBuffer();
      setView(await getFeedRepository()!.loadBufferSettings());
      notifyFeedDataChanged();
      if (result.status === 'failed') fail(new Error(result.error ?? ''));
      else showAppRuntimeNotice(t('desktop.feed.buffer.synced', { count: result.inserted }), 'success');
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };
  return { busy, save, setToken, setUrl, syncNow, token, url, view };
}

/** The buffer's on/off switch, which the gap advice brings into view. */
export const FEED_BUFFER_SWITCH_ID = 'feed-buffer-enabled';

/** The self-hosted cloud buffer (docs/feed-buffer): address, token, switch and the last collection. */
export function FeedBufferSection({ buffer }: { buffer: ReturnType<typeof useFeedBuffer> }) {
  const { locale, t } = useLocalization();
  const { busy, save, setToken, setUrl, syncNow, token, url, view } = buffer;
  if (!view) return null;
  const dirty = url.trim() !== view.url || token.trim() !== '';
  return (
    <SettingsSection description={t('desktop.feed.buffer.description')} title={t('desktop.feed.buffer.title')}>
      <SettingsRow controlLayout="inline" description={t('desktop.feed.buffer.enabledDescription')} title={t('desktop.feed.buffer.enabled')}>
        <AppSwitch
          aria-label={t('desktop.feed.buffer.enabled')}
          checked={view.enabled}
          data-testid="feed-buffer-enabled"
          id={FEED_BUFFER_SWITCH_ID}
          disabled={busy}
          onCheckedChange={(enabled) => void save(enabled)}
        />
      </SettingsRow>
      <SettingsRow controlLayout="inline" title={t('desktop.feed.buffer.url')}>
        <input
          aria-label={t('desktop.feed.buffer.url')}
          autoComplete="off"
          className={FIELD_CLASS_NAME}
          data-testid="feed-buffer-url"
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://foliole-feed-buffer.example.workers.dev"
          type="url"
          value={url}
        />
      </SettingsRow>
      <SettingsRow controlLayout="inline" description={view.hasToken ? t('desktop.feed.buffer.tokenSaved') : t('desktop.feed.buffer.tokenDescription')} title={t('desktop.feed.buffer.token')}>
        <input
          aria-label={t('desktop.feed.buffer.token')}
          autoComplete="off"
          className={FIELD_CLASS_NAME}
          data-testid="feed-buffer-token"
          onChange={(event) => setToken(event.target.value)}
          placeholder={view.hasToken ? '****************' : ''}
          type="password"
          value={token}
        />
      </SettingsRow>
      <SettingsRow
        controlLayout="inline"
        description={<FeedBufferStatus locale={locale} view={view} />}
        title={t('desktop.feed.buffer.status')}
      >
        <div className="flex shrink-0 gap-2">
          <AppButton disabled={busy || !dirty} onClick={() => void save(view.enabled)} variant="default">{t('desktop.feed.buffer.save')}</AppButton>
          <AppButton disabled={busy || !view.enabled} onClick={() => void syncNow()} variant="default">{t('desktop.feed.buffer.syncNow')}</AppButton>
        </div>
      </SettingsRow>
    </SettingsSection>
  );
}

function FeedBufferStatus({ locale, view }: { locale: string; view: FeedBufferSettingsView }) {
  const { t } = useLocalization();
  if (!view.lastSyncAt) return <span data-feed-buffer-status="never">{t('desktop.feed.buffer.never')}</span>;
  const date = formatFeedDate(view.lastSyncAt, locale);
  if (view.lastError) {
    return <span className="text-destructive" data-feed-buffer-status="failed">{t('desktop.feed.buffer.lastFailed', { date, message: view.lastError })}</span>;
  }
  return <span data-feed-buffer-status="synced">{t('desktop.feed.buffer.lastSynced', { count: view.lastReceived, date })}</span>;
}
