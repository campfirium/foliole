import { renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import {
  useReviewModeRestoredSessionAutoOpen,
  useReviewModeStartupSessionRestore
} from './useReviewModeStartupSessionRestore';

function renderAutoOpenHook(overrides: Partial<Parameters<typeof useReviewModeRestoredSessionAutoOpen>[0]> = {}) {
  const props = {
    isReviewSessionCompleted: false,
    isReviewSchedulerSettingsReady: true,
    isStudyMode: false,
    isWorkspaceHydrated: true,
    reviewCurrentNodeId: 'review-1',
    startStudyMode: vi.fn(),
    ...overrides
  };
  renderHook(() => useReviewModeRestoredSessionAutoOpen(props));
  return props;
}

it('opens Flow once when a hydrated session has a current review item', () => {
  const props = renderAutoOpenHook();

  expect(props.startStudyMode).toHaveBeenCalledWith({ force: true });
  expect(props.startStudyMode).toHaveBeenCalledTimes(1);
});

it('does not auto-open a restored session over a different page opened by URL', () => {
  const props = renderAutoOpenHook({ startupRouteNodeId: 'guide-2' });

  expect(props.startStudyMode).not.toHaveBeenCalled();
});

it('opens Flow when the page opened by URL is the current review item', () => {
  const props = renderAutoOpenHook({ startupRouteNodeId: 'review-1' });

  expect(props.startStudyMode).toHaveBeenCalledTimes(1);
});

it('does not auto-open a completed restored Flow session', () => {
  const props = renderAutoOpenHook({
    isReviewSessionCompleted: true,
    reviewCurrentNodeId: null
  });

  expect(props.startStudyMode).not.toHaveBeenCalled();
});

it('does not open Flow without a restored session', () => {
  const props = renderAutoOpenHook({ reviewCurrentNodeId: null });

  expect(props.startStudyMode).not.toHaveBeenCalled();
});

it('does not repeat restored Flow auto open across rerenders', () => {
  const props = {
    isReviewSessionCompleted: false,
    isReviewSchedulerSettingsReady: true,
    isStudyMode: false,
    isWorkspaceHydrated: true,
    reviewCurrentNodeId: 'review-1',
    startStudyMode: vi.fn()
  };
  const view = renderHook((hookProps) => useReviewModeRestoredSessionAutoOpen(hookProps), {
    initialProps: props
  });

  view.rerender({ ...props });

  expect(props.startStudyMode).toHaveBeenCalledTimes(1);
});

it('waits for review scheduler settings before restored Flow auto open', () => {
  const props = {
    isReviewSessionCompleted: false,
    isReviewSchedulerSettingsReady: false,
    isStudyMode: false,
    isWorkspaceHydrated: true,
    reviewCurrentNodeId: 'review-1',
    startStudyMode: vi.fn()
  };
  const view = renderHook((hookProps) => useReviewModeRestoredSessionAutoOpen(hookProps), {
    initialProps: props
  });

  expect(props.startStudyMode).not.toHaveBeenCalled();

  view.rerender({ ...props, isReviewSchedulerSettingsReady: true });

  expect(props.startStudyMode).toHaveBeenCalledWith({ force: true });
  expect(props.startStudyMode).toHaveBeenCalledTimes(1);
});

function renderRestoreHook(overrides: Partial<Parameters<typeof useReviewModeStartupSessionRestore>[0]> = {}) {
  const props = {
    activeNodeId: 'topic-1',
    isReviewSessionCompleted: false,
    isReviewSchedulerSettingsReady: true,
    isStudyMode: true,
    isWorkspaceHydrated: true,
    onReviewSessionStarted: vi.fn(),
    resumeReviewSession: vi.fn(() => false as const),
    reviewCurrentNodeId: 'review-1',
    startReviewSession: vi.fn(() => true),
    ...overrides
  };
  renderHook(() => useReviewModeStartupSessionRestore(props));
  return props;
}

it('resumes the review session when restored Flow opens away from the current item', () => {
  const props = renderRestoreHook();

  expect(props.resumeReviewSession).toHaveBeenCalledTimes(1);
  expect(props.onReviewSessionStarted).toHaveBeenCalledTimes(1);
  expect(props.startReviewSession).not.toHaveBeenCalled();
});

it('starts a review session when restored Flow has no current session to resume', async () => {
  const props = renderRestoreHook({
    reviewCurrentNodeId: null,
    resumeReviewSession: vi.fn(async () => false as const)
  });

  expect(props.resumeReviewSession).toHaveBeenCalledTimes(1);
  expect(props.onReviewSessionStarted).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(props.startReviewSession).toHaveBeenCalledTimes(1));
});

