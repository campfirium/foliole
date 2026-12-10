// Foliole Cloud Fetching: a Cloudflare Worker + D1 that keeps fetching your feeds
// while the computer that fetches them is off, so posts that slide out of a
// feed in the meantime are not lost. Deploy it to your own Cloudflare account;
// see README.md. It stores only the raw text of new posts (gzip) until the
// computer confirms it has them, at most 365 days, and never parses article
// bodies or knows what you have read.
/* global AbortSignal, Blob, CompressionStream, Response, TextDecoder, TextEncoder, URL, btoa, crypto, fetch */

const PROTOCOL_VERSION = 2;
/** Posts the computer never collected, and the keys of collected ones, go after a year. */
const KEEP_DAYS = 365;
const MAX_FEED_BYTES = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15_000;
const PAGE_LIMIT_DEFAULT = 50;
const PAGE_LIMIT_MAX = 200;
const PAGE_MAX_BYTES = 4 * 1024 * 1024;

// The free plan gives each run 10 ms of CPU, 50 outgoing requests (every
// redirect counts) and 50 database queries. Runs are every 5 minutes; each
// stays well inside those limits.
const SOURCES_PER_RUN = 12;
const SUBREQUESTS_PER_RUN = 48;
const QUERIES_PER_RUN = 45;
const MAX_REDIRECTS = 3;
/** Rows per INSERT: six values each stay under D1's 100 bound parameters. */
const ROWS_PER_INSERT = 16;
/** D1 rows hold at most 2 MB. */
const MAX_ENTRY_BYTES = 1.8 * 1024 * 1024;
/** D1 databases hold at most 500 MB; stop storing new posts well before that. */
const STORAGE_STOP_BYTES = 400 * 1024 * 1024;
/** The daily clean-up trigger in wrangler.toml; every other trigger is a fetch round. */
const CLEANUP_CRON = '17 3 * * *';

const MINUTE = 60 * 1000;
const MIN_INTERVAL_MS = 5 * MINUTE;
const MAX_INTERVAL_MS = 6 * 60 * MINUTE;
const DEFAULT_INTERVAL_MS = 30 * MINUTE;
const MAX_BACKOFF_MS = 24 * 60 * MINUTE;
/** A fetch whose new posts reach this share of the list halves the interval at once. */
const BURST_SHARE = 0.4;

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
  `CREATE TABLE IF NOT EXISTS sources (id TEXT PRIMARY KEY, url TEXT NOT NULL, etag TEXT, last_modified TEXT,
    snapshot_hash TEXT, last_fetch_ms INTEGER, due_ms INTEGER, interval_ms INTEGER, failures INTEGER NOT NULL DEFAULT 0,
    last_error TEXT)`,
  `CREATE TABLE IF NOT EXISTS entries (seq INTEGER PRIMARY KEY AUTOINCREMENT, source_id TEXT NOT NULL,
    entry_key TEXT NOT NULL, kind TEXT NOT NULL, content_type TEXT, fetched_at TEXT NOT NULL,
    body BLOB NOT NULL, expired INTEGER NOT NULL DEFAULT 0, UNIQUE (source_id, entry_key))`,
  'CREATE INDEX IF NOT EXISTS entries_fetched_at ON entries (fetched_at)'
];

let schemaReady = false;

/** Creates the tables on first use in this isolate; returns the queries it spent. */
async function ensureSchema(db) {
  if (schemaReady) return 0;
  await db.batch(SCHEMA.map((statement) => db.prepare(statement)));
  schemaReady = true;
  return SCHEMA.length;
}

// ---------------------------------------------------------------------------
// Splitting: one stored entry per post, each a complete one-post feed document
// (the feed's own header and closing tags around the post), so the desktop
// parses it exactly like a feed it fetched itself.

