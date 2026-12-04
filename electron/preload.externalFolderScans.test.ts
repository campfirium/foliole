import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

import { expect, it, vi } from 'vitest';

import { IPC_EXTERNAL_FOLDER_SCANS_CHANGED_EVENT_CHANNEL } from './ipc/contracts.js';

it('delivers the running folder scans to the window', () => {
  const exposeInMainWorld = vi.fn();
  const on = vi.fn();
  const preloadPath = path.resolve('electron/preload.cjs');
  vm.runInNewContext(readFileSync(preloadPath, 'utf8'), {
    __filename: preloadPath, process: { env: {} },
    require: () => ({ contextBridge: { exposeInMainWorld },
      ipcRenderer: { on, removeListener: vi.fn(), invoke: vi.fn(), send: vi.fn() } })
  });
  const handler = vi.fn();
  exposeInMainWorld.mock.calls[0]![1].onExternalFolderScansChanged(handler);
  expect(on).toHaveBeenCalledWith(IPC_EXTERNAL_FOLDER_SCANS_CHANGED_EVENT_CHANNEL, expect.any(Function));
  const change = { folders_changed: false, scans: [{ completed: 12, folder_id: 'docs', stage: 'traverse', total: null }] };

  on.mock.calls[0]![1]({}, change);

  expect(handler).toHaveBeenCalledWith(change);
});
