// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let tempRoot = '';
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(tempRoot, 'cache'),
    app_config_dir: path.join(tempRoot, 'config'),
    app_data_dir: tempRoot,
    app_log_dir: path.join(tempRoot, 'logs')
  })
}));

import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { seedReadwiseFolderSource } from '../database/readwiseFolderSourceTestSupport.js';

import { countUnrecognizedReadwiseTopics } from './readwiseUnrecognizedTopics.js';

const RULE = 'draft-import-source-1';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-readwise-unrecognized-'));
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

/** The synced part of an earlier import: every device in the group has it. */
function seedImportedTopic(id: string, remoteDocumentId: string | null = null) {
  const driver = openDatabaseConnection().driver;
  driver.execute(`INSERT INTO nodes (id,parent_id,kind,title,is_title_manual,content,created_at,updated_at)
    VALUES (?,NULL,'topic',?,0,'body','old','old')`, [id, id]);
  driver.execute(`INSERT INTO import_sources (source_fingerprint,provider,source_kind,source_name,source_locator,
    first_imported_at,last_imported_at,last_content_fingerprint,latest_node_id,source_ref,source_location,remote_document_id)
    VALUES (?,'desktop_text_file','markdown',?,?,'old','old','hash',?,?,?,?)`,
  [`print-${id}`, `${id}.md`, `${id}.md`, id, `readwise:${RULE}`, `${id}.md`, remoteDocumentId]);
}

/** The part only the importing computer has. */
function seedLocalRecord(id: string, content: string | null) {
  const driver = openDatabaseConnection().driver;
  driver.execute(`INSERT INTO keep_import_items (rule_id,source_path,source_mtime_ms,source_size_bytes,source_state,
    local_node_state,has_source_update,last_node_id,last_status,first_seen_at,last_seen_at,last_imported_at)
    VALUES (?,?,1,1,'present','active',0,?,'imported','old','old','old')`, [RULE, `${id}.md`, id]);
  if (content !== null) {
    driver.execute(`INSERT INTO keep_import_item_cache (rule_id,source_path,title,content,source_mtime_ms,
      source_size_bytes,refreshed_at) VALUES (?,?,?,?,1,1,'old')`, [RULE, `${id}.md`, id, content]);
  }
}

function seedOldFolder() {
  const missing = path.join(tempRoot, 'export-folder-that-is-gone');
  seedReadwiseFolderSource({ highlightPath: missing, id: RULE, kind: 'articles', primaryPath: missing });
}

it('counts every earlier Topic on a computer that never used the folder import', async () => {
  seedImportedTopic('one');
  seedImportedTopic('two');
  await expect(countUnrecognizedReadwiseTopics()).resolves.toBe(2);
});

it('still counts a synced Topic that shares this computer’s source id and file name', async () => {
  seedOldFolder();
  const folder = path.join(tempRoot, 'export-folder-that-is-gone');
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, 'foreign.md'), '[Open](https://read.readwise.io/read/local-article)');
  seedImportedTopic('foreign');
  seedImportedTopic('local');
  seedLocalRecord('local', '[View Highlight](https://read.readwise.io/read/01local)');
  await expect(countUnrecognizedReadwiseTopics()).resolves.toBe(1);
});

it('recognizes a Topic that only carries the numeric Readwise document id', async () => {
  seedOldFolder();
  seedImportedTopic('numeric');
  seedLocalRecord('numeric', '![](https://readwise.io/reader/document_raw_content/12345)');
  seedImportedTopic('nothing');
  seedLocalRecord('nothing', 'No identity in this text.');
  await expect(countUnrecognizedReadwiseTopics()).resolves.toBe(1);
});

it('uses the cached text when the export folder is gone, and counts Topics without it', async () => {
  seedOldFolder();
  seedImportedTopic('cached');
  seedLocalRecord('cached', '[View Highlight](https://read.readwise.io/read/01cached)');
  seedImportedTopic('uncached');
  seedLocalRecord('uncached', null);
  await expect(countUnrecognizedReadwiseTopics()).resolves.toBe(1);
});

it('leaves out Topics already bound to Readwise and deleted Topics', async () => {
  seedImportedTopic('bound', 'document-1');
  seedImportedTopic('deleted');
  openDatabaseConnection().driver.execute("UPDATE nodes SET deleted_at = 'now' WHERE id = 'deleted'");
  await expect(countUnrecognizedReadwiseTopics()).resolves.toBe(0);
});