const XML_SPLITS = [
  {
    format: 'atom', root: /<feed\b/i, item: /<entry\b[^>]*>[\s\S]*?<\/entry\s*>/gi, open: /<entry\b/gi, close: /<\/entry\s*>/gi,
    keys: [/<id\b[^>]*>([\s\S]*?)<\/id\s*>/i, /<link\b[^>]*\bhref\s*=\s*["']([^"']+)["']/i],
    dates: [/<updated\b[^>]*>([\s\S]*?)<\/updated\s*>/i, /<published\b[^>]*>([\s\S]*?)<\/published\s*>/i]
  },
  {
    format: 'rss', root: /<(rss|rdf:RDF)\b/i, item: /<item\b[^>]*>[\s\S]*?<\/item\s*>/gi, open: /<item\b/gi, close: /<\/item\s*>/gi,
    keys: [/<guid\b[^>]*>([\s\S]*?)<\/guid\s*>/i, /<link\b[^>]*>([\s\S]*?)<\/link\s*>/i, /<item\b[^>]*\brdf:about\s*=\s*["']([^"']+)["']/i],
    dates: [/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate\s*>/i, /<dc:date\b[^>]*>([\s\S]*?)<\/dc:date\s*>/i]
  }
];

function declaredCharset(contentType, head) {
  const header = /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType ?? '')?.[1];
  const declaration = /^\s*<\?xml[^>]*\bencoding\s*=\s*["']([\w.:-]+)["']/i.exec(head)?.[1];
  return (header ?? declaration ?? 'utf-8').toLowerCase();
}

function cleanKey(value) {
  return value.replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, '').trim();
}

function parseDate(value) {
  if (typeof value !== 'string') return null;
  const at = Date.parse(cleanKey(value));
  return Number.isFinite(at) ? at : null;
}

async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', typeof text === 'string' ? new TextEncoder().encode(text) : text);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function splitXml(text) {
  const head = text.slice(0, 4096);
  const split = XML_SPLITS.find((candidate) => candidate.root.test(head));
  if (!split) return null;
  const matches = [...text.matchAll(split.item)];
  // Nested or unclosed posts would be cut wrong: keep the whole feed instead.
  if (matches.length !== (text.match(split.open) ?? []).length || matches.length !== (text.match(split.close) ?? []).length) return null;
  if (matches.length === 0) return { entries: [], format: split.format };
  const first = matches[0];
  const last = matches[matches.length - 1];
  const before = text.slice(0, first.index);
  const after = text.slice(last.index + last[0].length);
  if (!/<\/(feed|rss|rdf:RDF)\s*>/i.test(after)) return null;
  const entries = [];
  for (const match of matches) {
    const fragment = match[0];
    const found = split.keys.map((pattern) => pattern.exec(fragment)?.[1]).find((value) => value && cleanKey(value));
    const date = split.dates.map((pattern) => parseDate(pattern.exec(fragment)?.[1])).find((value) => value !== null) ?? null;
    entries.push({ date, doc: before + fragment + after, key: found ? cleanKey(found) : `sha256:${await sha256(fragment)}` });
  }
  return { entries, format: split.format };
}

async function splitJson(text) {
  let feed;
  try { feed = JSON.parse(text); } catch { return null; }
  if (!feed || typeof feed !== 'object' || !Array.isArray(feed.items) || !/jsonfeed/i.test(String(feed.version ?? ''))) return null;
  const { items, ...header } = feed;
  const entries = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const id = [item.id, item.url].find((value) => (typeof value === 'string' || typeof value === 'number') && String(value).trim());
    const doc = JSON.stringify({ ...header, items: [item] });
    const date = parseDate(item.date_published) ?? parseDate(item.date_modified);
    entries.push({ date, doc, key: id !== undefined ? String(id).trim() : `sha256:${await sha256(JSON.stringify(item))}` });
  }
  return { entries, format: 'json' };
}

