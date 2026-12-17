import { promises as fs } from 'node:fs';

import { isAllowedRemoteImageHostname } from '../../lib/platform/remoteImageUrlGuard.js';

export const FEED_MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
export const FEED_TIMEOUT_MS = 15_000;
export const FEED_MAX_REDIRECTS = 5;
const FEED_ACCEPT = 'application/rss+xml, application/atom+xml, application/feed+json, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.5, */*;q=0.1';

export type FeedFetch = (url: string, init: RequestInit) => Promise<Response>;

export interface FeedHttpRequest {
  /** Defaults to feed formats; article pages ask for HTML. */
  accept?: string;
  allowPrivateNetwork: boolean;
  etag?: string | null;
  lastModified?: string | null;
  /** Defaults to the 5 MB feed limit; a paper PDF needs more. */
  maxBytes?: number;
  /** Defaults to 15 seconds. */
  timeoutMs?: number;
  /** Streams the body into this file instead of keeping it; `bytes` then holds only its first KiB. */
  saveTo?: string;
  url: string;
}

interface BodyLimits { maxBytes: number; saveTo?: string | undefined }

export type FeedHttpResult =
  | { kind: 'not-modified'; finalUrl: string }
  | {
      kind: 'ok'; bytes: Uint8Array; contentType: string | null; etag: string | null; finalUrl: string; lastModified: string | null;
      /** Every redirect on the way was permanent: the feed now lives at `finalUrl`. */
      movedTo?: string;
    }
  | { kind: 'http-error'; retryAfterMs: number | null; status: number };

export class FeedHttpError extends Error {}

/** The response is larger than the request allows; `declaredBytes` is the size the server gave, when it gave one. */
export class FeedTooLargeError extends FeedHttpError {
  constructor(message: string, readonly declaredBytes: number | null = null) {
    super(message);
  }
}

function megabytes(bytes: number) {
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

/** Only http(s); literal loopback/private addresses need the global LAN switch, and only for a feed whose own address is private. */
export function assertFetchableFeedUrl(value: string, allowPrivateNetwork: boolean) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new FeedHttpError('Feed address is not a valid URL.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new FeedHttpError('Feed address must start with http:// or https://.');
  }
  if (!allowPrivateNetwork && !isAllowedRemoteImageHostname(url.hostname)) {
    throw new FeedHttpError('Feed address points to this computer or a private network.');
  }
  return url;
}

function parseRetryAfter(value: string | null, now: number) {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

async function saveLimited(response: Response, maxBytes: number, filePath: string) {
  const file = await fs.open(filePath, 'w');
  let head = new Uint8Array(0);
  let total = 0;
  try {
    if (!response.body) throw new FeedHttpError('Response has no body.');
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new FeedTooLargeError(`Feed is larger than ${megabytes(maxBytes)}.`);
      }
      if (head.length < 1024) head = Uint8Array.from([...head, ...value.subarray(0, 1024 - head.length)]);
      await file.write(value);
    }
  } finally { await file.close(); }
  return head;
}

async function readLimited(response: Response, { maxBytes, saveTo }: BodyLimits) {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new FeedTooLargeError(`Feed is larger than ${megabytes(maxBytes)}.`, declared);
  }
  if (saveTo) return saveLimited(response, maxBytes, saveTo);
  if (!response.body) return new Uint8Array(await response.arrayBuffer());
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new FeedTooLargeError(`Feed is larger than ${megabytes(maxBytes)}.`);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function toResult(response: Response, finalUrl: string, now: number, limits: BodyLimits): Promise<FeedHttpResult> {
  if (response.status === 304) return { kind: 'not-modified', finalUrl };
  if (!response.ok) {
    await response.body?.cancel();
    return { kind: 'http-error', retryAfterMs: parseRetryAfter(response.headers.get('retry-after'), now), status: response.status };
  }
  return {
    kind: 'ok',
    bytes: await readLimited(response, limits),
    contentType: response.headers.get('content-type'),
    etag: response.headers.get('etag'),
    finalUrl,
    lastModified: response.headers.get('last-modified')
  };
}

async function followOpaqueRedirect(
  fetchImpl: FeedFetch,
  url: string,
  headers: Record<string, string>,
  allowPrivateNetwork: boolean,
  signal: AbortSignal,
  limits: BodyLimits
) {
  const response = await fetchImpl(url, { credentials: 'omit', headers, redirect: 'follow', referrerPolicy: 'no-referrer', signal });
  const finalUrl = response.url || url;
  try {
    assertFetchableFeedUrl(finalUrl, allowPrivateNetwork);
  } catch (error) {
    await response.body?.cancel();
    throw error;
  }
  return toResult(response, finalUrl, Date.now(), limits);
}

/**
 * Fetches a feed without cookies or Referer, following at most five redirects
 * by hand so every hop passes the address check.
 */
export async function requestFeed(fetchImpl: FeedFetch, request: FeedHttpRequest, now = Date.now()): Promise<FeedHttpResult> {
  const controller = new AbortController();
  const timeoutMs = request.timeoutMs ?? FEED_TIMEOUT_MS;
  const limits: BodyLimits = { maxBytes: request.maxBytes ?? FEED_MAX_RESPONSE_BYTES, saveTo: request.saveTo };
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let current = assertFetchableFeedUrl(request.url, request.allowPrivateNetwork).toString();
    let permanent = true;
    for (let hop = 0; hop <= FEED_MAX_REDIRECTS; hop += 1) {
      const headers: Record<string, string> = { Accept: request.accept ?? FEED_ACCEPT };
      // Validators belong to the stored address only.
      if (hop === 0 && request.etag) headers['If-None-Match'] = request.etag;
      if (hop === 0 && request.lastModified) headers['If-Modified-Since'] = request.lastModified;
      const response = await fetchImpl(current, {
        credentials: 'omit',
        headers,
        redirect: 'manual',
        referrerPolicy: 'no-referrer',
        signal: controller.signal
      });
      if (response.type === 'opaqueredirect' || response.status === 0) {
        // A fetch that hides manual redirects: let it follow, then check where it landed.
        return await followOpaqueRedirect(fetchImpl, current, headers, request.allowPrivateNetwork, controller.signal, limits);
      }
      if (response.status >= 300 && response.status < 400 && response.status !== 304) {
        const location = response.headers.get('location');
        await response.body?.cancel();
        if (!location) throw new FeedHttpError(`Feed redirect ${response.status} has no Location.`);
        current = assertFetchableFeedUrl(new URL(location, current).toString(), request.allowPrivateNetwork).toString();
        permanent &&= response.status === 301 || response.status === 308;
        continue;
      }
      const result = await toResult(response, current, now, limits);
      return hop > 0 && permanent && result.kind === 'ok' ? { ...result, movedTo: current } : result;
    }
    throw new FeedHttpError('Feed redirected too many times.');
  } catch (error) {
    if (controller.signal.aborted) throw new FeedHttpError(`Feed did not respond within ${Math.round(timeoutMs / 1000)} seconds.`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
