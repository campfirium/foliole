import { getElectronAPI } from '../electronApi';

/** Someone chose "Fix page capture" in the browser extension. Subscribe once the workspace can show the repair. */
export function subscribeBrowserPageRepair(handler: (url: string) => void) {
  return getElectronAPI()?.onWebPageRepairRequested?.(({ url }) => handler(url));
}
