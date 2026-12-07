import type { CSSProperties, ReactNode } from 'react';

import { appFloatingSurfaceClassName } from './FloatingSurface';

import { cn } from '@/shared/lib/utils';

interface ReviewActionBarProps {
  ariaLabel?: string;
  className?: string;
  layout?: 'centered' | 'full-width';
  mode?: 'study' | 'edit';
  primary: ReactNode;
  progress?: ReactNode;
  reviewInputMode?: 'editing' | 'hotkeys';
  reviewItemKind?: 'fsrs' | 'reading';
  secondary?: ReactNode;
  surface?: 'panel' | 'overlay';
  style?: CSSProperties;
}

export function ReviewActionBar({
  ariaLabel,
  className,
  layout = 'centered',
  mode,
  primary,
  progress,
  reviewInputMode,
  reviewItemKind,
  secondary,
  surface = 'panel',
  style
}: ReviewActionBarProps) {
  const mergedStyle =
    surface === 'panel'
      ? ({
          ...style,
          // Match the footer row dividers: same surface-mixed line color, same opacity setting.
          '--review-bar-line-color':
            'color-mix(in oklab, var(--role-content-bottom-bg) var(--role-line-subtle-weight), var(--role-content-bottom-line-mix, var(--role-line-mix)))',
          borderTopColor:
            'color-mix(in oklab, var(--review-bar-line-color) calc(var(--role-column-line-opacity) * 100%), transparent)'
        } as CSSProperties)
      : style;

  return (
    <div
      aria-label={ariaLabel}
      className={cn(
        'relative flex h-[var(--workspace-bottom-toolbar-height)] flex-none items-center',
        surface === 'panel' && 'w-full border-t border-border bg-[var(--role-content-bottom-bg)]',
        surface === 'overlay' &&
          appFloatingSurfaceClassName('popover', 'mx-auto w-fit max-w-[calc(100vw-3rem)] px-4'),
        className
      )}
      data-surface={surface}
      data-mode={mode}
      data-review-input-mode={reviewInputMode}
      data-review-item-kind={reviewItemKind}
      role="group"
      style={mergedStyle}
    >
      {progress}
      {surface === 'overlay' ? (
        <div className="flex items-center justify-center">{primary}</div>
      ) : layout === 'full-width' ? (
        <div className="flex w-full flex-col gap-2">
          <div className="flex w-full items-center justify-center [&>div]:w-full">{primary}</div>
          {secondary ? <div className="text-ui-base text-muted-foreground">{secondary}</div> : null}
        </div>
      ) : (
        <div className="mx-auto grid w-full max-w-[var(--document-max-width)] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 pl-[var(--document-content-inline-start-padding,var(--document-content-inline-padding))] pr-[var(--document-content-inline-end-padding,var(--document-content-inline-padding))]">
          <div className="min-w-0 truncate text-ui-base font-medium text-muted-foreground">{secondary}</div>
          <div className="flex items-center justify-center">{primary}</div>
          <div aria-hidden="true" className="min-w-0" />
        </div>
      )}
    </div>
  );
}