/**
 * Splits a feed into one document per post. Returns null when it cannot: the
 * feed is not UTF-8, not a recognizable RSS, Atom or JSON Feed, or its posts
 * are nested or unclosed. Those are kept as whole snapshots for the desktop to parse.
 */
export async function splitFeed(bytes, contentType) {
  const head = new TextDecoder('latin1').decode(bytes.slice(0, 512));
  const charset = declaredCharset(contentType, head);
  if (charset !== 'utf-8' && charset !== 'utf8') return null;
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes); } catch { return null; }
  const trimmed = text.trimStart();
  if (trimmed.startsWith('{')) return splitJson(trimmed);
  if (/json/i.test(contentType ?? '')) return null;
  return splitXml(text);
}

// ---------------------------------------------------------------------------
// Scheduling: each source on its own interval, from how often it publishes.

function clampInterval(value) {
  return Math.round(Math.min(MAX_INTERVAL_MS, Math.max(MIN_INTERVAL_MS, value)));
}

/**
 * The interval for a feed split into posts: about half the time its list
 * covers (list length × average gap between posts ÷ 2), so a post never
 * slides out between two fetches. Without two dated posts it keeps the
 * previous interval, or 30 minutes for a new source. When the new posts of a
 * fetch reach 40% of the list it was close to overflowing: halve at once.
 */
export function feedInterval({ dates, listLength, newCount, previous }) {
  const sorted = dates.filter((value) => Number.isFinite(value)).sort((left, right) => left - right);
  let interval = previous ?? DEFAULT_INTERVAL_MS;
  if (sorted.length >= 2) interval = listLength * ((sorted[sorted.length - 1] - sorted[0]) / (sorted.length - 1)) / 2;
  interval = clampInterval(interval);
  if (previous !== null && listLength > 0 && newCount >= BURST_SHARE * listLength) interval = Math.min(interval, clampInterval(previous / 2));
  return interval;
}

/** A feed kept as a whole snapshot: twice as often after a change, gradually less often while it stays the same. */
export function snapshotInterval(previous, changed) {
  const base = previous ?? DEFAULT_INTERVAL_MS;
  return clampInterval(changed ? base / 2 : base * 1.5);
}

/** After a failure: the interval doubled per consecutive failure (at most a day), or longer if the server asked. */
export function failureDelay(interval, failures, retryAfterMs) {
  return Math.max(Math.min((interval ?? DEFAULT_INTERVAL_MS) * 2 ** Math.max(0, failures - 1), MAX_BACKOFF_MS), retryAfterMs ?? 0);
}

function retryAfterMs(header, now) {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(header);
  return Number.isFinite(at) ? Math.max(0, at - now) : null;
}

/**
 * The sources this round fetches: never fetched first, then the most overdue
 * relative to their own interval ((now − last fetch) ÷ interval), so a busy
 * source does not crowd out a slow one that is just as late.
 */
async function pickSources(db, now, everySource) {
  return db.prepare(`SELECT * FROM sources WHERE ? OR due_ms IS NULL OR due_ms <= ?
    ORDER BY due_ms IS NOT NULL, (? - last_fetch_ms) * 1.0 / MAX(due_ms - last_fetch_ms, 1) DESC, id LIMIT ?`)
    .bind(everySource ? 1 : 0, now, now, SOURCES_PER_RUN).all();
}

// ---------------------------------------------------------------------------
// Fetching and storing.

