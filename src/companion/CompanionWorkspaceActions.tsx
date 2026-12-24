import { createContext, useContext, useState, type ReactNode } from 'react';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import type { DiveDirectoryConversionTarget } from '../../lib/core/nodes/diveDirectoryConversion';
import type { TrashRestorePlacement } from '../features/nodes/model/trashRestorePlan';
import type { ReviewSessionMode } from '../features/review/model/reviewSessionMode';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import type { TranslationKey } from '../shared/localization/translations';
import { convertCompanionDiveDirectory } from '../shared/platform/companion/runtime/companionDiveConversion';
import { addCompanionDiveSource, addCompanionDiveSources, removeCompanionDiveSources } from '../shared/platform/companion/runtime/companionDiveSources';
import { setCompanionEpubReadingMode } from '../shared/platform/companion/runtime/companionEpubReadingMode';
import { loadCompanionFlowHistory, replayCompanionFlowHistory } from '../shared/platform/companion/runtime/companionFlowHistory';
import { companionFlowHistoryKey, type CompanionHistoryTop } from '../shared/platform/companion/runtime/companionFlowHistoryStore';
import { changeCompanionIndexSources, type CompanionIndexSourceChange } from '../shared/platform/companion/runtime/companionIndexSources';
import { setCompanionNodeReviewOption, type CompanionNodeReviewOption } from '../shared/platform/companion/runtime/companionNodeReviewOptions';
import { dismissCompanionTopicBranch } from '../shared/platform/companion/runtime/companionTopicBranchDismiss';
import { postponeCompanionTopic } from '../shared/platform/companion/runtime/companionTopicPostpone';
import { relearnCompanionBatch, unshelveCompanionBatch } from '../shared/platform/companion/runtime/companionWorkspaceBatchLearning';
import { moveCompanionBatch } from '../shared/platform/companion/runtime/companionWorkspaceBatchMove';
import { purgeCompanionTrashBatch, type CompanionBatchPurgePlan } from '../shared/platform/companion/runtime/companionWorkspaceBatchPurge';
import { moveCompanionBatchToTrash, type CompanionBatchTarget } from '../shared/platform/companion/runtime/companionWorkspaceBatchTrash';
import { mutateCompanionWorkspace } from '../shared/platform/companion/runtime/companionWorkspaceMutations';
import { getIosCompanionDatabaseOwner } from '../shared/platform/companion/runtime/iosCompanionDatabaseBootstrap';
import { isAvailableNativeCompanionRuntime } from '../shared/platform/companionWorkspaceRuntimeRepository';
import type { TopicDelayUnit } from '../store/topicDelayReading';
import type { WorkspaceMetadataCommand } from '../store/workspaceNodeMetadataMutation';
import { createEmptyReviewSession } from '../store/workspaceReviewReading';
import type { ReviewSessionState } from '../store/workspaceStoreTypes';

import { resolveCompanionHistoryLabel } from './companionHistoryActionLabel';
import { CompanionMenuRow } from './CompanionMenuSheet';
import { CompanionWorkspaceNodeSheet, type WorkspaceNodeSheetState } from './CompanionWorkspaceNodeSheet';
import { previewCompanionCreate, previewCompanionTopicDismiss, previewCompanionTrash } from './companionWorkspacePreview';
import { useCompanionCopyNodeLink } from './useCompanionCopyNodeLink';
import { useCompanionTrashRestore } from './useCompanionTrashRestore';
import { useCompanionWorkspaceHistoryAvailability, useCompanionWorkspaceTransaction } from './useCompanionWorkspaceHistory';

