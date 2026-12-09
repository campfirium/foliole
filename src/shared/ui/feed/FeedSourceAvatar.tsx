import { useState } from 'react';

import { feedAvatarHue, feedAvatarLetter } from './feedAvatarModel';

/**
 * Avatar of a Feed subscription: the site's own icon once its fetcher found one, otherwise the first
 * character of the title on a tint taken from the address. The letter is drawn locally, so it needs
 * no network and looks the same on every device.
 */
export function FeedSourceAvatar({ feedUrl, iconData = null, size = 15, title }: {
  feedUrl: string;
  iconData?: string | null;
  size?: number;
  title: string;
}) {
  const [broken, setBroken] = useState(false);
  const letter = feedAvatarLetter(title);
  const box = { height: size, width: size };
  if (iconData && !broken) {
    return (
      <img
        alt=""
        aria-hidden="true"
        className="shrink-0 rounded-[0.25rem] object-contain"
        data-feed-source-icon="true"
        draggable={false}
        onError={() => setBroken(true)}
        src={iconData}
        style={box}
      />
    );
  }
  const hue = feedAvatarHue(feedUrl || title);
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-[0.25rem] font-semibold leading-none"
      data-feed-source-avatar={letter}
      style={{ ...box, backgroundColor: `hsl(${hue} 45% 55% / 0.22)`, color: `hsl(${hue} 45% 38%)`, fontSize: size * 0.6 }}
    >
      {letter}
    </span>
  );
}
