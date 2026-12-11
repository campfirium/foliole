import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';

import { expect, it, vi } from 'vitest';

import { fetchWithManualRedirect } from './manualRedirectFetch.js';

function fakeNet(answer: (request: EventEmitter) => void) {
  const request = Object.assign(new EventEmitter(), {
    abort: vi.fn(() => request.emit('error', new Error('Redirect was cancelled'))),
    end: vi.fn(() => queueMicrotask(() => answer(request))),
    setHeader: vi.fn()
  });
  const net = { fetch: vi.fn(), request: vi.fn(() => request) };
  return { net: net as unknown as Parameters<typeof fetchWithManualRedirect>[0], request, spies: net };
}

it('returns a redirect with the next address instead of failing', async () => {
  const { net, request } = fakeNet((emitter) => emitter.emit('redirect', 301, 'GET', 'https://example.com/rss.xml', {}));
  const response = await fetchWithManualRedirect(net, 'http://example.com/', { headers: { Accept: 'text/xml' }, redirect: 'manual' });
  expect(response.status).toBe(301);
  expect(response.headers.get('location')).toBe('https://example.com/rss.xml');
  expect(request.setHeader).toHaveBeenCalledWith('accept', 'text/xml');
  expect(request.abort).toHaveBeenCalled();
});

it('streams a direct answer with its headers', async () => {
  const message = Object.assign(Readable.from([Buffer.from('<rss/>')]), { headers: { etag: '"1"' }, statusCode: 200 });
  const { net } = fakeNet((emitter) => emitter.emit('response', message));
  const response = await fetchWithManualRedirect(net, 'https://example.com/', { redirect: 'manual' });
  expect(response.headers.get('etag')).toBe('"1"');
  await expect(response.text()).resolves.toBe('<rss/>');
});

it('keeps Electron fetch for requests that follow redirects', async () => {
  const { net, spies } = fakeNet(() => undefined);
  await fetchWithManualRedirect(net, 'https://example.com/', { redirect: 'follow' });
  expect(spies.fetch).toHaveBeenCalled();
  expect(spies.request).not.toHaveBeenCalled();
});
