// @vitest-environment node

import { beforeEach, expect, it, vi } from 'vitest';

const { linkLocalizedImagesToNode, registerNodeImageSources, runPreparedImport } = vi.hoisted(() => ({
  linkLocalizedImagesToNode: vi.fn(),
  registerNodeImageSources: vi.fn(),
  runPreparedImport: vi.fn()
}));

vi.mock('../database/connection.js', () => ({ runWithDatabaseConnectionOwner: <T>(run: () => T) => run() }));
vi.mock('../database/importPipeline.js', () => ({ runPreparedImport }));
vi.mock('../database/nodeImageSources.js', () => ({ registerNodeImageSources }));
vi.mock('./importNodeMutationPatch.js', () => ({ withTextImportNodeMutationPatch: <T>(result: T) => result }));
vi.mock('./imageLocalizationContext.js', () => ({ ImageLocalizationContext: class {}, linkLocalizedImagesToNode }));

import { runWebLinkImport } from './webLinkImport.js';

const PARAGRAPH = 'Incremental reading keeps many articles moving a little every day instead of finishing one at once. ';

function articlePage() {
  return `<html><head><title>Reading in pieces | Blog</title></head><body>
    <nav><a href="/">Home</a><a href="/about">About</a></nav>
    <article><h1>Reading in pieces</h1><p>${PARAGRAPH.repeat(5)}</p>
      <p><img src="images/figure.png" alt="Figure"></p><p>${PARAGRAPH.repeat(5)}</p>
      <p><a href="../notes">Related notes</a></p><script>track()</script></article>
    <footer>Copyright</footer></body></html>`;
}

function respond(body: string, init: { contentType?: string; status?: number } = {}) {
  return vi.fn(async () => new Response(body, {
    headers: { 'content-type': init.contentType ?? 'text/html; charset=utf-8' },
    status: init.status ?? 200
  }));
}

const localizeImages = vi.fn(async (markdown: string) => ({
  imageSources: { 'att-1': 'https://blog.example/posts/images/figure.png' },
  resourceReferences: [{ storage_key: 'att-1' }] as never,
  text: markdown.replace('https://blog.example/posts/images/figure.png', 'asset://att-1')
}));

beforeEach(() => {
  vi.clearAllMocks();
  runPreparedImport.mockImplementation((prepared: { sourceKind: string; sourceLocator: string; sourceName: string }) => ({
    contentFingerprint: 'c', degradedReason: null, duplicateSemantic: 'new', failureReason: null, importId: 'import-1',
    importedAt: '2026-12-17T00:00:00.000Z', nodeId: 'node-1', provider: 'desktop_text_file', resultStatus: 'imported',
    sourceFingerprint: 's', sourceKind: prepared.sourceKind, sourceLocator: prepared.sourceLocator, sourceName: prepared.sourceName
  }));
});

it('imports the article of a public page with its images stored locally and its address kept', async () => {
  const outcome = await runWebLinkImport('https://blog.example/posts/reading', undefined, { fetch: respond(articlePage()), localizeImages });

  expect(outcome.kind).toBe('imported');
  const prepared = runPreparedImport.mock.calls[0]![0] as { content: string; sourceKind: string; sourceLocator: string; sourceName: string };
  expect(prepared.sourceKind).toBe('html');
  expect(prepared.sourceLocator).toBe('https://blog.example/posts/reading');
  expect(prepared.content).toMatch(/^# Reading in pieces/);
  expect(prepared.content).toContain('Incremental reading keeps many articles moving');
  // Relative addresses resolve against the page before the image is fetched.
  expect(localizeImages.mock.calls[0]![0]).toContain('https://blog.example/posts/images/figure.png');
  expect(prepared.content).toContain('asset://att-1');
  expect(prepared.content).toContain('https://blog.example/notes');
  expect(prepared.content).not.toContain('track()');
  expect(prepared.content).not.toContain('Copyright');
  expect(linkLocalizedImagesToNode).toHaveBeenCalledWith('node-1', [{ storage_key: 'att-1' }]);
  expect(registerNodeImageSources).toHaveBeenCalledWith('node-1', { 'att-1': 'https://blog.example/posts/images/figure.png' });
});

it('answers blocked for a refused request or a verification page, and imports nothing', async () => {
  await expect(runWebLinkImport('https://x.example/a', undefined, { fetch: respond('no', { status: 403 }), localizeImages }))
    .resolves.toEqual({ fallback: { reason: 'blocked', status: 403 }, kind: 'fallback' });
  const challenge = '<html><head><title>Just a moment...</title></head><body><p>Checking your browser before accessing.</p></body></html>';
  await expect(runWebLinkImport('https://x.example/b', undefined, { fetch: respond(challenge), localizeImages }))
    .resolves.toEqual({ fallback: { reason: 'blocked' }, kind: 'fallback' });
  expect(runPreparedImport).not.toHaveBeenCalled();
});

it('answers why when the link is not an article page', async () => {
  await expect(runWebLinkImport('https://x.example/file.pdf', undefined, { fetch: respond('%PDF-1.7', { contentType: 'application/pdf' }), localizeImages }))
    .resolves.toEqual({ fallback: { reason: 'not_web_page' }, kind: 'fallback' });
  await expect(runWebLinkImport('https://x.example/empty', undefined, { fetch: respond('<html><body><p>Hi</p></body></html>'), localizeImages }))
    .resolves.toEqual({ fallback: { reason: 'no_article' }, kind: 'fallback' });
  await expect(runWebLinkImport('https://x.example/down', undefined, { fetch: vi.fn(async () => { throw new TypeError('fetch failed'); }), localizeImages }))
    .resolves.toEqual({ fallback: { reason: 'unreachable' }, kind: 'fallback' });
  expect(runPreparedImport).not.toHaveBeenCalled();
});
