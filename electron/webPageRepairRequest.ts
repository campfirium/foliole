import { holdForRenderer } from './heldRendererMessage.js';
import { IPC_WEB_PAGE_REPAIR_LISTENING_CHANNEL, IPC_WEB_PAGE_REPAIR_REQUESTED_CHANNEL } from './ipc/contracts.js';

let send: ((payload: { url: string }) => void) | null = null;

/** Installed before any window exists, so no window can say that it listens too early. */
export function installWebPageRepairRequests() {
  send ??= holdForRenderer<{ url: string }>({
    listening: IPC_WEB_PAGE_REPAIR_LISTENING_CHANNEL, message: IPC_WEB_PAGE_REPAIR_REQUESTED_CHANNEL
  });
}

/** Starts "Fix page capture" for the page in the workspace window, now or as soon as it is ready. */
export function requestWebPageRepair(url: string) {
  send?.({ url });
}
