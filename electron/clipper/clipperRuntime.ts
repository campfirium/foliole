import type http from 'node:http';

import { app, type BrowserWindow } from 'electron';

import { isHiddenNativeDesktopTest } from '../hiddenNativeDesktopTest.js';
import { notifyManagedInboxUpdated } from '../import/managedInboxEvents.js';
import { openNodeInWorkspace } from '../nodeLinkOpen.js';
import { requestWebPageRepair } from '../webPageRepairRequest.js';

import { confirmClipperConnection } from './clipperConnectionDialog.js';
import { createClipperConnectionRequests } from './clipperConnectionRequests.js';
import { copyClippedPage } from './clipperPageCopy.js';
import { importClippedPage } from './clipperPageImport.js';
import { repairClippedPage } from './clipperPageRepair.js';
import { createClipperHttpServer } from './clipperServer.js';
import { isClipperKeyGranted, loadClipperSettings, saveClipperSettings } from './clipperSettings.js';

/** The extension looks at the same ports (`extension/foliole.js`). A development build and the installed app each take one. */
export const CLIPPER_PORTS = [47613, 47614, 47615, 47616];

let active: http.Server | null = null;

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

/** Listens on this computer only. Nothing is saved for an extension the user has not allowed. */
export async function startClipper(openMainWindow: () => Promise<BrowserWindow | null>) {
  // Automated test windows must not take the ports the user's own Foliole is found on.
  if (active || isHiddenNativeDesktopTest()) return;
  const settings = loadClipperSettings();
  // The number must outlive this run, or an allowed extension would not recognize Foliole again.
  saveClipperSettings(settings);
  const server = createClipperHttpServer({
    connect: createClipperConnectionRequests({
      confirm: (origin) => confirmClipperConnection(origin, openMainWindow),
      saveGrant: (grant) => {
        const current = loadClipperSettings();
        saveClipperSettings({ ...current, grants: [...current.grants, grant] });
      }
    }),
    copyPage: copyClippedPage,
    importPage: (page) => importClippedPage(page, { notifyImported: notifyManagedInboxUpdated }),
    instance: settings.instance,
    isAuthorized: (origin, authorization) => isClipperKeyGranted(loadClipperSettings().grants, origin, authorization),
    openArticle: (nodeId) => {
      openNodeInWorkspace(nodeId);
      // The browser is in front, and the user has just clicked to leave it.
      app.focus({ steal: true });
    },
    repairPage: (page) => repairClippedPage(page, { openMainWindow, requestRepair: requestWebPageRepair })
  });
  for (const port of CLIPPER_PORTS) {
    if (!(await listen(server, port))) continue;
    active = server;
    return;
  }
  console.warn('[clipper] every port is in use, so browser extensions cannot reach Foliole');
}

export function stopClipper() {
  // A page being saved is finished; nothing new is accepted.
  active?.close();
  active = null;
}
