import { useEffect, useState } from 'react';

import {
  FEED_BUFFER_DEPLOY_URL,
  FEED_BUFFER_GUIDE_URL,
  type FeedBufferErrorKind,
  generateFeedBufferToken
} from '../../../../lib/core/feed/feedBufferRules';
import type { FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { type Translate, useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { openExternalUrl } from '../../../shared/platform/runtimeExternalNavigation';
import { AppButton, AppSwitch, settingsFieldClassName, SettingsRow, SettingsSection } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { formatFeedDate } from './FeedArticleReader';
import { feedBufferNotices } from './feedManagementModel';
import { notifyFeedDataChanged } from './feedViewStore';

const FIELD_CLASS_NAME = settingsFieldClassName('w-[320px] max-w-full');

function formatBufferRunTime(value: string | null, locale: string) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/** A buffer failure in the reader's language; `other` keeps the message as the main process wrote it. */
export function feedBufferErrorText(t: Translate, kind: FeedBufferErrorKind | null, message: string) {
  return kind && kind !== 'other' ? t(`desktop.feed.buffer.error.${kind}`) : message;
}

/** Buffer settings for the management page; the panel shares them with subscription rows. */
export function useFeedBuffer() {
  const { t } = useLocalization();
  const [view, setView] = useState<FeedBufferSettingsView | null>(null);
  const [url, setUrl] = useState('');
  const { generateToken, setToken, token, tokenShown } = useBufferToken();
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
      const result = await getFeedRepository()!.saveBufferSettings({ enabled, url: url.trim(), ...(token.trim() ? { token: token.trim() } : {}) });
      setView(result.view);
      if (result.failure) {
        // Nothing was saved: the typed address and token stay for another try.
        showAppRuntimeNotice(t('desktop.feed.buffer.checkFailed', { message: feedBufferErrorText(t, result.failure.kind, result.failure.message) }));
        return;
      }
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
      if (result.status === 'failed') fail(new Error(feedBufferErrorText(t, result.errorKind, result.error ?? '')));
      else showAppRuntimeNotice(t('desktop.feed.buffer.synced', { count: result.inserted }), 'success');
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };
  return { busy, generateToken, save, setToken, setUrl, syncNow, token, tokenShown, url, view };
}

/** The token being typed; one Foliole generates is copied and shown, to paste into Cloudflare's BUFFER_TOKEN. */
function useBufferToken() {
  const { t } = useLocalization();
  const [token, setTokenValue] = useState('');
  const [tokenShown, setTokenShown] = useState(false);
  const setToken = (value: string) => {
    setTokenValue(value);
    if (!value) setTokenShown(false);
  };
  const generateToken = async () => {
    const next = generateFeedBufferToken();
    setTokenValue(next);
    setTokenShown(true);
    try {
      await navigator.clipboard.writeText(next);
      showAppRuntimeNotice(t('desktop.feed.buffer.tokenCopied'), 'success');
    } catch {
      showAppRuntimeNotice(t('desktop.feed.buffer.tokenGenerated'), 'success');
    }
  };
  return { generateToken, setToken, token, tokenShown };
}

/** Deploying without a terminal: a token from Foliole, Cloudflare's deploy page and the guide. */
function FeedBufferDeployRow({ busy, onGenerateToken }: { busy: boolean; onGenerateToken: () => void }) {
  const { t } = useLocalization();
  return (
    <SettingsRow controlLayout="inline" description={t('desktop.feed.buffer.deployDescription')} title={t('desktop.feed.buffer.deploy')}>
      <div className="flex shrink-0 gap-2">
        <AppButton data-testid="feed-buffer-generate-token" disabled={busy} onClick={onGenerateToken} variant="default">
          {t('desktop.feed.buffer.generateToken')}
        </AppButton>
        <AppButton data-testid="feed-buffer-deploy" onClick={() => void openExternalUrl(FEED_BUFFER_DEPLOY_URL)} variant="default">
          {t('desktop.feed.buffer.deployAction')}
        </AppButton>
        <AppButton onClick={() => void openExternalUrl(FEED_BUFFER_GUIDE_URL)} variant="subtle">
          {t('desktop.feed.buffer.deployGuide')}
        </AppButton>
      </div>
    </SettingsRow>
  );
}

/** The buffer's on/off switch, which the gap advice brings into view. */
export const FEED_BUFFER_SWITCH_ID = 'feed-buffer-enabled';

/** The self-hosted cloud buffer (docs/feed-buffer): address, token, switch and the last collection. */
export function FeedBufferSection({ buffer }: { buffer: ReturnType<typeof useFeedBuffer> }) {
  const { locale, t } = useLocalization();
  const { busy, generateToken, save, setToken, setUrl, syncNow, token, tokenShown, url, view } = buffer;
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
      <FeedBufferDeployRow busy={busy} onGenerateToken={() => void generateToken()} />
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
          type={tokenShown ? 'text' : 'password'}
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
  const date = formatFeedDate(view.lastSyncAt, locale);
  if (view.lastError) {
    const message = feedBufferErrorText(t, view.lastErrorKind, view.lastError);
    return <span className="block text-destructive" data-feed-buffer-status="failed">{t('desktop.feed.buffer.lastFailed', { date, message })}</span>;
  }
  return <span className="block" data-feed-buffer-status="synced">{t('desktop.feed.buffer.lastSynced', { count: view.lastReceived, date })}</span>;
}
