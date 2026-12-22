/** Ids per read, below every SQLite host-parameter limit in use. */
const IDS_PER_READ = 200;
/** Text one batch may bring into memory; a single larger group still goes through alone. */
const BATCH_TEXT_LENGTH = 2 * 1024 * 1024;
const BATCH_NODES = 1_000;

/** Everything `String.prototype.trim` removes except the line feed, which would end the delimiter line. */
const DELIMITER_LEADING_SPACE = [9, 11, 12, 13, 32, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200,
  8201, 8202, 8232, 8233, 8239, 8287, 12288, 65279].join(',');

/**
 * Which nodes the migration has to look at, without their text: `candidate` marks bodies that open like a YAML
 * block, the others are kept because their anchor may point into one.
 */
export const FRONTMATTER_INDEX_SQL = `SELECT id, parent_id, candidate, size FROM (
  SELECT n.id AS id, json_extract(v.snapshot_json, '$.parent_id') AS parent_id,
    json_extract(v.snapshot_json, '$.anchor_link') IS NOT NULL AS anchored,
    substr(ltrim(n.content, char(${DELIMITER_LEADING_SPACE})), 1, 3) = '---' AS candidate,
    length(n.content) + length(v.snapshot_json) AS size
  FROM nodes n JOIN node_sync_versions v ON v.version_id = n.current_version_id WHERE v.snapshot_json IS NOT NULL
) WHERE candidate OR anchored ORDER BY id`;

export type FrontmatterIndexRow = { id: string; parent_id: string | null; candidate: number; size: number };

/**
 * Candidates together with the nodes anchored in them, and theirs in turn when such a node opens with a block itself:
 * a successor version can depend on its parent's, so a group is planned whole or its versions would differ by device.
 */
function dependentGroups(index: readonly FrontmatterIndexRow[]) {
  const byId = new Map(index.map(row => [row.id, row]));
  const childrenOf = new Map<string, FrontmatterIndexRow[]>();
  for (const row of index) {
    if (!row.parent_id || !byId.get(row.parent_id)?.candidate) continue;
    const siblings = childrenOf.get(row.parent_id);
    if (siblings) siblings.push(row); else childrenOf.set(row.parent_id, [row]);
  }
  const grouped = new Set<string>();
  const groups: FrontmatterIndexRow[][] = [];
  for (const start of index) {
    if (!start.candidate || grouped.has(start.id)) continue;
    let root = start;
    for (const seen = new Set([start.id]); root.parent_id;) {
      const parent = byId.get(root.parent_id);
      if (!parent?.candidate || seen.has(parent.id)) break;
      seen.add(parent.id);
      root = parent;
    }
    const group = [root];
    grouped.add(root.id);
    // The loop also visits what it appends, so it walks the whole chain below the root.
    for (const member of group) for (const child of childrenOf.get(member.id) ?? []) {
      if (grouped.has(child.id)) continue;
      grouped.add(child.id);
      group.push(child);
    }
    groups.push(group);
  }
  return groups;
}

/** Node ids per batch; a group is never divided. */
export function frontmatterMigrationBatches(index: readonly FrontmatterIndexRow[]) {
  const batches: string[][] = [];
  let ids: string[] = [];
  let size = 0;
  for (const group of dependentGroups(index)) {
    const groupSize = group.reduce((sum, row) => sum + row.size, 0);
    if (ids.length && (size + groupSize > BATCH_TEXT_LENGTH || ids.length + group.length > BATCH_NODES)) {
      batches.push(ids);
      ids = [];
      size = 0;
    }
    for (const row of group) ids.push(row.id);
    size += groupSize;
  }
  if (ids.length) batches.push(ids);
  return batches;
}

export function chunkIds(ids: readonly string[]) {
  return Array.from({ length: Math.ceil(ids.length / IDS_PER_READ) }, (_, page) =>
    ids.slice(page * IDS_PER_READ, (page + 1) * IDS_PER_READ));
}
