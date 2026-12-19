// @vitest-environment node

import { existsSync, readFileSync } from 'node:fs';

import { beforeEach, expect, it, vi } from 'vitest';

const { linkLocalizedImagesToNode, registerNodeImageSources, runPreparedImport } = vi.hoisted(() => ({
  linkLocalizedImagesToNode: vi.fn(),
  registerNodeImageSources: vi.fn(),
  runPreparedImport: vi.fn()
}));

vi.mock('../database/connection.js', () => ({ runWithDatabaseConnectionOwner: <T>(run: () => T) => run() }));
vi.mock('../database/importPipeline.js', () => ({ runPreparedImport }));
vi.mock('../database/nodeImageSources.js', () => ({ registerNodeImageSources }));
vi.mock('../database/webPageRuleSettings.js', () => ({ listWebPageRules: () => [] }));
vi.mock('./importNodeMutationPatch.js', () => ({ withTextImportNodeMutationPatch: <T>(result: T) => result }));
vi.mock('./webLinkLibrary.js', () => ({ openWebLinkLibraryTopic: vi.fn(async () => null) }));
vi.mock('./imageLocalizationContext.js', () => ({ ImageLocalizationContext: class {}, linkLocalizedImagesToNode }));

import { runWebLinkImport, runWebLinkLargePdfImport } from './webLinkImport.js';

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

const localizeImages = vi.fn<(markdown: string, sourceOrigin?: string | null) => Promise<{ imageSources: Record<string, string>; resourceReferences: never; text: string }>>(async (markdown) => ({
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
  // Images a hotlink-protected host refuses are asked again with the article page's origin as Referer.
  expect(localizeImages.mock.calls[0]![1]).toBe('https://blog.example/');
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

function latexmlPaper() {
  const math = (tex: string, display = 'inline') => `<math alttext="${tex}" display="${display}"><semantics><mi>x</mi><annotation encoding="application/x-tex">${tex}</annotation></semantics></math>`;
  return `<html><head><title>[2312.00752] Selective State Spaces</title></head><body>
    <header class="ltx_page_header"><a href="/">arXiv</a> Report an issue</header>
    <div class="ltx_page_main"><article class="ltx_document ltx_authors_1line">
      <h1 class="ltx_title ltx_title_document">Selective State Spaces</h1>
      <div class="ltx_abstract"><p class="ltx_p">${PARAGRAPH.repeat(3)}</p></div>
      <section class="ltx_section"><h2 class="ltx_title ltx_title_section">1 Method</h2>
        <p class="ltx_p">The state has size ${math('N')} per channel.</p>
        <table class="ltx_equation ltx_eqn_table" id="S1.E1"><tbody><tr class="ltx_equation ltx_eqn_row">
          <td class="ltx_eqn_cell ltx_eqn_center_padleft"></td>
          <td class="ltx_td ltx_eqn_cell">${math('h_t=Ah_{t-1}+Bx_t', 'block')}</td>
          <td class="ltx_eqn_cell ltx_eqn_center_padright"></td>
          <td class="ltx_eqn_cell ltx_eqn_eqno"><span class="ltx_tag ltx_tag_equation">(1)</span></td>
        </tr></tbody></table>
        <figure class="ltx_figure"><object type="image/svg+xml" data="2312.00752v2/selection.svg" class="ltx_graphics"></object>
          <figcaption class="ltx_caption">Figure 1: Selection.</figcaption></figure>
        <p class="ltx_p">${PARAGRAPH.repeat(2)}</p>
      </section>
      <div class="ltx_pagination ltx_role_newpage"></div>
    </article></div>
    <footer class="ltx_page_footer">Generated by LaTeXML</footer></body></html>`;
}

it('opens the web version of an arXiv abstract or PDF link and keeps formulas, numbers and figures', async () => {
  for (const link of ['https://arxiv.org/abs/2312.00752', 'https://export.arxiv.org/pdf/2312.00752.pdf']) {
    runPreparedImport.mockClear();
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toBe('https://arxiv.org/html/2312.00752');
      return new Response(latexmlPaper(), { headers: { 'content-type': 'text/html' } });
    });
    const localize = vi.fn(async (markdown: string) => ({ imageSources: {}, resourceReferences: [], text: markdown }));

    await expect(runWebLinkImport(link, undefined, { fetch, localizeImages: localize })).resolves.toMatchObject({ kind: 'imported' });
    const prepared = runPreparedImport.mock.calls[0]![0] as { content: string; sourceName: string };
    expect(prepared.sourceName).toBe('Selective State Spaces');
    // The paper's own title heading, once; no arXiv site header or LaTeXML footer.
    expect(prepared.content.match(/^# Selective State Spaces$/gm)).toHaveLength(1);
    expect(prepared.content).not.toMatch(/Report an issue|Generated by LaTeXML/);
    expect(prepared.content).toContain('size $N$ per channel');
    expect(prepared.content).toContain('$$\nh_t=Ah_{t-1}+Bx_t \\tag{1}\n$$');
    expect(localize.mock.calls[0]![0]).toContain('![](https://arxiv.org/html/2312.00752v2/selection.svg)');
  }
});

const abstractPage = () => new Response('<html><head><meta name="citation_title" content="Pieces &amp; Wholes"></head></html>',
  { headers: { 'content-type': 'text/html' } });

/** ar5iv answers a paper it could not convert by sending the reader to the abstract page, which holds no paper. */
function arxivRoutes(html: Response | (() => Response), pdf: () => Response, ar5iv: () => Response = abstractPage) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith('https://arxiv.org/html/')) return typeof html === 'function' ? html() : html;
    if (url.startsWith('https://ar5iv.labs.arxiv.org/html/')) return ar5iv();
    if (url.startsWith('https://arxiv.org/pdf/')) return pdf();
    if (url === 'https://arxiv.org/abs/2101.00001') return abstractPage();
    throw new Error(`unexpected ${url}`);
  });
}

