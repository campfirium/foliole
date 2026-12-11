import type { ReactNode } from 'react';

import { WorkspaceRailTooltipButton } from '../WorkspaceRailTooltipButton';

import { useFeedUnreadIndicator } from './feedUnreadIndicator';
import { sumFeedUnreadCounts, useFeedEnabled, useFeedUnreadCounts, useFeedViewOpen } from './feedViewStore';

export function FeedRailAction({
  className,
  icon,
  label,
  onClick
}: {
  className: string;
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  const enabled = useFeedEnabled();
  const unread = sumFeedUnreadCounts(useFeedUnreadCounts());
  const indicator = useFeedUnreadIndicator();
  const open = useFeedViewOpen();
  if (!enabled) return null;
  const dimmed = indicator === 'dim' && unread === 0 && !open;
  const showDot = indicator === 'dot' && unread > 0;
  return (
    <span className="relative inline-flex">
      <WorkspaceRailTooltipButton
        aria-pressed={open}
        className={`${className} ${open ? 'text-foreground' : ''} ${dimmed ? '[&_svg]:opacity-30 hover:[&_svg]:opacity-100' : ''}`}
        data-feed-unread={unread}
        data-feed-dimmed={dimmed ? 'true' : undefined}
        icon={icon}
        label={label}
        onClick={onClick}
      />
      {showDot ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-1 top-1 size-1.5 rounded-full bg-[var(--role-accent)]"
          data-testid="feed-rail-unread-dot"
        />
      ) : null}
    </span>
  );
}
