import { app, ipcMain, type BrowserWindow, type WebContents } from 'electron';

import { parseNodeLink } from '../lib/platform/nodeLink.js';

import { IPC_NODE_LINK_LISTENING_CHANNEL, IPC_NODE_LINK_OPENED_CHANNEL } from './ipc/contracts.js';

/** Only brings Foliole up; the browser extension offers it when Foliole is closed. */
const FOLIOLE_OPEN_LINK = /^foliole:\/\/open\/?$/iu;

export function isFolioleLinkArg(arg: string) {
  return /^foliole:/iu.test(arg);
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

/**
 * Holds the latest `foliole://` link until the workspace window can show it. The renderer says when it
 * listens, because a link that launches the app arrives long before the library is loaded.
 */
export function installNodeLinkOpenLifecycle(openMainWindow: () => Promise<BrowserWindow | null>) {
  /** An empty string stands for a broken link, so the user still learns that nothing was found. */
  let pendingNodeId: string | null = null;
  let listener: WebContents | null = null;
  const windowRequest = createWindowRequest(openMainWindow);
  const observedContents = new WeakSet<WebContents>();

  const deliver = () => {
    if (pendingNodeId === null || !listener || listener.isDestroyed()) return;
    const nodeId = pendingNodeId;
    pendingNodeId = null;
    listener.send(IPC_NODE_LINK_OPENED_CHANNEL, { nodeId });
  };
  const receive = (link: string) => {
    if (FOLIOLE_OPEN_LINK.test(link)) return windowRequest.request();
    pendingNodeId = parseNodeLink(link) ?? '';
    windowRequest.request();
    deliver();
  };
  const receiveArgv = (argv: readonly string[]) => {
    const link = argv.filter(isFolioleLinkArg).at(-1);
    if (link) receive(link);
    return Boolean(link);
  };
  const forgetOnReload = (contents: WebContents) => {
    if (observedContents.has(contents)) return;
    observedContents.add(contents);
    contents.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument && listener === contents) listener = null;
    });
  };

  ipcMain.on(IPC_NODE_LINK_LISTENING_CHANNEL, (event, listening: unknown) => {
    if (listening !== true) {
      if (listener === event.sender) listener = null;
      return;
    }
    listener = event.sender;
    forgetOnReload(event.sender);
    deliver();
  });
  app.on('open-url', (event, url) => {
    event.preventDefault();
    receive(url);
  });
  receiveArgv(process.argv);

  return { markStarted: windowRequest.markStarted, receiveArgv };
}
