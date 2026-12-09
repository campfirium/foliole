// @vitest-environment node
import { expect, it } from 'vitest';

import { formatFeedTopicContent, saveFeedItemToLibrary } from '../../lib/core/feed/feedLibrarySave.js';
import type { FeedItem } from '../../lib/core/feed/feedStore.js';
import { feedTopicNodeIdFor } from '../../lib/core/feed/feedTopicId.js';
import { openNodeSqliteFixture } from '../database/nodeSqliteFixture.testSupport.js';

const NOW = '2026-12-08T00:00:00.000Z';

function feedItem(overrides: Partial<FeedItem> = {}): FeedItem {
  const id = overrides.id ?? 'item-1';
  return {
    author: 'Ann',
    content: '# Inner heading\n\nBody text.',
    contentKind: 'full',
    fetchedAt: NOW,
    id,
    imageUrl: null,
    isIgnored: false,
    isRead: true,
    libraryState: 'none',
    publishedAt: '2026-12-01T00:00:00.000Z',
    siteName: 'Example',
    sourceId: 'source-1',
    summary: 'Short summary',
    title: 'A post',
    topicNodeId: feedTopicNodeIdFor(id),
    updatedAt: NOW,
    url: 'https://example.com/a-post',
    wordCount: 2,
    ...overrides
  };
}

function openLibrary() {
  const fixture = openNodeSqliteFixture();
  fixture.sqlite.exec(`INSERT INTO nodes (id, parent_id, kind, title, is_title_manual, hide_title_heading, content,
    created_at, updated_at) VALUES ('special-inbox', NULL, 'folder', 'Inbox', 1, 0, '', '${NOW}', '${NOW}')`);
  return fixture;
}

function node(sqlite: ReturnType<typeof openLibrary>['sqlite'], id: string) {
  return sqlite.prepare('SELECT id, parent_id, kind, title, content, deleted_at FROM nodes WHERE id = ?').get(id) as
    { content: string; deleted_at: string | null; kind: string; parent_id: string; title: string } | undefined;
}

it('saves a post as an Inbox Topic under its deterministic id, and saving again changes nothing', async () => {
  const { port, sqlite } = openLibrary();
  const item = feedItem();
  expect(await saveFeedItemToLibrary(port, { hostName: 'test-host', item, now: NOW }))
    .toEqual({ nodeId: item.topicNodeId, status: 'created' });
  expect(node(sqlite, item.topicNodeId)).toMatchObject({ kind: 'topic', parent_id: 'special-inbox', title: 'A post' });
  const versions = sqlite.prepare('SELECT COUNT(*) AS count FROM node_sync_versions WHERE object_id = ?');
  expect(versions.get(item.topicNodeId)).toEqual({ count: 1 });

  expect(await saveFeedItemToLibrary(port, { hostName: 'test-host', item, now: NOW }))
    .toEqual({ nodeId: item.topicNodeId, status: 'already_saved' });
  expect(versions.get(item.topicNodeId)).toEqual({ count: 1 });
  expect(sqlite.prepare("SELECT COUNT(*) AS count FROM nodes WHERE kind = 'topic'").get()).toEqual({ count: 1 });
});

it('writes the Readwise header keys and keeps the post title as the only top heading', () => {
  const content = formatFeedTopicContent(feedItem());
  expect(content).toContain('category: rss');
  expect(content).toContain('source_url: https://example.com/a-post');
  expect(content).toContain('published_at: 2026-12-01T00:00:00.000Z');
  expect(content).toContain('# A post\n\n## Inner heading');
});

it('keeps where the post came from: site home page and whether it is the full text', () => {
  const content = formatFeedTopicContent(feedItem({ contentKind: 'summary', siteUrl: 'https://example.com/' }));
  expect(content).toContain('site_name: Example');
  expect(content).toContain('site_url: https://example.com/');
  expect(content).toContain('content_kind: summary');
  expect(formatFeedTopicContent(feedItem())).not.toContain('site_url');
  expect(formatFeedTopicContent(feedItem())).not.toContain('tags');
  expect(formatFeedTopicContent(feedItem({ tags: ['news', 'Rust lang'] }))).toContain('tags:\n  - news\n  - Rust lang');
});

it('brings a trashed Topic back instead of creating another', async () => {
  const { port, sqlite } = openLibrary();
  const item = feedItem();
  await saveFeedItemToLibrary(port, { hostName: 'test-host', item, now: NOW });
  sqlite.prepare("UPDATE nodes SET deleted_at = '2026-12-08T01:00:00.000Z' WHERE id = ?").run(item.topicNodeId);
  expect(await saveFeedItemToLibrary(port, { hostName: 'test-host', item, now: '2026-12-08T02:00:00.000Z' }))
    .toEqual({ nodeId: item.topicNodeId, status: 'restored' });
  expect(node(sqlite, item.topicNodeId)).toMatchObject({ deleted_at: null, parent_id: 'special-inbox' });
});

it('opens the Readwise import of the same article instead of saving it twice', async () => {
  const { port, sqlite } = openLibrary();
  sqlite.exec(`INSERT INTO nodes (id, parent_id, kind, title, is_title_manual, hide_title_heading, content, created_at,
    updated_at) VALUES ('node-readwise-1', 'special-inbox', 'topic', 'A post', 1, 0, 'Body', '${NOW}', '${NOW}')`);
  sqlite.exec(`INSERT INTO import_sources (source_fingerprint, provider, source_kind, source_name, source_locator,
    first_imported_at, last_imported_at, last_content_fingerprint, latest_node_id, remote_provider, remote_import_state_json)
    VALUES ('fp-1', 'readwise', 'html', 'A post.html', 'readwise://document/1', '${NOW}', '${NOW}', 'c', 'node-readwise-1',
    'readwise', '{"metadata":{"sourceUrl":"https://example.com/a-post/"}}')`);
  const item = feedItem({ url: 'https://example.com/a-post#comments' });
  expect(await saveFeedItemToLibrary(port, { hostName: 'test-host', item, now: NOW }))
    .toEqual({ nodeId: 'node-readwise-1', status: 'already_in_library' });
  expect(node(sqlite, item.topicNodeId)).toBeUndefined();
});

it('saves the text alone when no localized body is given, leaving image links remote', async () => {
  const { port, sqlite } = openLibrary();
  const item = feedItem({ content: 'Before.\n\n![chart](https://cdn.example.com/chart.png)\n\nAfter.' });
  // A save made for an annotation passes no localized body, so nothing downloads before it returns.
  expect(await saveFeedItemToLibrary(port, { hostName: 'test-host', item, now: NOW }))
    .toEqual({ nodeId: item.topicNodeId, status: 'created' });
  expect(node(sqlite, item.topicNodeId)?.content).toContain('![chart](https://cdn.example.com/chart.png)');
});
