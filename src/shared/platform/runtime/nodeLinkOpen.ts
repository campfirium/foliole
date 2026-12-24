import { parseNodeLink } from '../../../../lib/platform/nodeLink';
import { getElectronAPI } from '../electronApi';
import { isDesktopRuntime } from '../runtime';

/** Receives a node ID, or an empty string when the link itself is broken. */
type NodeLinkHandler = (nodeId: string) => void;

const handlers = new Set<NodeLinkHandler>();

export function isFolioleLink(target: string) {
  return /^\s*foliole:/iu.test(target);
}

/** Opens a link clicked inside the app, without a round trip through the operating system. */
export function requestNodeLinkOpen(link: string) {
  const nodeId = parseNodeLink(link) ?? '';
  handlers.forEach((handler) => handler(nodeId));
}

/** Subscribe only once the library can be searched: the desktop host delivers a waiting link right away. */
export function subscribeNodeLinkOpen(handler: NodeLinkHandler) {
  handlers.add(handler);
  const unlisten = isDesktopRuntime()
    ? getElectronAPI()?.onNodeLinkOpened?.(({ nodeId }) => handler(nodeId))
    : undefined;
  return () => {
    handlers.delete(handler);
    unlisten?.();
  };
}
