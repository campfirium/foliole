import { randomBytes, randomUUID } from 'node:crypto';

import type { BrowserClipperConnection } from '../../lib/platform/nativeBrowserClipperContract.js';

import { hashClipperKey, type ClipperGrant } from './clipperSettings.js';

export type ClipperConnectionAnswer =
  | { key: string; status: 'approved' }
  | { request_id: string; status: 'pending' }
  /** Another extension's request is on screen. */
  | { status: 'busy' }
  | { status: 'denied' };

interface ConnectionRequest { id: string; key: string | null; origin: string }

export interface ClipperConnectionRequestDeps {
  /** Asks the user; true is the only yes. */
  confirm: (origin: string) => Promise<boolean>;
  saveGrant: (grant: ClipperGrant) => void;
}

/**
 * Answers an extension that wants to connect. The answer never waits for the user: the extension asks again with
 * its request number. One question is on screen at a time, and a refused extension is not asked about again until
 * the setting is turned off and on or Foliole restarts.
 */
export function createClipperConnectionRequests({ confirm, saveGrant }: ClipperConnectionRequestDeps) {
  const denied = new Set<string>();
  const approved = new Map<string, ConnectionRequest>();
  let pending: ConnectionRequest | null = null;

  const ask = async (request: ConnectionRequest, browser: BrowserClipperConnection['browser']) => {
    try {
      if (!(await confirm(request.origin))) {
        denied.add(request.origin);
        return;
      }
      const key = randomBytes(32).toString('base64url');
      saveGrant({ browser, connectedAt: new Date().toISOString(), id: request.id, keyHash: hashClipperKey(key), origin: request.origin });
      approved.set(request.id, { ...request, key });
    } catch (error) {
      console.warn('[clipper] connection request failed', error);
    } finally {
      pending = null;
    }
  };

  return {
    answer(origin: string, browser: BrowserClipperConnection['browser'], requestId: string | null): ClipperConnectionAnswer {
      const known = requestId ? approved.get(requestId) : undefined;
      if (known?.key && known.origin === origin) return { key: known.key, status: 'approved' };
      if (pending) return pending.origin === origin ? { request_id: pending.id, status: 'pending' } : { status: 'busy' };
      if (denied.has(origin)) return { status: 'denied' };
      pending = { id: randomUUID(), key: null, origin };
      const { id } = pending;
      void ask(pending, browser);
      return { request_id: id, status: 'pending' };
    },
    /** A removed connection's key is not handed out again. */
    forget(id: string) {
      approved.delete(id);
    }
  };
}
