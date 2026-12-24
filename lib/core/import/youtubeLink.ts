const VIDEO_ID = /^[\w-]{11}$/;
const YOUTUBE_HOSTS = new Set(['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com']);

/** The video a YouTube address opens, whichever of its forms was copied; null for a channel, a playlist or another site. */
export function parseYoutubeVideoId(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const [first = '', second = ''] = url.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (host === 'youtu.be') id = first;
  else if (YOUTUBE_HOSTS.has(host)) id = first === 'watch' ? url.searchParams.get('v') : /^(?:embed|live|shorts)$/.test(first) ? second : null;
  return id && VIDEO_ID.test(id) ? id : null;
}

/** The video's own page, from its start or from a moment in it. */
export function youtubeWatchUrl(videoId: string, seconds = 0) {
  const start = Math.floor(seconds);
  return `https://www.youtube.com/watch?v=${videoId}${start > 0 ? `&t=${start}s` : ''}`;
}
