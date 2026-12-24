import { expect, it, vi } from 'vitest';

import { readWebLinkArticle as readSource, type WebLinkPageRead } from './webLinkArticleSource.js';

type Read = WebLinkPageRead<string, string>;
const article = (text: string): Read => ({ kind: 'article', article: text });
const missing: Read = { kind: 'missing', outcome: 'no_article' };

const noVideo = vi.fn();
const readWebLinkArticle = (url: string, read: Parameters<typeof readSource<string, string>>[1]) => readSource(url, read, noVideo);

function reader(pages: Record<string, Read>) {
  return vi.fn<(url: string, paperOnly: boolean) => Promise<Read>>(async (url) => pages[url] ?? missing);
}

it('reads arXiv\'s own web version first, then ar5iv, and comes to the PDF only when neither has the paper', async () => {
  const official = reader({ 'https://arxiv.org/html/1101.0001': article('official') });
  await expect(readWebLinkArticle('https://arxiv.org/abs/1101.0001', official)).resolves.toEqual(article('official'));
  expect(official).toHaveBeenCalledTimes(1);

  const ar5iv = reader({ 'https://ar5iv.labs.arxiv.org/html/1101.0001': article('ar5iv') });
  await expect(readWebLinkArticle('https://arxiv.org/pdf/1101.0001.pdf', ar5iv)).resolves.toEqual(article('ar5iv'));
  expect(ar5iv.mock.calls.map(([url, paperOnly]) => [url, paperOnly])).toEqual([
    ['https://arxiv.org/html/1101.0001', true], ['https://ar5iv.labs.arxiv.org/html/1101.0001', true]]);

  await expect(readWebLinkArticle('https://arxiv.org/abs/2405.00007', reader({})))
    .resolves.toEqual({ kind: 'paper-pdf', paper: { id: '2405.00007', version: null } });
});

it('never reads ar5iv for a link naming one version, which ar5iv may not hold', async () => {
  const read = reader({ 'https://ar5iv.labs.arxiv.org/html/1101.0001v2': article('another version') });
  await expect(readWebLinkArticle('https://arxiv.org/abs/1101.0001v2', read))
    .resolves.toEqual({ kind: 'paper-pdf', paper: { id: '1101.0001', version: 'v2' } });
  expect(read).toHaveBeenCalledTimes(1);
});

it('takes the PDF of a paper whose web version is too large, and answers why when arXiv cannot be reached', async () => {
  const large = reader({ 'https://arxiv.org/html/2312.00752': { kind: 'too-large', outcome: 'no_article' } });
  await expect(readWebLinkArticle('https://arxiv.org/abs/2312.00752', large))
    .resolves.toEqual({ kind: 'paper-pdf', paper: { id: '2312.00752', version: null } });
  expect(large).toHaveBeenCalledTimes(1);

  const down = reader({ 'https://arxiv.org/html/2312.00752': { kind: 'failed', outcome: 'unreachable' } });
  await expect(readWebLinkArticle('https://arxiv.org/abs/2312.00752', down)).resolves.toEqual({ kind: 'failed', outcome: 'unreachable' });
});

it('reads an ar5iv link as its arXiv paper, and any other page as itself', async () => {
  const read = reader({ 'https://arxiv.org/html/1706.03762': article('official') });
  await expect(readWebLinkArticle('https://ar5iv.labs.arxiv.org/html/1706.03762', read)).resolves.toEqual(article('official'));
  await expect(readWebLinkArticle('https://ar5iv.org/abs/1706.03762', read)).resolves.toEqual(article('official'));

  const page = reader({ 'https://blog.example/post': { kind: 'too-large', outcome: 'no_article' } });
  await expect(readWebLinkArticle('https://blog.example/post', page)).resolves.toEqual({ kind: 'failed', outcome: 'no_article' });
  expect(page).toHaveBeenCalledWith('https://blog.example/post', false);
});

it('reads a YouTube video by its ID, not as a page', async () => {
  const read = reader({});
  const readVideo = vi.fn(async () => article('transcript'));
  await expect(readSource('https://youtu.be/aircAruvnKk?t=3', read, readVideo)).resolves.toEqual(article('transcript'));
  expect(readVideo).toHaveBeenCalledWith('aircAruvnKk');
  expect(read).not.toHaveBeenCalled();
});
