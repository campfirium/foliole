import type { ReactNode } from 'react';

import { WorkspaceRailTooltipButton } from '../WorkspaceRailTooltipButton';

import { sumFeedUnreadCounts, useFeedUnreadCounts, useFeedViewOpen } from './feedViewStore';

/** The rail's Feed button, with the number of unread posts. */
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
      {unread > 0 ? (
        <span aria-hidden="true" className="pointer-events-none absolute -right-1 -top-0.5 min-w-4 rounded-full bg-[var(--role-accent)] px-1 text-center text-[10px] font-medium leading-4 text-white tabular-nums">
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </span>
  );
}
