// @vitest-environment node

import { expect, it } from 'vitest';

import { extractFeedArticleInWorker } from './feedArticleWorkerClient.js';

const launch = {
  options: { execArgv: ['--experimental-loader', './scripts/android/ts-js-extension-loader.mjs', '--experimental-strip-types'] },
  url: new URL('./feedArticleWorker.ts', import.meta.url)
};

it('extracts an article off the main thread', async () => {
  const paragraph = 'The worker reads the whole page so the app stays responsive while it does. ';
  const html = `<html><head><title>Off thread</title></head><body><nav>Home</nav><article><p>${paragraph.repeat(6)}</p>
    <script>x()</script><p>${paragraph.repeat(6)}</p></article></body></html>`;
  const result = await extractFeedArticleInWorker({ bytes: new TextEncoder().encode(html), contentType: 'text/html', url: 'https://w.example/p' }, launch);
  if (result.kind !== 'article') throw new Error(`expected an article, got ${result.kind}`);
  expect(result.wordCount).toBeGreaterThan(100);
  expect(result.content).not.toContain('x()');
});
