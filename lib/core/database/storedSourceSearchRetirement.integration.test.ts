// @vitest-environment node
import { expect, it } from 'vitest';

import { addExternal, addRemoved, externalSearchHost, queuedSources } from '../../../electron/database/externalSearchQueue.testSupport.js';
import type { ExternalSearchHost } from '../../../electron/database/externalSearchQueue.testSupport.js';

import { DATABASE_SCHEMA_VERSION, initializeDatabaseSchema } from './migrations.js';
import { initializeStoredSourceSearch } from './storedSourceSearchSchema.js';

const oldObjects = (host: ExternalSearchHost) => host.sqlite.prepare(`SELECT name FROM sqlite_master
  WHERE name LIKE 'stored_source_search%' OR (type = 'trigger' AND name LIKE 'stored_search_%') ORDER BY name`)
  .pluck().all() as string[];

const libraryRows = (host: ExternalSearchHost) => ['external_documents', 'keep_import_items', 'keep_import_item_cache',
  'sync_object_state'].map((table) => host.sqlite.prepare(`SELECT * FROM ${table}`).all());

function previousLibrary() {
  const host = externalSearchHost();
  initializeStoredSourceSearch(host.sqlite);
  addExternal(host);
  addRemoved(host);
  host.sqlite.exec('DELETE FROM search_index_invalidations');
  host.sqlite.pragma('user_version = 209');
  return host;
}

it('drops the main-library search copy and its triggers without touching stored sources or sync state', () => {
  const host = previousLibrary();
  try {
    expect(oldObjects(host)).toContain('stored_source_search');
    expect(oldObjects(host)).toContain('stored_search_keep_import_item_cache_delete');
    const before = libraryRows(host);

    initializeDatabaseSchema(host.sqlite);

    expect(oldObjects(host)).toEqual([]);
    expect(libraryRows(host)).toEqual(before);
    expect(host.sqlite.pragma('user_version', { simple: true })).toBe(DATABASE_SCHEMA_VERSION);
    host.sqlite.exec("UPDATE external_documents SET content = 'Changed after upgrade'");
    expect(queuedSources(host)).toHaveLength(1);
    initializeDatabaseSchema(host.sqlite);
    expect(oldObjects(host)).toEqual([]);
  } finally { host.sqlite.close(); }
});

it('repeats the upgrade after an interrupted attempt', () => {
  const host = previousLibrary();
  try {
    const before = oldObjects(host);
    expect(() => host.sqlite.transaction(() => {
      initializeDatabaseSchema(host.sqlite);
      throw new Error('interrupted');
    })()).toThrow('interrupted');
    expect(oldObjects(host)).toEqual(before);
    expect(host.sqlite.pragma('user_version', { simple: true })).toBe(209);

    initializeDatabaseSchema(host.sqlite);

    expect(oldObjects(host)).toEqual([]);
  } finally { host.sqlite.close(); }
});
