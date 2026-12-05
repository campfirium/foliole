import { useEffect, useRef, useState } from 'react';

import { useTranslation } from '../shared/localization/LocalizationProvider';
import { saveCompanionDiveTarget } from '../shared/platform/companion/runtime/companionDiveTarget';
import { subscribeCompanionDiveTargetsChanged } from '../shared/platform/companion/runtime/companionDiveTargetChanges';
import { logRuntimeError } from '../shared/platform/runtimeLogging';
import { AppButton } from '../shared/ui';

import { useCompanionWorkspaceActions } from './CompanionWorkspaceActions';

/**
 * Reads the checkpoint again when it appears and when a target date is saved here or arrives from another device,
 * so a date changed from the Dive page or the desktop is reflected without restarting the Dive.
 */
export function useCompanionDiveCheckpointRefresh(diveId: string, refresh: () => Promise<void>) {
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    void latest.current();
    return subscribeCompanionDiveTargetsChanged(() => void latest.current());
  }, [diveId]);
}

export function CompanionDiveTargetExpiredNotice({ diveId }: { diveId: string }) {
  const t = useTranslation();
  const workspace = useCompanionWorkspaceActions();
  const [clearing, setClearing] = useState(false);
  const [failed, setFailed] = useState(false);
  const clear = () => {
    setClearing(true);
    setFailed(false);
    void saveCompanionDiveTarget(diveId, null).catch((error: unknown) => {
      logRuntimeError('Dive target clear failed', { area: 'persistence', action: 'save_dive_target', error });
      setFailed(true);
    }).finally(() => setClearing(false));
  };
  return <div className="mt-4 flex flex-col items-center gap-3 text-center">
    <p className="text-sm text-companion-text-secondary">{t('desktop.diveCheckpoint.targetExpired')}</p>
    <div className="flex flex-wrap justify-center gap-2">
      <AppButton className="min-h-11" disabled={!workspace}
        onClick={() => workspace?.open({ mode: 'dive-settings', nodeId: diveId, parentNodeId: null })}>
        {t('desktop.diveCheckpoint.changeDate')}</AppButton>
      <AppButton className="min-h-11" disabled={clearing} onClick={clear} variant="ghost">
        {t('desktop.nodeList.dive.clearTargetDate')}</AppButton>
    </div>
    {failed && <p role="alert" className="text-sm text-error">{t('desktop.nodeList.dive.settingsSaveFailed')}</p>}
  </div>;
}