type Mode = 'undo' | 'redo';
type Actions = {
  snapshot: WorkspaceSnapshot | null; flowActive: boolean; busy: boolean; pending: boolean; failure: TranslationKey | null; canUndo: boolean; canRedo: boolean;
  undoTop: CompanionHistoryTop; redoTop: CompanionHistoryTop;
  open(state: WorkspaceNodeSheetState): void;
  /** Shows a folder (or the library root for `null`) after a move that asked to follow its target. */
  goToNode?(nodeId: string | null): void;
  copyLink(nodeId: string): void;
  execute(command: WorkspaceMetadataCommand, onSaved?: () => void): Promise<void>;
  convertDirectory(nodeId: string, target: DiveDirectoryConversionTarget, expectedFilter: string): void;
  addToDive(diveId: string, sourceId: string): void;
  removeFromDive(diveId: string, sourceIds: readonly string[], onSaved: () => void): void;
  changeIndexSources(indexId: string, sourceIds: readonly string[], change: CompanionIndexSourceChange): void;
  setReviewOption(nodeId: string, option: CompanionNodeReviewOption): void;
  setSequentialReading(nodeId: string, enabled: boolean, onSaved?: () => void): void;
  moveBatchToTrash(targets: readonly CompanionBatchTarget[], onSaved: () => void): Promise<void>;
  moveBatch(targets: readonly CompanionBatchTarget[], parentNodeId: string | null, onSaved: () => void): Promise<void>;
  addBatchToDive(diveId: string, sourceIds: readonly string[], onSaved: () => void): Promise<void>;
  unshelveBatch(targets: readonly CompanionBatchTarget[], onSaved: () => void): Promise<void>;
  relearnBatch(targets: readonly CompanionBatchTarget[], onSaved: () => void): Promise<void>;
  dismissTopicBranch(target: CompanionBatchTarget, onSaved?: () => void): Promise<void>;
  /** Resolves where a restore goes, asking only when something above it is in Trash; null when cancelled. */
  chooseRestorePlacement(nodeIds: readonly string[]): Promise<TrashRestorePlacement | null>;
  restoreBatch(targets: readonly CompanionBatchTarget[], onSaved: (skipped: number) => void): Promise<void>;
  purgeBatch(plan: CompanionBatchPurgePlan, onSaved: () => void): Promise<void>;
  replay(mode: Mode): void;
  retryRefresh(): void;
  postponeTopic(nodeId: string, level: number, unit: TopicDelayUnit, onSaved: () => void): void;
};
const Context = createContext<Actions | null>(null);
export { Context as CompanionWorkspaceActionsContext };
export const useCompanionWorkspaceActions = () => useContext(Context);

const metadataFailureKeys = {
  'create-dive': 'companion.workspace.failure.createDive',
  'create-index': 'companion.workspace.failure.createIndex',
  'set-priority': 'companion.workspace.failure.priority',
  rename: 'companion.workspace.failure.rename',
  move: 'companion.workspace.failure.move',
  delete: 'companion.workspace.failure.trash',
  restore: 'companion.workspace.failure.restore',
  shelve: 'companion.workspace.failure.shelve',
  unshelve: 'companion.workspace.failure.unshelve'
} as const satisfies Record<Exclude<WorkspaceMetadataCommand['type'], 'create'>, TranslationKey>;

const createFailureKeys = {
  folder: 'companion.workspace.failure.createFolder',
  topic: 'companion.workspace.failure.createTopic',
  item: 'companion.workspace.failure.createItem'
} as const;

type LeaveDismissedFlowCard = (dismissedIds: readonly string[]) => Promise<void>;
type TransactionRun = ReturnType<typeof useCompanionWorkspaceTransaction>['run'];

/** A creation (including a Dive or Virtual folder) or a move to Trash shows at once and closes the sheet; a failure withdraws it and reports below. */
function previewMetadataCommand(command: WorkspaceMetadataCommand, closeSheet: () => void) {
  const preview = command.type === 'delete' ? () => previewCompanionTrash([command.nodeId])
    : command.type === 'create' || command.type === 'create-dive' || command.type === 'create-index'
      ? () => previewCompanionCreate(command) : null;
  return preview ? () => { const withdraw = preview(); closeSheet(); return withdraw; } : undefined;
}

