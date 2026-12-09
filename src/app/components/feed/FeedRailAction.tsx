import type { ReactNode } from 'react';

import { WorkspaceRailTooltipButton } from '../WorkspaceRailTooltipButton';

import { useFeedRailUnreadDot } from './feedRailUnreadDot';
import { sumFeedUnreadCounts, useFeedUnreadCounts, useFeedViewOpen } from './feedViewStore';

/** The rail's Feed button, with a small dot while any post is unread (the dot can be turned off in Settings → Feed). */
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
  const unread = sumFeedUnreadCounts(useFeedUnreadCounts());
  const showDot = useFeedRailUnreadDot();
  const open = useFeedViewOpen();
  return (
    <span className="relative inline-flex">
      <WorkspaceRailTooltipButton
        aria-pressed={open}
        className={`${className} ${open ? 'bg-foreground/[0.06] text-foreground' : ''}`}
        data-feed-unread={unread}
        icon={icon}
        label={label}
        onClick={onClick}
      />
      {showDot && unread > 0 ? (
        <span aria-hidden="true" className="pointer-events-none absolute right-0.5 top-0.5 size-2 rounded-full bg-[var(--role-accent)]" data-testid="feed-rail-unread-dot" />
      ) : null}
    </span>
  );
}
