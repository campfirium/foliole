// @vitest-environment node
import { DatabaseSync } from 'node:sqlite';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { DESKTOP_FRESH_SCHEMA_STATEMENTS } from '../../lib/core/database/desktopFreshSchemaStatements.js';
import type { DatabaseDriver } from '../../lib/core/database/driver.js';

import { createBetterSqlite3Driver } from './betterSqlite3Driver.js';
import { loadFolderListImages } from './folderListViews.js';

let db: DatabaseSync;
let driver: DatabaseDriver;

vi.mock('./connection.js', () => ({
  openDatabaseConnection: () => ({ driver }),
  registerDatabaseConnectionCleanup: vi.fn(),
  registerDatabaseConnectionReady: vi.fn()
}));

const now = '2026-12-18T00:00:00.000Z';
const cover = `asset://${'a'.repeat(64)}.jpg`;
const diagram = 'https://example.com/diagram.png';

function insert(id: string, kind: string, parentId: string | null, content: string, deletedAt: string | null = null) {
  db.prepare(`INSERT INTO nodes (id, title, kind, content, parent_id, deleted_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, id, kind, content, parentId, deletedAt, now, now);
}

beforeEach(() => {
  db = new DatabaseSync(':memory:');
  driver = createBetterSqlite3Driver({ prepare: db.prepare.bind(db) } as unknown as Parameters<typeof createBetterSqlite3Driver>[0]);
  for (const sql of DESKTOP_FRESH_SCHEMA_STATEMENTS) db.exec(sql);
  insert('books', 'folder', null, '');
  insert('book', 'topic', 'books', `# Book\n\n![Cover](${cover})\n\n![Later](${diagram})`);
  insert('part', 'topic', 'book', '# Part');
  insert('chapter', 'topic', 'part', `# Chapter\n\n![Figure 1](${diagram})`);
  insert('excerpt', 'topic', 'chapter', 'Excerpt');
  insert('cloze', 'item', 'excerpt', 'Question');
});

afterEach(() => db.close());

it('shows the book cover for the book and everything inside it', () => {
  expect(loadFolderListImages({ nodeIds: ['book', 'part', 'chapter', 'excerpt', 'cloze'] })).toEqual({
    book: cover, chapter: cover, cloze: cover, excerpt: cover, part: cover
  });
});

it('uses the topic own image when the whole work has none, and none when neither has one', () => {
  db.prepare("UPDATE nodes SET content = '# Book' WHERE id = 'book'").run();
  expect(loadFolderListImages({ nodeIds: ['book', 'chapter', 'excerpt'] })).toEqual({
    book: null, chapter: diagram, excerpt: null
  });
});

it('skips images a list cannot show and finds one far into a long article', () => {
  insert('article', 'topic', 'books',
    `![inline](data:image/png;base64,AAAA) ![lost](images/a.png)\n${'text '.repeat(10_000)}\n![Photo](${diagram} "caption")`);
  expect(loadFolderListImages({ nodeIds: ['article'] })).toEqual({ article: diagram });
});

it('does not borrow an image from a deleted book or crash on a missing topic', () => {
  db.prepare("UPDATE nodes SET deleted_at = ? WHERE id = 'book'").run(now);
  expect(loadFolderListImages({ nodeIds: ['part', 'missing'] })).toEqual({ missing: null, part: null });
});
