// @vitest-environment node
import { expect, it } from 'vitest';

import { canonicalWebLinkSource, findWebLinkLibraryTopic, planWebLinkTopicRestore } from '../../lib/core/import/webLinkLibraryMatch.js';
import { openNodeSqliteFixture } from '../database/nodeSqliteFixture.testSupport.js';

const NOW = '2026-12-17T00:00:00.000Z';

function openLibrary() {
  const fixture = openNodeSqliteFixture();
  const { sqlite } = fixture;
  const insertNode = sqlite.prepare(`INSERT INTO nodes (id, parent_id, kind, title, is_title_manual, hide_title_heading, content,
    created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, 1, 0, '', ?, ?, ?)`);
  insertNode.run('special-inbox', null, 'folder', 'Inbox', NOW, NOW, null);
  const importSource = sqlite.prepare(`INSERT INTO import_sources (source_fingerprint, provider, source_kind, source_name, source_locator,
    first_imported_at, last_imported_at, last_content_fingerprint, latest_node_id) VALUES (?, 'desktop_text_file', ?, ?, ?, ?, ?, 'c', ?)`);
  return {
    ...fixture,
    imported(nodeId: string, kind: string, locator: string, deletedAt: string | null = null) {
      insertNode.run(nodeId, 'special-inbox', 'topic', nodeId, NOW, NOW, deletedAt);
      importSource.run(`fp-${nodeId}`, kind, nodeId, locator, NOW, NOW, nodeId);
    }
  };
}

it('records one source address for every form of the same page', () => {
  expect(canonicalWebLinkSource('https://export.arxiv.org/pdf/2312.00752.pdf')).toBe('https://arxiv.org/abs/2312.00752');
  expect(canonicalWebLinkSource('https://arxiv.org/html/2312.00752v2/')).toBe('https://arxiv.org/abs/2312.00752v2');
  expect(canonicalWebLinkSource('https://blog.example/p?id=7&utm_source=x&spm=a.b#comments')).toBe('https://blog.example/p?id=7');
});

it('finds the Topic imported from the same page, whatever form the link takes', async () => {
  const library = openLibrary();
  library.imported('node-paper', 'html', 'https://arxiv.org/abs/2312.00752');
  library.imported('node-post', 'html', 'https://blog.example/p?id=7');

  await expect(findWebLinkLibraryTopic(library.port, 'https://arxiv.org/pdf/2312.00752.pdf')).resolves.toEqual({ deleted: false, nodeId: 'node-paper' });
  await expect(findWebLinkLibraryTopic(library.port, 'https://blog.example/p?id=7&utm_medium=social#top')).resolves.toEqual({ deleted: false, nodeId: 'node-post' });
  await expect(findWebLinkLibraryTopic(library.port, 'https://blog.example/p?id=8')).resolves.toBeNull();
});

it('does not take a link note left by a failed fetch for the page', async () => {
  const library = openLibrary();
  library.imported('node-note', 'text', 'https://blog.example/walled');
  await expect(findWebLinkLibraryTopic(library.port, 'https://blog.example/walled')).resolves.toBeNull();
});

it('finds a post saved from a feed', async () => {
  const library = openLibrary();
  library.sqlite.exec("ATTACH DATABASE ':memory:' AS feed");
  library.sqlite.exec('CREATE TABLE feed.feed_items (id TEXT PRIMARY KEY, url TEXT, topic_node_id TEXT)');
  library.sqlite.prepare(`INSERT INTO nodes (id, parent_id, kind, title, is_title_manual, hide_title_heading, content, created_at, updated_at)
    VALUES ('node-feed', 'special-inbox', 'topic', 'Post', 1, 0, '', ?, ?)`).run(NOW, NOW);
  library.sqlite.prepare("INSERT INTO feed.feed_items VALUES ('item-1', 'https://news.example/a/', 'node-feed')").run();

  await expect(findWebLinkLibraryTopic(library.port, 'https://news.example/a?utm_source=rss')).resolves.toEqual({ deleted: false, nodeId: 'node-feed' });
});

it('prefers a live Topic, and readies a trashed one for the Inbox when its folder is gone', async () => {
  const library = openLibrary();
  library.imported('node-old', 'html', 'https://blog.example/p', '2026-12-01T00:00:00.000Z');
  await expect(findWebLinkLibraryTopic(library.port, 'https://blog.example/p')).resolves.toEqual({ deleted: true, nodeId: 'node-old' });
  library.sqlite.prepare(`INSERT INTO nodes (id, parent_id, kind, title, is_title_manual, hide_title_heading, content, created_at, updated_at, deleted_at)
    VALUES ('folder-gone', NULL, 'folder', 'Gone', 1, 0, '', ?, ?, ?)`).run(NOW, NOW, NOW);
  library.sqlite.prepare("UPDATE nodes SET parent_id = 'folder-gone' WHERE id = 'node-old'").run();

  await expect(planWebLinkTopicRestore(library.port, 'node-old', 'test-host', NOW)).resolves.toEqual(['node-old']);
  expect(library.sqlite.prepare('SELECT parent_id, deleted_at FROM nodes WHERE id = ?').get('node-old'))
    .toEqual({ deleted_at: '2026-12-01T00:00:00.000Z', parent_id: 'special-inbox' });

  library.imported('node-new', 'html', 'https://blog.example/p/', '2026-12-02T00:00:00.000Z');
  library.sqlite.prepare("UPDATE nodes SET deleted_at = '2026-12-03T00:00:00.000Z' WHERE id = 'node-old'").run();
  library.sqlite.prepare('UPDATE nodes SET deleted_at = NULL WHERE id = ?').run('node-new');
  await expect(findWebLinkLibraryTopic(library.port, 'https://blog.example/p')).resolves.toEqual({ deleted: false, nodeId: 'node-new' });
});
