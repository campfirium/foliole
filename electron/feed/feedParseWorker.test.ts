// @vitest-environment node

import { expect, it } from 'vitest';

import { processFeedResponseInWorker } from './feedParseWorkerClient.js';

const launch = {
  options: { execArgv: ['--experimental-loader', './scripts/android/ts-js-extension-loader.mjs', '--experimental-strip-types'] },
  url: new URL('./feedParseWorker.ts', import.meta.url)
};

it('parses and sanitizes a feed off the main thread', async () => {
  const bytes = new TextEncoder().encode(`<rss><channel><title>W</title><item><guid>1</guid><title>One</title>
    <description><![CDATA[<p>Hi<script>x()</script> <a href="javascript:x">there</a></p>]]></description></item></channel></rss>`);
  const result = await processFeedResponseInWorker({ bytes, contentType: 'application/rss+xml', url: 'https://w.example/feed' }, launch);
  expect(result).toMatchObject({ kind: 'feed', title: 'W' });
  if (result.kind !== 'feed') throw new Error('expected a feed');
  expect(result.items[0]).toMatchObject({ dedupKey: 'guid:1', content: 'Hi there' });
});

it('reports parse failures from the worker', async () => {
  const bytes = new TextEncoder().encode('just text');
  await expect(processFeedResponseInWorker({ bytes, contentType: 'text/plain', url: 'https://w.example/feed' }, launch))
    .rejects.toThrow('Response is not a feed.');
});
