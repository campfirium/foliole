/** Cloud buffer health: why collecting failed, stopped runs, a full buffer, a backlog and feeds it cannot fetch. */
export const EN_DESKTOP_FEED_BUFFER_TRANSLATIONS = {
  'desktop.feed.buffer.error.unreachable': 'Could not reach the buffer. Check the address and this computer’s connection.',
  'desktop.feed.buffer.error.refused': 'The buffer did not accept the token. Enter the BUFFER_TOKEN set on the Worker.',
  'desktop.feed.buffer.error.missing': 'No buffer answered at this address. Check the Worker address.',
  'desktop.feed.buffer.error.edge': 'Cloudflare answered instead of the buffer. The free plan’s daily limit may be used up, or the Worker failed; it usually recovers the next day.',
  'desktop.feed.buffer.error.unexpected': 'Something other than the Foliole buffer answered at this address.',
  'desktop.feed.buffer.checkFailed': 'Not saved: {message}',
  'desktop.feed.buffer.stalled': 'The buffer has not fetched since {date}. The free plan’s daily limit may be used up, or the Worker was turned off.',
  'desktop.feed.buffer.storageFull': 'The buffer is nearly full and stores no new posts until this computer collects them.',
  'desktop.feed.buffer.backlog': 'Posts are still waiting in the buffer. Collecting goes on in the next round; feeds are fetched directly once it is all in.',
  'desktop.feed.buffer.cannotFetch': 'The cloud buffer keeps failing to fetch this feed, though this computer can. The site may turn Cloudflare away.',
  'desktop.feed.buffer.cannotFetchAction': 'Fetch on this computer only'
} as const;
