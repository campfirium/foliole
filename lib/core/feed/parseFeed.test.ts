// @vitest-environment node

import { describe, expect, it } from 'vitest';

import { decodeFeedBytes, feedItemDedupKey, normalizeFeedItem, normalizeFeedLink } from './normalizeFeedItem.js';
import { discoverFeedLinks, FeedParseError, parseFeed } from './parseFeed.js';
import { processFeedResponse } from './processFeedResponse.js';
import { feedHtmlToMarkdown, sanitizeFeedUrl } from './sanitizeFeedHtml.js';

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel>
  <title>Example &amp; Co</title>
  <link>https://example.com/</link>
  <item>
    <title>First post</title>
    <link>https://example.com/posts/1?utm_source=rss</link>
    <guid isPermaLink="false">post-1</guid>
    <pubDate>Tue, 10 Jun 2025 04:00:00 GMT</pubDate>
    <dc:creator>Ada</dc:creator>
    <description>&lt;p&gt;Short &lt;b&gt;teaser&lt;/b&gt;&lt;/p&gt;</description>
    <content:encoded><![CDATA[<p>Full <a href="/about">body</a> text.</p><img src="img/a.png" alt="A">]]></content:encoded>
  </item>
  <item>
    <title>No guid</title>
    <link>https://example.com/posts/2/</link>
    <description>Only a description</description>
  </item>
</channel>
</rss>`;

const ATOM = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title type="text">Atom site</title>
  <link rel="self" href="https://atom.example/feed.xml"/>
  <link href="https://atom.example/"/>
  <entry>
    <id>tag:atom.example,2025:1</id>
    <title type="html">Entry &lt;em&gt;one&lt;/em&gt;</title>
    <link rel="alternate" href="https://atom.example/1"/>
    <author><name>Bob</name></author>
    <published>2025-06-01T10:00:00Z</published>
    <updated>2025-06-02T10:00:00Z</updated>
    <summary>Plain summary</summary>
    <content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>XHTML <strong>body</strong></p></div></content>
  </entry>
</feed>`;

describe('parseFeed', () => {
  it('reads RSS 2.0 items with content:encoded as the dedicated body', () => {
    const feed = parseFeed(RSS);
    expect(feed.format).toBe('rss');
    expect(feed.title).toBe('Example & Co');
    expect(feed.siteUrl).toBe('https://example.com/');
    expect(feed.items).toHaveLength(2);
    const [first, second] = feed.items;
    expect(first).toMatchObject({
      guid: 'post-1',
      url: 'https://example.com/posts/1?utm_source=rss',
      title: 'First post',
      author: 'Ada',
      publishedAt: '2025-06-10T04:00:00.000Z',
      summaryHtml: '<p>Short <b>teaser</b></p>',
      contentIsDedicated: true
    });
    expect(first!.contentHtml).toContain('<a href="/about">body</a>');
    expect(second).toMatchObject({ guid: null, contentHtml: 'Only a description', contentIsDedicated: false });
  });

  it('reads Atom entries including xhtml content and html titles', () => {
    const feed = parseFeed(ATOM);
    expect(feed.format).toBe('atom');
    expect(feed.siteUrl).toBe('https://atom.example/');
    const entry = feed.items[0]!;
    expect(entry).toMatchObject({
      guid: 'tag:atom.example,2025:1',
      url: 'https://atom.example/1',
      title: 'Entry one',
      author: 'Bob',
      publishedAt: '2025-06-01T10:00:00.000Z',
      updatedAt: '2025-06-02T10:00:00.000Z',
      summaryHtml: 'Plain summary',
      contentIsDedicated: true
    });
    expect(entry.contentHtml).toContain('<strong>body</strong>');
  });

});

describe('parseFeed other formats and hostile input', () => {
  it('reads RSS 1.0 (RDF) and JSON Feed', () => {
    const rdf = parseFeed(`<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/">
      <channel rdf:about="https://r.example/"><title>RDF</title><link>https://r.example/</link></channel>
      <item rdf:about="https://r.example/a"><title>A</title><link>https://r.example/a</link><dc:date>2025-01-02</dc:date></item>
    </rdf:RDF>`);
    expect(rdf.format).toBe('rdf');
    expect(rdf.items[0]).toMatchObject({ guid: 'https://r.example/a', url: 'https://r.example/a', title: 'A' });

    const json = parseFeed(JSON.stringify({
      version: 'https://jsonfeed.org/version/1.1',
      title: 'JSON',
      home_page_url: 'https://j.example/',
      items: [{ id: 7, url: 'https://j.example/7', title: 'Seven', content_text: 'Hello <world>', authors: [{ name: 'Cy' }] }]
    }));
    expect(json.format).toBe('json');
    expect(json.items[0]).toMatchObject({ guid: '7', author: 'Cy', contentHtml: 'Hello &lt;world&gt;' });
  });

  it('tolerates malformed XML without throwing on unclosed or stray tags', () => {
    const feed = parseFeed('<rss><channel><title>Broken</title><item><title>One</title></bogus><link>https://b.example/1</link></item><item><title>Two');
    expect(feed.items.map((item) => item.title)).toEqual(['One', 'Two']);
    expect(feed.items[0]!.url).toBe('https://b.example/1');
  });

  it('never expands DTD entities (billion laughs stays literal)', () => {
    const lol = `<?xml version="1.0"?>
<!DOCTYPE rss [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;"><!ENTITY xxe SYSTEM "file:///etc/passwd">]>
<rss><channel><title>&lol2;</title><item><title>&xxe;</title><guid>x</guid></item></channel></rss>`;
    const feed = parseFeed(lol);
    expect(feed.title).toBe('&lol2;');
    expect(feed.items[0]!.title).toBe('&xxe;');
  });

  it('rejects non-feed responses', () => {
    expect(() => parseFeed('<html><body>hi</body></html>')).toThrow(FeedParseError);
    expect(() => parseFeed('not xml')).toThrow(FeedParseError);
  });
});

