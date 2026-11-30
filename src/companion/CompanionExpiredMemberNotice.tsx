import { useEffect, useState } from 'react';

import { useTranslation } from '../shared/localization/LocalizationProvider';
import { beginCompanionExpiredMemberOverwrite, loadCompanionSyncGroupMemberExpired }
  from '../shared/platform/companion/sync/companionExpiredMemberOverwrite';
import { runPendingCompanionSyncGroupAdoption } from '../shared/platform/companion/sync/companionSyncGroupAdoptionRun';
import { logRuntimeError } from '../shared/platform/runtimeLogging';
import { requestAppConfirmation } from '../shared/ui/appConfirmation';

/** Rechecked whenever a sync run adds activity; member coverage changes only during sync. */
export function CompanionExpiredMemberNotice(props: { endpointUrl: string; groupId: string; syncEvents: unknown }) {
  const t = useTranslation();
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  useEffect(() => {
    let disposed = false;
    void loadCompanionSyncGroupMemberExpired(props.groupId)
      .then(next => { if (!disposed) setExpired(next); }, () => undefined);
    return () => { disposed = true; };
  }, [props.groupId, props.syncEvents]);
  if (!expired) return null;

  async function overwrite() {
    if (!await requestAppConfirmation({ confirmLabel: t('settings.companionSync.expired.action'),
      description: t('settings.companionSync.expired.confirmDescription'),
      title: t('settings.companionSync.expired.confirmTitle') })) return;
    setBusy(true); setUnreachable(false);
    try {
      await beginCompanionExpiredMemberOverwrite(props.endpointUrl);
      setExpired(false);
      // The receiving page takes over from here and reports its own failures.
      void runPendingCompanionSyncGroupAdoption().catch(() => undefined);
    } catch (error) {
      setUnreachable(true);
      logRuntimeError('Expired device overwrite failed', { area: 'native', action: 'expired-member-overwrite', error });
    } finally { setBusy(false); }
  }

  return (
    <div className="border-y border-companion-divider px-1 py-3" data-testid="companion-sync-expired">
      <h2 className="text-sm font-semibold leading-5 text-foreground">{t('settings.companionSync.expired.title')}</h2>
      <p className="mt-2 text-sm leading-6 text-companion-text-secondary">{t('settings.companionSync.expired.description')}</p>
      {unreachable ? <p className="mt-2 text-sm leading-6 text-error">{t('settings.companionSync.expired.unavailable')}</p> : null}
      <button className="mt-3 min-h-11 w-full touch-manipulation rounded-md border border-error/60 px-3 py-2 text-sm font-semibold text-error"
        disabled={busy} onClick={() => void overwrite()} type="button">
        {t('settings.companionSync.expired.action')}
      </button>
    </div>
  );
}
