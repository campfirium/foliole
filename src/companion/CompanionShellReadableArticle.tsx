import { useMemo } from 'react';

import { findNextSequentialReadingTopic } from '../../lib/core/review/sequentialReadingNextTopic';
import { canRevealClozeInPlace, type ClozeAnswerPlacement } from '../features/image-cloze/model/inPlaceClozeReveal';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import { FlowExitHereContext } from '../shared/ui/FlowExitHereContext';
import { resolveAncestorAnchorLink } from '../store/workspaceNavigation';

import { CompanionBottomReviewBar } from './CompanionBottomReviewBar';
import { CompanionReadingClozeLayers } from './CompanionFormulaClozeLayer';
import { CompanionFlowNextTopicFooter, CompanionNextTopicFooter } from './CompanionNextTopicFooter';
import { CompanionNodeLinkProvider } from './CompanionNodeLinks';
import { resolveNodeMutationProps } from './companionNodeMutationProps';
import { ImmersiveReadableArticle } from './CompanionReadableArticleSurface';
import { CompanionReadingSession } from './CompanionReadingSession';
import { ReviewBreadcrumb } from './CompanionReviewBreadcrumb';
import { useReviewBreadcrumbItems } from './companionReviewBreadcrumbs';
import { CompanionReviewLoading } from './CompanionReviewLoading';
import type { CompanionSearchMatch } from './companionSearchMatch';
import { resolveCompanionSyncDiscoveryHint } from './companionWorkspaceSyncEndpoint';
import type { useCompanionArticleSurface } from './useCompanionArticleSurface';
import { useCompanionReadingNavigation, type CompanionReadingNavigation, type CompanionReadingNavigationControls } from './useCompanionReadingNavigation';
import type { useCompanionWorkspaceSync } from './useCompanionWorkspaceSync';

import { isAvailableNativeCompanionRuntime } from '@/shared/platform/companionWorkspaceRuntimeRepository';

type Surface = ReturnType<typeof useCompanionArticleSurface>;
type WorkspaceSync = ReturnType<typeof useCompanionWorkspaceSync>;

function resolveShellSyncEndpoint(workspaceSync: WorkspaceSync) {
  return workspaceSync.state ? resolveCompanionSyncDiscoveryHint(workspaceSync.state) : null;
}

export function continueCompanionAttachmentResourceSync(workspaceSync: WorkspaceSync) {
  const endpointUrl = resolveShellSyncEndpoint(workspaceSync);
  if (!endpointUrl || workspaceSync.status === 'syncing') {
    return;
  }
  void workspaceSync.pullFromDesktop(endpointUrl).catch(() => undefined);
}

function canContinueToNext(article: NonNullable<Surface['readableArticle']>) {
  return !article.bodyStatus || article.bodyStatus === 'ready' || article.bodyStatus === 'empty';
}

function TopicNavigationFooter({ navigation }: { navigation: CompanionReadingNavigationControls | undefined }) {
  const t = useTranslation();
  if (!navigation) return null;
  return <>
    {navigation.next ? <CompanionNextTopicFooter disabled={navigation.disabled} onOpen={navigation.next} /> : null}
    {navigation.error ? <p className="text-sm text-error" role="alert">{t('companion.reading.nextTopicError')}</p> : null}
  </>;
}

function FlowFooter({ surface }: { surface: Surface }) {
  const t = useTranslation();
  const deepStatus = surface.diveFlow?.phase === 'deep' ? t('desktop.diveCheckpoint.deepActive') : null;
  return (
    <CompanionBottomReviewBar
      disabled={surface.isSubmittingGrade || surface.isSubmittingReadingAction || surface.historyRefreshPending || surface.readingActivity.editing ||
        !surface.readableArticle || !canContinueToNext(surface.readableArticle)}
      isAnswerRevealed={surface.isAnswerRevealed}
      itemKind={surface.effectiveReviewSession.currentCard?.itemKind ?? 'reading'}
      progressCounts={surface.flowSummary.progressCounts}
      progressMode={surface.flowSessionMode}
      onReadReviewTopic={surface.handleReadReviewTopic}
      onPostponeReviewTopic={surface.handlePostponeReviewTopic}
      onDismissReviewTopic={surface.handleDismissReviewTopic}
      onSoonReviewTopic={surface.handleSoonReviewTopic}
      onGrade={surface.handleGradeReview}
      onRevealAnswer={surface.handleRevealAnswer}
      reviewCardKey={surface.effectiveReviewSession.currentCard?.nodeId ?? null}
      statusLabel={surface.readingError ?? surface.reviewError ?? surface.flowError ?? deepStatus}
      visible={!surface.readingActivity.editing}
    />
  );
}

