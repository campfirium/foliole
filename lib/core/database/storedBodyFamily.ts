import { BODY_PART_ID_PREFIX, BODY_PART_NUMBER_WIDTH, BODY_PART_SLOT_ID_LENGTH, bodyPartPrefix } from './bodyPartitionIdentity.js';
import type { DatabaseDriver } from './driver.js';
import { readBodyPartSlots } from './partitionedNodeBody.js';

export interface StoredBodyMember {
  /** Offset of this member's text inside the joined body. */
  base: number;
  content: string;
  deletedAt: string | null;
  id: string;
  imageSources: string | null;
  resourceReferences: string | null;
  title: string;
  updatedAt: string;
}

export interface StoredBodyFamily {
  content: string;
  /** Offsets in `content` where a removed part's text is missing. */
  gaps: number[];
  root: StoredBodyMember;
  parts: StoredBodyMember[];
}

interface MemberRow extends Record<string, unknown> {
  content: string;
  deleted_at: string | null;
  image_sources: string | null;
  parent_id: string | null;
  resource_references: string | null;
  title: string;
  updated_at: string;
}

function readMemberRow(driver: DatabaseDriver, nodeId: string) {
  return driver.queryOne<MemberRow>(`SELECT content, title, parent_id, deleted_at, updated_at, image_sources,
    resource_references FROM nodes WHERE id = ?`, [nodeId]);
}

function toMember(id: string, row: MemberRow, base: number): StoredBodyMember {
  return { base, content: row.content, deletedAt: row.deleted_at, id, imageSources: row.image_sources,
    resourceReferences: row.resource_references, title: row.title, updatedAt: row.updated_at };
}

// A live topic takes back every live part, wherever it was moved. A trashed one takes only the parts
// that went to Trash with it; parts removed earlier stay on their own.
function belongs(row: MemberRow, containerId: string, rootDeletedAt: string | null) {
  if (rootDeletedAt === null) return row.deleted_at === null;
  return row.deleted_at === rootDeletedAt || (row.deleted_at === null && row.parent_id === containerId);
}

/** Joins an automatically split body by slot number, whatever the current display order is. */
export function readStoredBodyFamily(driver: DatabaseDriver, rootId: string): StoredBodyFamily | null {
  const rootRow = readMemberRow(driver, rootId);
  if (!rootRow) return null;
  const root = toMember(rootId, rootRow, 0);
  const parts: StoredBodyMember[] = [];
  const texts = [root.content];
  let length = root.content.length;
  const gaps: number[] = [];
  const visit = (containerId: string) => {
    const slots = [...readBodyPartSlots(driver, containerId).values()].reverse();
    for (const slot of slots) {
      const row = readMemberRow(driver, slot.id);
      if (!row || !belongs(row, containerId, root.deletedAt)) {
        gaps.push(length);
        continue;
      }
      parts.push(toMember(slot.id, row, length));
      texts.push(row.content);
      length += row.content.length;
      visit(slot.id);
    }
  };
  visit(rootId);
  return { content: texts.join(''), gaps, root, parts };
}

/** Topics that own automatic parts. Parts cannot be traced back by id, so every owner is checked once. */
export function listStoredBodyFamilyRootIds(driver: DatabaseDriver) {
  const prefixLength = BODY_PART_SLOT_ID_LENGTH - BODY_PART_NUMBER_WIDTH;
  const prefixes = new Set(driver.queryAll<{ prefix: string }>(
    'SELECT DISTINCT substr(id, 1, ?) AS prefix FROM nodes WHERE id >= ? AND id < ?',
    [prefixLength, BODY_PART_ID_PREFIX, `${BODY_PART_ID_PREFIX}￿`]).map(row => row.prefix));
  if (!prefixes.size) return [];
  return driver.queryAll<{ id: string }>(
    'SELECT id FROM nodes WHERE substr(id, 1, ?) <> ? ORDER BY id', [BODY_PART_ID_PREFIX.length, BODY_PART_ID_PREFIX])
    .map(row => row.id).filter(id => prefixes.has(bodyPartPrefix(id)));
}
