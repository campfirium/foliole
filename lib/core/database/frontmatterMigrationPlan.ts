import type { NativeSyncNodeRecord } from '../../platform/nativeSyncContract.js';
import { findLeadingFrontmatter } from '../markdown/leadingFrontmatter.js';
import { buildResolutionRecord } from '../sync/syncNodeResolution.js';

/** A block larger than this stays in the body, like any other oversized node field would be refused. */
export const FRONTMATTER_MIGRATION_MAX_BYTES = 64 * 1024;

export type FrontmatterMigrationSkipReason =
  | 'already_split' | 'body_missing' | 'child_body_missing' | 'too_large';

export interface FrontmatterMigrationStep {
  /** The body without its leading YAML block (the successor's body). */
  body: string;
  frontmatter: string | null;
  nodeId: string;
  previousVersionId: string;
  record: NativeSyncNodeRecord;
}

export interface FrontmatterMigrationPlan {
  migrated: FrontmatterMigrationStep[];
  skipped: Array<{ nodeId: string; reason: FrontmatterMigrationSkipReason }>;
}

type Snapshot = NativeSyncNodeRecord['snapshot'];
type Shift = { kind: 'none' } | { kind: 'shifted' | 'unlocated'; value: string };

interface Patch { by: number; frontmatter: string | null; body: string | null; parentId: string | null }

/**
 * Offsets of a text anchor point into its parent's body; only those move when the YAML leaves the body.
 * A highlight that reaches into the block was made by mistake: it loses its place and its card stays.
 */
export function shiftAnchorLink(anchorLink: string | null, by: number): Shift {
  if (!anchorLink) return { kind: 'none' };
  let anchor: { locator?: Record<string, unknown> };
  try { anchor = JSON.parse(anchorLink) as typeof anchor; } catch { return { kind: 'none' }; }
  const locator = anchor.locator;
  if (!locator || typeof locator !== 'object') return { kind: 'none' };
  const spans: Array<Record<string, unknown>> = Array.isArray(locator.ranges)
    ? locator.ranges as Array<Record<string, unknown>>
    : isBodyTextSpan(locator) ? [locator] : [];
  if (!spans.length) return { kind: 'none' };
  if (spans.some(span => typeof span.from !== 'number' || typeof span.to !== 'number')) return { kind: 'none' };
  if (spans.some(span => (span.from as number) < by)) {
    delete anchor.locator;
    return { kind: 'unlocated', value: JSON.stringify(anchor) };
  }
  for (const span of spans) { span.from = (span.from as number) - by; span.to = (span.to as number) - by; }
  return { kind: 'shifted', value: JSON.stringify(anchor) };
}

/** PDF, image and formula locators carry offsets of their own source, not of the body text. */
function isBodyTextSpan(locator: Record<string, unknown>) {
  return typeof locator.from === 'number' && typeof locator.to === 'number' &&
    typeof locator.originalText === 'string' &&
    !('attachmentId' in locator) && !('page' in locator) && !('pages' in locator) && !('x' in locator);
}

/** Both devices must derive the same successor from the same stored version, whatever form it was read in. */
function normalizeInput(snapshot: Snapshot): Snapshot {
  const entries = Object.entries(snapshot).filter(([key, value]) =>
    value !== undefined && key !== 'content' && key !== 'position');
  return Object.fromEntries(entries) as unknown as Snapshot;
}

function utf8Length(value: string) {
  return new TextEncoder().encode(value).length;
}

