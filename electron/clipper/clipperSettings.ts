import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import type { BrowserClipperConnection } from '../../lib/platform/nativeBrowserClipperContract.js';
import { writeFileAtomic } from '../foliolePublish/foliolePublishModel.js';
import { resolveAppPaths } from '../ipc/paths.js';

export interface ClipperGrant {
  browser: BrowserClipperConnection['browser'];
  connectedAt: string;
  id: string;
  /** The key itself is only ever held by the extension. */
  keyHash: string;
  origin: string;
}

export interface ClipperSettings {
  enabled: boolean;
  grants: ClipperGrant[];
  /** Lets the extension tell two installs of Foliole on one computer apart. */
  instance: string;
}

/** Kept with this computer's app data, so a connection never travels with the library. */
function settingsFile() {
  return path.join(resolveAppPaths().app_config_dir, 'browser-extension.json');
}

export function loadClipperSettings(): ClipperSettings {
  let stored: Partial<ClipperSettings> | null = null;
  try {
    stored = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) as Partial<ClipperSettings> | null;
  } catch {
    // Missing or unreadable: nothing is connected, and the user can connect again.
  }
  return {
    enabled: stored?.enabled === true,
    grants: Array.isArray(stored?.grants) ? stored.grants : [],
    instance: typeof stored?.instance === 'string' ? stored.instance : randomUUID()
  };
}

export function saveClipperSettings(settings: ClipperSettings) {
  writeFileAtomic(settingsFile(), `${JSON.stringify(settings, null, 2)}\n`);
}

export function hashClipperKey(key: string) {
  return createHash('sha256').update(key).digest('hex');
}

/** A key counts only for the extension it was given to. */
export function isClipperKeyGranted(grants: ClipperGrant[], origin: string, authorization: string | undefined) {
  if (!authorization?.startsWith('Bearer ')) return false;
  const presented = Buffer.from(hashClipperKey(authorization.slice('Bearer '.length)));
  return grants.some((grant) => {
    const expected = Buffer.from(grant.keyHash);
    return grant.origin === origin && expected.length === presented.length && timingSafeEqual(expected, presented);
  });
}
