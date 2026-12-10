import { memo, type ComponentProps } from 'react';

import { CompanionCaptureSheet } from './CompanionCaptureSheet';
import { useCompanionDirectoryBatchActive } from './CompanionDirectoryBatchMenu';
import { CompanionBottomTabBar, type CompanionTabAction } from './CompanionFloatingBars';
import { useIsCompanionReadingActive } from './CompanionReadingSession';
import type { CompanionSecondaryDestinationId, CompanionTabConfig } from './CompanionTabsConfig';
import type { useCompanionArticleSurface } from './useCompanionArticleSurface';

type Surface = ReturnType<typeof useCompanionArticleSurface>;

export const CompanionShellOverlays = memo(function CompanionShellOverlays(props: {
  captureDraftScope: string;
  activeSecondaryDestinationId: CompanionSecondaryDestinationId | null;
  activeAction: CompanionTabAction;
  companionTabConfig: CompanionTabConfig;
  currentReviewCard: Surface['reviewSession']['currentCard'];
  isBottomBarDisabled: boolean;
  isReadableArticleImmersive: boolean;
  isReviewAnswerRevealed: boolean;
  isCaptureSheetOpen: boolean;
  isNavigationVisible: boolean;
  onCaptureSave: ComponentProps<typeof CompanionCaptureSheet>['onSave'];
  onCaptureImportFile?: ComponentProps<typeof CompanionCaptureSheet>['onImportFile'];
  onCaptureSheetOpenChange: ComponentProps<typeof CompanionCaptureSheet>['onOpenChange'];
  onCaptureClipboardCreated?(nodeId: string): void;
  onDismissReviewTopic: Surface['handleDismissReviewTopic'];
  onGradeReview: Surface['handleGradeReview'];
  onNavigationAction(action: CompanionTabAction): void;
  onPostponeReviewTopic: Surface['handlePostponeReviewTopic'];
  onReadReviewTopic: Surface['handleReadReviewTopic'];
  onRevealAnswer: Surface['handleRevealAnswer'];
  onSecondaryDestination(destinationId: CompanionSecondaryDestinationId): void;
}) {
  const selectionActive = useCompanionDirectoryBatchActive();
  const readingActive = useIsCompanionReadingActive();
  return (
    <>
      <CompanionBottomTabBar
        activeAction={props.activeAction}
        activeSecondaryDestinationId={props.activeSecondaryDestinationId}
        config={props.companionTabConfig}
        onAction={props.onNavigationAction}
        onSecondaryDestination={props.onSecondaryDestination}
        visible={props.isNavigationVisible && !props.isReadableArticleImmersive && !readingActive && !selectionActive}
      />
      <CompanionCaptureSheet
        draftScope={props.captureDraftScope}
        onOpenChange={props.onCaptureSheetOpenChange}
        onSave={props.onCaptureSave}
        {...(props.onCaptureImportFile ? { onImportFile: props.onCaptureImportFile } : {})}
        {...(props.onCaptureClipboardCreated ? { onClipboardCreated: props.onCaptureClipboardCreated } : {})}
        open={props.isCaptureSheetOpen}
      />

    </>
  );
});