function createBatchWriteActions(run: TransactionRun, leaveDismissedFlowCard?: LeaveDismissedFlowCard): Pick<Actions, 'moveBatchToTrash' | 'moveBatch' | 'addBatchToDive' | 'unshelveBatch' | 'relearnBatch' | 'dismissTopicBranch' | 'purgeBatch'> {
  return {
    moveBatchToTrash: (targets, onSaved) => run(async () => { await moveCompanionBatchToTrash(targets); }, onSaved, 'companion.batch.error',
      () => { const withdraw = previewCompanionTrash(targets.map(target => target.id)); onSaved(); return withdraw; }),
    moveBatch: (targets, parentNodeId, onSaved) => run(async () => { await moveCompanionBatch(targets, parentNodeId); }, onSaved, 'companion.batch.error'),
    addBatchToDive: (diveId, sourceIds, onSaved) => run(() => addCompanionDiveSources(diveId, sourceIds), onSaved,
      'desktop.nodeList.addToDive.saveFailed'),
    unshelveBatch: (targets, onSaved) => run(async () => { await unshelveCompanionBatch(targets); }, onSaved, 'companion.workspace.failure.unshelve'),
    relearnBatch: (targets, onSaved) => run(async () => { await relearnCompanionBatch(targets); }, onSaved, 'companion.workspace.failure.relearn'),
    dismissTopicBranch: (target, onSaved) => run(async () => {
      const dismissedIds = await dismissCompanionTopicBranch(target);
      // The dismissal is saved; if Flow cannot move on now, its next action reopens it.
      await leaveDismissedFlowCard?.(dismissedIds).catch(() => undefined);
    }, undefined, 'companion.workspace.failure.dismissTopic',
    () => { const withdraw = previewCompanionTopicDismiss(target.id); onSaved?.(); return withdraw; }),
    purgeBatch: (plan, onSaved) => run(async () => { await purgeCompanionTrashBatch(plan); }, onSaved, 'companion.batch.error')
  };
}

/** A folder or book branch's own Sequential Reading and review options, as the desktop node menu sets them. */
function createNodeOptionActions(run: TransactionRun): Pick<Actions, 'setReviewOption' | 'setSequentialReading'> {
  return {
    setReviewOption: (nodeId, option) => void run(async () => { await setCompanionNodeReviewOption(nodeId, option); },
      undefined, 'companion.workspace.failure.reviewOptions'),
    setSequentialReading: (nodeId, enabled, onSaved) => void run(async () => {
      await setCompanionEpubReadingMode(nodeId, enabled, getIosCompanionDatabaseOwner());
    }, onSaved, 'companion.workspace.failure.sequentialReading')
  };
}

function createTopicPostponeAction(run: TransactionRun): Pick<Actions, 'postponeTopic'> {
  return { postponeTopic: (nodeId, level, unit, onSaved) => void run(async () => { await postponeCompanionTopic({ nodeId, level, unit }); },
    onSaved, 'companion.selection.saveError') };
}

