// @vitest-environment node

import { expect, it } from 'vitest';

import { extractWebPageInWorker, runWebPageInspectJobInWorker } from './webPageWorkerClient.js';

const launch = {
  options: { execArgv: ['--experimental-loader', './scripts/android/ts-js-extension-loader.mjs', '--experimental-strip-types'] },
  url: new URL('./webPageWorker.ts', import.meta.url)
};

it('finds the article of a web page off the main thread', async () => {
  const paragraph = 'The worker reads the whole page so the app stays responsive while it does. ';
  const html = `<html><head><title>Off thread</title></head><body><nav>Home</nav><article><p>${paragraph.repeat(6)}</p>
    <p><img src="/i/a.png" alt="A"></p><script>x()</script><p>${paragraph.repeat(6)}</p></article></body></html>`;
  const result = await extractWebPageInWorker({ bytes: new TextEncoder().encode(html), contentType: 'text/html', url: 'https://w.example/p' }, launch);
  if (result.kind !== 'article') throw new Error(`expected an article, got ${result.kind}`);
  expect(result.title).toBe('Off thread');
  expect(result.html).toContain('https://w.example/i/a.png');
  expect(result.html).not.toContain('x()');
});

it('reads part of a page for an agent off the main thread', async () => {
  const html = '<html><body><main class="post"><p>Off thread text</p></main></body></html>';
  const part = await runWebPageInspectJobInWorker({
    input: { bytes: new TextEncoder().encode(html), contentType: 'text/html' }, part: { kind: 'find', text: 'off thread' }, task: 'read'
  }, { ...launch, url: new URL('./webPageInspectWorker.ts', import.meta.url) });
  expect(part).toEqual({ kind: 'find', matchCount: 1, matches: [{ html: '<p>Off thread text</p>', path: 'body > main.post > p' }] });
});
