import { readDiveNode } from '../nodes/dive.js';
import type { DiveTarget } from '../nodes/diveTarget.js';
import { parseManualChildOrder } from '../nodes/manualChildOrder.js';
import { parseVirtualNodeFilter } from '../nodes/virtualNodeFilter.js';
import { resolveLatestFirstStudyDate, type DatedDive, type StudyCapNode } from '../review/newItemLatestStudyDate.js';
import type { DbPort } from '../sync/dbPort.js';

import { readDiveTargets, readDiveTargetsFromPort } from './diveTargets.js';
import type { DatabaseDriver, DatabaseRow } from './driver.js';

const DIVE_NODES_SQL = `SELECT id, title, virtual_filter, manual_child_order FROM nodes
  WHERE id IN (SELECT value FROM json_each(?)) AND kind = 'folder' AND parent_id IS NULL AND +deleted_at IS NULL`;
const ANCESTRY_SQL = `WITH RECURSIVE chain(id) AS (
    SELECT ?
    UNION
    SELECT n.parent_id FROM chain JOIN nodes n ON n.id = chain.id WHERE n.parent_id IS NOT NULL
  ) SELECT n.id, n.parent_id, n.kind, n.deleted_at, n.virtual_filter, n.anchor_link
    FROM chain JOIN nodes n ON n.id = chain.id`;

interface DiveRow extends DatabaseRow { id: string; title: string; virtual_filter: string | null; manual_child_order: string | null }
interface ChainRow extends DatabaseRow {
  id: string; parent_id: string | null; kind: string;
  deleted_at: string | null; virtual_filter: string | null; anchor_link: string | null;
}

export interface NewItemDiveCapArgs { parentNodeId: string | null; now: string; newDayStartsAtHour: number }

export function readNewItemLatestStudyDate(driver: DatabaseDriver, args: NewItemDiveCapArgs) {
  const targets = readDiveTargets(driver);
  if (!targets.size || !args.parentNodeId) return null;
  return resolveCap(args, targets, driver.queryAll<DiveRow>(DIVE_NODES_SQL, [JSON.stringify([...targets.keys()])]),
    driver.queryAll<ChainRow>(ANCESTRY_SQL, [args.parentNodeId]));
}

export async function readNewItemLatestStudyDateFromPort(db: DbPort, args: NewItemDiveCapArgs) {
  const targets = await readDiveTargetsFromPort(db);
  if (!targets.size || !args.parentNodeId) return null;
  return resolveCap(args, targets, await db.query<DiveRow>(DIVE_NODES_SQL, [JSON.stringify([...targets.keys()])]),
    await db.query<ChainRow>(ANCESTRY_SQL, [args.parentNodeId]));
}

function resolveCap(args: NewItemDiveCapArgs, targets: Map<string, DiveTarget>, diveRows: DiveRow[], chainRows: ChainRow[]) {
  const dives: DatedDive[] = diveRows.flatMap(row => {
    const dive = readDiveNode({ id: row.id, title: row.title, kind: 'folder', parentNodeId: null,
      virtualFilter: parseVirtualNodeFilter(row.virtual_filter), manualChildOrder: parseManualChildOrder(row.manual_child_order) });
    return dive ? [{ directSourceIds: dive.directSourceIds, target: targets.get(row.id)! }] : [];
  });
  const chain = new Map<string, StudyCapNode>(chainRows.map(row => [row.id, {
    kind: row.kind, parentNodeId: row.parent_id, deletedAt: row.deleted_at,
    virtualFilter: row.virtual_filter, anchorLink: row.anchor_link
  }]));
  return resolveLatestFirstStudyDate({ ...args, dives, readNode: id => chain.get(id) });
}