export function CompanionWorkspaceActionsProvider(props: {
  children: ReactNode; snapshot: WorkspaceSnapshot | null; refresh(): Promise<unknown>;
  flush(): Promise<unknown>; restoreFlow(session: ReviewSessionState): void;
  leaveDismissedFlowCard?: LeaveDismissedFlowCard;
  captureFlow?: () => { session: ReviewSessionState; mode: ReviewSessionMode };
  flowActive: boolean; applyFlow(mode: Mode): Promise<void>;
  goToNode?: (nodeId: string | null) => void;
}) {
  const t = useTranslation();
  const [sheet, setSheet] = useState<WorkspaceNodeSheetState | null>(null);
  const key = companionFlowHistoryKey(props.snapshot?.libraryScope ?? '');
  const availability = useCompanionWorkspaceHistoryAvailability(key);
  const { run, busy, pending, failure, clearFailure } = useCompanionWorkspaceTransaction({ ...props, afterRefresh: () => setSheet(null) });
  const { copyLink, notice: copyLinkNotice } = useCompanionCopyNodeLink();
  const trash = useCompanionTrashRestore({ snapshot: props.snapshot, run, captureFlow: props.captureFlow });
  const open = (state: WorkspaceNodeSheetState | null) => {
    if (!pending) clearFailure();
    setSheet(state);
  };
  async function replay(mode: Mode) {
    if (props.flowActive && !pending) { await props.applyFlow(mode); return; }
    await run(async () => {
      const history = await loadCompanionFlowHistory(key);
      const stack = mode === 'undo' ? history.undoStack : history.redoStack;
      const entry = stack.at(-1);
      if (!entry) return;
      const source = entry.type === 'nodes.change' ? createEmptyReviewSession() :
        (mode === 'undo' ? entry.afterContext : entry.beforeContext).reviewSession;
      const restored = await replayCompanionFlowHistory(key, mode, source);
      if (restored && (entry.type !== 'nodes.change' || entry.beforeSession)) props.restoreFlow(restored);
    });
  }
  const actions: Actions = { snapshot: props.snapshot, flowActive: props.flowActive, busy, pending, failure, ...availability, open, copyLink,
    ...(props.goToNode ? { goToNode: props.goToNode } : {}),
    convertDirectory: (nodeId, target, expectedFilter) => void run(() => convertCompanionDiveDirectory(nodeId, target, expectedFilter),
      undefined, 'desktop.nodeList.dive.convertFailed'),
    addToDive: (diveId, sourceId) => void run(() => addCompanionDiveSource(diveId, sourceId), undefined, 'desktop.nodeList.addToDive.saveFailed'),
    removeFromDive: (diveId, sourceIds, onSaved) => void run(() => removeCompanionDiveSources(diveId, sourceIds), onSaved,
      'companion.workspace.failure.removeDiveSource'),
    ...createBatchWriteActions(run, props.leaveDismissedFlowCard), ...createNodeOptionActions(run), ...createTopicPostponeAction(run),
    changeIndexSources: (indexId, sourceIds, change) => void run(() => changeCompanionIndexSources(indexId, sourceIds, change),
      undefined, change === 'add' ? 'companion.index.addSourceFailed' : 'companion.index.removeSourceFailed'),
    chooseRestorePlacement: trash.choosePlacement, restoreBatch: trash.restoreBatch, retryRefresh: () => void run(async () => {}),
    execute: (command, onSaved) => command.type === 'restore' ? trash.restoreOne(command.nodeId, onSaved) : run(async () => {
      await mutateCompanionWorkspace(command, command.type === 'set-priority' ? undefined : props.captureFlow?.());
    }, onSaved, command.type === 'create' ? createFailureKeys[command.kind] : metadataFailureKeys[command.type],
    previewMetadataCommand(command, () => setSheet(null))),
    replay: mode => void replay(mode) };
  return <Context.Provider value={actions}>
    {props.children}
    {failure && !sheet && <div role="status" className="fixed bottom-24 left-3 right-3 z-[80] rounded-lg border bg-companion-base p-3 text-sm">
      {t(pending ? 'companion.workspace.savedRefreshError' : failure)}
      {pending && <button type="button" disabled={busy} className="ml-3 min-h-11 underline" onClick={() => void run(async () => {})}>
        {t('companion.selection.refresh')}</button>}
    </div>}
    {!failure && !sheet && trash.skippedNotice}
    {trash.placementSheet}{copyLinkNotice}
    {sheet && <CompanionWorkspaceNodeSheet key={JSON.stringify(sheet)} state={sheet} onClose={() => open(null)} />}
  </Context.Provider>;
}

export function CompanionWorkspaceHistoryActions() {
  const actions = useCompanionWorkspaceActions();
  const t = useTranslation();
  if (!actions || !isAvailableNativeCompanionRuntime()) return null;
  return <div className="flex gap-3 border-b border-companion-divider py-2">
    {(['undo', 'redo'] as const).map(mode => <button key={mode} type="button"
      disabled={actions.busy || actions.pending || !(mode === 'undo' ? actions.canUndo : actions.canRedo)}
      className="min-h-11 flex-1 text-sm disabled:opacity-40" onClick={() => actions.replay(mode)}>
      {resolveCompanionHistoryLabel(mode, mode === 'undo' ? actions.undoTop : actions.redoTop, t)}</button>)}
  </div>;
}

const companionWorkspaceCreateModes = ['create', 'create-dive', 'create-index'] as const;

/** Root-level creation rows, shown under the library root's "New Here…" menu view. */
export function CompanionWorkspaceCreateChoices({ onSelect }: { onSelect(): void }) {
  const actions = useCompanionWorkspaceActions();
  const t = useTranslation();
  if (!actions || !isAvailableNativeCompanionRuntime()) return null;
  return <>{companionWorkspaceCreateModes.map(mode => <CompanionMenuRow key={mode}
    disabled={actions.busy || actions.pending}
    label={t(companionWorkspaceCreateLabels[mode])}
    onSelect={() => {
      onSelect();
      actions.open({ mode, nodeId: null, parentNodeId: null });
    }} />)}</>;
}

export const companionWorkspaceCreateLabels = {
  create: 'desktop.command.createFolder',
  'create-dive': 'desktop.nodeList.dive.create',
  'create-index': 'desktop.nodeList.createVirtualFolder'
} as const;
