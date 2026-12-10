import { expect, it, vi } from 'vitest';

import { IPC_CLOUD_FETCHING_DEPLOY_PROGRESS } from './ipc/contracts.js';
import { executePreload } from './preload.testSupport.js';

it('exposes only safe deployment fields through the sandboxed preload', () => {
  const { exposeInMainWorld, ipcOn, ipcRemoveListener, sandboxRequire } = executePreload();
  const handler = vi.fn();
  const dispose = exposeInMainWorld.mock.calls[0]![1].onCloudFetchingDeployProgress(handler);
  expect(sandboxRequire.mock.calls).toEqual([['electron']]);
  expect(ipcOn).toHaveBeenCalledWith(IPC_CLOUD_FETCHING_DEPLOY_PROGRESS, expect.any(Function));
  const listener = ipcOn.mock.calls[0]![1];
  listener({ sender: 'private event' }, {
    stage: 'needs-account', promptId: 'first-choice', access_token: 'hidden',
    accounts: [{ id: 'owner', name: 'Owner', token: 'hidden' }, { id: 'bad' }]
  });
  listener(null, { stage: 'needs-subdomain', promptId: 'next-choice', issue: 'subdomain-conflict', previous: 'occupied' });
  listener(null, { stage: 'unknown', token: 'hidden' });
  expect(handler.mock.calls).toEqual([
    [{ stage: 'needs-account', promptId: 'first-choice', accounts: [{ id: 'owner', name: 'Owner' }] }],
    [{ stage: 'needs-subdomain', promptId: 'next-choice', issue: 'subdomain-conflict', previous: 'occupied' }]
  ]);
  dispose();
  expect(ipcRemoveListener).toHaveBeenCalledWith(IPC_CLOUD_FETCHING_DEPLOY_PROGRESS, listener);
});