async function gzip(data) {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function toBase64(bytes) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

async function readMeta(db, key) {
  const row = await db.prepare('SELECT value FROM meta WHERE key = ?').bind(key).first();
  return row ? row.value : null;
}

function metaStatement(db, key, value) {
  return db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind(key, String(value));
}

async function readBody(response) {
  const declared = Number(response.headers.get('content-length') ?? '0');
  if (declared > MAX_FEED_BYTES) throw new Error('Feed is larger than 5 MB.');
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_FEED_BYTES) { await reader.cancel(); throw new Error('Feed is larger than 5 MB.'); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

class FetchFailure extends Error {
  constructor(message, retryAfter = null) {
    super(message);
    this.retryAfter = retryAfter;
  }
}

/** Follows redirects itself, so each hop is counted against the run's outgoing requests. */
async function fetchFollowing(url, headers, budget) {
  let target = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (budget.subrequests <= 0) throw new FetchFailure('Out of requests for this round.');
    budget.subrequests -= 1;
    const response = await fetch(target, { headers, redirect: 'manual', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    const location = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || response.status === 304 || !location) return response;
    target = new URL(location, target).href;
  }
  throw new FetchFailure('Too many redirects.');
}

function insertStatements(db, rows) {
  const statements = [];
  for (let index = 0; index < rows.length; index += ROWS_PER_INSERT) {
    const chunk = rows.slice(index, index + ROWS_PER_INSERT);
    statements.push(db.prepare(`INSERT OR IGNORE INTO entries (source_id, entry_key, kind, content_type, fetched_at, body) VALUES ${
      chunk.map(() => '(?, ?, ?, ?, ?, ?)').join(', ')}`).bind(...chunk.flat()));
  }
  return statements;
}

/** Keys of this source already stored (or collected), among the given ones: one query. */
async function knownKeys(db, sourceId, keys) {
  const { results } = await db.prepare('SELECT entry_key FROM entries WHERE source_id = ? AND entry_key IN (SELECT value FROM json_each(?))')
    .bind(sourceId, JSON.stringify(keys)).all();
  return new Set(results.map((row) => row.entry_key));
}

/** Rows to store for a split feed: only posts not seen before are compressed. */
async function newPostRows(db, source, split, nowIso) {
  const known = await knownKeys(db, source.id, split.entries.map((entry) => entry.key));
  const encoder = new TextEncoder();
  const rows = [];
  let oversized = false;
  for (const entry of split.entries) {
    if (known.has(entry.key)) continue;
    known.add(entry.key);
    const body = await gzip(encoder.encode(entry.doc));
    if (body.length > MAX_ENTRY_BYTES) { oversized = true; continue; }
    rows.push([source.id, entry.key, split.format, 'text/plain; charset=utf-8', nowIso, body]);
  }
  return { oversized, rows };
}

function scheduleStatement(db, source, { error = null, etag, failures = 0, interval, lastModified, now, snapshotHash, wait }) {
  return db.prepare(`UPDATE sources SET etag = ?, last_modified = ?, snapshot_hash = ?, last_fetch_ms = ?, due_ms = ?, interval_ms = ?,
    failures = ?, last_error = ? WHERE id = ?`)
    .bind(etag ?? null, lastModified ?? null, snapshotHash ?? null, now, now + wait, interval, failures, error, source.id);
}

/**
 * Fetches one source and stores its new posts in one batch. Returns how many
 * were stored. Every outcome, failures included, schedules its next fetch.
 */
async function fetchSource(db, source, now, budget) {
  const headers = { accept: 'application/rss+xml, application/atom+xml, application/feed+json, application/json, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5', 'user-agent': 'FolioleCloudFetching/2' };
  if (source.etag) headers['if-none-match'] = source.etag;
  if (source.last_modified) headers['if-modified-since'] = source.last_modified;
  const previous = source.interval_ms ?? null;
  const kept = { etag: source.etag, lastModified: source.last_modified, now, snapshotHash: source.snapshot_hash };
  const isSnapshot = source.snapshot_hash !== null && source.snapshot_hash !== undefined;
  try {
    const response = await fetchFollowing(source.url, headers, budget);
    if (response.status === 304) {
      // Nothing new: only the schedule changes.
      const interval = isSnapshot ? snapshotInterval(previous, false) : previous ?? DEFAULT_INTERVAL_MS;
      budget.queries -= 1;
      await scheduleStatement(db, source, { ...kept, interval, wait: interval }).run();
      return 0;
    }
    if (!response.ok) throw new FetchFailure(`Feed server answered HTTP ${response.status}.`, retryAfterMs(response.headers.get('retry-after'), now));
    const contentType = response.headers.get('content-type');
    const bytes = await readBody(response);
    const split = await splitFeed(bytes, contentType);
    const nowIso = new Date(now).toISOString();
    const fresh = { etag: response.headers.get('etag'), lastModified: response.headers.get('last-modified'), now };
    let rows = [];
    let schedule;
    let oversized = false;
    if (split) {
      budget.queries -= 1;
      ({ oversized, rows } = await newPostRows(db, source, split, nowIso));
      const interval = feedInterval({ dates: split.entries.map((entry) => entry.date), listLength: split.entries.length, newCount: rows.length, previous });
      schedule = { ...fresh, interval, snapshotHash: null, wait: interval };
    } else {
      // Not UTF-8 or not splittable: keep the whole feed whenever it changes.
      const snapshotHash = await sha256(bytes);
      const changed = snapshotHash !== source.snapshot_hash;
      if (changed) {
        const body = await gzip(bytes);
        if (body.length > MAX_ENTRY_BYTES) oversized = true;
        else rows = [[source.id, `snapshot:${snapshotHash}`, 'snapshot', contentType, nowIso, body]];
      }
      const interval = snapshotInterval(previous, changed);
      schedule = { ...fresh, interval, snapshotHash, wait: interval };
    }
    if (oversized) {
      // Keep the old validators so the next fetch reads the feed again and still reports it.
      const interval = schedule.interval;
      const failures = (source.failures ?? 0) + 1;
      schedule = { ...kept, error: 'A post is larger than 1.8 MB after compression; it is not kept.', failures, interval, wait: failureDelay(interval, failures, null) };
    }
    let inserts = insertStatements(db, rows);
    if (inserts.length > budget.queries - 1) {
      // Out of queries this round: store what fits and fetch again next round for the rest.
      inserts = inserts.slice(0, Math.max(0, budget.queries - 1));
      schedule = { ...kept, interval: schedule.interval, wait: 0 };
    }
    budget.queries -= inserts.length + 1;
    const results = await db.batch([...inserts, scheduleStatement(db, source, schedule)]);
    return results.slice(0, -1).reduce((sum, result) => sum + (result.meta?.changes ?? 0), 0);
  } catch (error) {
    const failures = (source.failures ?? 0) + 1;
    const interval = previous ?? DEFAULT_INTERVAL_MS;
    budget.queries -= 1;
    await scheduleStatement(db, source, {
      ...kept, error: String(error?.message ?? error).slice(0, 300), failures, interval,
      wait: failureDelay(interval, failures, error instanceof FetchFailure ? error.retryAfter : null)
    }).run();
    return 0;
  }
}

/**
 * One fetch round (every 5 minutes): up to 12 due sources, most overdue first,
 * within the free plan's per-run request and query limits. `everySource`
 * ("fetch now") does not wait for sources to be due. Near the database size
 * limit it stores nothing new until the computer has collected.
 */
export async function runCloudFetching(env, now = Date.now(), { everySource = false } = {}) {
  const db = env.DB;
  // Two queries stay reserved for recording the run.
  const budget = { queries: QUERIES_PER_RUN - 2, subrequests: SUBREQUESTS_PER_RUN };
  budget.queries -= await ensureSchema(db);
  budget.queries -= 1;
  const picked = await pickSources(db, now, everySource);
  const storageFull = (picked.meta?.size_after ?? 0) >= STORAGE_STOP_BYTES;
  let fetched = 0;
  let stored = 0;
  if (!storageFull) {
    for (const source of picked.results) {
      // One query to look up known posts, one or more to store, one to schedule.
      if (budget.queries < 3 || budget.subrequests < 1) break;
      stored += await fetchSource(db, source, now, budget);
      fetched += 1;
    }
  }
  await db.batch([metaStatement(db, 'last_run_at', new Date(now).toISOString()), metaStatement(db, 'storage_full', storageFull ? '1' : '0')]);
  return { fetched, queries: QUERIES_PER_RUN - budget.queries, storageFull, stored };
}

/**
 * Daily: forget what is a year old. Collected posts keep only their key, so a
 * post still in the feed is not stored again; after a year the key goes too,
 * and so does a post the computer never collected.
 */
export async function cleanupCloudFetching(env, now = Date.now()) {
  await ensureSchema(env.DB);
  const result = await env.DB.prepare('DELETE FROM entries WHERE fetched_at < ?')
    .bind(new Date(now - KEEP_DAYS * 24 * 60 * MINUTE).toISOString()).run();
  return { removed: result.meta?.changes ?? 0 };
}

// ---------------------------------------------------------------------------
// HTTP API (Bearer token).

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { headers: { 'cache-control': 'no-store', 'content-type': 'application/json' }, status });
}

