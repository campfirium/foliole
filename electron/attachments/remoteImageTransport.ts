import { fetchWithManualRedirect } from '../manualRedirectFetch.js';

import type { RemoteImageDiagnosticEvent } from './remoteImageDiagnostics.js';

export type RemoteImageFetchTransport = (sourceUrl: string, init: RequestInit) => Promise<Response>;

async function resolveElectronNetFetch(): Promise<RemoteImageFetchTransport | null> {
  if (!process.versions.electron) return null;
  try {
    const electronModule = await import('electron');
    const net = (electronModule as { net?: typeof Electron.net }).net;
    return typeof net?.fetch === 'function' ? (url, init) => fetchWithManualRedirect(net, url, init) : null;
  } catch {
    return null;
  }
}

export async function fetchRemoteImageWithRuntimeTransport(sourceUrl: string, init: RequestInit) {
  const electronNetFetch = await resolveElectronNetFetch();
  return electronNetFetch ? electronNetFetch(sourceUrl, init) : fetch(sourceUrl, init);
}

export function resolveRemoteImageTransportName(
  fetchTransportForTests: RemoteImageFetchTransport | null
): RemoteImageDiagnosticEvent['transport'] {
  return fetchTransportForTests ? 'test' : process.versions.electron ? 'electron.net.fetch' : 'global.fetch';
}
