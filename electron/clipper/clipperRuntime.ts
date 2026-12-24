import type http from 'node:http';

import type { BrowserWindow } from 'electron';

import type { BrowserClipperState } from '../../lib/platform/nativeBrowserClipperContract.js';
import { notifyManagedInboxUpdated } from '../import/managedInboxEvents.js';

import { clipperExtensionId, confirmClipperConnection, isOfficialClipperOrigin } from './clipperConnectionDialog.js';
import { createClipperConnectionRequests } from './clipperConnectionRequests.js';
import { importClippedPage } from './clipperPageImport.js';
import { createClipperHttpServer } from './clipperServer.js';
import { isClipperKeyGranted, loadClipperSettings, saveClipperSettings, type ClipperSettings } from './clipperSettings.js';

/** The extension looks at the same ports (`extension/foliole.js`). A development build and the installed app each take one. */
export const CLIPPER_PORTS = [47613, 47614, 47615, 47616];

interface ActiveClipper { requests: ReturnType<typeof createClipperConnectionRequests>; server: http.Server }

let active: ActiveClipper | null = null;
let openMainWindow: () => Promise<BrowserWindow | null> = async () => null;
let change: Promise<unknown> = Promise.resolve();

function listen(server: http.Server, port: number) {
  return new Promise<boolean>((resolve, reject) => {
    const fail = (error: NodeJS.ErrnoException) => (error.code === 'EADDRINUSE' ? resolve(false) : reject(error));
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', fail);
      resolve(true);
    });
  });
}

async function start(settings: ClipperSettings) {
  if (active) return;
  // The number must outlive this run, or a connected extension would not recognize Foliole again.
  saveClipperSettings(settings);
  const requests = createClipperConnectionRequests({
    confirm: (origin) => confirmClipperConnection(origin, openMainWindow),
    saveGrant: (grant) => {
      const current = loadClipperSettings();
      saveClipperSettings({ ...current, grants: [...current.grants, grant] });
    }
  });
  const server = createClipperHttpServer({
    connect: requests.answer,
    importPage: (page) => importClippedPage(page, { notifyImported: notifyManagedInboxUpdated }),
    instance: settings.instance,
    isAuthorized: (origin, authorization) => isClipperKeyGranted(loadClipperSettings().grants, origin, authorization)
  });
  for (const port of CLIPPER_PORTS) {
    if (!(await listen(server, port))) continue;
    active = { requests, server };
    return;
  }
}

export function stopClipper() {
  // A page being saved is finished; nothing new is accepted.
  active?.server.close();
  active = null;
}

/** Listens only once the user has turned the browser extension on. */
export function startClipperIfEnabled(openWindow: () => Promise<BrowserWindow | null>) {
  openMainWindow = openWindow;
  return runChange(async () => {
    const settings = loadClipperSettings();
    if (settings.enabled) await start(settings);
  });
}

/** One change at a time, so turning the setting on and off quickly leaves one state. */
function runChange<T>(task: () => Promise<T>): Promise<T> {
  const next = change.then(task);
  change = next.catch(() => undefined);
  return next;
}

export function loadBrowserClipperState(): BrowserClipperState {
  const { enabled, grants } = loadClipperSettings();
  return {
    connections: grants.map(({ browser, connectedAt, id, origin }) => ({
      browser, connectedAt, extensionId: clipperExtensionId(origin), id, official: isOfficialClipperOrigin(origin)
    })),
    enabled,
    listening: active !== null
  };
}

export function setBrowserClipperEnabled(enabled: boolean) {
  return runChange(async () => {
    const settings = { ...loadClipperSettings(), enabled };
    saveClipperSettings(settings);
    if (enabled) await start(settings);
    else stopClipper();
    return loadBrowserClipperState();
  });
}

export function removeBrowserClipperConnection(id: string) {
  const settings = loadClipperSettings();
  saveClipperSettings({ ...settings, grants: settings.grants.filter((grant) => grant.id !== id) });
  active?.requests.forget(id);
  return loadBrowserClipperState();
}
