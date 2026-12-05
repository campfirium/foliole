import { VIRTUAL_ROOT_NODE_ID } from '../../lib/core/database/specialNodeIds';
import { readDiveNode, resolveDiveTopicIds, type Dive } from '../../lib/core/nodes/dive';

import { selectCanonicalVisibleNodeIds, type WorkspaceCanonicalSource } from './workspaceCanonicalSelectors';

type DiveCatalog = WorkspaceCanonicalSource<NonNullable<Parameters<typeof readDiveNode>[0]> & {
  deletedAt?: string | null;
  anchorLink?: unknown;
}>;

export function listVisibleDives(snapshot: DiveCatalog) {
  return selectCanonicalVisibleNodeIds(snapshot).flatMap(id => {
    const dive = readDiveNode(snapshot.nodesById[id]);
    return dive ? [dive] : [];
  });
}

function createDiveMembershipResolver(snapshot: DiveCatalog) {
  const visible = new Set(selectCanonicalVisibleNodeIds(snapshot));
  const children = new Map<string, string[]>();
  for (const id of visible) {
    const parent = snapshot.nodesById[id]?.parentNodeId;
    if (!parent) continue;
    const siblings = children.get(parent);
    if (siblings) siblings.push(id);
    else children.set(parent, [id]);
  }

  const kindOf = (id: string) => {
    const node = snapshot.nodesById[id];
    if (visible.has(id) && !node?.anchorLink && !node?.virtualFilter && id !== VIRTUAL_ROOT_NODE_ID) return node?.kind;
  };
  const childrenOf = (id: string) => children.get(id) ?? [];
  const resolve = (dive: Dive) => ({
    sources: dive.directSourceIds.filter(id => Boolean(kindOf(id))),
    topics: resolveDiveTopicIds(dive, { kindOf, childrenOf })
  });
  return Object.assign(resolve, { childrenOf, isVisible: (id: string) => visible.has(id) });
}

export function resolveDiveMembership(snapshot: DiveCatalog, dive: Dive) {
  return createDiveMembershipResolver(snapshot)(dive);
}

export function collectDiveMembershipTopicIds(snapshot: DiveCatalog, dives: readonly Dive[]) {
  if (dives.length === 0) return [];
  const resolveMembership = createDiveMembershipResolver(snapshot);
  return [...new Set(dives.flatMap((dive) => resolveMembership(dive).topics))];
}

/**
 * The entries a Dive's Flow runs over: its Topics plus every Topic or item under them. This matches the
 * stored-library read, which also drops a source whose ancestors are deleted or missing.
 */
export function resolveDiveFlowMemberIds(snapshot: DiveCatalog, dive: Dive) {
  const resolver = createDiveMembershipResolver(snapshot);
  const reachesRoot = (id: string) => {
    const seen = new Set<string>();
    let next: string | null = id;
    while (next && !seen.has(next)) {
      if (next === VIRTUAL_ROOT_NODE_ID || !resolver.isVisible(next)) return false;
      seen.add(next);
      next = snapshot.nodesById[next]!.parentNodeId;
    }
    return !next;
  };
  const pending = resolver({ ...dive, directSourceIds: dive.directSourceIds.filter(reachesRoot) }).topics;
  const members = new Set<string>();
  const visited = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const kind = snapshot.nodesById[id]?.kind;
    if (kind === 'topic' || kind === 'item') members.add(id);
    pending.push(...resolver.childrenOf(id));
  }
  return [...members].sort();
}
