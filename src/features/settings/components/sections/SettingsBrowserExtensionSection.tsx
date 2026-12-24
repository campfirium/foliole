import { useCallback, useEffect, useState } from 'react';

import type { BrowserClipperConnection, BrowserClipperState } from '../../../../../lib/platform/nativeBrowserClipperContract';
import { useLocalization, useTranslation } from '../../../../shared/localization/LocalizationProvider';
import { getBrowserClipperRepository } from '../../../../shared/platform/desktop/browserClipperRepository';
import {
  SETTINGS_AUTO_CONTROL_WIDTH_CLASS_NAME, SettingsButton, SettingsControlSlot, SettingsRow, settingsSwitchClassName,
  settingsSwitchKnobClassName
} from '../../../../shared/ui';
import { SETTINGS_BROWSER_EXTENSION_SEARCH_ROW_ID } from '../../model/settingsSearchRowCatalog';

function useBrowserExtension() {
  const [repository] = useState(getBrowserClipperRepository);
  const [state, setState] = useState<BrowserClipperState | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = useCallback(async (task: () => Promise<BrowserClipperState>) => {
    setBusy(true);
    try {
      setState(await task());
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    if (!repository) return undefined;
    // An extension may have been allowed while this window was behind the browser.
    const read = () => void run(repository.load);
    read();
    window.addEventListener('focus', read);
    return () => window.removeEventListener('focus', read);
  }, [repository, run]);
  return {
    busy, failed, state,
    remove: (id: string) => void (repository && run(() => repository.remove(id))),
    toggle: () => void (repository && state && run(() => repository.setEnabled(!state.enabled)))
  };
}

function ConnectionRow({ busy, connection, onRemove }: { busy: boolean; connection: BrowserClipperConnection; onRemove: () => void }) {
  const t = useTranslation();
  const { locale } = useLocalization();
  const { browser, connectedAt, extensionId, official } = connection;
  const date = new Date(connectedAt).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const title = t(official ? 'settings.general.browserExtension.official' : 'settings.general.browserExtension.unknown', { browser });
  return (
    <SettingsRow
      description={official ? t('settings.general.browserExtension.connected', { date })
        : t('settings.general.browserExtension.connectedUnknown', { date, id: extensionId })}
      title={title}
    >
      <SettingsControlSlot className={SETTINGS_AUTO_CONTROL_WIDTH_CLASS_NAME}>
        <SettingsButton disabled={busy} onClick={onRemove}>{t('settings.general.browserExtension.disconnect')}</SettingsButton>
      </SettingsControlSlot>
    </SettingsRow>
  );
}

/** Lets browser extensions save pages here, and lists the ones the user has allowed. */
export function SettingsBrowserExtensionSection() {
  const t = useTranslation();
  const { busy, failed, remove, state, toggle } = useBrowserExtension();
  const enabled = state?.enabled === true;
  const title = t('settings.general.browserExtension.title');
  const problem = failed ? 'settings.general.browserExtension.failed' as const
    : enabled && !state.listening ? 'settings.general.browserExtension.notListening' as const : null;
  return (
    <>
      <SettingsRow data-settings-search-row-id={SETTINGS_BROWSER_EXTENSION_SEARCH_ROW_ID} description={t('settings.general.browserExtension.description')} title={title}>
        <SettingsControlSlot>
          <button aria-checked={enabled} aria-label={title} className={settingsSwitchClassName(enabled)} disabled={!state || busy}
            onClick={toggle} role="switch" type="button">
            <span aria-hidden="true" className={settingsSwitchKnobClassName(enabled)} />
          </button>
        </SettingsControlSlot>
      </SettingsRow>
      {problem ? <p className="px-5 pb-3 text-ui-sm text-destructive" role="alert">{t(problem)}</p> : null}
      {state?.connections.map((connection) => (
        <ConnectionRow busy={busy} connection={connection} key={connection.id} onRemove={() => remove(connection.id)} />
      ))}
    </>
  );
}
