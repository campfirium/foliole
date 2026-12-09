import { stringify } from 'yaml';

import { loadCompanionWorkspaceNodeFromDb } from '../database/companionWorkspaceNodeRead.js';
import type { NodeResourceReference } from '../database/nodeResourceReferences.js';
import { INBOX_NODE_ID } from '../database/specialNodeIds.js';
import { toWorkspaceNativeNodeVersion } from '../database/workspaceNodeSyncVersion.js';
import type { WorkspaceNodeSnapshot } from '../database/workspaceSnapshotHelpers.js';
import { resolveNodeOpeningText } from '../nodes/nodeOpeningPreview.js';
import { normalizeNodeTitle } from '../nodes/nodeTitleBudget.js';
import { demoteBodyTitleHeadings } from '../readwise/readwiseApiDocumentContent.js';
import type { DbPort } from '../sync/dbPort.js';
import { applyLocalNodeVersionsWithDbPort } from '../sync/localNodeVersionApply.js';

import type { FeedItem } from './feedStore.js';

export type FeedLibrarySaveStatus = 'created' | 'restored' | 'already_saved' | 'already_in_library';

export interface FeedLibrarySaveResult {
  nodeId: string;
  status: FeedLibrarySaveStatus;
}

export class FeedLibrarySaveError extends Error {
  constructor(readonly code: 'inbox_unavailable') {
    super(code);
    this.name = 'FeedLibrarySaveError';
  }
}

/** Images already stored locally: the host replaces remote image links before the save. */
export interface FeedLibraryLocalizedBody {
  content: string;
  imageSources: Record<string, string>;
  resourceReferences: NodeResourceReference[];
}

/**
 * The same header keys a Readwise article import writes, so a saved post and an imported
 * article with the same `source_url` recognize each other.
 */
export function formatFeedTopicContent(item: Pick<FeedItem, 'author' | 'content' | 'imageUrl' | 'publishedAt'
  | 'siteName' | 'summary' | 'title' | 'url'> & { contentKind?: FeedItem['contentKind']; siteUrl?: string | null; tags?: string[] }) {
  const metadata = Object.fromEntries(Object.entries({
    author: item.author,
    category: 'rss',
    content_kind: item.contentKind,
    full_title: item.title,
    image_url: item.imageUrl,
    published_at: item.publishedAt,
    site_name: item.siteName,
    site_url: item.siteUrl,
    source_url: item.url,
    summary: item.summary,
    tags: item.tags,
    url: item.url
  }).filter(([, value]) => value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0)));
  const frontmatter = stringify(metadata, { lineWidth: 0 }).trimEnd();
  const body = demoteBodyTitleHeadings(item.content.trim());
  return [`---\n${frontmatter}\n---`, `# ${item.title}`, body].filter(Boolean).join('\n\n');
}

/** `https://a.example/x/` and `https://a.example/x#top` name the same article. */
export function feedSourceUrlCandidates(url: string | null) {
  if (!url) return [];
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return [];
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return [];
  parsed.hash = '';
  const normalized = parsed.toString();
  const withoutSlash = normalized.endsWith('/') && parsed.pathname !== '/' ? normalized.slice(0, -1) : normalized;
  return [...new Set([url, normalized, withoutSlash, `${withoutSlash}/`])];
}

/** A live Topic imported from Readwise whose source is this post's article. */
export async function findReadwiseTopicForUrl(db: DbPort, url: string | null) {
  const candidates = feedSourceUrlCandidates(url);
  if (candidates.length === 0) return null;
  const [row] = await db.query<{ node_id: string }>(
    `SELECT s.latest_node_id AS node_id FROM import_sources s
     JOIN nodes n ON n.id = s.latest_node_id AND n.deleted_at IS NULL
     WHERE s.remote_provider = 'readwise'
       AND json_extract(s.remote_import_state_json, '$.metadata.sourceUrl') IN (SELECT value FROM json_each(?))
     LIMIT 1`,
    [JSON.stringify(candidates)]
  );
  return row?.node_id ?? null;
}

/**
 * Turns a post into a Topic in the Inbox under its deterministic id. A Topic already there
 * is opened instead; one in the trash comes back; a Readwise import of the same article is
 * reused rather than saved twice.
 */
export async function saveFeedItemToLibrary(db: DbPort, input: {
  hostName: string;
  item: FeedItem;
  localizedBody?: FeedLibraryLocalizedBody;
  now?: string;
}): Promise<FeedLibrarySaveResult> {
  const now = input.now ?? new Date().toISOString();
  const nodeId = input.item.topicNodeId;
  const existing = await loadCompanionWorkspaceNodeFromDb(db, nodeId);
  if (existing && !existing.deletedAt) return { nodeId, status: 'already_saved' };
  if (existing) {
    const parent = existing.parentNodeId ? await loadCompanionWorkspaceNodeFromDb(db, existing.parentNodeId) : null;
    const parentNodeId = parent && !parent.deletedAt ? parent.id : await requireInbox(db);
    const restored: WorkspaceNodeSnapshot = { ...existing, deletedAt: null, parentNodeId, updatedAt: now };
    await applyLocalNodeVersionsWithDbPort(db, [await toWorkspaceNativeNodeVersion(restored, input.hostName)], 'local_restore');
    return { nodeId, status: 'restored' };
  }
  const readwiseNodeId = await findReadwiseTopicForUrl(db, input.item.url);
  if (readwiseNodeId) return { nodeId: readwiseNodeId, status: 'already_in_library' };
  const parentNodeId = await requireInbox(db);
  const content = input.localizedBody?.content ?? formatFeedTopicContent(input.item);
  const title = normalizeNodeTitle(input.item.title.trim() || 'Untitled');
  const node: WorkspaceNodeSnapshot = {
    anchorLink: null,
    content,
    createdAt: now,
    hideTitleHeading: false,
    id: nodeId,
    ...(input.localizedBody ? {
      imageSources: input.localizedBody.imageSources,
      resourceReferences: input.localizedBody.resourceReferences
    } : {}),
    isTitleManual: true,
    kind: 'topic',
    openingText: resolveNodeOpeningText(content, title),
    parentNodeId,
    reading: null,
    reveal: null,
    review: null,
    title,
    updatedAt: now
  };
  await applyLocalNodeVersionsWithDbPort(db, [await toWorkspaceNativeNodeVersion(node, input.hostName)], 'local_mutation');
  return { nodeId, status: 'created' };
}

async function requireInbox(db: DbPort) {
  const inbox = await loadCompanionWorkspaceNodeFromDb(db, INBOX_NODE_ID);
  if (!inbox || inbox.deletedAt) throw new FeedLibrarySaveError('inbox_unavailable');
  return inbox.id;
}
