import { useState, type ReactNode } from 'react';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { needsTrashRestoreChoice, type TrashRestorePlacement } from '../features/nodes/model/trashRestorePlan';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import { restoreCompanionBatchFromTrash } from '../shared/platform/companion/runtime/companionWorkspaceBatchRestore';
import type { ReviewSessionState } from '../store/workspaceStoreTypes';

import { CompanionMenuRow, CompanionMenuSheet } from './CompanionMenuSheet';
import type { useCompanionWorkspaceTransaction } from './useCompanionWorkspaceHistory';

type Choice = { resolve(placement: TrashRestorePlacement | null): void };

/** Asks where to restore only when something above the selection is in Trash too; null means the user cancelled. */
function useTrashRestorePlacement(snapshot: WorkspaceSnapshot | null): {
  choosePlacement(nodeIds: readonly string[]): Promise<TrashRestorePlacement | null>; placementSheet: ReactNode;
} {
  const t = useTranslation();
  const [choice, setChoice] = useState<Choice | null>(null);
  const finish = (placement: TrashRestorePlacement | null) => {
    choice?.resolve(placement);
    setChoice(null);
  };
  return {
    choosePlacement: nodeIds => {
      choice?.resolve(null);
      if (!snapshot || !needsTrashRestoreChoice(snapshot.nodesById, nodeIds)) return Promise.resolve('path');
      return new Promise(resolve => { setChoice({ resolve }); });
    },
    placementSheet: choice && <CompanionMenuSheet open title={t('companion.reading.restorePlacement.title')}
      onOpenChange={open => { if (!open) finish(null); }}>
      <p className="px-1 py-3 text-sm text-companion-text-secondary">{t('companion.reading.restorePlacement.description')}</p>
      <CompanionMenuRow label={t('companion.reading.restorePlacement.path')} onSelect={() => finish('path')} />
      <CompanionMenuRow label={t('companion.reading.restorePlacement.inbox')} onSelect={() => finish('inbox')} />
    </CompanionMenuSheet>
  };
}

/** Says why nothing came back after a single restore met matching material in the library. */
function RestoreSkippedNotice({ count, onClose }: { count: number; onClose(): void }) {
  const t = useTranslation();
  return <div role="status" className="fixed bottom-24 left-3 right-3 z-[80] rounded-lg border bg-companion-base p-3 text-sm">
    {t('companion.batch.restoreSkipped', { count })}
    <button type="button" className="ml-3 min-h-11 underline" onClick={onClose}>{t('shared.close')}</button>
  </div>;
}

type RestoreTargets = Parameters<typeof restoreCompanionBatchFromTrash>[0];

/** Every restore from a list or menu: asks for a place when needed, then writes and refreshes. */
export function useCompanionTrashRestore(props: {
  snapshot: WorkspaceSnapshot | null; run: ReturnType<typeof useCompanionWorkspaceTransaction>['run'];
  captureFlow?: (() => { session: ReviewSessionState }) | undefined;
}) {
  const [skipped, setSkipped] = useState(0);
  const { choosePlacement, placementSheet } = useTrashRestorePlacement(props.snapshot);
  async function restore(targets: RestoreTargets, onSaved: (skipped: number) => void, flow?: { session: ReviewSessionState }) {
    setSkipped(0);
    const placement = await choosePlacement(targets.map(target => target.id));
    if (!placement) return;
    let count = 0;
    await props.run(async () => {
      count = (await restoreCompanionBatchFromTrash(targets, { placement, flow })).skippedConflicts.length;
    }, () => onSaved(count), targets.length === 1 ? 'companion.workspace.failure.restore' : 'companion.batch.error');
  }
  return {
    choosePlacement, placementSheet,
    restoreBatch: (targets: RestoreTargets, onSaved: (skipped: number) => void) => restore(targets, onSaved),
    restoreOne: (nodeId: string, onSaved?: () => void) => restore([{ id: nodeId }], count => { setSkipped(count); onSaved?.(); },
      props.captureFlow?.()),
    skippedNotice: skipped > 0 && <RestoreSkippedNotice count={skipped} onClose={() => setSkipped(0)} />
  };
}
