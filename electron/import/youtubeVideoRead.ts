import type { WebLinkPageRead } from '../../lib/core/import/webLinkArticleSource.js';
import { readYoutubeVideo, type YoutubeRequests } from '../../lib/core/import/youtubeVideo.js';
import type { FeedFetch } from '../feed/feedHttp.js';

import { webLinkFallback, type WebLinkFallbackOutcome, type WebPageArticle } from './webPageRead.js';

const TIMEOUT_MS = 30_000;

/** Reads a YouTube video's article, whose text is its transcript. */
export async function readYoutubeArticle(fetch: FeedFetch, videoId: string,
  { knownTitle, transcriptOnly }: Omit<YoutubeRequests, 'post'> = {}):
  Promise<WebLinkPageRead<WebPageArticle, WebLinkFallbackOutcome>> {
  const post = async (url: string, body: object): Promise<unknown> => {
    try {
      const response = await fetch(url, {
        body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' }, method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS)
      });
      return response.ok ? await response.json() : null;
    } catch {
      // Offline, refused, timed out or not JSON.
      return null;
    }
  };
  const read = await readYoutubeVideo(videoId, { knownTitle, post, transcriptOnly });
  return read.kind === 'article' ? read : { kind: 'failed', outcome: webLinkFallback(read.reason) };
}
