import { useEffect, useState } from 'react';

import { createCoalescedRefresh } from '../../../../shared/lib/coalescedRefresh';
import { useTranslation } from '../../../../shared/localization/LocalizationProvider';
import { runDesktopSupportLogAction, subscribeDesktopSupportLogChanged, type NativeSupportLogAction, type NativeSupportLogState } from '../../../../shared/platform/supportLog/desktopSupportLog';
import {
  AppTooltip, AppTooltipContent, AppTooltipTrigger, SettingsButton, SettingsControlSlot, SettingsRow
} from '../../../../shared/ui';
import { settingsSearchRowProps } from '../../model/settingsSearch';
import { useLocalizedSettingsSearchRow } from '../useLocalizedSettingsSearchRows';

function formatElapsed(startedAt: number, now: number) {
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  return [Math.floor(seconds / 60), seconds % 60].map(value => String(value).padStart(2, '0')).join(':');
}

function useSupportLogControls() {
  const [state, setState] = useState<NativeSupportLogState>({ phase: 'idle' });
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const recording = state.phase === 'recording';

  useEffect(() => {
    let mounted = true;
    const refresh = createCoalescedRefresh(async () => {
      try {
        const next = await runDesktopSupportLogAction('status');
        if (mounted) setState(next);
      } catch {
        if (mounted) setFailed(true);
      }
    });
    const unsubscribe = subscribeDesktopSupportLogChanged(refresh);
    void runDesktopSupportLogAction('status').then(next => {
      if (mounted) setState(next);
    }).catch(() => {
      if (mounted) setFailed(true);
    }).finally(() => {
      if (mounted) setBusy(false);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  async function handleAction(request: NativeSupportLogAction) {
    setFailed(false);
    setBusy(true);
    try {
      setState(await runDesktopSupportLogAction(request));
      setNow(Date.now());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return { state, now, busy, failed, handleAction };
}

export function SettingsLogRow() {
  const t = useTranslation();
  const row = useLocalizedSettingsSearchRow('about-logs');
  const { state, now, busy, failed, handleAction } = useSupportLogControls();
  const recording = state.phase === 'recording';
  const action = recording ? 'supportLog.stop' : state.phase === 'ready' ? 'supportLog.restart' : 'supportLog.start';

  return (
    <SettingsRow {...settingsSearchRowProps(row)} title={row.title} description={
      <>
        {row.description}
        {failed ? <span className="mt-1 block text-error" role="alert">{t('supportLog.desktopFailed')}</span> : null}
      </>
    }>
      <SettingsControlSlot>
        {recording ? <span aria-label={t('supportLog.elapsed')} className="tabular-nums">
          {formatElapsed(state.startedAt, now)}
        </span> : null}
        <AppTooltip>
          <AppTooltipTrigger asChild>
            <SettingsButton disabled={busy} onClick={() => void handleAction(recording ? 'stop' : 'start')}>
              {t(action)}
            </SettingsButton>
          </AppTooltipTrigger>
          {recording ? null : <AppTooltipContent layer="dropdown" side="top">
            {t('supportLog.startTooltip')}
          </AppTooltipContent>}
        </AppTooltip>
        {state.phase === 'ready' ? <SettingsButton disabled={busy} onClick={() => void handleAction('reveal')}>
          {t('supportLog.open')}
        </SettingsButton> : null}
      </SettingsControlSlot>
    </SettingsRow>
  );
}
