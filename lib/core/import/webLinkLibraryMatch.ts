import { loadCompanionWorkspaceNodeFromDb } from '../database/companionWorkspaceNodeRead.js';
import { INBOX_NODE_ID } from '../database/specialNodeIds.js';
import { toWorkspaceNativeNodeVersion } from '../database/workspaceNodeSyncVersion.js';
import { feedSourceUrlCandidates, findReadwiseTopicForUrl } from '../feed/feedLibrarySave.js';
import type { DbPort } from '../sync/dbPort.js';
import { applyLocalNodeVersionsWithDbPort } from '../sync/localNodeVersionApply.js';

import { arxivAbsUrl, parseArxivLink } from './arxivLink.js';
import { parseYoutubeVideoId, youtubeWatchUrl } from './youtubeLink.js';

/** Query parameters that only say where a click came from. */
const TRACKING_PARAMS = /^(?:utm_\w+|spm|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|igshid|yclid|_hsenc|_hsmi|share_source|share_medium)$/i;

/**
 * The address a web link import records as its source: no fragment or tracking parameters, and an arXiv
 * paper by its abstract page whichever of its abstract, PDF or web addresses was given. A YouTube video is
 * recorded by its own page, without the playlist or moment it was opened at.
 */
export function canonicalWebLinkSource(url: string) {
  const paper = parseArxivLink(url);
  if (paper) return arxivAbsUrl(paper);
  const videoId = parseYoutubeVideoId(url);
  if (videoId) return youtubeWatchUrl(videoId);
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  parsed.hash = '';
  for (const name of [...parsed.searchParams.keys()]) {
    if (TRACKING_PARAMS.test(name)) parsed.searchParams.delete(name);
  }
  return parsed.toString();
}

/** Every stored address that names the same page. */
function sourceCandidates(url: string) {
  const canonical = canonicalWebLinkSource(url);
  return [...new Set([...feedSourceUrlCandidates(url), ...feedSourceUrlCandidates(canonical)])];
}

export interface WebLinkLibraryMatch {
  /** The Topic was in the trash. */
  deleted: boolean;
  nodeId: string;
}

async function findImportedTopic(db: DbPort, candidates: string[]) {
  // A link that fell back to a note was imported as clipboard text, so its locator is never a web address.
  const rows = await db.query<{ deleted_at: string | null; node_id: string }>(
    `SELECT n.id AS node_id, n.deleted_at FROM import_sources s JOIN nodes n ON n.id = s.latest_node_id
     WHERE s.source_locator IN (SELECT value FROM json_each(?)) AND s.source_kind IN ('html', 'pdf')
     ORDER BY n.deleted_at IS NOT NULL, s.last_imported_at DESC LIMIT 1`,
    [JSON.stringify(candidates)]
  );
  return rows[0] ? { deleted: rows[0].deleted_at !== null, nodeId: rows[0].node_id } : null;
}

async function findSavedFeedTopic(db: DbPort, candidates: string[]) {
  try {
    const rows = await db.query<{ deleted_at: string | null; node_id: string }>(
      `SELECT n.id AS node_id, n.deleted_at FROM feed.feed_items i JOIN main.nodes n ON n.id = i.topic_node_id
       WHERE i.url IN (SELECT value FROM json_each(?)) ORDER BY n.deleted_at IS NOT NULL LIMIT 1`,
      [JSON.stringify(candidates)]
    );
    return rows[0] ? { deleted: rows[0].deleted_at !== null, nodeId: rows[0].node_id } : null;
  } catch {
    // No feed store on this connection: nothing has been saved from a feed here.
    return null;
  }
}

/**
 * The Topic already holding this page: one imported from the same link (any arXiv form of the same
 * paper, tracking parameters aside), a saved feed post, or a Readwise import. A Topic still in the
 * library wins over one in the trash.
 */
export async function findWebLinkLibraryTopic(db: DbPort, url: string): Promise<WebLinkLibraryMatch | null> {
  const candidates = sourceCandidates(url);
  if (candidates.length === 0) return null;
  const imported = await findImportedTopic(db, candidates);
  if (imported && !imported.deleted) return imported;
  const feed = await findSavedFeedTopic(db, candidates);
  if (feed && !feed.deleted) return feed;
  const readwise = await findReadwiseTopicForUrl(db, url) ?? await findReadwiseTopicForUrl(db, canonicalWebLinkSource(url));
  if (readwise) return { deleted: false, nodeId: readwise };
  return imported ?? feed;
}

/**
 * Readies a trashed Topic to come back: under its old parent, or in the Inbox when that is gone too (it moves there
 * while still in the trash). Returns the Topic and what was deleted together with it, which the one trash restore
 * brings back as a whole; null when there is nowhere to put it.
 */
export async function planWebLinkTopicRestore(db: DbPort, nodeId: string, hostName: string, now = new Date().toISOString()) {
  const existing = await loadCompanionWorkspaceNodeFromDb(db, nodeId);
  if (!existing?.deletedAt) return null;
  const parent = existing.parentNodeId ? await loadCompanionWorkspaceNodeFromDb(db, existing.parentNodeId) : null;
  if (!parent || parent.deletedAt) {
    const inbox = await loadCompanionWorkspaceNodeFromDb(db, INBOX_NODE_ID);
    if (!inbox || inbox.deletedAt) return null;
    const moved = { ...existing, parentNodeId: inbox.id, updatedAt: now };
    await applyLocalNodeVersionsWithDbPort(db, [await toWorkspaceNativeNodeVersion(moved, hostName)], 'local_mutation');
  }
  // Content below it that was deleted separately has another deletion time and stays in the trash.
  const rows = await db.query<{ id: string }>(
    `WITH RECURSIVE together(id) AS (
       SELECT id FROM nodes WHERE id = ?
       UNION SELECT n.id FROM nodes n JOIN together t ON n.parent_id = t.id WHERE n.deleted_at = ?
     ) SELECT id FROM together`,
    [nodeId, existing.deletedAt]
  );
  return rows.map(row => row.id);
}
