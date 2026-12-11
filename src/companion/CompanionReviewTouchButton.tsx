import type { ReactNode } from 'react';

import type { ReviewActionButtonPresentation } from '../shared/ui/reviewActionPresentation';

export function CompanionReviewTouchButton(props: ReviewActionButtonPresentation & {
  ariaLabel?: string | undefined;
  compact?: boolean;
  icon?: ReactNode;
}) {
  return (
    <button
      aria-label={props.ariaLabel ?? props.label}
      className={`companion-review-touch-button min-w-0 flex-1 focus:outline-none disabled:pointer-events-none disabled:opacity-45 ${props.compact ? 'companion-review-touch-button-compact' : ''}`}
      data-testid={props.testId}
      disabled={props.disabled}
      onClick={props.onClick}
      title={props.title}
      type="button"
    >
      <span className={`companion-review-button-face${props.icon ? ' gap-1.5' : ''}`}>{props.icon}{props.label}</span>
    </button>
  );
}
