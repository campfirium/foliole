import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

import { expect, it, vi } from 'vitest';

import { IPC_RUNTIME_STATE_CHANGED_EVENT_CHANNEL } from './ipc/contracts.js';

it('bridges runtime state topics under sandbox-limited require without exposing IPC events', () => {
  const exposeInMainWorld = vi.fn();
  const on = vi.fn();
  const removeListener = vi.fn();
  const preloadPath = path.resolve('electron/preload.cjs');
  vm.runInNewContext(readFileSync(preloadPath, 'utf8'), {
    __filename: preloadPath, process: { env: {} },
    require: (specifier: string) => {
      if (specifier !== 'electron') throw new Error(`unsupported require: ${specifier}`);
      return { contextBridge: { exposeInMainWorld },
        ipcRenderer: { on, removeListener, invoke: vi.fn(), send: vi.fn() } };
    }
  });
  const handler = vi.fn();
  const unsubscribe = exposeInMainWorld.mock.calls[0]![1].onRuntimeStateChanged(handler);
  expect(on).toHaveBeenCalledWith(IPC_RUNTIME_STATE_CHANGED_EVENT_CHANNEL, expect.any(Function));
  const listener = on.mock.calls[0]![1];
  listener({ sender: 'private IPC event' }, { topic: 'pdf-index', unexpected: true });
  listener({ sender: 'private IPC event' }, { unexpected: true });
  expect(handler.mock.calls).toHaveLength(1);
  expect(JSON.stringify(handler.mock.calls[0])).toBe('[{"topic":"pdf-index"}]');
  unsubscribe();
  expect(removeListener).toHaveBeenCalledWith(IPC_RUNTIME_STATE_CHANGED_EVENT_CHANNEL, listener);
});
