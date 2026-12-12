import { ANDROID_COMPANION_QUERY_DEFINITIONS } from '../../../../../lib/core/database/androidCompanionQueryDefinitions';
import type { DbPort, DbRow } from '../../../../../lib/core/sync/dbPort';

import { searchCompanionFeedPosts } from './companionFeed';
import { normalizeRow } from './iosCompanionActiveDatabase';
import { getIosCompanionDatabaseOwner } from './iosCompanionDatabaseBootstrap';

type SearchKind = 'topicSearch' | 'externalDocumentSearch' | 'pdfPageTextSearch';
type CursorValue = string | number;
/** Position after the last row of a page; `null` means that kind has no further rows. */
export type CompanionSearchCursor = readonly CursorValue[];
export interface CompanionSearchCursors {
  external: CompanionSearchCursor | null;
  pdf: CompanionSearchCursor | null;
  topics: CompanionSearchCursor | null;
}

// Each kind resumes strictly after its last row in the query's own total order, so rows changing
// between pages can neither repeat nor hide a row that was not shown yet.
const CURSOR_CONDITIONS: Record<SearchKind, string> = {
  topicSearch: '(n.updated_at < ? OR (n.updated_at = ? AND (n.created_at < ? OR (n.created_at = ? AND n.id > ?))))',
  externalDocumentSearch: '(updated_at < ? OR (updated_at = ? AND document_id > ?))',
  pdfPageTextSearch: '(attachment_id > ? OR (attachment_id = ? AND page > ?))'
};
const CURSOR_PARAM_COUNT: Record<SearchKind, number> = { topicSearch: 5, externalDocumentSearch: 3, pdfPageTextSearch: 3 };

function pagedSql(kind: SearchKind, resume: boolean) {
  const sql = ANDROID_COMPANION_QUERY_DEFINITIONS[kind].sql;
  if (!resume) return sql;
  const at = sql.lastIndexOf(' ORDER BY ');
  if (at < 0) throw new Error(`companion_search_order_missing:${kind}`);
  return `${sql.slice(0, at)} AND ${CURSOR_CONDITIONS[kind]}${sql.slice(at)}`;
}

function queryParams(sql: string, query: string, cursor: readonly CursorValue[], limit: number) {
  const queryCount = (sql.match(/\?/g) ?? []).length - cursor.length - 1;
  return [...Array<string>(queryCount).fill(query.toLocaleLowerCase()), ...cursor, limit];
}

function cursorValues(kind: SearchKind, row: DbRow, createdAt: string | undefined): CompanionSearchCursor {
  if (kind === 'topicSearch') return [String(row.updated_at), String(row.updated_at), createdAt ?? '', createdAt ?? '', String(row.id)];
  if (kind === 'externalDocumentSearch') return [String(row.updated_at), String(row.updated_at), String(row.document_id)];
  return [String(row.attachment_id), String(row.attachment_id), Number(row.page)];
}

async function readPage(db: DbPort, kind: SearchKind, query: string, cursor: CompanionSearchCursor | undefined, pageSize: number) {
  const definition = ANDROID_COMPANION_QUERY_DEFINITIONS[kind];
  // Project before crossing the bridge: result snapshots never carry document bodies.
  const projection = definition.columns.map(({ source }) => {
    if (source === 'content' || source === 'text') return `'' AS ${source}`;
    if (source === 'reference_json') return 'NULL AS reference_json';
    if (source === 'opening_text') return 'substr(opening_text, 1, 160) AS opening_text';
    return source;
  }).join(', ');
  const resume = cursor ? [...cursor] : [];
  if (resume.length && resume.length !== CURSOR_PARAM_COUNT[kind]) throw new Error(`companion_search_cursor_invalid:${kind}`);
  const sql = pagedSql(kind, resume.length > 0);
  // One extra row tells whether a further page exists without a count over every match.
  const raw = await db.query<DbRow>(`SELECT ${projection} FROM (${sql})`, queryParams(sql, query, resume, pageSize + 1));
  const rows = raw.map((row) => normalizeRow(row, definition.columns) as DbRow);
  const page = rows.slice(0, pageSize);
  if (rows.length <= pageSize) return { rows: page, next: null };
  const last = page[page.length - 1]!;
  let createdAt: string | undefined;
  if (kind === 'topicSearch') {
    createdAt = String((await db.query<DbRow>('SELECT created_at FROM nodes WHERE id = ?', [String(last.id)]))[0]?.created_at ?? '');
  }
  return { rows: page, next: cursorValues(kind, last, createdAt) };
}

export interface CompanionSearchPageRequest {
  /** Omit for the first page; a kind whose cursor is `null` is not read again. */
  cursors?: CompanionSearchCursors;
  pageSize: number;
}

/** One page per call, each in its own short readonly snapshot that is released before the next page is asked for. */
export function loadCompanionSearchPage(query: string, request: CompanionSearchPageRequest, signal?: AbortSignal) {
  const { cursors, pageSize } = request;
  const wants = (cursor: CompanionSearchCursor | null | undefined) => cursors === undefined || cursor !== null;
  return getIosCompanionDatabaseOwner().readSnapshot(async (db) => {
    const topics = wants(cursors?.topics) ? await readPage(db, 'topicSearch', query, cursors?.topics ?? undefined, pageSize) : null;
    const pdf = wants(cursors?.pdf) ? await readPage(db, 'pdfPageTextSearch', query, cursors?.pdf ?? undefined, pageSize) : null;
    const external = wants(cursors?.external) ? await readPage(db, 'externalDocumentSearch', query, cursors?.external ?? undefined, pageSize) : null;
    return {
      topics: topics?.rows ?? [], pdf: pdf?.rows ?? [], external: external?.rows ?? [],
      // Posts stay a single capped lookup that rides along with the first page.
      feed: cursors === undefined ? await searchCompanionFeedPosts(db, query) : [],
      next: { topics: topics?.next ?? null, pdf: pdf?.next ?? null, external: external?.next ?? null } satisfies CompanionSearchCursors
    };
  }, signal, { allowInteractiveBorrow: false });
}