describe('feed sanitization', () => {
  it('drops scripts, iframes, forms, comments and hidden elements', () => {
    const markdown = feedHtmlToMarkdown(`<p>Visible</p><!-- secret --><script>alert(1)</script>
      <iframe src="https://evil.example"></iframe><form><input value="x"></form>
      <p hidden>hidden attr</p><p style="display: none">css hidden</p><p aria-hidden="true">aria hidden</p>
      <object data="x.swf"></object><embed src="x.swf">`, 'https://example.com/a');
    expect(markdown).toBe('Visible');
  });

  it('keeps KaTeX formulas as TeX', () => {
    const markdown = feedHtmlToMarkdown('<p>Let <span class="katex"><span class="katex-mathml"><math><semantics><mi>x</mi>'
      + '<annotation encoding="application/x-tex">x_1</annotation></semantics></math></span>'
      + '<span class="katex-html" aria-hidden="true">x1</span></span> vary.</p>', 'https://example.com/a');
    expect(markdown).toBe('Let $x_1$ vary.');
  });

  it('keeps only http(s)/mailto links and http(s) images, rejecting data: and junk', () => {
    const markdown = feedHtmlToMarkdown(`<p><a href="javascript:alert(1)">js</a> <a href="mailto:a@b.c">mail</a>
      <a href="/rel">rel</a> <a href="http://[bad">bad</a> <a href="file:///etc/passwd">file</a></p>
      <img src="data:image/png;base64,AAAA" alt="data"><img src="pic.png" alt="ok"><img src="ftp://x/y.png" alt="ftp">`,
    'https://example.com/posts/1');
    expect(markdown).toContain('js [mail](mailto:a@b.c)');
    expect(markdown).toContain('[rel](https://example.com/rel)');
    expect(markdown).toContain('![ok](https://example.com/posts/pic.png)');
    expect(markdown).not.toMatch(/javascript:|data:|file:|ftp:|\[bad\]\(/);
  });

  it('does not complete relative URLs when the base is not http(s)', () => {
    expect(sanitizeFeedUrl('/a', 'file:///tmp/x', 'link')).toBeNull();
    expect(sanitizeFeedUrl('/a', null, 'link')).toBeNull();
    expect(sanitizeFeedUrl('mailto:x@y.z', null, 'image')).toBeNull();
  });
});

describe('feed item normalization', () => {
  it('builds dedup keys from guid, else a normalized link', () => {
    expect(feedItemDedupKey({ guid: 'g', url: 'https://x' })).toBe('guid:g');
    expect(feedItemDedupKey({ guid: null, url: 'http://www.Example.com/a/?utm_medium=x&id=3#top' }))
      .toBe('link:example.com/a?id=3');
    expect(normalizeFeedLink('https://example.com/a/')).toBe(normalizeFeedLink('http://www.example.com/a'));
    expect(feedItemDedupKey({ guid: null, url: null })).toBeNull();
  });

  it('produces Markdown content, a plain summary, cover and content kind', () => {
    const [first, second] = parseFeed(RSS).items;
    const full = normalizeFeedItem(first!, 'https://example.com/feed.xml')!;
    expect(full).toMatchObject({
      dedupKey: 'guid:post-1',
      url: 'https://example.com/posts/1?utm_source=rss',
      summary: 'Short teaser',
      imageUrl: 'https://example.com/posts/img/a.png',
      contentKind: 'full'
    });
    expect(full.content).toContain('[body](https://example.com/about)');
    expect(full.wordCount).toBe(3);
    const summaryOnly = normalizeFeedItem(second!, 'https://example.com/feed.xml')!;
    expect(summaryOnly).toMatchObject({ dedupKey: 'link:example.com/posts/2', contentKind: 'summary', summary: 'Only a description' });
  });

  it('counts CJK characters individually', () => {
    const item = normalizeFeedItem({
      guid: 'c', url: null, title: '', author: null, categories: [], publishedAt: null, updatedAt: null,
      summaryHtml: null, contentHtml: '<p>你好世界 hello world</p>', contentIsDedicated: false, imageUrl: null
    }, 'https://c.example/feed')!;
    expect(item.wordCount).toBe(6);
    expect(item.title).toBe('你好世界 hello world');
  });
});

describe('feed decoding and discovery', () => {
  it('honors the XML declaration encoding (GBK) and the HTTP charset', () => {
    const gbkTitle = new Uint8Array([0xd6, 0xd0, 0xce, 0xc4]); // 中文
    const prefix = new TextEncoder().encode('<?xml version="1.0" encoding="GBK"?><rss><channel><title>');
    const suffix = new TextEncoder().encode('</title></channel></rss>');
    const bytes = new Uint8Array([...prefix, ...gbkTitle, ...suffix]);
    expect(parseFeed(decodeFeedBytes(bytes)).title).toBe('中文');
    const noDecl = new Uint8Array([...new TextEncoder().encode('<rss><channel><title>'), ...gbkTitle, ...suffix]);
    expect(parseFeed(decodeFeedBytes(noDecl, 'application/rss+xml; charset=gbk')).title).toBe('中文');
  });

  it('discovers alternate feed links in HTML pages', () => {
    const html = `<head><link rel="stylesheet" href="/s.css">
      <link rel="alternate" type="application/atom+xml" href="/feed.atom">
      <link rel="alternate" type="application/rss+xml" href="https://example.com/rss?a=1&amp;b=2">
      <link rel="alternate" type="text/html" href="/fr"></head>`;
    expect(discoverFeedLinks(html, 'https://example.com/blog/')).toEqual([
      'https://example.com/feed.atom',
      'https://example.com/rss?a=1&b=2'
    ]);
  });
});

describe('older pages', () => {
  const read = (xml: string, url = 'https://example.com/feed/') =>
    processFeedResponse({ bytes: new TextEncoder().encode(xml), contentType: 'application/xml', url });

  it('follows an Atom next or prev-archive link, resolved against the feed address', () => {
    const atom = (link: string) => `<feed xmlns="http://www.w3.org/2005/Atom"><title>A</title>${link}</feed>`;
    expect(read(atom('<link rel="next" href="?page=2"/>'))).toMatchObject({ pagination: { kind: 'link', url: 'https://example.com/feed/?page=2' } });
    expect(read(atom('<link rel="prev-archive" href="https://example.com/archive/1"/>')))
      .toMatchObject({ pagination: { kind: 'link', url: 'https://example.com/archive/1' } });
    expect(read(atom('<link rel="alternate" href="https://example.com/"/>'))).toMatchObject({ pagination: null });
  });

  it('reads atom:link inside an RSS channel, and pages WordPress feeds without one', () => {
    const rss = (inner: string) => `<rss version="2.0"><channel><title>R</title>${inner}</channel></rss>`;
    expect(read(rss('<atom:link rel="next" href="https://example.com/feed/?page=2"/>')))
      .toMatchObject({ pagination: { kind: 'link', url: 'https://example.com/feed/?page=2' } });
    expect(read(rss('<generator>https://wordpress.org/?v=6.7.1</generator>'))).toMatchObject({ pagination: { kind: 'wordpress' } });
    expect(read(rss('<generator>Hugo</generator>'))).toMatchObject({ pagination: null });
  });
});

describe('authors and categories', () => {
  it('keeps every author and category of an RSS item, once each', () => {
    const feed = parseFeed(`<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>T</title>
      <item><title>A</title><link>https://e.com/a</link><dc:creator>Ada</dc:creator><dc:creator>Bo</dc:creator><dc:creator>Ada</dc:creator>
      <category>News</category><category> news </category><category>Rust  lang</category></item></channel></rss>`);
    expect(feed.items[0]).toMatchObject({ author: 'Ada, Bo', categories: ['News', 'Rust lang'] });
  });

  it('keeps every author and category term of an Atom entry', () => {
    const feed = parseFeed(`<feed xmlns="http://www.w3.org/2005/Atom"><title>T</title>
      <entry><id>1</id><title>A</title><link href="https://e.com/a"/><author><name>Ada</name></author><author><name>Bo</name></author>
      <category term="tech"/><category term="x" label="Label X"/></entry></feed>`);
    expect(feed.items[0]).toMatchObject({ author: 'Ada, Bo', categories: ['tech', 'Label X'] });
  });

  it('keeps every author and tag of a JSON Feed item, and none when absent', () => {
    const feed = parseFeed(JSON.stringify({ version: 'https://jsonfeed.org/version/1.1', title: 'T', items: [
      { id: '1', url: 'https://e.com/a', content_text: 'x', authors: [{ name: 'Ada' }, { name: 'Bo' }], tags: ['a', 7, 'b'] },
      { id: '2', url: 'https://e.com/b', content_text: 'y' }
    ] }));
    expect(feed.items[0]).toMatchObject({ author: 'Ada, Bo', categories: ['a', 'b'] });
    expect(feed.items[1]).toMatchObject({ author: null, categories: [] });
  });
});
