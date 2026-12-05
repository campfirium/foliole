import { useEffect, useRef, useState, useSyncExternalStore, type ContextType } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { getDiveRepository } from '../../shared/platform/desktop/diveRepository';
import { getDiveTargets, subscribeDiveTargets } from '../../shared/platform/desktop/diveTargetStore';
import { logRuntimeError } from '../../shared/platform/runtimeLogging';
import { AppButton } from '../../shared/ui';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { useWorkspaceStore } from '../../store/workspaceStore';

import type { DiveFlowCheckpointContext } from './diveFlowActionContext';
import { DiveSettingsDialog } from './DiveSettingsDialog';

type Checkpoint = NonNullable<ContextType<typeof DiveFlowCheckpointContext>>;

/** Reads the checkpoint again when its Dive's target date is changed here or by another device. */
export function useDiveCheckpointTargetRefresh(checkpoint: Checkpoint | null) {
  const diveId = checkpoint?.dive.id;
  const target = useSyncExternalStore(subscribeDiveTargets, () => {
    const value = diveId ? getDiveTargets().get(diveId) : undefined;
    return value ? `${value.targetDate}/${value.leadDays}` : '';
  });
  const seen = useRef({ diveId, target });
  useEffect(() => {
    const changed = seen.current.diveId === diveId && seen.current.target !== target;
    seen.current = { diveId, target };
    // Resuming keeps the cursor on this checkpoint; opening the Dive again would restart its rounds.
    if (changed && diveId) void useWorkspaceStore.getState().resumeReviewSession();
  }, [diveId, target]);
}

export function DiveTargetExpiredNotice({ checkpoint }: { checkpoint: Checkpoint }) {
  const t = useTranslation();
  const { dive, snapshot } = checkpoint;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const clear = () => {
    const repository = getDiveRepository();
    if (!repository || clearing) return;
    setClearing(true);
    void repository.saveTarget(dive.id, null).catch((error: unknown) => {
      logRuntimeError('Dive target clear failed', { area: 'persistence', action: 'save_dive_target', error });
      showAppRuntimeNotice(t('desktop.nodeList.dive.settingsSaveFailed'));
    }).finally(() => setClearing(false));
  };
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm text-muted-foreground">{t('desktop.diveCheckpoint.targetExpired')}</p>
      <div className="flex gap-2">
        <AppButton onClick={() => setSettingsOpen(true)}>{t('desktop.nodeList.dive.settings')}</AppButton>
        <AppButton disabled={clearing} onClick={clear} variant="ghost">{t('desktop.nodeList.dive.clearTargetDate')}</AppButton>
      </div>
      {settingsOpen ? (
        <DiveSettingsDialog diveId={dive.id} diveTitle={snapshot.nodesById[dive.id]?.title ?? ''}
          onClose={() => setSettingsOpen(false)} />
      ) : null}
    </div>
  );
}
