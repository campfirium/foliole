export type DatabaseBindValue = string | number | bigint | Uint8Array | null;

export type DatabaseBindParams = readonly DatabaseBindValue[];

export interface DatabaseRow {
  [column: string]: unknown;
}

export interface DatabaseExecuteResult {
  changes: number;
  lastInsertRowId: number | bigint | null;
}

export interface DatabaseStatement {
  readonly sql: string;
  run(params?: DatabaseBindParams): DatabaseExecuteResult;
  get<T extends DatabaseRow = DatabaseRow>(params?: DatabaseBindParams): T | undefined;
  all<T extends DatabaseRow = DatabaseRow>(params?: DatabaseBindParams): T[];
}

export interface DatabaseDriver {
  prepare(sql: string): DatabaseStatement;
  execute(sql: string, params?: DatabaseBindParams): DatabaseExecuteResult;
  queryOne<T extends DatabaseRow = DatabaseRow>(sql: string, params?: DatabaseBindParams): T | undefined;
  queryAll<T extends DatabaseRow = DatabaseRow>(sql: string, params?: DatabaseBindParams): T[];
  /** Reads rows one at a time; finish or abandon the loop before running the same SQL again. Test doubles may omit it. */
  iterate?<T extends DatabaseRow = DatabaseRow>(sql: string, params?: DatabaseBindParams): Iterable<T>;
  transaction<T>(execute: (driver: DatabaseDriver) => T): T;
}

/** Rows one at a time where the driver can stream them, otherwise the whole result. */
export function iterateRows<T extends DatabaseRow = DatabaseRow>(driver: DatabaseDriver, sql: string, params: DatabaseBindParams = []): Iterable<T> {
  return driver.iterate ? driver.iterate<T>(sql, params) : driver.queryAll<T>(sql, params);
}