async function sameText(left, right) {
  const [a, b] = await Promise.all([sha256(left), sha256(right)]);
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

async function authorized(request, env) {
  const token = typeof env.CLOUD_FETCH_TOKEN === 'string' ? env.CLOUD_FETCH_TOKEN : '';
  if (token.length < 16) return false;
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') ?? '');
  return match ? sameText(match[1].trim(), token) : false;
}

function isFeedUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch { return false; }
}

async function putSubscriptions(request, db) {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'invalid_json' }, 400); }
  const version = body?.version;
  const list = body?.subscriptions;
  if (!Number.isSafeInteger(version) || version < 1 || !Array.isArray(list)) return json({ error: 'invalid_request' }, 400);
  const subscriptions = [];
  const ids = new Set();
  for (const entry of list) {
    if (!entry || typeof entry.id !== 'string' || !entry.id || entry.id.length > 200 || !isFeedUrl(entry.url) || ids.has(entry.id)) {
      return json({ error: 'invalid_subscription' }, 400);
    }
    ids.add(entry.id);
    subscriptions.push({ id: entry.id, url: entry.url });
  }
  const current = Number(await readMeta(db, 'subscriptions_version') ?? '0');
  if (version <= current) return json({ error: 'stale_version', version: current }, 409);
  const { results: existing } = await db.prepare('SELECT id, url FROM sources').all();
  const known = new Map(existing.map((row) => [row.id, row.url]));
  const statements = [];
  for (const row of existing) {
    if (ids.has(row.id)) continue;
    statements.push(db.prepare('DELETE FROM entries WHERE source_id = ?').bind(row.id));
    statements.push(db.prepare('DELETE FROM sources WHERE id = ?').bind(row.id));
  }
  for (const subscription of subscriptions) {
    if (!known.has(subscription.id)) {
      statements.push(db.prepare('INSERT INTO sources (id, url) VALUES (?, ?)').bind(subscription.id, subscription.url));
    } else if (known.get(subscription.id) !== subscription.url) {
      // A new address starts over: fetched in the next round, at the default pace.
      statements.push(db.prepare(`UPDATE sources SET url = ?, etag = NULL, last_modified = NULL, snapshot_hash = NULL,
        last_fetch_ms = NULL, due_ms = NULL, interval_ms = NULL, failures = 0, last_error = NULL WHERE id = ?`)
        .bind(subscription.url, subscription.id));
    }
  }
  statements.push(metaStatement(db, 'subscriptions_version', version));
  await db.batch(statements);
  return json({ count: subscriptions.length, version });
}

