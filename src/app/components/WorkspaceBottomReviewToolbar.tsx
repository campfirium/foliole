import { useContext } from 'react';

import type { SoonReviewActionResult } from '../../../lib/core/flow/dailyFlowSoonOutcome';
import type { ReviewSessionMode, ReviewSessionModeAvailability } from '../../features/review/model/reviewSessionMode';
import type { ReviewToolbarProgressCounts } from '../../features/review/model/reviewToolbarProgressLabel';
import type { ReviewGrade } from '../../features/review/model/reviewTypes';
import { definedProps } from '../../shared/lib/definedProps';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { findEnabledSequentialReadingSourceId } from '../../store/workspaceSequentialReading';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { DiveFlowCheckpointContext } from './diveFlowActionContext';
import { useLibraryCovered } from './feed/feedViewStore';
import { FlowNextTopicActions } from './FlowNextTopicActions';
import { useReadActionAdvanceState } from './readActionAdvanceState';
import { ReviewModeToolbar } from './ReviewModeToolbar';
import { ReviewToolbarProgressLine } from './ReviewToolbarSessionFrame';
import {
  getReviewCurrentTitle,
  getReviewProgressCounts,
  getReviewSessionModeAvailability
} from './workspaceBottomReviewToolbarModel';
import { WorkspaceDiveFlowChoice } from './WorkspaceDiveFlowChoice';
import { getWorkspaceGridColumns } from './workspaceGridColumns';
import type { WorkspaceLayoutProps } from './workspaceLayoutGroupedProps';
import { WorkspaceStudyDockTrigger } from './WorkspaceStudyDock';
import { WorkspaceFooterRowDividers, WorkspaceSurfaceRowOverlay } from './WorkspaceSurfaceRowOverlay';

export interface WorkspaceBottomReviewToolbarProps {
  canStartStudyMode: boolean;
  isAnswerRevealed: boolean;
  isCurrentReviewItemGradable: boolean;
  isImmersiveMode: boolean;
  isListCollapsed: boolean;
  isListFloating?: boolean;
  isRightSidebarDocked?: boolean;
  followsPdfSidebars?: boolean;
  isReviewEditing: boolean;
  isStudyMode: boolean;
  isCurrentReviewItemVisible: boolean;
  isSequentialReadingReviewTopic: boolean;
  reviewCompletedCount: number;
  reviewCurrentNodeId: string | null;
  reviewCurrentTitle: string | undefined;
  reviewProgressCounts?: ReviewToolbarProgressCounts;
  reviewPreview: WorkspaceLayoutProps['review']['reviewPreview'];
  reviewQueueCount: number;
  reviewSummary: WorkspaceLayoutProps['review']['reviewSummary'];
  reviewStatus: WorkspaceLayoutProps['review']['reviewStatus'];
  reviewSessionMode: ReviewSessionMode;
  reviewSessionModeAvailability?: ReviewSessionModeAvailability;
  editorAdapterRef: WorkspaceLayoutProps['document']['editorAdapterRef'];
  onReadReviewTopic: WorkspaceLayoutProps['review']['onReadReviewTopic'];
  onPostponeReviewTopic: () => Promise<boolean>;
  onDismissReviewTopic: () => Promise<boolean>;
  onRevisitReviewTopicSoon: () => Promise<SoonReviewActionResult>;
  onContinueReading: () => void;
  onExitReviewMode: () => void;
  onGradeReview: (grade: ReviewGrade) => Promise<boolean>;
  onRevealAnswer: () => void;
  onResumeReviewItem: () => void;
  onSetReviewSessionMode: (mode: ReviewSessionMode) => void;
  onToggleReviewSession: () => void;
}

export type WorkspaceBottomReviewToolbarSource = Pick<
  WorkspaceLayoutProps,
  'document' | 'externalLibrary' | 'layoutChrome' | 'navigation' | 'nodeList' | 'review' | 'trash' | 'virtualView'
>;

type WorkspaceBottomReviewToolbarRenderProps = WorkspaceBottomReviewToolbarProps & {
  readActionAdvanceReady: boolean;
};

