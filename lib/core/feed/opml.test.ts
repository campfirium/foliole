import { describe, expect, it } from 'vitest';

import { buildOpml, OpmlParseError, parseOpml } from './opml.js';

const SAMPLE = `<?xml version="1.0"?>
<opml version="1.0"><head><title>Reader export</title></head><body>
  <outline text="Loose" type="rss" xmlUrl="https://loose.example/feed" htmlUrl="https://loose.example/"/>
  <outline text="Tech">
    <outline title="Blog A" type="rss" xmlUrl="https://a.example/rss"/>
    <outline text="Nested">
      <outline text="Blog B" xmlUrl="https://b.example/atom.xml"/>
    </outline>
    <outline text="Duplicate" xmlUrl="https://a.example/rss"/>
  </outline>
  <outline text="Gopher" xmlUrl="gopher://old.example/feed"/>
  <outline xmlUrl="https://untitled.example/feed"/>
</body></opml>`;

describe('parseOpml', () => {
  it('reads feeds with their outermost folder, dropping duplicates and non-http addresses', () => {
    expect(parseOpml(SAMPLE)).toEqual([
      { feedUrl: 'https://loose.example/feed', groupName: null, siteUrl: 'https://loose.example/', title: 'Loose' },
      { feedUrl: 'https://a.example/rss', groupName: 'Tech', siteUrl: null, title: 'Blog A' },
      { feedUrl: 'https://b.example/atom.xml', groupName: 'Tech', siteUrl: null, title: 'Blog B' },
      { feedUrl: 'https://untitled.example/feed', groupName: null, siteUrl: null, title: 'untitled.example' }
    ]);
  });

  it('rejects files that are not OPML', () => {
    expect(() => parseOpml('<html><body>hi</body></html>')).toThrow(OpmlParseError);
    expect(() => parseOpml('not xml at all <<<')).toThrow(OpmlParseError);
  });
});

describe('buildOpml', () => {
  it('writes one folder per group and reads back to the same subscriptions', () => {
    const subscriptions = [
      { feedUrl: 'https://a.example/rss', groupName: 'Tech & Code', siteUrl: 'https://a.example/', title: 'A "quoted" <blog>' },
      { feedUrl: 'https://b.example/feed', groupName: null, siteUrl: null, title: 'B' }
    ];
    const xml = buildOpml(subscriptions, { createdAt: '2026-12-08T00:00:00.000Z' });
    expect(xml).toContain('<outline text="Tech &amp; Code" title="Tech &amp; Code">');
    expect(parseOpml(xml)).toEqual([
      { feedUrl: 'https://b.example/feed', groupName: null, siteUrl: null, title: 'B' },
      { feedUrl: 'https://a.example/rss', groupName: 'Tech & Code', siteUrl: 'https://a.example/', title: 'A "quoted" <blog>' }
    ]);
  });
});
