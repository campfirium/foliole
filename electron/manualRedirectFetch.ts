import { Readable } from 'node:stream';

type ElectronNet = Pick<typeof Electron.net, 'fetch' | 'request'>;

const NULL_BODY_STATUSES = new Set([101, 103, 204, 205, 304]);

function toHeaders(source: Record<string, string | string[]>) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(source)) {
    for (const item of Array.isArray(value) ? value : [value]) headers.append(name, item);
  }
  return headers;
}

function requestWithoutFollowing(net: ElectronNet, url: string, init: RequestInit, session?: Electron.Session) {
  return new Promise<Response>((resolve, reject) => {
    const signal = init.signal ?? null;
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const request = net.request({
      ...(init.credentials ? { credentials: init.credentials } : {}),
      method: init.method ?? 'GET',
      redirect: 'manual',
      ...(init.referrerPolicy !== undefined ? { referrerPolicy: init.referrerPolicy } : {}),
      ...(session ? { session } : {}),
      url
    });
    new Headers(init.headers).forEach((value, name) => request.setHeader(name, value));
    let body: Readable | null = null;
    const abort = () => {
      reject(signal?.reason);
      body?.destroy(signal?.reason as Error);
      request.abort();
    };
    signal?.addEventListener('abort', abort, { once: true });
    request.on('redirect', (status, _method, redirectUrl, responseHeaders) => {
      const headers = toHeaders(responseHeaders);
      headers.set('location', redirectUrl);
      resolve(new Response(null, { headers, status }));
      // Not calling followRedirect() ends the request.
      request.abort();
    });
    request.on('response', (message) => {
      const headers = toHeaders(message.headers);
      if (NULL_BODY_STATUSES.has(message.statusCode)) {
        resolve(new Response(null, { headers, status: message.statusCode }));
        return;
      }
      body = message as unknown as Readable;
      resolve(new Response(Readable.toWeb(body) as ReadableStream<Uint8Array>, { headers, status: message.statusCode }));
    });
    // Also receives the cancellation error after a redirect, when the promise is already settled.
    request.on('error', reject);
    request.end();
  });
}

/**
 * Electron's own fetch rejects a redirect under `redirect: 'manual'` instead of
 * returning it. Callers that check every hop get the 3xx response here, with the
 * next address in Location; every other request goes through Electron's fetch.
 */
export function fetchWithManualRedirect(net: ElectronNet, url: string, init: RequestInit, session?: Electron.Session) {
  if (init.redirect === 'manual') return requestWithoutFollowing(net, url, init, session);
  return session ? session.fetch(url, init) : net.fetch(url, init);
}