function patchParent(parent: NativeSyncNodeRecord, children: NativeSyncNodeRecord[],
  skipped: FrontmatterMigrationPlan['skipped']): Patch | null {
  const nodeId = parent.object_id;
  if (parent.snapshot.frontmatter) { skipped.push({ nodeId, reason: 'already_split' }); return null; }
  const source = parent.body_text;
  if (typeof source !== 'string') { skipped.push({ nodeId, reason: 'body_missing' }); return null; }
  const block = findLeadingFrontmatter(source);
  if (!block) return null;
  const frontmatter = source.slice(0, block.bodyStart);
  if (utf8Length(frontmatter) > FRONTMATTER_MIGRATION_MAX_BYTES) {
    skipped.push({ nodeId, reason: 'too_large' }); return null;
  }
  for (const child of children) {
    if (shiftAnchorLink(child.snapshot.anchor_link, block.bodyStart).kind === 'none') continue;
    if (typeof child.body_text !== 'string') { skipped.push({ nodeId, reason: 'child_body_missing' }); return null; }
  }
  return { by: block.bodyStart, frontmatter, body: source.slice(block.bodyStart), parentId: null };
}

/**
 * Plans the one-time move of leading YAML out of node bodies. Pure: the same stored versions always yield
 * the same successor versions, so every device that migrates derives identical history.
 * A parent moves only together with every child whose anchor points into its text; if any of them
 * cannot move, none do and the YAML stays in the body.
 */
export function planFrontmatterMigration(nodes: readonly NativeSyncNodeRecord[]): FrontmatterMigrationPlan {
  const byId = new Map(nodes.map(node => [node.object_id, node]));
  const childrenOf = new Map<string, NativeSyncNodeRecord[]>();
  for (const node of nodes) {
    const parentId = node.snapshot.parent_id;
    if (parentId && byId.has(parentId) && node.snapshot.anchor_link) {
      childrenOf.set(parentId, [...childrenOf.get(parentId) ?? [], node]);
    }
  }
  const skipped: FrontmatterMigrationPlan['skipped'] = [];
  const own = new Map<string, Patch>();
  const shifts = new Map<string, { by: number; parent: NativeSyncNodeRecord }>();
  for (const node of nodes) {
    const children = childrenOf.get(node.object_id) ?? [];
    const patch = patchParent(node, children, skipped);
    if (!patch) continue;
    own.set(node.object_id, patch);
    for (const child of children) {
      if (shiftAnchorLink(child.snapshot.anchor_link, patch.by).kind !== 'none') {
        shifts.set(child.object_id, { by: patch.by, parent: node });
      }
    }
  }
  const migrated = new Map<string, FrontmatterMigrationStep>();
  const build = (node: NativeSyncNodeRecord): FrontmatterMigrationStep => {
    const done = migrated.get(node.object_id);
    if (done) return done;
    const patch = own.get(node.object_id);
    const shift = shifts.get(node.object_id);
    const snapshot: Record<string, unknown> = { ...normalizeInput(node.snapshot) };
    if (patch?.frontmatter) snapshot.frontmatter = patch.frontmatter;
    if (shift) {
      const moved = shiftAnchorLink(node.snapshot.anchor_link, shift.by);
      if (moved.kind !== 'none') snapshot.anchor_link = moved.value;
      if (moved.kind === 'unlocated') snapshot.anchor_resolution_status = 'unmapped_missing';
      // The check follows the parent's text; it moves to the successor only if it was made against its current version.
      if (node.snapshot.anchor_source_version_id === shift.parent.version_id) {
        snapshot.anchor_source_version_id = build(shift.parent).record.version_id;
      }
    }
    const body = patch?.body ?? node.body_text as string;
    const record = buildResolutionRecord([node], node, body, snapshot as unknown as Snapshot);
    const step = { body, frontmatter: patch?.frontmatter ?? null, nodeId: node.object_id,
      previousVersionId: node.version_id!, record };
    migrated.set(node.object_id, step);
    return step;
  };
  const affected = new Set([...own.keys(), ...shifts.keys()]);
  const steps = nodes.filter(node => affected.has(node.object_id)).map(build)
    .sort((left, right) => left.nodeId < right.nodeId ? -1 : left.nodeId > right.nodeId ? 1 : 0);
  return { migrated: steps, skipped };
}
