import type { ReactNode } from 'react';

import { WorkspaceRailTooltipButton } from '../WorkspaceRailTooltipButton';

import { useFeedRailUnreadDot } from './feedRailUnreadDot';
import { sumFeedUnreadCounts, useFeedUnreadCounts, useFeedViewOpen } from './feedViewStore';

/** The rail's Feed button, whose icon takes the accent colour while any post is unread (the dot can be turned off in Settings → Feed). */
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
  const tinted = showDot && unread > 0;
  return (
    <span className="relative inline-flex">
      <WorkspaceRailTooltipButton
        aria-pressed={open}
        className={`${className} ${open ? 'bg-foreground/[0.06] text-foreground' : ''} ${tinted ? '[&_svg]:text-[var(--role-accent)]' : ''}`}
        data-feed-unread={unread}
        data-feed-unread-tint={tinted ? 'true' : undefined}
        icon={icon}
        label={label}
        onClick={onClick}
      />
    </span>
  );
}
