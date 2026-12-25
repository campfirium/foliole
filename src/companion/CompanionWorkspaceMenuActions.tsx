import { ArchiveRestore, BookMarked, BookX, CalendarClock, CircleOff, FilePlus2, FolderPlus, ListPlus, MoveRight, Trash2, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { canUseDiveSource } from '../../lib/core/database/diveSourceEligibility';
import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { canCreateChildNodeKind } from '../../lib/core/nodes/folderTopicItemCommands';
import { hasDeletedAncestor } from '../../lib/core/review/queue/reviewQueuePlannerHelpers';
import { AddToDiveMenuIcon, CopyLinkMenuIcon, RelearnMenuIcon, RenameMenuIcon } from '../features/nodes/components/nodeListContextMenuPresentation';
import { collectTopicDismissIds, findEntireTopicRootId } from '../features/nodes/model/nodeDismissTargets';
import { canNodeBeMoved } from '../features/nodes/model/nodeMovementRules';
import { resolveCopyableNodeLink } from '../features/nodes/nodeLinkCopy';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import { canDelayTopic } from '../store/topicDelayReading';
import { canDismissWorkspaceNode } from '../store/workspaceDismissChanges';
import { hasLearningProgress } from '../store/workspaceLearningProgress';

import { CompanionMenuRow } from './CompanionMenuSheet';
import { useCompanionWorkspaceActions } from './CompanionWorkspaceActions';
import type { WorkspaceNodeSheetState } from './CompanionWorkspaceNodeSheet';

export const companionWorkspaceRowClass = 'flex min-h-11 w-full items-center border-b border-companion-divider py-2.5 text-left text-sm [overflow-wrap:anywhere] disabled:opacity-40';

type MenuNodes = WorkspaceSnapshot['nodesById'];

export function getCompanionWorkspaceMenuOptions(node: MenuNodes[string], nodes: MenuNodes) {
  const mutable = !node.id.startsWith('special-') && !node.virtualFilter && !node.deletedAt;
  const childKinds = (['folder', 'topic', 'item'] as const).filter(kind => !node.deletedAt &&
    node.id !== 'special-home' && node.id !== 'special-virtual-root' && !node.virtualFilter && canCreateChildNodeKind(node.kind, kind));
  const parentKind = node.parentNodeId ? nodes[node.parentNodeId]?.kind : undefined;
  return { mutable, childKinds, canAddToDive: canUseDiveSource(node, parentKind) };
}

/** Whether the desktop "Dismiss topic" would take anything out of learning: the topic or an eligible node below it. */
export function canDismissCompanionTopicBranch(node: MenuNodes[string], nodes: MenuNodes) {
  if (node.kind !== 'topic' || node.deletedAt || node.id.startsWith('special-')) return false;
  return collectTopicDismissIds(node.id, nodes).some(id => canDismissWorkspaceNode(nodes[id]));
}

/** The book or article above this node, when dismissing all of it would still take something out of learning. */
function findDismissibleEntireTopic(nodeId: string, nodes: MenuNodes) {
  const rootId = findEntireTopicRootId(nodeId, nodes);
  const root = rootId && rootId !== nodeId ? nodes[rootId] : undefined;
  return root?.currentVersionId && canDismissCompanionTopicBranch(root, nodes) ? root : null;
}

/** Content in Trash has no link to offer: opening it would only say that it is missing. */
export function canCopyCompanionNodeLink(snapshot: WorkspaceSnapshot | null | undefined, nodeId: string) {
  const node = snapshot?.nodesById[nodeId];
  return Boolean(node && !hasDeletedAncestor(node, snapshot.nodesById) && resolveCopyableNodeLink(nodeId));
}

/** Same icons as the desktop node context menu for the same commands. */
const createIcons = { folder: FolderPlus, topic: FilePlus2, item: ListPlus } as const;

/** Icon rows matching the reading sheet's own rows, so one sheet never mixes icon and text-only rows. */
export function CompanionWorkspaceIconRow(props: { icon: LucideIcon; label: string; destructive?: boolean; disabled?: boolean; onClick(): void }) {
  const Icon = props.icon;
  return <button type="button" disabled={props.disabled} onClick={props.onClick}
    className={`${companionWorkspaceRowClass} gap-3 font-medium transition-colors active:bg-companion-subtle/80 ${props.destructive ? 'last:border-b-0 text-error' : 'text-foreground'}`}>
    <Icon aria-hidden="true" className={`h-5 w-5 shrink-0 ${props.destructive ? '' : 'text-companion-text-secondary'}`} />
    <span>{props.label}</span>
  </button>;
}

export function CompanionWorkspaceMenuActions({ nodeId, onSelect, onSaved, hasRestoreAction, menuRows, withIcons, hideCreate, children, afterRemoval }: {
  nodeId: string;
  onSelect(state: WorkspaceNodeSheetState): void;
  hasRestoreAction?: boolean;
  menuRows?: boolean;
  withIcons?: boolean;
  hideCreate?: boolean;
  onSaved?: () => void;
  children?: ReactNode;
  /** When set, Dismiss and Move to trash follow `children` directly, and these rows come after them. */
  afterRemoval?: ReactNode;
}) {
  const actions = useCompanionWorkspaceActions();
  const t = useTranslation();
  const nodes = actions?.snapshot?.nodesById;
  const node = nodes?.[nodeId];
  if (!actions || !nodes || !node) return <>{children}{afterRemoval}</>;
  const disabled = actions.busy || actions.pending;
  const { mutable, childKinds, canAddToDive } = getCompanionWorkspaceMenuOptions(node, nodes);
  const canMove = mutable && canNodeBeMoved(node);
  const select = (mode: WorkspaceNodeSheetState['mode']) => onSelect({ mode, nodeId, parentNodeId: null });
  const row = (label: string, onClick: () => void, destructive = false, icon?: LucideIcon) => menuRows ? (
    <CompanionMenuRow key={label} label={label} destructive={destructive} disabled={disabled} onSelect={onClick} />
  ) : withIcons && icon ? (
    <CompanionWorkspaceIconRow key={label} icon={icon} label={label} destructive={destructive} disabled={disabled} onClick={onClick} />
  ) : (
    <button key={label} type="button" className={destructive ? `${companionWorkspaceRowClass} last:border-b-0 text-error` : companionWorkspaceRowClass}
      disabled={disabled} onClick={onClick}>{label}</button>
  );

  const promoteRemoval = afterRemoval !== undefined;
  const dismissRow = mutable && node.currentVersionId && canDismissCompanionTopicBranch(node, nodes) && row(t('desktop.nodeList.menu.dismissTopic'),
      () => void actions.dismissTopicBranch({ id: nodeId, version: node.currentVersionId! }, onSaved), false, CircleOff);
  const entireTopic = mutable ? findDismissibleEntireTopic(nodeId, nodes) : null;
  const entireTopicRow = entireTopic && row(t('companion.workspace.dismissEntireTopic'),
    () => onSelect({ mode: 'dismiss-entire-topic', nodeId: entireTopic.id, parentNodeId: null }), false, BookX);
  // The way back from Dismiss, so it sits with the Dismiss rows.
  const relearnRow = mutable && node.currentVersionId && hasLearningProgress(node) && row(t('desktop.nodeList.menu.relearn'),
    () => void actions.relearnBatch([{ id: nodeId, version: node.currentVersionId! }], () => onSaved?.()), false, RelearnMenuIcon);
  const trashRow = mutable && row(t('companion.workspace.delete'), () => select('delete'), true, Trash2);

  return <>
    {children}
    {promoteRemoval && <>{dismissRow}{entireTopicRow}{relearnRow}{trashRow}{afterRemoval}</>}
    {mutable && row(t('desktop.command.rename'), () => select('rename'), false, RenameMenuIcon)}
    {canCopyCompanionNodeLink(actions.snapshot, nodeId) && row(t('desktop.command.copyLink'),
      () => { actions.copyLink(nodeId); onSaved?.(); }, false, CopyLinkMenuIcon)}
    {canMove && row(t('desktop.command.moveToNode'), () => select('move'), false, MoveRight)}
    {canAddToDive && row(t('desktop.nodeList.menu.addToDive'), () => select('add-to-dive'), false, AddToDiveMenuIcon)}
    {mutable && !actions.flowActive && canDelayTopic(node) && row(t('desktop.reviewDelay.dialog'), () => select('postpone'), false, CalendarClock)}
    {mutable && node.kind === 'topic' && !node.anchorLink && row(t(node.shelvedAt ? 'companion.workspace.unshelve' : 'companion.workspace.shelve'),
      () => void actions.execute({ type: node.shelvedAt ? 'unshelve' : 'shelve', nodeId }, onSaved), false, BookMarked)}
    {!promoteRemoval && <>{dismissRow}{entireTopicRow}{relearnRow}</>}
    {!hideCreate && childKinds.map(kind => row(t(kind === 'folder' ? 'desktop.command.createFolder' : kind === 'topic' ? 'desktop.command.createTopic' : 'desktop.command.createItem'),
      () => onSelect({ mode: 'create', nodeId: null, parentNodeId: nodeId, kind }), false, createIcons[kind]))}
    {node.deletedAt && !hasRestoreAction && row(t('companion.reading.restoreFromTrash'), () => void actions.execute({ type: 'restore', nodeId }, onSaved), false, ArchiveRestore)}
    {!promoteRemoval && trashRow}
  </>;
}
