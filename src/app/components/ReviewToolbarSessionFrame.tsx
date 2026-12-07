import type { CSSProperties, ReactNode } from 'react';

import type { ReviewSessionMode, ReviewSessionModeAvailability } from '../../features/review/model/reviewSessionMode';
import { fallbackProgressCounts, formatReviewProgressLabel, reviewProgressFraction, type ReviewToolbarProgressCounts } from '../../features/review/model/reviewToolbarProgressLabel';
import { definedProps } from '../../shared/lib/definedProps';
import { cn } from '../../shared/lib/utils';
import {
  AppTooltip,
  AppTooltipContent,
  AppTooltipTrigger
} from '../../shared/ui';
import { ReviewOverlayDivider } from '../../shared/ui/ReviewOverlayActionButton';

import { ReviewSessionModeControl } from './ReviewSessionModeControl';
import { ReviewToolbarSessionSummaryMenu } from './ReviewToolbarSessionSummaryMenu';

export type ReviewToolbarSessionSummaryStatus = 'clear' | 'complete' | 'in-progress' | 'not-started';

export interface ReviewToolbarSessionSummaryValues {
  queueCleared?: boolean;
  canContinueReading?: boolean;
  continueNodeId?: string | null;
  readingElapsedMs: number;
  readTopicCount: number;
  reviewElapsedMs: number;
  reviewedItemCount: number;
}

export interface ReviewToolbarSessionSummary extends ReviewToolbarSessionSummaryValues {
  status: ReviewToolbarSessionSummaryStatus;
}

export function ReviewToolbarProgressLine({
  completedCount,
  progressCounts,
  queueCount,
  reviewSessionMode
}: {
  completedCount: number;
  progressCounts?: ReviewToolbarProgressCounts;
  queueCount: number;
  reviewSessionMode: ReviewSessionMode;
}) {
  const completed = Math.max(completedCount, 0);
  const currentTotal = completed + Math.max(queueCount, 0);
  const total = currentTotal;

  if (total <= 0) {
    return null;
  }

  const progress = reviewProgressFraction(completed, queueCount);
  const progressPercent = `${progress * 100}%`;
  const progressLabel = formatReviewProgressLabel(
    reviewSessionMode,
    progressCounts ?? fallbackProgressCounts(reviewSessionMode, completed, Math.max(queueCount, 0))
  );
  const progressStyle = {
    '--review-sprout-position': `clamp(1.25rem, ${progressPercent}, calc(100% - 1.25rem))`
  } as CSSProperties;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 h-px" style={progressStyle}>
      <AppTooltip>
        <AppTooltipTrigger asChild>
          <span
            aria-label={progressLabel}
            className="pointer-events-auto absolute bottom-full left-[var(--review-sprout-position)] z-workspace-overlay inline-flex size-5 -translate-x-1/2 items-end justify-center text-[var(--review-bar-line-color,rgb(var(--role-legacy-border-rgb)))]"
            role="img"
            tabIndex={0}
          >
            <ReviewSproutMark />
          </span>
        </AppTooltipTrigger>
        <AppTooltipContent align="center" arrow side="top" sideOffset={8}>
          {progressLabel}
        </AppTooltipContent>
      </AppTooltip>
    </div>
  );
}

// Lucide "sprout" without its ground stroke: the toolbar divider is the ground, and the
// viewBox ends at the stem's foot so the stem meets the divider with no gap or mask.
function ReviewSproutMark() {
  return (
    <svg
      aria-hidden="true"
      className="block h-[10px] w-[9px]"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      viewBox="3 2 18 19"
    >
      <path d="M14 9.536V7a4 4 0 0 1 4-4h1.5a.5.5 0 0 1 .5.5V5a4 4 0 0 1-4 4 4 4 0 0 0-4 4c0 2 1 3 1 5a5 5 0 0 1-1 3" />
      <path d="M4 9a5 5 0 0 1 8 4 5 5 0 0 1-8-4" />
    </svg>
  );
}

export function ReviewSessionProgress({
  progressCounts,
  reviewCompletedCount,
  reviewQueueCount,
  reviewSessionMode,
  showProgress
}: {
  progressCounts?: ReviewToolbarProgressCounts;
  reviewCompletedCount: number;
  reviewQueueCount: number;
  reviewSessionMode: ReviewSessionMode;
  showProgress?: boolean;
}) {
  if (!showProgress) return null;
  return (
    <ReviewToolbarProgressLine
      completedCount={reviewCompletedCount}
      {...definedProps({ progressCounts })}
      queueCount={reviewQueueCount}
      reviewSessionMode={reviewSessionMode}
    />
  );
}

function ReviewToolbarSessionFrame({
  actions,
  className,
  modeControl,
  surface = 'panel',
  summary
}: {
  actions: ReactNode;
  className?: string;
  modeControl: ReactNode;
  surface?: 'panel' | 'overlay';
  summary?: ReviewToolbarSessionSummary;
}) {
  if (surface === 'overlay') {
    return (
      <div className={cn('flex items-center gap-2.5 max-[540px]:gap-1', className)}>
        <div className="flex w-8 justify-center">{modeControl}</div>
        <ReviewOverlayDivider />
        <div className="flex min-w-0 items-center justify-center">{actions}</div>
        <ReviewOverlayDivider />
        <div className="flex w-8 justify-center">{summary ? <ReviewToolbarSessionSummaryMenu summary={summary} /> : null}</div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'grid grid-cols-[2rem_auto_2rem] items-center gap-2.5',
        className
      )}
    >
      <div className="flex min-w-0 justify-center">{modeControl}</div>
      <div className="flex min-w-0 items-center justify-center">{actions}</div>
      <div className="flex min-w-0 justify-center">{summary ? <ReviewToolbarSessionSummaryMenu summary={summary} /> : null}</div>
    </div>
  );
}

export function ReviewToolbarSessionActions({
  actions,
  modeControl,
  onSetReviewSessionMode,
  reviewSessionMode,
  reviewSessionModeAvailability,
  surface = 'panel',
  summary
}: {
  actions: ReactNode;
  modeControl?: ReactNode;
  onSetReviewSessionMode?: (mode: ReviewSessionMode) => void;
  reviewSessionMode?: ReviewSessionMode;
  reviewSessionModeAvailability?: ReviewSessionModeAvailability;
  surface?: 'panel' | 'overlay';
  summary?: ReviewToolbarSessionSummary;
}) {
  const resolvedModeControl =
    modeControl ??
    (onSetReviewSessionMode && reviewSessionMode ? (
      <ReviewSessionModeControl {...definedProps({ availability: reviewSessionModeAvailability })} mode={reviewSessionMode} onChangeMode={onSetReviewSessionMode} />
    ) : null);

  return <ReviewToolbarSessionFrame actions={actions} modeControl={resolvedModeControl} surface={surface} {...definedProps({ summary })} />;
}
