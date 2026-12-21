import type { DbPort } from '../sync/dbPort.js';

import { retireFeedIgnorePort } from './feedIgnoreRetirement.js';
import {
  FEED_SEARCH_INDEX_BACKFILL,
  FEED_SIDECAR_FILE_NAME,
  FEED_SIDECAR_SCHEMA_NAME,
  FEED_SIDECAR_SCHEMA_V7,
  FEED_SIDECAR_SCHEMA_V8,
  FEED_SIDECAR_SCHEMA_V9,
  FEED_SIDECAR_SCHEMA_VERSION,
  FEED_SIDECAR_STATEMENTS_VERSION,
  feedSidecarUpgradeStatements
} from './feedSidecarSchema.js';
import { FEED_SYNC_OBJECT_TYPES, FEED_SYNC_ROW_SOURCES } from './feedSyncPayloads.js';

/** The Feed database sits beside the library database file. */
export function feedSidecarPathBeside(databasePath: string) {
  const slash = Math.max(databasePath.lastIndexOf('/'), databasePath.lastIndexOf('\\'));
  return `${slash >= 0 ? databasePath.slice(0, slash + 1) : ''}${FEED_SIDECAR_FILE_NAME}`;
}

export async function isFeedSidecarAttached(port: DbPort) {
  return (await port.query('SELECT 1 AS present FROM pragma_database_list WHERE name = ?', [FEED_SIDECAR_SCHEMA_NAME])).length > 0;
}

/**
 * Attaches the Feed database on hosts that reach SQLite through a DbPort (the
 * phones) and brings its schema up to date. Must run outside any transaction.
 * Phones only receive posts, so the data backfills of older desktop schemas do not apply.
 */
export async function attachFeedSidecarPort(port: DbPort, databasePath: string) {
  if (!(await isFeedSidecarAttached(port))) {
    await port.run(`ATTACH DATABASE ? AS ${FEED_SIDECAR_SCHEMA_NAME}`, [feedSidecarPathBeside(databasePath)]);
  }
  // Readers can hold a Feed snapshot while the Android writer starts an exclusive library transaction.
  await port.query(`PRAGMA ${FEED_SIDECAR_SCHEMA_NAME}.journal_mode = WAL`);
  const [row] = await port.query<{ user_version: number }>(`PRAGMA ${FEED_SIDECAR_SCHEMA_NAME}.user_version`);
  const version = Number(row?.user_version ?? 0);
  if (version > FEED_SIDECAR_SCHEMA_VERSION) throw new Error(`Feed database schema ${version} is newer than supported.`);
  if (version < FEED_SIDECAR_STATEMENTS_VERSION) {
    await port.transaction(async (tx) => {
      for (const statement of feedSidecarUpgradeStatements(version)) await tx.run(statement);
      await tx.run(`PRAGMA ${FEED_SIDECAR_SCHEMA_NAME}.user_version = ${FEED_SIDECAR_STATEMENTS_VERSION}`);
    });
  }
  if (version < FEED_SIDECAR_SCHEMA_VERSION) {
    // Safe to repeat, and the version moves only after both database files have committed.
    if (version < 6) await retireFeedIgnorePort(port);
    // Each step and its version move in one transaction, so a phone never holds half an index.
    if (version < 7) {
      await port.transaction(async (tx) => {
        for (const statement of FEED_SIDECAR_SCHEMA_V7) await tx.run(statement);
        for (const statement of FEED_SEARCH_INDEX_BACKFILL) await tx.run(statement);
        await tx.run(`PRAGMA ${FEED_SIDECAR_SCHEMA_NAME}.user_version = 7`);
      });
    }
    if (version < 8) {
      await port.transaction(async (tx) => {
        const columns = await tx.query<{ name: string }>('PRAGMA feed.table_info(feed_items)');
        if (!columns.some((column) => column.name === 'compacted_at')) {
          for (const statement of FEED_SIDECAR_SCHEMA_V8) await tx.run(statement);
        }
        await tx.run(`PRAGMA ${FEED_SIDECAR_SCHEMA_NAME}.user_version = 8`);
      });
    }
    await port.transaction(async (tx) => {
      for (const statement of FEED_SIDECAR_SCHEMA_V9) await tx.run(statement);
      await tx.run(`PRAGMA ${FEED_SIDECAR_SCHEMA_NAME}.user_version = ${FEED_SIDECAR_SCHEMA_VERSION}`);
    });
  }
  await dropOrphanFeedSyncRecords(port);
}

/** Sync records whose Feed row is gone (a lost or replaced Feed file) are dropped so other devices send them again. */
export async function dropOrphanFeedSyncRecords(port: DbPort) {
  await port.transaction(async (tx) => {
    for (const type of FEED_SYNC_OBJECT_TYPES) {
      const { key, table } = FEED_SYNC_ROW_SOURCES[type];
      await tx.run(`DELETE FROM main.sync_object_state WHERE object_type = ? AND deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM ${table} r WHERE r.${key} = sync_object_state.object_id)`, [type]);
    }
  });
}
