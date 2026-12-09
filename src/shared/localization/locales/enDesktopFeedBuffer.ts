/** Cloud fetching: deploying the Worker, why collecting failed, stopped runs, a full Worker, a backlog and feeds it cannot fetch; and the local-network switch that decides which feeds stay off it. */
export const EN_DESKTOP_FEED_BUFFER_TRANSLATIONS = {
  'desktop.feed.buffer.deploy': 'Deploy',
  'desktop.feed.buffer.deployDescription': 'Needs a free GitHub account and a free Cloudflare account; no terminal. Generate a token, deploy, and paste the token as BUFFER_TOKEN. Then enter the Worker address and the same token below. Free on a Cloudflare free plan; an account on Workers Paid is billed for use beyond its allowance.',
  'desktop.feed.buffer.generateToken': 'Generate token',
  'desktop.feed.buffer.tokenCopied': 'Token generated and copied. Paste it as BUFFER_TOKEN when deploying.',
  'desktop.feed.buffer.tokenGenerated': 'Token generated. Copy it from the Token field and paste it as BUFFER_TOKEN when deploying.',
  'desktop.feed.buffer.deployAction': 'Deploy to Cloudflare',
  'desktop.feed.buffer.deployGuide': 'Guide',
  'desktop.feed.buffer.error.unreachable': 'Could not reach the Worker. Check the address and this computer’s connection.',
  'desktop.feed.buffer.error.refused': 'The Worker did not accept the token. Enter the BUFFER_TOKEN set on the Worker.',
  'desktop.feed.buffer.error.missing': 'No Worker answered at this address. Check the Worker address.',
  'desktop.feed.buffer.error.edge': 'Cloudflare answered instead of the Worker. The free plan’s daily limit may be used up, or the Worker failed; it usually recovers the next day.',
  'desktop.feed.buffer.error.unexpected': 'Something other than the Foliole Worker answered at this address.',
  'desktop.feed.buffer.error.outdated': 'This Worker is an older version that this Foliole cannot use. Deploy it again (see the guide), then enter the new address and token.',
  'desktop.feed.buffer.checkFailed': 'Not saved: {message}',
  'desktop.feed.buffer.stalled': 'The Worker has not fetched since {date}. The free plan’s daily limit may be used up, or the Worker was turned off.',
  'desktop.feed.buffer.storageFull': 'The Worker’s storage is nearly full; it stores no new posts until this computer collects them.',
  'desktop.feed.buffer.backlog': 'Posts are still waiting in the cloud. Collecting goes on in the next round; feeds are fetched directly once it is all in.',
  'desktop.feed.buffer.cannotFetch': 'Cloud fetching keeps failing for this feed, though this computer can fetch it. The site may turn Cloudflare away.',
  'desktop.feed.buffer.cannotFetchAction': 'Fetch on this computer only',
  'desktop.feed.fetch.allowLocal': 'Allow local network addresses',
  'desktop.feed.fetch.allowLocalDescription': 'Lets you subscribe to feeds on this computer or your local network, such as a NAS. They are fetched on this computer only. Feeds on the internet still can’t redirect or link into your local network.'
} as const;