it('does not replace an already completed restored Flow session', () => {
  const props = renderRestoreHook({
    isReviewSessionCompleted: true,
    reviewCurrentNodeId: null
  });

  expect(props.resumeReviewSession).toHaveBeenCalledTimes(1);
  expect(props.onReviewSessionStarted).toHaveBeenCalledTimes(1);
  expect(props.startReviewSession).not.toHaveBeenCalled();
});

it('opens the review surface once when the restored current review item is already active', () => {
  const props = renderRestoreHook({ activeNodeId: 'review-1' });

  expect(props.onReviewSessionStarted).toHaveBeenCalledTimes(1);
  expect(props.resumeReviewSession).not.toHaveBeenCalled();
  expect(props.startReviewSession).not.toHaveBeenCalled();
});

it('does not repeat the review surface startup action while restored Flow stays open', () => {
  const props = {
    activeNodeId: 'review-1',
    isReviewSessionCompleted: false,
    isReviewSchedulerSettingsReady: true,
    isStudyMode: true,
    isWorkspaceHydrated: true,
    onReviewSessionStarted: vi.fn(),
    resumeReviewSession: vi.fn(() => false as const),
    reviewCurrentNodeId: 'review-1',
    startReviewSession: vi.fn(() => true)
  };
  const view = renderHook((hookProps) => useReviewModeStartupSessionRestore(hookProps), {
    initialProps: props
  });

  view.rerender({ ...props, activeNodeId: 'review-2' });

  expect(props.onReviewSessionStarted).toHaveBeenCalledTimes(1);
  expect(props.resumeReviewSession).not.toHaveBeenCalled();
});

it('waits for review scheduler settings before restoring a startup review session', () => {
  const props = {
    activeNodeId: 'topic-1',
    isReviewSessionCompleted: false,
    isReviewSchedulerSettingsReady: false,
    isStudyMode: true,
    isWorkspaceHydrated: true,
    onReviewSessionStarted: vi.fn(),
    resumeReviewSession: vi.fn(() => false as const),
    reviewCurrentNodeId: 'review-1',
    startReviewSession: vi.fn(() => true)
  };
  const view = renderHook((hookProps) => useReviewModeStartupSessionRestore(hookProps), {
    initialProps: props
  });

  expect(props.onReviewSessionStarted).not.toHaveBeenCalled();
  expect(props.resumeReviewSession).not.toHaveBeenCalled();
  expect(props.startReviewSession).not.toHaveBeenCalled();

  view.rerender({ ...props, isReviewSchedulerSettingsReady: true });

  expect(props.onReviewSessionStarted).toHaveBeenCalledTimes(1);
  expect(props.resumeReviewSession).toHaveBeenCalledTimes(1);
  expect(props.startReviewSession).not.toHaveBeenCalled();
});

it('does not enter study mode for a prepared daily list that has never started', () => {
  const startStudyMode = vi.fn();
  renderHook(() => useReviewModeRestoredSessionAutoOpen({ isReviewSessionCompleted: false,
    isReviewSchedulerSettingsReady: true, isStudyMode: false, isWorkspaceHydrated: true,
    reviewCurrentNodeId: 'prepared-current', isReviewSessionStarted: false, startStudyMode }));
  expect(startStudyMode).not.toHaveBeenCalled();
});