function BottomReviewModeToolbar(props: WorkspaceBottomReviewToolbarRenderProps) {
  const checkpoint = useContext(DiveFlowCheckpointContext);
  const t = useTranslation();
  const isDeepDiving = useWorkspaceStore(state => state.reviewSession.dive?.phase === 'deep');
  const className = `${props.isImmersiveMode ? 'col-start-1 pointer-events-auto max-[540px]:px-2' : 'col-start-3 bg-transparent'} workspace-footer-document row-start-1 h-full max-[1080px]:col-start-1`;
  if (checkpoint) return <WorkspaceDiveFlowChoice checkpoint={checkpoint} className={className}
    immersive={props.isImmersiveMode} onExit={props.onExitReviewMode} />;
  return (
    <ReviewModeToolbar
      className={className}
      showProgress={false}
      showSessionModeControl
      showSummary={false}
      {...definedProps({ statusLabel: isDeepDiving ? t('desktop.diveCheckpoint.deepActive') : undefined })}
      isAnswerRevealed={props.isAnswerRevealed}
      isCurrentItemGradable={props.isCurrentReviewItemGradable}
      isCurrentReviewItemVisible={props.isCurrentReviewItemVisible}
      isReviewEditing={props.isReviewEditing}
      isStudyMode={props.isStudyMode}
      reviewCompletedCount={props.reviewCompletedCount}
      reviewCurrentNodeId={props.reviewCurrentNodeId}
      reviewCurrentTitle={props.reviewCurrentTitle}
      {...definedProps({ reviewProgressCounts: props.reviewProgressCounts })}
      reviewPreview={props.reviewPreview}
      reviewQueueCount={props.reviewQueueCount}
      reviewSummary={props.reviewSummary}
      reviewStatus={props.reviewStatus}
      readActionAdvanceReady={props.readActionAdvanceReady}
      onReadReviewTopic={props.onReadReviewTopic}
      onContinueReading={props.onContinueReading}
      onPostponeReviewTopic={props.onPostponeReviewTopic}
      onDismissReviewTopic={props.onDismissReviewTopic}
      onRevisitReviewTopicSoon={props.onRevisitReviewTopicSoon}
      onExitReviewMode={props.onExitReviewMode}
      onGrade={props.onGradeReview}
      onRevealAnswer={props.onRevealAnswer}
      onResumeReviewItem={props.onResumeReviewItem}
      onSetReviewSessionMode={props.onSetReviewSessionMode}
      reviewSessionMode={props.reviewSessionMode}
      {...definedProps({ reviewSessionModeAvailability: props.reviewSessionModeAvailability })}
      surface={props.isImmersiveMode ? 'overlay' : 'panel'}
    />
  );
}

export function selectWorkspaceBottomReviewToolbarProps(props: WorkspaceBottomReviewToolbarSource): WorkspaceBottomReviewToolbarProps {
  const { externalLibrary, layoutChrome, navigation, review, trash, virtualView } = props;
  const isSequentialReadingReviewTopic = Boolean(
    review.reviewCurrentNodeId &&
      findEnabledSequentialReadingSourceId(review.reviewCurrentNodeId, props.nodeList.nodesById)
  );
  const isCurrentReviewItemVisible = Boolean(
    review.reviewCurrentNodeId &&
    navigation.activeNodeId === review.reviewCurrentNodeId &&
    !externalLibrary.isExternalViewOpen &&
    !trash.isViewingTrashNode &&
    !trash.isTrashViewOpen &&
    !virtualView.isVirtualViewOpen
  );
  return {
    canStartStudyMode: review.canStartStudyMode,
    isAnswerRevealed: review.isAnswerRevealed,
    isCurrentReviewItemGradable: review.isCurrentReviewItemGradable,
    isCurrentReviewItemVisible,
    isImmersiveMode: layoutChrome.isImmersiveMode,
    isListCollapsed: layoutChrome.isListCollapsed || Boolean(layoutChrome.compactSidebars?.leftFloating && !layoutChrome.compactSidebars.hoverEnabled),
    followsPdfSidebars: Boolean(layoutChrome.compactSidebars?.hoverEnabled),
    isListFloating: Boolean(layoutChrome.compactSidebars?.leftFloating),
    isRightSidebarDocked: !layoutChrome.isRightSidebarCollapsed && !layoutChrome.compactSidebars?.rightFloating,
    isReviewEditing: review.isReviewEditing,
    isStudyMode: review.isStudyMode,
    isSequentialReadingReviewTopic,
    editorAdapterRef: props.document.editorAdapterRef,
    onReadReviewTopic: review.onReadReviewTopic,
    onContinueReading: review.onContinueReading,
    onPostponeReviewTopic: review.onPostponeReviewTopic,
    onDismissReviewTopic: review.onDismissReviewTopic,
    onRevisitReviewTopicSoon: review.onRevisitReviewTopicSoon,
    onExitReviewMode: review.onExitReviewMode,
    onGradeReview: review.onGradeReview,
    onRevealAnswer: review.onRevealAnswer,
    onResumeReviewItem: review.onResumeReviewItem,
    onSetReviewSessionMode: review.onSetReviewSessionMode,
    onToggleReviewSession: review.onToggleReviewSession,
    reviewCompletedCount: review.reviewCompletedCount,
    reviewCurrentNodeId: review.reviewCurrentNodeId,
    reviewCurrentTitle: getReviewCurrentTitle(props),
    reviewProgressCounts: getReviewProgressCounts(props),
    reviewPreview: review.reviewPreview,
    reviewQueueCount: review.reviewQueueCount,
    reviewSummary: review.reviewSummary,
    reviewStatus: review.reviewStatus,
    reviewSessionMode: review.reviewSessionMode,
    reviewSessionModeAvailability: getReviewSessionModeAvailability(props)
  };
}

