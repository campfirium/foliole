const NODE_LINK_PREFIX = 'foliole://node/';
const MAX_LINK_LENGTH = 512;
const NODE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/u;

/** Returns null for an ID the link format cannot carry. */
export function buildNodeLink(nodeId: string): string | null {
  return NODE_ID.test(nodeId) ? `${NODE_LINK_PREFIX}${nodeId}` : null;
}

/**
 * Returns the node ID of a `foliole://node/<ID>` link. Unknown query parameters are ignored, so a
 * link that also names a place inside the content still opens the content itself. The prefix is
 * matched as text because WebViews disagree on how `URL` splits a custom scheme.
 */
export function parseNodeLink(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const link = raw.trim();
  if (link.length > MAX_LINK_LENGTH || !link.startsWith(NODE_LINK_PREFIX) || /\s/u.test(link)) return null;
  const nodeId = link.slice(NODE_LINK_PREFIX.length).split(/[?#]/u, 1)[0] ?? '';
  return NODE_ID.test(nodeId) ? nodeId : null;
}

/** Accepts a plain ID or a link where an ID is expected. Returns an empty string for a broken link. */
export function resolveNodeIdInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const value = raw.trim();
  return /^foliole:/iu.test(value) ? parseNodeLink(value) ?? '' : value;
}
