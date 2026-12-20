import { isReviewSessionCompleted } from '../../store/workspaceReviewReading';

import type { useWorkspaceControllerState, useWorkspaceSelectors } from './appControllerState';
import { useDemoReviewPreviewRequests } from './useDemoReviewPreviewRequests';
import { useGuidedSampleAutoOpen } from './useGuidedSampleAutoOpen';
import {
  useReviewModeRestoredSessionAutoOpen,
  useReviewModeStartupSessionRestore
} from './useReviewModeStartupSessionRestore';
import { useReviewQueueDocumentPrefetch } from './useReviewQueueDocumentPrefetch';
import { useWorkspaceRestoreCompletionNotice } from './useWorkspaceRestoreCompletionNotice';

function openNotesViewForRestoredReviewMode(controller: ReturnType<typeof useWorkspaceControllerState>) {
  controller.runtime.flushPendingEditorDraft();
  controller.runtime.setIsViewingTrashNode(false);
  controller.trash.closeTrashView();
  controller.externalView.closeExternalView();
  controller.virtualView.closeVirtualView();
}

export function useControllerStartupEffects(args: {
  controller: ReturnType<typeof useWorkspaceControllerState>;
  isStudyMode: boolean;
  isReviewSchedulerSettingsReady: boolean;
  isWorkspaceHydrated: boolean;
  startupRouteNodeId?: string | null | undefined;
  startStudyMode: ReturnType<typeof useWorkspaceControllerState>['study']['startStudyMode'];
  ws: ReturnType<typeof useWorkspaceSelectors>;
}) {
  const isRestoredReviewSessionCompleted = isReviewSessionCompleted(args.ws.reviewSession);
  useWorkspaceRestoreCompletionNotice(args.isWorkspaceHydrated);
  useReviewQueueDocumentPrefetch(args.ws.reviewSession);
  useReviewModeRestoredSessionAutoOpen({
    isReviewSessionCompleted: isRestoredReviewSessionCompleted,
    isReviewSchedulerSettingsReady: args.isReviewSchedulerSettingsReady,
    isStudyMode: args.isStudyMode,
    isWorkspaceHydrated: args.isWorkspaceHydrated,
    reviewCurrentNodeId: args.ws.reviewSession.currentNodeId,
    isReviewSessionStarted: Boolean(args.ws.reviewSession.sessionStartedAt),
    startStudyMode: args.startStudyMode,
    startupRouteNodeId: args.startupRouteNodeId
  });
  useReviewModeStartupSessionRestore({
    activeNodeId: args.ws.activeNodeId,
    isReviewSessionCompleted: isRestoredReviewSessionCompleted,
    isReviewSchedulerSettingsReady: args.isReviewSchedulerSettingsReady,
    isStudyMode: args.isStudyMode,
    isWorkspaceHydrated: args.isWorkspaceHydrated,
    onReviewSessionStarted: () => openNotesViewForRestoredReviewMode(args.controller),
    resumeReviewSession: args.ws.resumeReviewSession,
    reviewCurrentNodeId: args.ws.reviewSession.currentNodeId,
    startReviewSession: args.ws.startReviewSession
  });
  useDemoReviewPreviewRequests({
    flushPendingEditorDraft: args.controller.runtime.flushPendingEditorDraft,
    openNotesView: () => openNotesViewForRestoredReviewMode(args.controller),
    startStudyMode: args.startStudyMode
  });
  useGuidedSampleAutoOpen(args.isWorkspaceHydrated, {
    openNotesView: args.controller.trash.closeTrashView,
    startStudyMode: args.startStudyMode
  });
}
