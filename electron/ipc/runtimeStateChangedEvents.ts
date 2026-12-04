import { BrowserWindow } from 'electron';

import type { RuntimeStateTopic } from '../../lib/platform/runtimeStateContract.js';

import { IPC_RUNTIME_STATE_CHANGED_EVENT_CHANNEL } from './contracts.js';

const pending = new Set<RuntimeStateTopic>();

function send(topic: RuntimeStateTopic) {
  const windows = typeof BrowserWindow?.getAllWindows === 'function' ? BrowserWindow.getAllWindows() : [];
  for (const window of windows) {
    if (window.isDestroyed() || window.webContents.isDestroyed()) continue;
    window.webContents.send(IPC_RUNTIME_STATE_CHANGED_EVENT_CHANNEL, { topic });
  }
}

/**
 * Sends after the current synchronous work, so a writer's open transaction has finished before anyone reads
 * back. Repeats of one topic within that work become a single event.
 */
export function notifyRuntimeStateChanged(topic: RuntimeStateTopic) {
  if (pending.has(topic)) return;
  pending.add(topic);
  queueMicrotask(() => {
    pending.delete(topic);
    try { send(topic); }
    catch (error) { console.error('[runtime-state] change could not be sent', { topic, error }); }
  });
}
