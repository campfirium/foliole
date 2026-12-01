import { useEffect, useMemo, useState, type ReactNode } from 'react';

import {
  DEFAULT_REVIEW_SCHEDULER_SETTINGS,
  getCurrentReviewSchedulerSettings,
  loadReviewSchedulerSettings,
  subscribeReviewSchedulerSettings,
  type ReviewSchedulerSettings
} from '../model/reviewSchedulerSettings';
import { createReviewActions } from '../model/reviewSettingsActions';

import {
  ReviewSchedulerSettingsContext,
  useReviewSchedulerSettings
} from './reviewSchedulerSettingsContext';

function useReviewSchedulerSettingsState() {
  const [reviewSchedulerSettings, setReviewSchedulerSettingsState] =
    useState<ReviewSchedulerSettings>(DEFAULT_REVIEW_SCHEDULER_SETTINGS);
  const [isReviewSchedulerSettingsReady, setIsReviewSchedulerSettingsReady] = useState(false);

  useEffect(() => {
    let active = true;
    // Settings reloaded after sync reach the panel the same way as the first load.
    const unsubscribe = subscribeReviewSchedulerSettings(() => {
      if (active) setReviewSchedulerSettingsState(getCurrentReviewSchedulerSettings());
    });
    void loadReviewSchedulerSettings().then((settings) => {
      if (active) {
        setReviewSchedulerSettingsState(settings);
        setIsReviewSchedulerSettingsReady(true);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return {
    isReviewSchedulerSettingsReady,
    reviewSchedulerSettings,
    setReviewSchedulerSettingsState
  };
}

function useReviewSchedulerSettingsValue() {
  const state = useReviewSchedulerSettingsState();

  return useMemo(
    () => ({
      isReviewSchedulerSettingsReady: state.isReviewSchedulerSettingsReady,
      reviewSchedulerSettings: state.reviewSchedulerSettings,
      ...createReviewActions({ reviewSettings: state })
    }),
    [state.isReviewSchedulerSettingsReady, state.reviewSchedulerSettings]
  );
}

export function ReviewSchedulerSettingsProvider({ children }: { children: ReactNode }) {
  const value = useReviewSchedulerSettingsValue();
  return (
    <ReviewSchedulerSettingsContext.Provider value={value}>
      {children}
    </ReviewSchedulerSettingsContext.Provider>
  );
}

export { useReviewSchedulerSettings };