function selectCompanionBreadcrumb(
  snapshot: WorkspaceSync['state']['workspace_snapshot'],
  currentNodeId: string | null,
  nodeId: string,
  selectNode: Surface['handleSelectBrowseNode']
) {
  const anchor = currentNodeId && snapshot && snapshot.nodesById[nodeId]?.kind !== 'folder'
    ? resolveAncestorAnchorLink(currentNodeId, nodeId, snapshot.nodesById).focusAnchor : null;
  if (anchor) selectNode(nodeId, anchor);
  else selectNode(nodeId);
}

type ShellReadableArticleProps = {
  flow?: boolean;
  searchMatch?: CompanionSearchMatch | null | undefined;
  navigation?: CompanionReadingNavigation | undefined;
  onExit: () => void;
  onSelectBreadcrumbNode?: Surface['handleSelectBrowseNode'] | undefined;
  surface: Surface;
  workspaceSync: WorkspaceSync;
};

type SnapshotNode = NonNullable<WorkspaceSync['state']['workspace_snapshot']>['nodesById'][string];

function resolveShellAnswer({ flow, surface }: ShellReadableArticleProps, node: SnapshotNode | undefined) {
  const article = surface.readableArticle;
  const separate: ClozeAnswerPlacement = 'separate';
  if (!flow) return { answer: node?.kind === 'item' ? article?.reveal ?? '' : null, answerPlacement: separate };
  const card = surface.effectiveReviewSession.currentCard;
  const inPlace = article !== null && card?.nodeId === article.nodeId &&
    canRevealClozeInPlace({ anchorLink: node?.anchorLink, content: article.content });
  const answerPlacement: ClozeAnswerPlacement = !inPlace ? separate : surface.isAnswerRevealed ? 'open' : 'covered';
  return { answer: surface.isAnswerRevealed ? card?.reveal ?? '' : null, answerPlacement };
}

