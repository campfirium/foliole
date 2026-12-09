import type { ReactNode } from 'react';

import { WorkspaceRailTooltipButton } from '../WorkspaceRailTooltipButton';

import { useFeedRailUnreadDot } from './feedRailUnreadDot';
import { sumFeedUnreadCounts, useFeedEnabled, useFeedUnreadCounts, useFeedViewOpen } from './feedViewStore';

/** The rail's Feed button, whose icon fades to 30% while nothing is unread (the dot can be turned off in Settings → Feed). */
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
  const showDot = useFeedRailUnreadDot();
  const open = useFeedViewOpen();
  if (!enabled) return null;
  const dimmed = showDot && unread === 0 && !open;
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
    </span>
  );
}