it('imports the ar5iv conversion of a paper arXiv has no web version for, before trying its PDF', async () => {
  runPreparedImport.mockClear();
  const pdf = vi.fn(() => new Response('%PDF-1.7 paper', { headers: { 'content-type': 'application/pdf' } }));
  const fetch = arxivRoutes(() => new Response('missing', { status: 404 }), pdf,
    () => new Response(latexmlPaper(), { headers: { 'content-type': 'text/html' } }));

  const outcome = await runWebLinkImport('https://arxiv.org/abs/2101.00001', undefined, { fetch, localizeImages });

  expect(outcome).toMatchObject({ kind: 'imported' });
  expect(fetch.mock.calls.map(([input]) => String(input)))
    .toEqual(['https://arxiv.org/html/2101.00001', 'https://ar5iv.labs.arxiv.org/html/2101.00001']);
  expect(pdf).not.toHaveBeenCalled();
  const prepared = runPreparedImport.mock.calls[0]![0] as { content: string; sourceLocator: string; sourceName: string };
  expect(prepared).toMatchObject({ sourceLocator: 'https://arxiv.org/abs/2101.00001', sourceName: 'Selective State Spaces' });
  expect(prepared.content).toContain('$$\nh_t=Ah_{t-1}+Bx_t \\tag{1}\n$$');
});

