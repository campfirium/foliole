import { z } from 'zod';

import type { DatabaseDriver, DatabaseRow } from './driver.js';
import type { DatabaseMigrationTarget } from './migrationTypes.js';

/** Lets a schema migration reuse repository code written against the database driver. */
export function createMigrationDriver(sqlite: DatabaseMigrationTarget): DatabaseDriver {
  const statements = new Map<string, ReturnType<DatabaseMigrationTarget['prepare']>>();
  const prepare = (sql: string) => statements.get(sql) ?? statements.set(sql, sqlite.prepare(sql)).get(sql)!;
  const driver: DatabaseDriver = {
    queryAll: <T extends DatabaseRow>(sql: string, params = []) => prepare(sql).all(...params) as T[],
    queryOne: <T extends DatabaseRow>(sql: string, params = []) => prepare(sql).all(...params)[0] as T | undefined,
    execute(sql, params = []) {
      const result = z.object({ changes: z.number(), lastInsertRowid: z.union([z.number(), z.bigint()]) })
        .parse(prepare(sql).run(...params));
      return { changes: result.changes, lastInsertRowId: result.lastInsertRowid };
    },
    transaction: execute => sqlite.transaction(() => execute(driver))(),
    prepare: sql => ({ sql,
      run: params => driver.execute(sql, params),
      get: params => driver.queryOne(sql, params),
      all: params => driver.queryAll(sql, params) })
  };
  return driver;
}