async function getEntries(url, db) {
  const after = Number(url.searchParams.get('after') ?? '0');
  const requested = Number(url.searchParams.get('limit') ?? PAGE_LIMIT_DEFAULT);
  if (!Number.isSafeInteger(after) || after < 0) return json({ error: 'invalid_cursor' }, 400);
  const limit = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, PAGE_LIMIT_MAX) : PAGE_LIMIT_DEFAULT;
  const { results } = await db.prepare(`SELECT seq, source_id, kind, content_type, fetched_at, expired, body FROM entries
    WHERE seq > ? ORDER BY seq LIMIT ?`).bind(after, limit + 1).all();
  const entries = [];
  let cursor = after;
  let bytes = 0;
  let hasMore = results.length > limit;
  for (const row of results.slice(0, limit)) {
    const body = new Uint8Array(row.body ?? []);
    if (entries.length > 0 && bytes + body.length > PAGE_MAX_BYTES) { hasMore = true; break; }
    cursor = row.seq;
    if (row.expired) continue;
    bytes += body.length;
    entries.push({ body: toBase64(body), contentType: row.content_type, fetchedAt: row.fetched_at, kind: row.kind, seq: row.seq, sourceId: row.source_id });
  }
  return json({ cursor, entries, hasMore });
}

/**
 * The computer stored every entry up to `upToSeq`: their bodies are cleared,
 * keeping only the key. Acknowledgements are cumulative, so a repeated or
 * older one changes nothing.
 */
