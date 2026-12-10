import { closeFeedView, isFeedEnabled, isFeedViewOpen, openFeedView } from '../components/feed/feedViewStore';

interface GoToPlaceArgs {
  exitReviewSession: () => void;
  exitStudyMode: () => void;
  isReviewMode: boolean;
}

/**
 * Cmd/Ctrl+1/2/3 land on Flow, Feed and Main. Unlike the toggles, pressing one again
 * stays on that place; leaving Flow or Feed happens on the way to another place.
 */
export function createGoToPlaceActions(args: GoToPlaceArgs, enterReviewMode: () => unknown) {
  const leaveFlow = () => {
    if (!args.isReviewMode) return;
    args.exitReviewSession();
    args.exitStudyMode();
  };
  return {
    goToFlow: () => {
      closeFeedView();
      if (!args.isReviewMode) void enterReviewMode();
    },
    goToFeed: () => {
      if (!isFeedEnabled()) return;
      leaveFlow();
      openFeedView();
    },
    goToMain: () => {
      leaveFlow();
      closeFeedView();
    },
    toggleFeedView: () => {
      if (!isFeedEnabled()) return;
      if (isFeedViewOpen()) {
        closeFeedView();
        return;
      }
      leaveFlow();
      openFeedView();
    }
  };
}
