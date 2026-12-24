import fs from 'node:fs/promises';
import type http from 'node:http';
import path from 'node:path';

import { notifyManagedInboxUpdated } from '../import/managedInboxEvents.js';

import { importClippedPage } from './clipperPageImport.js';
import { createClipperHttpServer } from './clipperServer.js';

interface ClipperDevConfig { extensionId: string; key: string; port: number }

let activeServer: http.Server | null = null;

async function readDevConfig(appPath: string): Promise<ClipperDevConfig | null> {
  try {
    return JSON.parse(await fs.readFile(path.resolve(appPath, '..', '..', 'extension', 'dev-config.json'), 'utf8')) as ClipperDevConfig;
  } catch {
    return null;
  }
}

/**
 * Receives pages from the clipper extension while it is only being tried out: a development build started
 * from a checkout that holds `extension/dev-config.json`. A packaged app never listens.
 */
export async function startClipperDevServer(app: { getAppPath(): string; isPackaged: boolean }) {
  if (app.isPackaged || activeServer) return;
  const config = await readDevConfig(app.getAppPath());
  if (!config) return;
  const server = createClipperHttpServer({
    allowedOrigin: `chrome-extension://${config.extensionId}`,
    importPage: (page) => importClippedPage(page, { notifyImported: notifyManagedInboxUpdated }),
    key: config.key
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, '127.0.0.1', resolve);
  });
  activeServer = server;
}

export function stopClipperDevServer() {
  activeServer?.close();
  activeServer = null;
}
