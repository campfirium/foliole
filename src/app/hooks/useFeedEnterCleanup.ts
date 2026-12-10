import { useEffect, useRef } from 'react';

import { registerBeforeEnterFeed } from '../components/feed/feedViewStore';

/**
 * Keeps Feed mutually exclusive with Flow and Immersive Reading regardless of which
 * entry point opens Feed (rail button, shortcut, command palette, Settings, or search).
 */
export function useFeedEnterCleanup(args: {
  exitImmersiveMode: () => void;
  exitReviewSession: () => void;
  exitStudyMode: () => void;
  isImmersiveMode: boolean;
  isStudyMode: boolean;
}) {
  const latestRef = useRef(args);
  latestRef.current = args;
  useEffect(() => registerBeforeEnterFeed(() => {
    const current = latestRef.current;
    if (current.isStudyMode) {
      current.exitReviewSession();
      current.exitStudyMode();
    }
    if (current.isImmersiveMode) {
      current.exitImmersiveMode();
    }
  }), []);
}

export function useWorkspaceFeedEnterCleanup(
  ws: { exitReviewSession: () => void },
  study: { exitStudyMode: () => void; isStudyMode: boolean },
  runtime: { isImmersiveMode: boolean; setIsImmersiveMode: (value: boolean) => void }
) {
  useFeedEnterCleanup({
    exitImmersiveMode: () => runtime.setIsImmersiveMode(false),
    exitReviewSession: ws.exitReviewSession,
    exitStudyMode: study.exitStudyMode,
    isImmersiveMode: runtime.isImmersiveMode,
    isStudyMode: study.isStudyMode
  });
}
