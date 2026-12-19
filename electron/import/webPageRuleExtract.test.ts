// @vitest-environment node
import { expect, it } from 'vitest';

import type { WebPageRule } from '../../lib/core/import/webPageRule.js';

import { extractWebPage } from './webPageExtract.js';

const TEXT = 'Incremental reading keeps many articles moving a little every day instead of finishing one at once. ';
const PAGE = `<html><head><title>Reading | Blog</title></head><body>
  <article><h1>Wrong</h1><p>${TEXT.repeat(8)}</p></article>
  <div class="post"><h1>Reading in pieces</h1><p>First part.</p>
    <img class="lazyload" src="data:image/gif;base64,R0lGOD" data-src="/a?id=7" alt="Figure">
    <div class="related"><div class="post">Read next</div></div></div>
  <div class="post"><p>Second part.</p></div></body></html>`;

function extract(rule: Omit<WebPageRule, 'scope'> | null, page = PAGE) {
  return extractWebPage({
    bytes: new TextEncoder().encode(page), contentType: 'text/html; charset=utf-8',
    rule: rule && { ...rule, scope: 'blog.example' }, url: 'https://blog.example/a'
  });
}

function article(...args: Parameters<typeof extract>) {
  const result = extract(...args);
  if (result.kind !== 'article') throw new Error(result.kind);
  return result;
}

it('takes the selected body instead of the detected one', () => {
  const result = article({ content: '.post', remove: '.related' });
  expect(result.title).toBe('Reading in pieces');
  expect(result.html.match(/First part|Second part/g)).toEqual(['First part', 'Second part']);
  expect(result.html).not.toMatch(/Wrong|Read next|Reading in pieces/);
  expect(result.html).toContain('src="https://blog.example/a?id=7"');
  expect(result.ruleMissed).toBeUndefined();
  // A body inside another selected body is not repeated.
  expect(article({ content: '.post' }).html.match(/Read next/g)).toHaveLength(1);
});

it('uses the title the rule names', () => {
  expect(article({ content: '.post', title: 'article h1' }).title).toBe('Wrong');
});

it('matches removed parts by where they stand on the page', () => {
  expect(article({ content: '.post', remove: 'body > .post > .related' }).html).not.toContain('Read next');
});

it('gives the detected article, unchanged, when the rule finds nothing', () => {
  const detected = article(null);
  for (const content of ['.gone', 'div[']) {
    expect(article({ content })).toEqual({ ...detected, ruleMissed: true });
  }
  expect(article({ content: '.post', remove: '.post' })).toEqual({ ...detected, ruleMissed: true });
});

it('finds names on an old page written in capitals', () => {
  const page = `<HTML><BODY><DIV CLASS="Post"><P>First part.</P><A HREF="/b">More</A></DIV><article><p>${TEXT.repeat(8)}</p></article></BODY></HTML>`;
  const result = article({ content: 'div.Post' }, page);
  expect(result.ruleMissed).toBeUndefined();
  expect(result.html).toContain('<a href="https://blog.example/b">More</a>');
});

it('still recognizes a verification page', () => {
  const page = '<html><head><title>Just a moment...</title></head><body><div class="post">Checking your browser</div></body></html>';
  expect(extract({ content: '.post' }, page)).toEqual({ kind: 'blocked' });
});

it('takes an empty page at a sign-in address as blocked, and never one with readable text', () => {
  const at = (url: string, page: string) => extractWebPage({ bytes: new TextEncoder().encode(page), contentType: 'text/html', url });
  const shell = '<html><head><title>Visitor System</title></head><body><div id="app">Loading</div></body></html>';
  for (const url of ['https://passport.weibo.com/visitor/visitor?url=x', 'https://site.example/account/login.php', 'https://www.site.example/sign-in']) {
    expect(at(url, shell)).toEqual({ kind: 'blocked' });
    expect(at(url, `<html><body><article><p>${TEXT.repeat(8)}</p></article></body></html>`).kind).toBe('article');
  }
  for (const url of ['https://blog.example/login-tips', 'https://blog.example/p?next=/login', 'https://loginov.example/a']) {
    expect(at(url, shell)).toEqual({ kind: 'no-article' });
  }
});

it('keeps a LaTeXML paper whole', () => {
  const page = `<html><body><article class="ltx_document"><h1 class="ltx_title_document">Paper</h1><p>${TEXT.repeat(3)}</p></article></body></html>`;
  expect(article({ content: 'p' }, page)).toEqual(article(null, page));
});

it('reads a page written without html or body tags, and takes an empty one as no article', () => {
  const page = `<!doctype html><meta charset="utf-8"><title>Plain</title><header>Home</header><main><p>${TEXT.repeat(8)}</p></main>`;
  for (const markup of [page, page.replace('<meta', '<html lang=en><meta')]) {
    expect(article(null, markup)).toMatchObject({ title: 'Plain' });
    expect(article(null, markup).html).toContain('Incremental reading');
    expect(article({ content: 'main' }, markup).ruleMissed).toBeUndefined();
  }
  expect(extract(null, '')).toEqual({ kind: 'no-article' });
});
