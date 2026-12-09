// Foliole Feed buffer: a Cloudflare Worker + D1 that keeps fetching your feeds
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
/** The free plan allows 50 outgoing requests per run; keep headroom. */
const SOURCES_PER_RUN = 40;
const PAGE_LIMIT_DEFAULT = 50;
const PAGE_LIMIT_MAX = 200;
const PAGE_MAX_BYTES = 4 * 1024 * 1024;

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
  `CREATE TABLE IF NOT EXISTS sources (id TEXT PRIMARY KEY, url TEXT NOT NULL, etag TEXT, last_modified TEXT,
    snapshot_hash TEXT, last_fetch_at TEXT, last_error TEXT)`,
  `CREATE TABLE IF NOT EXISTS entries (seq INTEGER PRIMARY KEY AUTOINCREMENT, source_id TEXT NOT NULL,
    entry_key TEXT NOT NULL, kind TEXT NOT NULL, content_type TEXT, fetched_at TEXT NOT NULL,
    body BLOB NOT NULL, expired INTEGER NOT NULL DEFAULT 0, UNIQUE (source_id, entry_key))`,
  'CREATE INDEX IF NOT EXISTS entries_fetched_at ON entries (fetched_at)'
];

let schemaReady = false;

async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch(SCHEMA.map((statement) => db.prepare(statement)));
  schemaReady = true;
}

// ---------------------------------------------------------------------------
// Splitting: one stored entry per post, each a complete one-post feed document
// (the feed's own header and closing tags around the post), so the desktop
// parses it exactly like a feed it fetched itself.

const XML_SPLITS = [
  { format: 'atom', root: /<feed\b/i, item: /<entry\b[^>]*>[\s\S]*?<\/entry\s*>/gi, open: /<entry\b/gi, close: /<\/entry\s*>/gi, keys: [/<id\b[^>]*>([\s\S]*?)<\/id\s*>/i, /<link\b[^>]*\bhref\s*=\s*["']([^"']+)["']/i] },
  { format: 'rss', root: /<(rss|rdf:RDF)\b/i, item: /<item\b[^>]*>[\s\S]*?<\/item\s*>/gi, open: /<item\b/gi, close: /<\/item\s*>/gi, keys: [/<guid\b[^>]*>([\s\S]*?)<\/guid\s*>/i, /<link\b[^>]*>([\s\S]*?)<\/link\s*>/i, /<item\b[^>]*\brdf:about\s*=\s*["']([^"']+)["']/i] }
];

function declaredCharset(contentType, head) {
  const header = /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType ?? '')?.[1];
  const declaration = /^\s*<\?xml[^>]*\bencoding\s*=\s*["']([\w.:-]+)["']/i.exec(head)?.[1];
  return (header ?? declaration ?? 'utf-8').toLowerCase();
}

function cleanKey(value) {
  return value.replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, '').trim();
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
    entries.push({ doc: before + fragment + after, key: found ? cleanKey(found) : `sha256:${await sha256(fragment)}` });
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
    entries.push({ doc, key: id !== undefined ? String(id).trim() : `sha256:${await sha256(JSON.stringify(item))}` });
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
// Storage helpers.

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

async function writeMeta(db, key, value) {
  await db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind(key, String(value)).run();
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

async function fetchSource(db, source, now) {
  const headers = { accept: 'application/rss+xml, application/atom+xml, application/feed+json, application/json, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5', 'user-agent': 'FolioleFeedBuffer/1' };
  if (source.etag) headers['if-none-match'] = source.etag;
  if (source.last_modified) headers['if-modified-since'] = source.last_modified;
  const nowIso = new Date(now).toISOString();
  let stored = 0;
  try {
    const response = await fetch(source.url, { headers, redirect: 'follow', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (response.status === 304) {
      await db.prepare('UPDATE sources SET last_fetch_at = ?, last_error = NULL WHERE id = ?').bind(nowIso, source.id).run();
      return 0;
    }
    if (!response.ok) throw new Error(`Feed server answered HTTP ${response.status}.`);
    const contentType = response.headers.get('content-type');
    const bytes = await readBody(response);
    const split = await splitFeed(bytes, contentType);
    const insert = db.prepare(`INSERT OR IGNORE INTO entries (source_id, entry_key, kind, content_type, fetched_at, body)
      VALUES (?, ?, ?, ?, ?, ?)`);
    let snapshotHash = source.snapshot_hash;
    const statements = [];
    if (split) {
      const encoder = new TextEncoder();
      for (const entry of split.entries) {
        statements.push(insert.bind(source.id, entry.key, split.format, 'text/plain; charset=utf-8', nowIso, await gzip(encoder.encode(entry.doc))));
      }
    } else {
      // Not UTF-8 or not splittable: keep the whole feed whenever it changes.
      snapshotHash = await sha256(bytes);
      if (snapshotHash !== source.snapshot_hash) {
        statements.push(insert.bind(source.id, `snapshot:${snapshotHash}`, 'snapshot', contentType, nowIso, await gzip(bytes)));
      }
    }
    statements.push(db.prepare('UPDATE sources SET etag = ?, last_modified = ?, snapshot_hash = ?, last_fetch_at = ?, last_error = NULL WHERE id = ?')
      .bind(response.headers.get('etag'), response.headers.get('last-modified'), snapshotHash, nowIso, source.id));
    const results = await db.batch(statements);
    for (const result of results.slice(0, -1)) stored += result.meta?.changes ?? 0;
  } catch (error) {
    await db.prepare('UPDATE sources SET last_fetch_at = ?, last_error = ? WHERE id = ?')
      .bind(nowIso, String(error?.message ?? error).slice(0, 300), source.id).run();
  }
  return stored;
}

/** One fetch round: the least recently fetched sources first, then forget what is a year old. */
export async function runBuffer(env, now = Date.now()) {
  const db = env.DB;
  await ensureSchema(db);
  const { results: sources } = await db.prepare('SELECT * FROM sources ORDER BY last_fetch_at IS NOT NULL, last_fetch_at LIMIT ?')
    .bind(SOURCES_PER_RUN).all();
  let stored = 0;
  for (const source of sources) stored += await fetchSource(db, source, now);
  // Collected posts keep only their key, so a post still in the feed is not stored again;
  // after a year the key goes too, and so does a post the computer never collected.
  await db.prepare('DELETE FROM entries WHERE fetched_at < ?').bind(new Date(now - KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString()).run();
  await writeMeta(db, 'last_run_at', new Date(now).toISOString());
  return { fetched: sources.length, stored };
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
  const token = typeof env.BUFFER_TOKEN === 'string' ? env.BUFFER_TOKEN : '';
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
      statements.push(db.prepare('UPDATE sources SET url = ?, etag = NULL, last_modified = NULL, snapshot_hash = NULL WHERE id = ?')
        .bind(subscription.url, subscription.id));
    }
  }
  statements.push(db.prepare("INSERT INTO meta (key, value) VALUES ('subscriptions_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(String(version)));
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
  return json({
    entries: entries?.count ?? 0,
    failingSources: sources?.failing ?? 0,
    lastRunAt: await readMeta(db, 'last_run_at'),
    latestSeq: entries?.latest ?? 0,
    protocol: PROTOCOL_VERSION,
    sources: sources?.count ?? 0,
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
    if (url.pathname === '/v1/run' && request.method === 'POST') return json(await runBuffer(env));
    return json({ error: 'not_found' }, 404);
  },
  async scheduled(_controller, env, context) {
    context.waitUntil(runBuffer(env));
  }
};
