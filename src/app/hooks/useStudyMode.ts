import { useEffect, useState } from 'react';

import { setReviewTrainingStudyActive } from '../../features/review/model/reviewTrainingSession';
import { closeFeedView } from '../components/feed/feedViewStore';

import type { StartStudyModeOptions } from './reviewModeSessionActions';
import {
  isDevReviewStatusBarOpen,
  isDevReviewStatusBarPersistenceEnabled,
  setDevReviewStatusBarOpen,
  setDevReviewStatusBarPersistenceEnabled
} from './studyModeStatusBarPersistence';

interface UseStudyModeOptions {
  canStartStudyMode: boolean;
  onBlockedStart?: (() => void) | undefined;
}

export function useStudyMode({ canStartStudyMode, onBlockedStart }: UseStudyModeOptions) {
  const [isDevReviewStatusBarPersistenceEnabledState, setIsDevReviewStatusBarPersistenceEnabledState] = useState(
    () => import.meta.env.DEV && isDevReviewStatusBarPersistenceEnabled()
  );
  const [isStudyMode, setIsStudyMode] = useState(
    () => import.meta.env.DEV && canStartStudyMode && isDevReviewStatusBarPersistenceEnabled() && isDevReviewStatusBarOpen()
  );
  useEffect(() => { setReviewTrainingStudyActive(isStudyMode); }, [isStudyMode]);
  const setStudyMode = (next: boolean) => {
    if (next) closeFeedView();
    setReviewTrainingStudyActive(next);
    setIsStudyMode(next);
    if (isDevReviewStatusBarPersistenceEnabledState) {
      setDevReviewStatusBarOpen(next);
    }
  };

  const startStudyMode = (options?: StartStudyModeOptions) => {
    if (!canStartStudyMode && !options?.force) {
      onBlockedStart?.();
      return;
    }
    setStudyMode(true);
  };

  const exitStudyMode = () => {
    setStudyMode(false);
  };

  const toggleDevReviewStatusBarPersistence = () => {
    const next = !isDevReviewStatusBarPersistenceEnabledState;
    setDevReviewStatusBarPersistenceEnabled(next);
    setIsDevReviewStatusBarPersistenceEnabledState(next);
    if (next) {
      setDevReviewStatusBarOpen(isStudyMode);
    }
  };

  return {
    canStartStudyMode,
    exitStudyMode,
    isDevReviewStatusBarPersistenceEnabled: isDevReviewStatusBarPersistenceEnabledState,
    isStudyMode,
    resetStudyMode: exitStudyMode,
    startStudyMode,
    toggleDevReviewStatusBarPersistence
  };
}
