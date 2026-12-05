import { useState } from 'react';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import type { DiveFlowCursor } from '../../lib/core/flow/dailyFlowSession';
import { listVisibleDives, resolveDiveMembership } from '../shared/diveMembership';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import { AppButton, ToolbarActionGroup } from '../shared/ui';
import { DiveFlowSwitchDialog, useDiveFlowCheckpointTitle } from '../shared/ui/DiveFlowSwitchDialog';

import { CompanionDiveTargetExpiredNotice, useCompanionDiveCheckpointRefresh } from './CompanionDiveCheckpointTarget';
import { CompanionReviewActionFooter } from './CompanionReviewActionFooter';
import type { useCompanionArticleSurface } from './useCompanionArticleSurface';

export function CompanionDiveFlowChoice({ dive, snapshot, surface }: {
  dive: DiveFlowCursor;
  snapshot: WorkspaceSnapshot;
  surface: Pick<ReturnType<typeof useCompanionArticleSurface>, 'openDiveFlow' | 'flowError' | 'handleTabAction' | 'refreshDiveCheckpoint'>;
}) {
  const t = useTranslation();
  const title = useDiveFlowCheckpointTitle(dive);
  const buttonClass = 'min-w-0 whitespace-normal px-1';
  const [triedDeep, setTriedDeep] = useState(false);
  useCompanionDiveCheckpointRefresh(dive.id, surface.refreshDiveCheckpoint);
  const open = (step: 'continue' | 'deep') => surface.openDiveFlow({ id: dive.id, topicIds: dive.topicIds }, step);
  // Entering Deep Dive leaves this page when a card is ready; staying here means nothing was.
  const enterDeep = () => { setTriedDeep(false); void open('deep').then(() => setTriedDeep(true)); };
  return <>
    <section className="companion-flow-complete min-h-full px-4">
      <div>
        <h2 className="break-words">{title}</h2>
        {/* Above the footer: a fifth footer column would break the label on a narrow phone. */}
        {dive.deepAvailable && <AppButton className="mx-auto mt-6 flex whitespace-normal" onClick={enterDeep}>
          {t('desktop.diveCheckpoint.enterDeep')}</AppButton>}
        {dive.targetExpired && <CompanionDiveTargetExpiredNotice diveId={dive.id} />}
        {triedDeep && !surface.flowError && <p role="status" className="mt-3 break-words text-center text-sm text-companion-text-secondary">
          {t('desktop.diveCheckpoint.nothingReady')}</p>}
        {surface.flowError && <p role="alert" className="mt-3 break-words text-center">{surface.flowError}</p>}
      </div>
    </section>
    <CompanionReviewActionFooter primary={
      <ToolbarActionGroup ariaLabel={t('desktop.workspace.studyActions')} fullWidth className="grid grid-cols-4 gap-1">
        <AppButton className={buttonClass} onClick={() => void surface.openDiveFlow(null)}>
          {t('desktop.diveCheckpoint.global')}
        </AppButton>
        <DiveFlowSwitchDialog currentId={dive.id} dives={listVisibleDives(snapshot)}
          trigger={<AppButton className={buttonClass}>{t('desktop.diveCheckpoint.switch')}</AppButton>}
          onSwitch={target => void surface.openDiveFlow({ id: target.id, topicIds: resolveDiveMembership(snapshot, target).topics })} />
        <AppButton className={buttonClass} onClick={() => void open('continue')}>
          {t('desktop.diveCheckpoint.continue')}
        </AppButton>
        <AppButton className={buttonClass} onClick={() => surface.handleTabAction('recent')}>
          {t('desktop.diveCheckpoint.exit')}
        </AppButton>
      </ToolbarActionGroup>
    } />
  </>;
}