function ShellReader(props: ShellReadableArticleProps) {
  const snapshot = props.workspaceSync.state.workspace_snapshot;
  const current = props.surface.effectiveReviewSession.currentCard;
  const flowTopicId = props.flow && current?.itemKind === 'reading' && isAvailableNativeCompanionRuntime()
    ? current.nodeId : null;
  const nextTopicId = useMemo(() => snapshot && flowTopicId
    ? findNextSequentialReadingTopic({ ...snapshot, currentNodeId: flowTopicId }) : null, [snapshot, flowTopicId]);
  const currentNodeId = props.flow ? current?.nodeId ?? null
    : props.surface.readableArticle?.nodeId ?? props.surface.selectedBrowseNodeId;
  const breadcrumbItems = useReviewBreadcrumbItems(snapshot, currentNodeId);
  const navigation = useCompanionReadingNavigation(props.surface.readingActivity,
    !props.flow && props.surface.readableArticle && canContinueToNext(props.surface.readableArticle) ? props.navigation : undefined);
  const header = props.flow || props.surface.isFlowBrowsing || breadcrumbItems.length > 0
    ? <ReviewBreadcrumb items={breadcrumbItems} onSelectItem={nodeId => selectCompanionBreadcrumb(snapshot, currentNodeId, nodeId,
      props.onSelectBreadcrumbNode ?? props.surface.handleSelectBrowseNode)} /> : null;
  const footer = props.flow ? <FlowFooter surface={props.surface} /> : <TopicNavigationFooter navigation={navigation} />;
  if (!props.surface.readableArticle) return <CompanionReviewLoading header={header} footer={footer} />;
  const activity = props.surface.readingActivity, nodeId = props.surface.readableArticle.nodeId;
  const node = snapshot?.nodesById[nodeId];
  const { answer, answerPlacement } = resolveShellAnswer(props, node);

  return (
    <FlowExitHereContext.Provider value={props.surface.isFlowBrowsing ? () => props.surface.handleExitFlowHere(nodeId) : null}>
    <CompanionReadingClozeLayers activity={activity} nodeId={nodeId} workspaceSync={props.workspaceSync} answerPlacement={answerPlacement}
      content={props.surface.readableArticle.content} versionId={props.surface.readableArticle.currentVersionId ?? null}>
    <ImmersiveReadableArticle
      key={props.surface.readableArticle.nodeId}
      breadcrumbAnchor={nodeId === props.surface.selectedBrowseNodeId ? props.surface.breadcrumbAnchor : null}
      searchMatch={props.searchMatch}
      navigation={navigation}
      activity={activity}
      flow={props.flow === true || props.surface.isFlowBrowsing}
      header={header}
      isReviewItem={node?.kind === 'item'}
      answer={answer} answerInPlace={answerPlacement === 'open'}
      footer={footer}
      collapsibleFooter={props.flow === true && current?.itemKind === 'reading' && !(props.surface.readingError ?? props.surface.reviewError ?? props.surface.flowError)}
      endOfArticleAction={!props.surface.diveFlow && nextTopicId && nodeId === flowTopicId && canContinueToNext(props.surface.readableArticle) ? (
        <CompanionFlowNextTopicFooter nodeId={nodeId}
          disabled={props.surface.isSubmittingReadingAction || props.surface.historyRefreshPending}
          onRead={() => void props.surface.handleReadReviewTopic(true, nextTopicId)}
          onDismiss={() => void props.surface.handleDismissToNextTopic(nextTopicId)} />
      ) : null}
      onAttachmentResourceSynced={() => continueCompanionAttachmentResourceSync(props.workspaceSync)}
      onExit={props.flow || props.surface.isFlowBrowsing ? () => props.surface.handleTabAction('recent') : props.onExit}
      onBack={props.flow ? props.surface.handleResumeFlow : props.onExit}
      onOpenBacklinkNode={sourceId => props.surface.handleOpenBacklink(nodeId, sourceId)}
      onOpenExistingHighlight={props.surface.handleSelectBrowseNode}
      onReturnFromBacklink={props.surface.returnFromBacklink}
      onScrollTopChange={props.surface.handleViewScroll}
      readableArticle={props.surface.readableArticle}
      snapshot={props.workspaceSync.state.workspace_snapshot}
      syncEndpointUrl={resolveShellSyncEndpoint(props.workspaceSync)}
      {...resolveNodeMutationProps(props.workspaceSync, activity, props.surface.readableArticle.nodeId)}
    />
    </CompanionReadingClozeLayers>
    </FlowExitHereContext.Provider>
  );
}

/** A folder opens as its own listing; following it as a backlink would show an empty article instead. */
function openLinkedNode({ onSelectBreadcrumbNode, surface, workspaceSync }: ShellReadableArticleProps, targetId: string) {
  const openedNodeId = surface.readableArticle?.nodeId;
  if (workspaceSync.state.workspace_snapshot?.nodesById[targetId]?.kind === 'folder') {
    (onSelectBreadcrumbNode ?? surface.handleSelectBrowseNode)(targetId);
  } else if (openedNodeId) surface.handleOpenBacklink(openedNodeId, targetId);
}

export function CompanionShellReadableArticle(props: ShellReadableArticleProps) {
  const { surface } = props;
  return <CompanionReadingSession>
    <CompanionNodeLinkProvider isEditing={() => surface.readingActivity.editing === true}
      snapshot={props.workspaceSync.state.workspace_snapshot}
      onOpenNode={targetId => openLinkedNode(props, targetId)}>
      <ShellReader {...props} />
    </CompanionNodeLinkProvider>
  </CompanionReadingSession>;
}
