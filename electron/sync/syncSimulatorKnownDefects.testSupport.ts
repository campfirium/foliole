// Product defects the simulator has found and that are not fixed yet. Only the object a defect strands is let
// through; everything else must still converge. Delete the entry (and its scenario) together with the fix.
import type { SimDevice, SimWorld } from './syncSimulatorWorld.testSupport.js';

export interface ObjectFailure { nodeId: string; message: string; where: string }

/** Nodes a known defect leaves differing, each with the phones that are stuck on it. */
export type StrandedNodes = ReadonlyMap<string, ReadonlySet<string>>;

/** True when `ancestor` leads to `versionId` in this library, along every parent. */
const LEADS_TO = `WITH RECURSIVE line(version_id) AS (SELECT ?
  UNION SELECT p.parent_version_id FROM node_sync_version_parents p JOIN line l ON l.version_id = p.version_id)
  SELECT 1 FROM line WHERE version_id = ?`;

/**
 * A phone that checked a highlight or cloze against its parent keeps that check as an unpublished change, and lets a
 * successor of its version through only along the successor's first parent and only when a place the phone moved the
 * anchor to is the successor's too. Otherwise it refuses the successor for good.
 */
function refusesSuccessorAfterStamping(phone: SimDevice, member: SimDevice, nodeId: string) {
  const mine = phone.peer.sqlite.prepare(`SELECT n.current_version_id AS head, n.anchor_link AS anchor,
    json_extract(v.snapshot_json, '$.anchor_link') AS published FROM nodes n
    JOIN node_sync_versions v ON v.version_id = n.current_version_id WHERE n.id = ? AND n.sync_dirty = 1
    AND n.anchor_link IS NOT NULL AND n.anchor_resolution_status IS NOT NULL`)
    .get(nodeId) as { head: string; anchor: string; published: string } | undefined;
  const theirs = member.peer.sqlite.prepare(`SELECT n.current_version_id AS head, n.anchor_link AS anchor,
    v.parent_version_id AS first FROM nodes n JOIN node_sync_versions v ON v.version_id = n.current_version_id
    WHERE n.id = ?`).get(nodeId) as { head: string; anchor: string; first: string | null } | undefined;
  if (!mine || !theirs?.first || theirs.head === mine.head) return false;
  const leads = (to: string) => Boolean(member.peer.sqlite.prepare(LEADS_TO).get(to, mine.head));
  if (!leads(theirs.head)) return false;
  return !leads(theirs.first) || (mine.anchor !== mine.published && mine.anchor !== theirs.anchor);
}

/**
 * Which phones a known defect leaves behind, or null when anything stuck is not that defect: every difference and
 * refusal of a node must be between such a phone and a member it refuses.
 */
export function knownDefectNodes(world: SimWorld,
  stuck: readonly { nodeId: string; where: string; message?: string }[]): StrandedNodes | null {
  const stranded = new Map<string, Set<string>>();
  for (const { nodeId, where, message } of stuck) {
    const [pair, type] = where.split(' ') as [string, string];
    const [left, right] = pair.split('<>').map(id => world.members.find(device => device.id === id));
    const phone = left && !left.desktop ? left : right && !right.desktop ? right : undefined;
    const other = phone === left ? right : left;
    if (!phone || !other || type !== 'node' || (message && message !== `sync_node_apply_blocked:${nodeId}`)
      || !refusesSuccessorAfterStamping(phone, other, nodeId)) return null;
    stranded.set(nodeId, new Set([...stranded.get(nodeId) ?? [], phone.id]));
  }
  for (const [nodeId, phones] of stranded) {
    for (const phone of phones) world.trace.push(`known defect: ${phone} refuses ${nodeId}`);
  }
  return stranded;
}
