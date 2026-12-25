import type { NativeReadwiseHandoffWait } from '../../lib/platform/nativeReadwiseHostContract.js';

import type { ReadwiseHandoffIntent } from './readwiseHandoffIntent.js';

let current: { groupId: string; waitingFor: NativeReadwiseHandoffWait } | null = null;

/** Why the last attempt could not finish. Kept in memory: after a restart the handoff is tried again anyway. */
export function recordReadwiseHandoffWait(intent: ReadwiseHandoffIntent, waitingFor: NativeReadwiseHandoffWait | null) {
  current = waitingFor ? { groupId: intent.groupId, waitingFor } : null;
}

export function loadReadwiseHandoffWait(groupId: string | null): NativeReadwiseHandoffWait {
  return current && current.groupId === groupId ? current.waitingFor : 'device';
}
