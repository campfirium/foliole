// @vitest-environment node
import { expect, it, vi } from 'vitest';

const windows = vi.hoisted(() => ({ current: [] as unknown[] }));
vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => windows.current } }));

import { clearDatabaseUpgradeProgress } from '../database/databaseUpgradeStatus.js';

import { IPC_RUNTIME_STATE_CHANGED_EVENT_CHANNEL } from './contracts.js';
import { notifyRuntimeStateChanged } from './runtimeStateChangedEvents.js';

it('sends one event per topic to live windows after the current synchronous work', async () => {
  const send = vi.fn();
  const ignored = vi.fn();
  windows.current = [
    { isDestroyed: () => false, webContents: { isDestroyed: () => false, send } },
    { isDestroyed: () => true, webContents: { isDestroyed: () => false, send: ignored } },
    { isDestroyed: () => false, webContents: { isDestroyed: () => true, send: ignored } }
  ];
  notifyRuntimeStateChanged('pdf-index');
  notifyRuntimeStateChanged('pdf-index');
  clearDatabaseUpgradeProgress();
  expect(send).not.toHaveBeenCalled();
  await Promise.resolve();
  expect(send.mock.calls).toEqual([
    [IPC_RUNTIME_STATE_CHANGED_EVENT_CHANNEL, { topic: 'pdf-index' }],
    [IPC_RUNTIME_STATE_CHANGED_EVENT_CHANNEL, { topic: 'database-upgrade' }]
  ]);
  expect(ignored).not.toHaveBeenCalled();
});
