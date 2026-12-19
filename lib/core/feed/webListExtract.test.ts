import { describe, expect, it } from 'vitest';

import { feedAddressVariants } from './feedAddressAliases.js';
import { processFeedResponse } from './processFeedResponse.js';
import { extractSelectedWebList, extractWebLists } from './webListExtract.js';
import { webListAddress, webListRuleOf } from './webListRule.js';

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
    expect(webListRuleOf(address)).toBe('/blog/');
    expect(webListRuleOf('https://lab.test/feed.xml')).toBeNull();
  });

  it('reads the page as that list, and fails once it is gone', () => {
    const result = read('/blog/');
    expect(result.kind === 'feed' && result.items.length).toBeGreaterThan(0);
    expect(() => read('/news/')).toThrow('layout may have changed');
  });

  it('takes the links a selector picks, however short and to any site, with their own title and date', () => {
    const page = `<title>Links</title><div class="day"><time datetime="2026-12-03">3</time><a href="https://else.test/x#top"><img alt=""></a>
      <h3><a href="https://else.test/x">Go</a></h3></div><div class="day"><h3>A heading beside the link</h3><a href="/more">More</a></div>
      <a href="mailto:a@lab.test">Mail</a><a href="#top">Top</a><span class="day">No link</span>`;
    const { lists } = extractSelectedWebList(page, 'https://lab.test/blog', 'a, .day');
    expect(lists[0]!.entries).toEqual([
      { publishedAt: new Date('2026-12-03').toISOString(), title: 'Go', url: 'https://else.test/x' },
      { publishedAt: null, title: 'A heading beside the link', url: 'https://lab.test/more' }
    ]);
    expect(extractSelectedWebList(page, 'https://lab.test/blog', '.gone a').lists).toEqual([]);
  });

  it('reads the page by the selector kept in its address, and fails once it finds nothing', () => {
    const rule = webListRuleOf(webListAddress('https://lab.test/blog', 'main h2 > a[href*="post"]'))!;
    const result = read(rule);
    expect(result.kind === 'feed' && result.items.map((item) => item.title)).toContain('A long post title number 1');
    expect(() => read('.gone a')).toThrow('layout may have changed');
  });

  it('tells the lists of one page apart, and from the page itself', () => {
    const variants = feedAddressVariants(webListAddress('https://lab.test/blog', '/blog/'));
    expect(variants).toContain(webListAddress('http://lab.test/blog/', '/blog/'));
    expect(variants).not.toContain('https://lab.test/blog');
  });

  it('recognizes an XHTML page as a web page', () => {
    const xhtml = `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "x.dtd">\n<html xmlns="http://www.w3.org/1999/xhtml"><body></body></html>`;
    for (const page of [xhtml, xhtml.slice(xhtml.indexOf('<!DOC'))]) {
      expect(processFeedResponse({ bytes: new TextEncoder().encode(page), contentType: 'text/html', url: 'https://lab.test/' }).kind).toBe('page');
    }
  });
});