it('imports the PDF of an arXiv paper that has no web version, named by its title', async () => {
  const notice = `<html><head><title>No HTML</title></head><body><main><h1>HTML is not available for the source.</h1><p>${PARAGRAPH.repeat(6)}</p></main></body></html>`;
  const answers = [() => new Response('missing', { status: 404 }), () => new Response(notice, { headers: { 'content-type': 'text/html' } })];
  for (const html of answers) {
    runPreparedImport.mockClear();
    let storedPdf = '';
    runPreparedImport.mockImplementationOnce((prepared: { pdfSourcePath: string; sourceKind: string; sourceLocator: string; sourceName: string }) => {
      storedPdf = readFileSync(prepared.pdfSourcePath, 'latin1');
      return { importId: 'import-pdf', nodeId: 'node-pdf', resultStatus: 'imported', sourceKind: prepared.sourceKind, sourceLocator: prepared.sourceLocator };
    });
    const fetch = arxivRoutes(html, () => new Response('%PDF-1.7 paper', { headers: { 'content-type': 'application/pdf' } }));

    const outcome = await runWebLinkImport('https://arxiv.org/abs/2101.00001', undefined, { fetch, localizeImages });

    expect(outcome).toMatchObject({ kind: 'imported', result: { source_kind: 'pdf', web_link_fallback: { reason: 'paper_pdf' } } });
    const prepared = runPreparedImport.mock.calls[0]![0] as { content: string; pdfSourcePath: string; sourceLocator: string; sourceName: string };
    expect(prepared).toMatchObject({ sourceLocator: 'https://arxiv.org/abs/2101.00001', sourceName: 'Pieces & Wholes' });
    expect(prepared.content).toMatch(/^# Pieces & Wholes\n/);
    expect(storedPdf).toBe('%PDF-1.7 paper');
    // The download lives only until the attachment holds its copy.
    expect(existsSync(prepared.pdfSourcePath)).toBe(false);
  }
});

const PDF_180_MB = 180 * 1024 * 1024;

function hugePdf() {
  return new Response('%PDF-1.7 large', { headers: { 'content-length': String(PDF_180_MB), 'content-type': 'application/pdf' } });
}

it('keeps only the link, with the PDF size, when the paper PDF is past the prompt size, and only the link when it is not a PDF', async () => {
  runPreparedImport.mockClear();
  await expect(runWebLinkImport('https://arxiv.org/abs/2101.00001', undefined, {
    fetch: arxivRoutes(() => new Response('', { status: 404 }), hugePdf), localizeImages
  })).resolves.toEqual({ fallback: { bytes: PDF_180_MB, reason: 'too_large', url: 'https://arxiv.org/abs/2101.00001' }, kind: 'fallback' });
  expect(runPreparedImport).not.toHaveBeenCalled();
  await expect(runWebLinkImport('https://arxiv.org/abs/2101.00001', undefined, {
    fetch: arxivRoutes(() => new Response('', { status: 404 }), () => new Response('<html>withdrawn</html>')), localizeImages
  })).resolves.toEqual({ fallback: { reason: 'no_article' }, kind: 'fallback' });
  expect(runPreparedImport).not.toHaveBeenCalled();
});

it('opens the Topic already holding the page instead of fetching it again', async () => {
  const fetch = vi.fn();
  const findExisting = vi.fn(async () => ({ nodeId: 'node-saved', restored: true }));

  const outcome = await runWebLinkImport('https://arxiv.org/pdf/2312.00752.pdf', undefined, { fetch, findExisting, localizeImages });

  expect(findExisting).toHaveBeenCalledWith('https://arxiv.org/pdf/2312.00752.pdf');
  expect(outcome).toMatchObject({
    kind: 'imported',
    result: { duplicate_semantic: 'duplicate', node_id: 'node-saved', source_locator: 'https://arxiv.org/abs/2312.00752', web_link_fallback: { reason: 'restored' } }
  });
  expect(fetch).not.toHaveBeenCalled();
  expect(runPreparedImport).not.toHaveBeenCalled();
});

it('downloads a paper PDF past the prompt size once the user agrees, and only for an arXiv link', async () => {
  runPreparedImport.mockClear();
  let storedPdf = '';
  runPreparedImport.mockImplementationOnce((prepared: { pdfSourcePath: string; sourceKind: string; sourceLocator: string }) => {
    storedPdf = readFileSync(prepared.pdfSourcePath, 'latin1');
    return { importId: 'import-pdf', nodeId: 'node-pdf', resultStatus: 'imported', sourceKind: prepared.sourceKind, sourceLocator: prepared.sourceLocator };
  });
  const fetch = arxivRoutes(() => new Response('', { status: 404 }), hugePdf);

  await expect(runWebLinkLargePdfImport('https://arxiv.org/abs/2101.00001', undefined, { fetch }))
    .resolves.toMatchObject({ kind: 'imported', result: { node_id: 'node-pdf', web_link_fallback: { reason: 'paper_pdf' } } });
  expect(storedPdf).toBe('%PDF-1.7 large');

  const other = vi.fn();
  await expect(runWebLinkLargePdfImport('https://example.com/big.pdf', undefined, { fetch: other }))
    .resolves.toEqual({ fallback: { reason: 'not_web_page' }, kind: 'fallback' });
  expect(other).not.toHaveBeenCalled();
});

it('reads a web page of up to 20 MB for its article, and keeps only the link past that', async () => {
  const page = (bytes: number) => vi.fn(async () => new Response(articlePage(), {
    headers: { 'content-length': String(bytes), 'content-type': 'text/html' } }));
  const extract = vi.fn(async () => ({ kind: 'no-article' as const }));
  await runWebLinkImport('https://blog.example/big', undefined, { extract, fetch: page(6 * 1024 * 1024), localizeImages });
  expect(extract).toHaveBeenCalledTimes(1);
  await expect(runWebLinkImport('https://blog.example/huge', undefined, { extract, fetch: page(21 * 1024 * 1024), localizeImages }))
    .resolves.toEqual({ fallback: { reason: 'no_article' }, kind: 'fallback' });
  expect(extract).toHaveBeenCalledTimes(1);
});

/** One byte per character, as a server without an encoding would send it. */
const rawPage = (inside: number[]) => new Uint8Array(Buffer.concat([
  Buffer.from(`<html><head><title>Loops</title></head><body><article><h1>Loops</h1><p>${PARAGRAPH.repeat(10)}`, 'latin1'),
  Buffer.from(inside), Buffer.from('</p></article></body></html>', 'latin1')
]));

const rawResponse = (inside: number[]) => vi.fn(async () =>
  new Response(rawPage(inside), { headers: { 'content-type': 'text/html' } }));

it('imports an old Western page that declares no encoding', async () => {
  const outcome = await runWebLinkImport('https://old.example/loops.html', undefined,
    { fetch: rawResponse([0x63, 0x61, 0x66, 0xe9, 0xa0]), localizeImages });

  expect(outcome.kind).toBe('imported');
  expect((runPreparedImport.mock.calls[0]![0] as { content: string }).content).toContain('caf\u00e9');
});

it('answers with a fallback, so the link is kept, when the text cannot be read', async () => {
  await expect(runWebLinkImport('https://old.example/unknown.html', undefined,
    { fetch: rawResponse([0x81, 0x40, 0x81, 0x40]), localizeImages }))
    .resolves.toEqual({ fallback: { reason: 'no_article' }, kind: 'fallback' });
  expect(runPreparedImport).not.toHaveBeenCalled();
});
