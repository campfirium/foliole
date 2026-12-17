// @vitest-environment node
import Database from 'better-sqlite3';
import { afterEach, expect, it } from 'vitest';

import { createBetterSqlite3Driver } from '../../../electron/database/betterSqlite3Driver.js';

import type { DatabaseDriver } from './driver.js';
import { searchWorkspace } from './workspaceSearch.js';

const databases: Database.Database[] = [];
afterEach(() => databases.splice(0).forEach((db) => db.close()));

function searchHost() {
  const db = new Database(':memory:');
  databases.push(db);
  db.exec(`ATTACH DATABASE ':memory:' AS search;
    CREATE VIRTUAL TABLE search.node_search USING fts5(title,path,content,node_id UNINDEXED,updated_at UNINDEXED,is_trashed UNINDEXED);
    CREATE VIRTUAL TABLE search.pdf_search USING fts5(title,path,text,node_id UNINDEXED,attachment_id UNINDEXED,page UNINDEXED,
      updated_at UNINDEXED,page_text_length UNINDEXED,is_trashed UNINDEXED);
    CREATE TABLE search.pdf_page_map(row_id INTEGER PRIMARY KEY,node_id TEXT,attachment_id TEXT,page INTEGER,
      UNIQUE(node_id,attachment_id,page));`);
  const node = db.prepare('INSERT INTO search.node_search(title,path,content,node_id,updated_at,is_trashed) VALUES (?,?,?,?,?,0)');
  const page = db.prepare(`INSERT INTO search.pdf_search(title,path,text,node_id,attachment_id,page,updated_at,page_text_length,is_trashed)
    VALUES (?,?,?,?,'att',?,?,?,0)`);
  for (let i = 0; i < 60; i++) {
    const body = `${i % 3 ? 'plain' : 'harbor light'} note ${i} ${i % 5 ? '' : 'port side '}${'filler '.repeat(i)}`;
    node.run(i % 7 ? `Note ${i}` : `Harbor ${i}`, 'Root', body, `n${i}`, `2026-12-${String(10 + (i % 9)).padStart(2, '0')}`);
  }
  for (let i = 1; i <= 6; i++) {
    const text = i % 2 ? 'the harbor light on this page' : 'unrelated port page';
    const row = page.run('Paper.pdf', 'Root', text, 'p1', String(i), '2026-12-11', String(text.length));
    db.prepare('INSERT INTO search.pdf_page_map(row_id,node_id,attachment_id,page) VALUES (?,?,?,?)').run(row.lastInsertRowid, 'p1', 'att', i);
  }
  return createBetterSqlite3Driver(db);
}

function withoutSearchQueryAll(driver: DatabaseDriver) {
  const readsSearchTable = (sql: string) => /search\.(node|pdf)_search/.test(sql);
  return {
    ...driver,
    queryAll: (sql: string, params?: readonly never[]) => {
      if (readsSearchTable(sql)) throw new Error(`search read the whole result at once: ${sql}`);
      return driver.queryAll(sql, params);
    }
  } as DatabaseDriver;
}

it('reads search hits row by row and returns the same ordered results as a whole-result read', () => {
  const driver = searchHost();
  const wholeResultDriver: DatabaseDriver = { ...driver };
  delete wholeResultDriver.iterate;
  for (const query of ['ha', 'harbor', 'harbor light', 'light on', 'note 4']) {
    const streamed = searchWorkspace(withoutSearchQueryAll(driver), query);
    expect(streamed.length).toBeGreaterThan(0);
    expect(streamed).toEqual(searchWorkspace(wholeResultDriver, query));
  }
});

it('reads alias search hits row by row and keeps the same best row for each result', () => {
  const driver = searchHost();
  const wholeResultDriver: DatabaseDriver = { ...driver };
  delete wholeResultDriver.iterate;
  const aliases = [['harbor', 'port']];
  for (const query of ['harbor', 'port', 'harbor light', 'port side']) {
    const streamed = searchWorkspace(withoutSearchQueryAll(driver), query, aliases);
    expect(streamed.some((result) => result.aliasMatches?.length)).toBe(true);
    expect(streamed).toEqual(searchWorkspace(wholeResultDriver, query, aliases));
  }
});
