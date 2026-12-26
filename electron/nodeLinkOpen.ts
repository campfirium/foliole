import { app, type BrowserWindow } from 'electron';

import { parseNodeLink } from '../lib/platform/nodeLink.js';

import { holdForRenderer } from './heldRendererMessage.js';
import { IPC_NODE_LINK_LISTENING_CHANNEL, IPC_NODE_LINK_OPENED_CHANNEL } from './ipc/contracts.js';

/** Only brings Foliole up; the browser extension offers it when Foliole is closed. */
const FOLIOLE_OPEN_LINK = /^foliole:\/\/open\/?$/iu;

export function isFolioleLinkArg(arg: string) {
  return /^foliole:/iu.test(arg);
}

let openNodeFromHere: ((nodeId: string) => void) | null = null;

/** Opens content the way its `foliole://node/<ID>` link would, for a request that did not arrive as a link. */
export function openNodeInWorkspace(nodeId: string) {
  openNodeFromHere?.(nodeId);
}

/** Waits for startup, and never creates two windows for two links in a row. */
function createWindowRequest(openMainWindow: () => Promise<BrowserWindow | null>) {
  let hasStarted = false;
  let isOpening = false;
  let isRequested = false;
  const show = () => {
    if (!hasStarted || !isRequested || isOpening) return;
    isRequested = false;
    isOpening = true;
    void openMainWindow().finally(() => {
      isOpening = false;
      show();
    });
  };
  return {
    markStarted: () => {
      hasStarted = true;
      show();
    },
    request: () => {
      isRequested = true;
      show();
    }
  };
}

/** Keeps the latest `foliole://` link until the workspace window can show it. */
export function installNodeLinkOpenLifecycle(openMainWindow: () => Promise<BrowserWindow | null>) {
  const windowRequest = createWindowRequest(openMainWindow);
  const openNode = holdForRenderer<{ nodeId: string }>({
    listening: IPC_NODE_LINK_LISTENING_CHANNEL, message: IPC_NODE_LINK_OPENED_CHANNEL
  });
  const showNode = (nodeId: string) => {
    windowRequest.request();
    openNode({ nodeId });
  };
  openNodeFromHere = showNode;
  const receive = (link: string) => {
    if (FOLIOLE_OPEN_LINK.test(link)) return windowRequest.request();
    // An empty string stands for a broken link, so the user still learns that nothing was found.
    showNode(parseNodeLink(link) ?? '');
  };
  const receiveArgv = (argv: readonly string[]) => {
    const link = argv.filter(isFolioleLinkArg).at(-1);
    if (link) receive(link);
    return Boolean(link);
  };
  app.on('open-url', (event, url) => {
    event.preventDefault();
    receive(url);
  });
  receiveArgv(process.argv);

  return { markStarted: windowRequest.markStarted, receiveArgv };
}
