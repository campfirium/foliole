import { randomBytes, randomUUID } from 'node:crypto';

import { hashClipperKey, type ClipperGrant } from './clipperSettings.js';

export type ClipperConnectionAnswer =
  | { key: string; status: 'approved' }
  | { request_id: string; status: 'pending' }
  /** Another extension's request is on screen. */
  | { status: 'busy' }
  | { status: 'denied' };

interface ConnectionRequest { id: string; origin: string }

export interface ClipperConnectionRequestDeps {
  /** Asks the user; true is the only yes. */
  confirm: (origin: string) => Promise<boolean>;
  saveGrant: (grant: ClipperGrant) => void;
}

/**
 * Answers an extension that wants to connect. The answer never waits for the user: the extension asks again with
 * its request number. One question is on screen at a time. A refusal ends that request only; the next click on the
 * extension makes a new one.
 */
export function createClipperConnectionRequests({ confirm, saveGrant }: ClipperConnectionRequestDeps) {
  /** Requests the user has answered, with the key when the answer was yes. */
  const answered = new Map<string, { key: string | null; origin: string }>();
  let pending: ConnectionRequest | null = null;

  const ask = async ({ id, origin }: ConnectionRequest) => {
    let key: string | null = null;
    try {
      if (await confirm(origin)) {
        key = randomBytes(32).toString('base64url');
        saveGrant({ keyHash: hashClipperKey(key), origin });
      }
    } catch (error) {
      key = null;
      console.warn('[clipper] connection request failed', error);
    } finally {
      answered.set(id, { key, origin });
      pending = null;
    }
  };

  return (origin: string, requestId: string | null): ClipperConnectionAnswer => {
    const known = requestId ? answered.get(requestId) : undefined;
    if (known?.origin === origin) return known.key ? { key: known.key, status: 'approved' } : { status: 'denied' };
    if (pending) return pending.origin === origin ? { request_id: pending.id, status: 'pending' } : { status: 'busy' };
    pending = { id: randomUUID(), origin };
    const { id } = pending;
    void ask(pending);
    return { request_id: id, status: 'pending' };
  };
}
