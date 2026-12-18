import { describe, expect, it } from 'vitest';

import { discoverFeedAnchors } from './discoverFeedAnchors.js';
import { processFeedResponse } from './processFeedResponse.js';

const PAGE = 'https://example.com/news/';

describe('feed links in the page body', () => {
  it('finds a footer RSS link and resolves it against the page', () => {
    const html = '<footer><a data-x="rss" href="/news/rss.xml">RSS</a></footer>';
    expect(discoverFeedAnchors(html, PAGE)).toEqual({ crossSite: [], sameSite: ['https://example.com/news/rss.xml'] });
  });

  it('reads the usual spellings of a feed address', () => {
    const html = [
      '<a href="/feeds/posts/default">Subscribe</a>',
      '<a href="/news?format=rss">Latest</a>',
      '<a href="/?feed=rss2">Latest</a>',
      '<a href="https://feeds.example.com/main">Main</a>'
    ].join('');
    expect(discoverFeedAnchors(html, PAGE).sameSite).toEqual([
      'https://example.com/feeds/posts/default',
      'https://example.com/news?format=rss',
      'https://example.com/?feed=rss2',
      'https://feeds.example.com/main'
    ]);
  });

  it('reads a label that only an icon button carries', () => {
    const html = '<a href="/syndicate" aria-label="RSS"><svg></svg></a><a href="/p/x" title="Atom feed"></a>';
    expect(discoverFeedAnchors(html, PAGE).sameSite).toEqual(['https://example.com/syndicate', 'https://example.com/p/x']);
  });

  it('puts an address-and-label match ahead of one that has only a label, and keeps the first four same-site links', () => {
    const html = [
      '<a href="/a">RSS</a><a href="/b">RSS</a><a href="/c">RSS</a><a href="/d">RSS</a>',
      '<a href="/e">RSS</a><a href="/rss">RSS</a>'
    ].join('');
    const { sameSite } = discoverFeedAnchors(html, PAGE);
    expect(sameSite).toHaveLength(4);
    expect(sameSite[0]).toBe('https://example.com/rss');
  });

  it('keeps links to other sites apart, at most two', () => {
    const html = [
      '<a href="https://other.org/rss">RSS</a>',
      '<a href="https://third.org/feed">RSS</a>',
      '<a href="https://fourth.org/atom.xml">Atom</a>',
      '<a href="https://blog.example.com/feed">Blog</a>',
      '<a href="https://www.example.com/rss">RSS</a>'
    ].join('');
    const found = discoverFeedAnchors(html, PAGE);
    expect(found.crossSite).toHaveLength(2);
    expect(found.sameSite).toEqual(['https://www.example.com/rss', 'https://blog.example.com/feed']);
  });

});

describe('feed links the page body must not offer', () => {
  it('ignores links that only look related', () => {
    const html = [
      '<a href="/sitemap.xml">Sitemap</a>',
      '<a href="/faq/feedback/">Feedback</a>',
      '<a href="/newsletter">邮件订阅</a>',
      '<a href="/pricing">订阅计划</a>',
      '<a href="/home">News Feed</a>',
      '<a href="/comments/feed/">RSS</a>',
      '<a href="mailto:rss@example.com">RSS</a>',
      '<a href="javascript:void(0)">RSS</a>',
      '<a href="#rss">RSS</a>',
      '<a href="/long">Read our very long article about how RSS changed everything</a>'
    ].join('');
    expect(discoverFeedAnchors(html, PAGE)).toEqual({ crossSite: [], sameSite: [] });
  });

  it('ignores links in scripts, styles and comments', () => {
    const html = '<script>var x = \'<a href="/rss">RSS</a>\';</script><style>a{}</style><!-- <a href="/atom">Atom</a> -->';
    expect(discoverFeedAnchors(html, PAGE)).toEqual({ crossSite: [], sameSite: [] });
  });

  it('lists an address once and never the page itself', () => {
    const html = '<a href="/news/">RSS</a><a href="/rss#top">RSS</a><a href="/rss">RSS</a>';
    expect(discoverFeedAnchors(html, PAGE).sameSite).toEqual(['https://example.com/rss']);
  });

  it('comes with the page result next to the declared feeds', () => {
    const html = '<head><link rel="alternate" type="application/rss+xml" href="/declared.xml"></head><a href="/rss">RSS</a>';
    const result = processFeedResponse({ bytes: new TextEncoder().encode(html), contentType: 'text/html', url: PAGE });
    expect(result).toEqual({
      anchors: { crossSite: [], sameSite: ['https://example.com/rss'] },
      candidates: ['https://example.com/declared.xml'],
      kind: 'page',
      web: { lists: [], title: '' }
    });
  });
});
