import path from 'node:path';

import Database from 'better-sqlite3';

import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema';
import { feedBodyHash } from '../../lib/core/feed/feedSyncPayloads';
import { feedTopicNodeIdFor } from '../../lib/core/feed/feedTopicId';

// Newest first within each source; titles and summaries vary in length so row layout can be judged.
const SOURCES: { group: string | null; id: string; posts: [title: string, summary: string][]; title: string }[] = [
  { id: 'design-notes', title: 'Design Notes', group: 'Design', posts: [
    ['Small targets, big thumbs', 'Why a 36px hit area still feels cramped when the row next to it does something else.'],
    ['The quiet top bar', 'Three icons are a toolbar. Five are a puzzle. A short case for moving filters out of the content.'],
    ['On unread dots', 'A dot should reserve its space whether or not it shows, so nothing jumps when a post is read.'],
    ['A very long headline about typography that keeps going to show how a title wraps onto its second line and then gets cut',
      'Line clamping hides the problem until a real feed arrives with real headlines.']
  ] },
  { id: 'type-weekly', title: '字体周刊', group: 'Design', posts: [
    ['中文标题换行时，标点不该落在行首', '从避头尾规则说起，聊聊窄屏上两行标题怎样排得稳当。'],
    ['灰度层级：标题、摘要、来源', '三层文字只靠字号分不开时，颜色该退几步。'],
    ['短标题', '']
  ] },
  { id: 'slow-reading', title: '慢阅读', group: '阅读与记忆', posts: [
    ['间隔重复不是打卡', '复习计划服务于理解。把它当任务清单，很快就会只剩下完成的压力。'],
    ['摘录之后呢', '划线很容易，难的是三个月后还能说出当时为什么划它。这篇给出一个简单的回看办法，并附上几个常见的失败例子。'],
    ['一篇文章读两遍', '第一遍看结构，第二遍只看让你停下来的地方。']
  ] },
  { id: 'memory-lab', title: 'Memory Lab', group: '阅读与记忆', posts: [
    ['Retrieval beats rereading', 'A short summary of the testing effect and what it means for daily review queues.'],
    ['Forgetting curves in practice', 'Real review logs are noisier than the textbook curve.']
  ] },
  { id: 'dev-log', title: 'Local-first Dev Log', group: null, posts: [
    ['Sync without a server', 'Two devices, one library, and the conflicts nobody warns you about.'],
    ['SQLite as an application file format', 'Attach a second database and keep disposable data out of backups.']
  ] },
  { id: 'morning-brief', title: '早间简报', group: null, posts: [
    ['今天值得读的三件事', '一条产品更新、一篇长访谈，还有一张很好看的地图。'],
    ['周末书单', '五本短书，适合通勤路上读完。']
  ] }
];

const TABLES = ['feed_item_state', 'feed_item_progress', 'feed_items', 'feed_item_dedup', 'feed_sources'];
const HOUR = 3_600_000;

/** Fills the sandbox's Feed sidecar once; a reset restores the same subscriptions and posts. */
export function seedSandboxFeed(databaseFile: string, reset: boolean) {
  // Not `fileMustExist`: ATTACH inherits the open flags and could not create the sidecar.
  const database = new Database(databaseFile);
  try {
    insertSandboxFeed(database, databaseFile, reset);
  } finally {
    database.close();
  }
}

function insertSandboxFeed(database: Database.Database, databaseFile: string, reset: boolean) {
  ensureFeedSidecar(database, path.join(path.dirname(databaseFile), FEED_SIDECAR_FILE_NAME));
  database.transaction(() => {
    if (reset) for (const table of TABLES) database.prepare(`DELETE FROM feed.${table}`).run();
    if (database.prepare('SELECT 1 FROM feed.feed_sources LIMIT 1').get()) return;
    const addSource = database.prepare(`INSERT INTO feed.feed_sources (id, title, group_name, url_fingerprint, fetcher_device_name)
      VALUES (?, ?, ?, ?, 'Sandbox')`);
    const addItem = database.prepare(`INSERT INTO feed.feed_items (id, source_id, url, title, site_name, published_at, summary,
      content, content_kind, word_count, fetched_at, updated_at, sort_at, topic_node_id, body_hash, dedup_key)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'full', ?, ?, ?, ?, ?, ?, ?)`);
    const markRead = database.prepare('INSERT INTO feed.feed_item_state (item_id, is_read, read_changed_at) VALUES (?, 1, ?)');
    const now = Date.now();
    let index = 0;
    for (const source of SOURCES) {
      addSource.run(`sandbox-feed-${source.id}`, source.title, source.group, source.id);
      source.posts.forEach(([title, summary], position) => {
        const id = `sandbox-post-${source.id}-${position + 1}`;
        const at = new Date(now - (position * 26 + (index % 7) + 1) * HOUR).toISOString();
        const content = `${summary || title}\n\nA sample post for reading in the sandbox.`;
        addItem.run(id, `sandbox-feed-${source.id}`, `https://example.com/${source.id}/${position + 1}`, title, source.title, at,
          summary || null, content, 40, at, at, at, feedTopicNodeIdFor(id), feedBodyHash(content), id);
        if (index % 4 === 3) markRead.run(id, at);
        index += 1;
      });
    }
  })();
}
