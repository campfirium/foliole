import { feedAvatarHue, feedAvatarLetter } from './feedAvatarModel';

/**
 * Letter avatar for a Feed subscription: the first character of its title on a tint
 * derived from its address. Drawn locally, so it needs no network, works offline and is
 * identical on every device without anything to sync.
 */
export function FeedSourceAvatar({ feedUrl, title }: { feedUrl: string; title: string }) {
  const hue = feedAvatarHue(feedUrl || title);
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-[0.9375rem] items-center justify-center rounded-[0.25rem] text-[0.5625rem] font-semibold leading-none"
      data-feed-source-avatar={feedAvatarLetter(title)}
      style={{ backgroundColor: `hsl(${hue} 45% 55% / 0.22)`, color: `hsl(${hue} 45% 38%)` }}
    >
      {feedAvatarLetter(title)}
    </span>
  );
}
