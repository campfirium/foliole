import { readYoutubeVideo } from '../../../../../lib/core/import/youtubeVideo';
import { REMOTE_IMAGE_MAX_REDIRECTS, type RemoteWebPagePlugin } from '../../../../../lib/platform/remoteImageResourceContract';
import { isAllowedRemoteImageHostname } from '../../../../../lib/platform/remoteImageUrlGuard';

export type CompanionPageReader = RemoteWebPagePlugin['readRemoteWebPage'];

export function publicUrl(value: string) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      !isAllowedRemoteImageHostname(url.hostname)) return null;
  return url.toString();
}

type PageResponse =
  | { kind: 'ok'; bytes: Uint8Array; contentType: string | undefined; finalUrl: string }
  | { kind: 'http-error'; status: number }
  | { kind: 'too-large' }
  | { kind: 'unreachable' };

/** Reads one public page, following its redirects. */
export async function readCompanionPage(read: CompanionPageReader, start: string): Promise<PageResponse> {
  let url = publicUrl(start);
  try {
    for (let redirect = 0; url && redirect <= REMOTE_IMAGE_MAX_REDIRECTS; redirect += 1) {
      const response = await read({ url });
      if ([301, 302, 303, 307, 308].includes(response.status) && response.location) {
        url = publicUrl(new URL(response.location, url).toString());
        continue;
      }
      if (response.tooLarge) return { kind: 'too-large' };
      if (response.status < 200 || response.status >= 300) return { kind: 'http-error', status: response.status };
      const raw = atob(response.bytesBase64 ?? '');
      return { kind: 'ok', bytes: Uint8Array.from(raw, (char) => char.charCodeAt(0)), contentType: response.contentType, finalUrl: url };
    }
  } catch { /* offline, refused or timed out */ }
  return { kind: 'unreachable' };
}

/** Reads a YouTube video's article, whose text is its transcript, through the host, which no site's CORS rules bind. */
export function readCompanionYoutubeVideo(read: CompanionPageReader, videoId: string) {
  const post = async (url: string, body: object): Promise<unknown> => {
    try {
      const { bytesBase64, status } = await read({ postJson: JSON.stringify(body), url });
      if (status !== 200 || !bytesBase64) return null;
      return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(bytesBase64), (char) => char.charCodeAt(0))));
    } catch {
      // Offline, refused, timed out or not JSON.
      return null;
    }
  };
  return readYoutubeVideo(videoId, { post });
}
