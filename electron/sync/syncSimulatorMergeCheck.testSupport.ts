// "Joining by merging only adds": what the user could see on the joining device or in the group just before the
// merge is still visible on every member afterwards. Matched by title and text, never by node id or by the merge's
// own record of the copies it made, so a copy under a new id counts and a body in Trash or history does not.
import { join } from './syncSimulatorMembership.testSupport.js';
import { settleAll } from './syncSimulatorRounds.testSupport.js';
import type { SimDevice, SimWorld } from './syncSimulatorWorld.testSupport.js';

interface Row {
  id: string; parent_id: string | null; kind: string; title: string; content: string | null;
  current_version_id: string | null; deleted_at: string | null;
}

interface Held {
  from: string; id: string; kind: string; title: string; versionId: string | null;
  markers: string[]; reviews: string[];
}

const rows = <T>(device: SimDevice, sql: string, ...params: unknown[]) =>
  device.peer.sqlite.prepare(sql).all(...params) as T[];

/** The simulator's content keeps its title through edits, moves and merge copies. */
const simRows = (device: SimDevice) => rows<Row>(device, `SELECT id, parent_id, kind, title, content,
  current_version_id, deleted_at FROM nodes WHERE virtual_filter IS NULL ORDER BY id`);

/** Out of Trash, under folders that are all out of Trash. */
function visible(device: SimDevice) {
  const all = simRows(device);
  const byId = new Map(all.map(row => [row.id, row]));
  const shown = (row: Row) => {
    const seen = new Set<string>();
    for (let current: Row | undefined = row; current && !seen.has(current.id);
      current = byId.get(current.parent_id ?? '')) {
      if (current.deleted_at) return false;
      seen.add(current.id);
    }
    return true;
  };
  return all.filter(row => row.title.startsWith('sim-') && shown(row));
}

const alternatives = (device: SimDevice, nodeId: string) => rows<{ body_text: string }>(device,
  `SELECT body_text FROM node_text_alternatives WHERE node_id = ? AND status = 'available' AND expires_at > ?`,
  nodeId, new Date().toISOString()).map(row => row.body_text);

const reviewsOf = (device: SimDevice, nodeId: string) => rows<{ grade: number; reviewed_at: string }>(device,
  'SELECT grade, reviewed_at FROM review_log WHERE node_id = ?', nodeId).map(row => `${row.grade} at ${row.reviewed_at}`);

const descendsFrom = (device: SimDevice, versionId: string | null, ancestor: string) => rows(device,
  `WITH RECURSIVE line(version_id) AS (SELECT ? UNION SELECT p.parent_version_id
     FROM node_sync_version_parents p JOIN line l ON l.version_id = p.version_id)
   SELECT 1 FROM line WHERE version_id = ?`, versionId, ancestor).length > 0;

/** What the joining device put in Trash while the group changed nothing there may stay in Trash. */
function trashedUnopposed(joiner: SimDevice, group: SimDevice) {
  const theirs = new Map(simRows(group).map(row => [row.id, row.current_version_id]));
  return new Set(simRows(joiner).filter(row => {
    const version = theirs.get(row.id);
    return row.deleted_at && version && descendsFrom(joiner, row.current_version_id, version);
  }).map(row => row.id));
}

/**
 * Known defects (`noteInAFolderTrashedApartStaysHidden`, `itemEditedInAFolderTrashedApartStaysHidden`): a folder the
 * joining device trashed apart also hides what the group holds in it that the joining device never had or had since
 * permanently deleted, and items the group edited. Left out of the check until they are fixed.
 */
function hiddenByFolderTrashedApart(joiner: SimDevice, group: SimDevice, dropped: ReadonlySet<string>) {
  const mine = new Map(simRows(joiner).map(row => [row.id, row]));
  const theirs = new Map(simRows(group).map(row => [row.id, row]));
  const inside = (row: Row) => {
    const seen = new Set<string>();
    for (let parent = theirs.get(row.parent_id ?? ''); parent && !seen.has(parent.id);
      parent = theirs.get(parent.parent_id ?? '')) {
      if (dropped.has(parent.id)) return true;
      seen.add(parent.id);
    }
    return false;
  };
  return [...theirs.values()].filter(row => (row.kind === 'item' || !mine.get(row.id)?.deleted_at) && inside(row)).map(row => row.id);
}

function snapshot(joiner: SimDevice, group: SimDevice) {
  const dropped = trashedUnopposed(joiner, group);
  for (const id of hiddenByFolderTrashedApart(joiner, group, dropped)) dropped.add(id);
  return [joiner, group].flatMap(device => visible(device).filter(row => !dropped.has(row.id)).map((row): Held => {
    const texts = [row.content ?? '', ...alternatives(device, row.id)].join('\n');
    return { from: device.id, id: row.id, kind: row.kind, title: row.title, versionId: row.current_version_id,
      markers: [...new Set(texts.match(/«e\d+»/g))], reviews: reviewsOf(device, row.id) };
  }));
}

/** A topic keeps three alternatives at most, so beyond that an older body may rightly be gone. */
const ALTERNATIVE_LIMIT = 3;

function missing(member: SimDevice, held: readonly Held[]) {
  const shown = visible(member);
  const texts = new Map(shown.map(row => [row.id, [row.content ?? '', ...alternatives(member, row.id)]]));
  const problems = new Set<string>();
  for (const entry of held) {
    const was = `${member.id} no longer shows`;
    const same = shown.filter(row => row.title === entry.title);
    if (!same.length) {
      problems.add(`only adds: ${was} ${entry.title} (${entry.id}, visible on ${entry.from})`);
      continue;
    }
    for (const marker of entry.markers) {
      if ([...texts.values()].some(bodies => bodies.some(body => body.includes(marker)))) continue;
      // An item or folder keeps a losing body in history only, by design; a topic must offer it.
      if (entry.kind !== 'topic' && same.some(row => descendsFrom(member, row.current_version_id, entry.versionId!))) {
        continue;
      }
      if (entry.kind === 'topic' && same.some(row => alternatives(member, row.id).length >= ALTERNATIVE_LIMIT)) continue;
      problems.add(`only adds: ${was} ${marker} of ${entry.title} (from ${entry.from})`);
    }
    for (const review of entry.reviews) {
      if (!same.some(row => reviewsOf(member, row.id).includes(review))) {
        problems.add(`only adds: ${was} the review ${review} of ${entry.title} (from ${entry.from})`);
      }
    }
  }
  return [...problems];
}

/**
 * Merges an outside device into a settled group, syncs until settled and says what the merge took away.
 * `differing` holds the nodes a known defect left apart.
 */
export async function mergeAndCheck(world: SimWorld, joiner: SimDevice, provider: SimDevice) {
  const held = snapshot(joiner, provider);
  await join(world, joiner, provider, 'merge');
  const differing = await settleAll(world);
  const problems = world.members.flatMap(member => missing(member, held));
  world.trace.push(`checked ${held.length} entries after ${joiner.id} merged: ${problems.length} missing`);
  return { differing, held, problems };
}
