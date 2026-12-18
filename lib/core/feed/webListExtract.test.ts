import { describe, expect, it } from 'vitest';

import { processFeedResponse } from './processFeedResponse.js';
import { extractWebLists } from './webListExtract.js';
import { webListAddress, webListShape } from './webListRule.js';

const posts = [1, 2, 3, 4].map((index) => `<article><a href="/blog/a-long-post-${index}"><img alt=""></a>
  <time datetime="2026-12-0${index}">Dec ${index}</time>
  <h2><a href="/blog/a-long-post-${index}?utm_source=x">A long post title number ${index}</a></h2></article>`).join('');
const html = `<html><head><title>Lab blog</title></head><body>
  <header><nav><a href="/pricing/enterprise-plans">Enterprise pricing plans</a></nav></header>
  <main>${posts}<a href="https://elsewhere.test/blog/outside">A link to another site entirely</a></main>
  <footer><a href="/legal/privacy-policy">Privacy policy statement</a></footer></body></html>`;

function read(webList?: string) {
  return processFeedResponse({ bytes: new TextEncoder().encode(html), contentType: 'text/html', url: 'https://lab.test/blog', webList: webList ?? null });
}

describe('web page post lists', () => {
  it('finds the posts and leaves the page chrome out', () => {
    const { lists, title } = extractWebLists(html.replace(/\?utm_source=x/g, ''), 'https://lab.test/blog');
    expect(title).toBe('Lab blog');
    expect(lists).toHaveLength(1);
    expect(lists[0]!.shape).toBe('/blog/');
    expect(lists[0]!.entries.map((entry) => entry.title)).toEqual([1, 2, 3, 4].map((index) => `A long post title number ${index}`));
    expect(lists[0]!.entries[0]!.publishedAt).toBe(new Date('2026-12-01').toISOString());
  });

  it('drops account links and a second set of links to the same posts', () => {
    const doubled = [1, 2, 3].map((index) => `<li><a href="/papers/${index}">A long paper title number ${index}</a>
      <a href="/talk/${index}">A long paper title number ${index}</a><a href="/login?next=${index}">Subscribe to updates</a></li>`).join('');
    const { lists } = extractWebLists(`<ul>${doubled}</ul>`, 'https://lab.test/');
    expect(lists.map((list) => list.shape)).toEqual(['/papers/']);
  });

  it('keeps the picked list in the subscription address', () => {
    const address = webListAddress('https://lab.test/blog#top', '/blog/');
    expect(webListShape(address)).toBe('/blog/');
    expect(webListShape('https://lab.test/feed.xml')).toBeNull();
  });

  it('reads the page as that list, and fails once it is gone', () => {
    const result = read('/blog/');
    expect(result.kind === 'feed' && result.items.length).toBeGreaterThan(0);
    expect(() => read('/news/')).toThrow('layout may have changed');
  });
});
