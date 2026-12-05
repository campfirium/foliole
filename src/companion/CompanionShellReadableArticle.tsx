import { useMemo } from 'react';

import { findNextSequentialReadingTopic } from '../../lib/core/review/sequentialReadingNextTopic';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import { canCreateSelectionAnnotation } from '../shared/selectionAnnotationEligibility';
import { FlowExitHereContext } from '../shared/ui/FlowExitHereContext';
import { resolveAncestorAnchorLink } from '../store/workspaceNavigation';

import { CompanionBottomReviewBar } from './CompanionBottomReviewBar';
import { CompanionReadingClozeLayers } from './CompanionFormulaClozeLayer';
import { CompanionFlowNextTopicFooter, CompanionNextTopicFooter } from './CompanionNextTopicFooter';
import { ImmersiveReadableArticle } from './CompanionReadableArticleSurface';
import { CompanionReadingSession } from './CompanionReadingSession';
import { ReviewBreadcrumb } from './CompanionReviewBreadcrumb';
import { useReviewBreadcrumbItems } from './companionReviewBreadcrumbs';
import { CompanionReviewLoading } from './CompanionReviewLoading';
import type { CompanionSearchMatch } from './companionSearchMatch';
import {
  createCompanionExistingHighlightDeleteHandler,
  createCompanionExistingHighlightNoteHandler,
  createCompanionExistingHighlightRangeHandler,
  createCompanionSelectionAnnotationHandler
} from './companionSelectionAnnotationController';
import { createCompanionTopicContentSaveHandler } from './companionTopicEditingController';
import { createCompanionTrashRestoreHandler } from './companionTrashController';
import { resolveCompanionSyncDiscoveryHint } from './companionWorkspaceSyncEndpoint';
import type { useCompanionArticleSurface } from './useCompanionArticleSurface';
import { useCompanionReadingNavigation, type CompanionReadingNavigation, type CompanionReadingNavigationControls } from './useCompanionReadingNavigation';
import type { useCompanionWorkspaceSync } from './useCompanionWorkspaceSync';

import { isAvailableNativeCompanionRuntime, supportsCompanionNodeMutationSurface } from '@/shared/platform/companionWorkspaceRuntimeRepository';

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

function resolveNodeMutationProps(workspaceSync: WorkspaceSync, activity: Surface['readingActivity'], nodeId: string) {
  return {
    ...(supportsCompanionNodeMutationSurface('topic-content-edit') ? {
      editHistory: { documentId: nodeId, flush: () => activity.flush(),
        adopt: async (id: string, version: string) => { await activity.refreshDraft?.(id, version); },
        refresh: () => workspaceSync.refreshAfterMutation(undefined, nodeId) }
    } : {}),
    ...(supportsCompanionNodeMutationSurface('existing-highlight-edit') ? {
      onAdjustExistingHighlightRange: (...args: Parameters<ReturnType<typeof createCompanionExistingHighlightRangeHandler>>) =>
        activity.run('selection', () => createCompanionExistingHighlightRangeHandler(workspaceSync)(...args)),
      onAddExistingHighlightNote: (...args: Parameters<ReturnType<typeof createCompanionExistingHighlightNoteHandler>>) =>
        activity.run('note', () => createCompanionExistingHighlightNoteHandler(workspaceSync)(...args)),
      onDeleteExistingHighlight: (...args: Parameters<ReturnType<typeof createCompanionExistingHighlightDeleteHandler>>) =>
        activity.flush('delete').then(() => activity.run('delete', () => createCompanionExistingHighlightDeleteHandler(workspaceSync)(...args)))
    } : {}),
    ...(supportsCompanionNodeMutationSurface('selection-annotation') &&
      canCreateSelectionAnnotation(workspaceSync.state.workspace_snapshot?.nodesById[nodeId]) ? {
      onCreateSelectionAnnotation: (...args: Parameters<ReturnType<typeof createCompanionSelectionAnnotationHandler>>) =>
        activity.run('selection', () => createCompanionSelectionAnnotationHandler(workspaceSync)(...args))
    } : {}),
    ...(supportsCompanionNodeMutationSurface('trash-restore') ? {
      onRestoreFromTrash: createCompanionTrashRestoreHandler(workspaceSync)
    } : {}),
    ...(supportsCompanionNodeMutationSurface('topic-content-edit') &&
      ['topic', 'item'].includes(workspaceSync.state.workspace_snapshot?.nodesById[nodeId]?.kind ?? '') ? {
      onSaveArticleContent: createCompanionTopicContentSaveHandler(workspaceSync)
    } : {})
  };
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
  const answer = props.flow
    ? props.surface.isAnswerRevealed ? props.surface.effectiveReviewSession.currentCard?.reveal ?? '' : null
    : node?.kind === 'item' ? props.surface.readableArticle.reveal ?? '' : null;

  return (
    <FlowExitHereContext.Provider value={props.surface.isFlowBrowsing ? () => props.surface.handleExitFlowHere(nodeId) : null}>
    <CompanionReadingClozeLayers activity={activity} nodeId={nodeId} workspaceSync={props.workspaceSync}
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
      answer={answer}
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

export function CompanionShellReadableArticle(props: ShellReadableArticleProps) {
  return <CompanionReadingSession><ShellReader {...props} /></CompanionReadingSession>;
}