function WorkspaceBottomReviewToolbarContent(props: WorkspaceBottomReviewToolbarRenderProps) {
  const showReviewProgressLine = props.isCurrentReviewItemGradable && props.reviewStatus !== 'completed' && props.reviewStatus !== 'idle';
  return (
    <div
      data-workspace-footer-tracks={props.isImmersiveMode ? undefined : true}
      data-pdf-review-layout={props.followsPdfSidebars || undefined}
      className={`grid h-[var(--workspace-bottom-toolbar-height)] min-w-0 overflow-visible ${getWorkspaceGridColumns(props)} max-[1080px]:grid-cols-1`}
    >
      {props.isImmersiveMode || props.isListCollapsed ? null : (
        <>
          <div aria-hidden="true" className="bg-transparent max-[1080px]:hidden" />
          <div aria-hidden="true" className="bg-transparent max-[1080px]:hidden" />
        </>
      )}
      <BottomReviewModeToolbar {...props} />
      <div className={`workspace-footer-document pointer-events-none relative z-workspace-overlay row-start-1 h-full ${props.isImmersiveMode ? 'col-start-1' : 'col-start-3 max-[1080px]:col-start-1'}`}>
        {props.isCurrentReviewItemVisible && !props.isCurrentReviewItemGradable && props.reviewCurrentNodeId ? (
          <FlowNextTopicActions editorAdapterRef={props.editorAdapterRef} nodeId={props.reviewCurrentNodeId} />
        ) : null}
        {showReviewProgressLine ? (
          <ReviewToolbarProgressLine
            completedCount={props.reviewCompletedCount}
            {...definedProps({ progressCounts: props.reviewProgressCounts })}
            queueCount={props.reviewQueueCount}
            reviewSessionMode={props.reviewSessionMode}
          />
        ) : null}
      </div>
      {props.isImmersiveMode ? null : (
        <>
          <div aria-hidden="true" className="hidden bg-transparent xl:block" />
          <div aria-hidden="true" className="hidden bg-transparent xl:block" />
        </>
      )}
    </div>
  );
}

export function WorkspaceBottomReviewToolbar(props: WorkspaceBottomReviewToolbarProps) {
  const isFeedOpen = useLibraryCovered();
  const readActionAdvanceReady = useReadActionAdvanceState({
    editorAdapterRef: props.editorAdapterRef,
    enabled: props.isStudyMode && !isFeedOpen && props.isCurrentReviewItemVisible && !props.isCurrentReviewItemGradable && props.isSequentialReadingReviewTopic,
    resetKey: props.reviewCurrentNodeId
  });
  if (!props.isStudyMode || isFeedOpen) {
    return null;
  }

  return (
    <div
      className={
        props.isImmersiveMode
          ? 'pointer-events-none absolute inset-x-0 bottom-5 z-workspace-overlay min-w-0'
          : 'col-span-2 row-start-2 min-w-0'
      }
    >
      <div
        className={`${props.isImmersiveMode ? '' : 'workspace-bottom-region-grid'} relative grid min-w-0 ${props.isImmersiveMode ? 'grid-cols-1' : '[grid-template-columns:var(--workspace-rail-width)_minmax(0,1fr)]'}`}
      >
        {props.isImmersiveMode ? null : <WorkspaceSurfaceRowOverlay row="footer" />}
        {props.isImmersiveMode ? null : (
          <WorkspaceFooterRowDividers
            isListCollapsed={props.isListCollapsed}
            isListFloating={Boolean(props.isListFloating)}
            isRightSidebarDocked={Boolean(props.isRightSidebarDocked)}
          />
        )}
        {props.isImmersiveMode ? null : (
          <div className="relative z-local-raised">
            <WorkspaceStudyDockTrigger
              canStartStudyMode={props.canStartStudyMode}
              isStudyMode={props.isStudyMode}
              onToggleReviewSession={props.onToggleReviewSession}
            />
          </div>
        )}
        <div className="relative z-local-raised min-w-0">
          <WorkspaceBottomReviewToolbarContent {...props} readActionAdvanceReady={readActionAdvanceReady} />
        </div>
      </div>
    </div>
  );
}
