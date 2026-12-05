import { VIRTUAL_ROOT_NODE_ID } from '../database/specialNodeIds.js';
import { deepDiveState, resolveDeepDiveEnableDate, resolveLearningDate, type DiveTarget } from '../nodes/diveTarget.js';

export interface StudyCapNode {
  kind: string;
  parentNodeId: string | null;
  deletedAt?: string | null | undefined;
  virtualFilter?: unknown;
  anchorLink?: unknown;
}

export interface DatedDive {
  directSourceIds: readonly string[];
  target: DiveTarget | null;
}

/**
 * The latest calendar date a new item under `parentNodeId` may first be studied on: the earliest enable date of the
 * dated, unexpired Dives it belongs to, or null without one. Membership follows `readDiveFlowMembers`.
 */
export function resolveLatestFirstStudyDate(args: {
  parentNodeId: string | null;
  readNode: (id: string) => StudyCapNode | undefined;
  dives: Iterable<DatedDive>;
  now: string;
  newDayStartsAtHour: number;
}): string | null {
  const today = resolveLearningDate(new Date(args.now), args.newDayStartsAtHour);
  let sources: Set<string> | null = null;
  let latest: string | null = null;
  for (const dive of args.dives) {
    const state = deepDiveState(dive.target, today);
    if (state !== 'before' && state !== 'enabled') continue;
    sources ??= resolveContainingSources(args.parentNodeId, args.readNode);
    if (!dive.directSourceIds.some(id => sources!.has(id))) continue;
    const enableDate = resolveDeepDiveEnableDate(dive.target!);
    if (latest === null || enableDate < latest) latest = enableDate;
  }
  return latest;
}

/** The parent and ancestors that, as a Dive source, would take in an item created under the parent. */
function resolveContainingSources(parentNodeId: string | null, readNode: (id: string) => StudyCapNode | undefined) {
  const chain: Array<{ id: string; node: StudyCapNode }> = [];
  const seen = new Set<string>();
  for (let id = parentNodeId; id !== null;) {
    const node = readNode(id);
    if (!node || node.deletedAt || id === VIRTUAL_ROOT_NODE_ID || seen.has(id)) return new Set<string>();
    seen.add(id);
    chain.push({ id, node });
    id = node.parentNodeId;
  }
  const sources = new Set<string>();
  let reaches = false;
  for (const { id, node } of chain) {
    const plain = (node.kind === 'folder' || node.kind === 'topic') && !node.virtualFilter && !node.anchorLink;
    // Below the first topic everything is a member, so only the path down to it has to be plain.
    reaches = plain && (node.kind === 'topic' || reaches);
    if (reaches) sources.add(id);
  }
  return sources;
}