async function acknowledge(request, db) {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'invalid_json' }, 400); }
  const upToSeq = body?.upToSeq;
  if (!Number.isSafeInteger(upToSeq) || upToSeq < 0) return json({ error: 'invalid_request' }, 400);
  const result = await db.prepare("UPDATE entries SET body = X'', expired = 1 WHERE expired = 0 AND seq <= ?").bind(upToSeq).run();
  return json({ cleared: result.meta?.changes ?? 0, upToSeq });
}

async function getStatus(db) {
  const sources = await db.prepare('SELECT COUNT(*) AS count, SUM(last_error IS NOT NULL) AS failing FROM sources').first();
  const entries = await db.prepare('SELECT COUNT(*) AS count, MAX(seq) AS latest FROM entries WHERE expired = 0').first();
  // Consecutive failures per source, so the computer can mark feeds the buffer cannot reach.
  const failing = await db.prepare('SELECT id, failures FROM sources WHERE failures > 0 ORDER BY id').all();
  return json({
    entries: entries?.count ?? 0,
    failingSources: sources?.failing ?? 0,
    lastRunAt: await readMeta(db, 'last_run_at'),
    latestSeq: entries?.latest ?? 0,
    protocol: PROTOCOL_VERSION,
    sourceFailures: (failing.results ?? []).map((row) => ({ failures: row.failures, id: row.id })),
    sources: sources?.count ?? 0,
    storageFull: (await readMeta(db, 'storage_full')) === '1',
    subscriptionsVersion: Number(await readMeta(db, 'subscriptions_version') ?? '0')
  });
}

export default {
  async fetch(request, env) {
    if (!env.DB) return json({ error: 'database_not_bound' }, 503);
    if (!(await authorized(request, env))) return json({ error: 'unauthorized' }, 401);
    await ensureSchema(env.DB);
    const url = new URL(request.url);
    if (url.pathname === '/v1/status' && request.method === 'GET') return getStatus(env.DB);
    if (url.pathname === '/v1/subscriptions' && request.method === 'PUT') return putSubscriptions(request, env.DB);
    if (url.pathname === '/v1/entries' && request.method === 'GET') return getEntries(url, env.DB);
    if (url.pathname === '/v1/ack' && request.method === 'POST') return acknowledge(request, env.DB);
    if (url.pathname === '/v1/run' && request.method === 'POST') return json(await runCloudFetching(env, Date.now(), { everySource: true }));
    return json({ error: 'not_found' }, 404);
  },
  async scheduled(controller, env, context) {
    context.waitUntil(controller.cron === CLEANUP_CRON ? cleanupCloudFetching(env) : runCloudFetching(env));
  }
};
