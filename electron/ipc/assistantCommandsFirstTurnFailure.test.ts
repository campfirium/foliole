// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-assistant-first-turn-failure-tests';
const adapterSendMessage = vi.hoisted(() => vi.fn());
const agentControl = vi.hoisted(() => vi.fn());

vi.mock('electron', () => ({
  app: { getPath: () => mockedAppDataDir, getVersion: () => '0.6.5-test' }
}));

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

vi.mock('../assistant/codexAppServerAdapter.js', () => ({
  CodexAppServerAdapter: vi.fn(function CodexAppServerAdapter() {
    return { dispose: vi.fn(), getStatus: vi.fn(), sendMessage: adapterSendMessage };
  })
}));

vi.mock('./assistantAgentControlStatus.js', () => ({
  loadAssistantAgentControlContext: agentControl,
  mergeAssistantStatusWithAgentControl: vi.fn()
}));

import { initializeDatabaseConnection } from '../../lib/core/database/index.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';

import { handleAssistantCommand, resetAssistantCommandAdapterForTests } from './assistantCommands.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-assistant-first-turn-failure-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  adapterSendMessage.mockReset();
  agentControl.mockReset();
  agentControl.mockResolvedValue({ capabilities: [], state: 'stopped' });
  resetAssistantCommandAdapterForTests();
  initializeDatabaseConnection(openDatabaseConnection());
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

it('lets the next message continue a conversation whose first reply timed out', async () => {
  adapterSendMessage
    .mockImplementationOnce(timeOutAfterStarting)
    .mockResolvedValueOnce({
      message: { text: 'Answer', threadId: 'thread-partial', turnId: 'turn-2' },
      provider: 'codex-app-server', state: 'ready'
    });

  await send('first');
  await expect(listThreads()).resolves.toEqual([]);

  await expect(send('second', { providerThreadId: 'thread-partial' })).resolves.toMatchObject({
    state: 'ready', threadIndex: { providerThreadId: 'thread-partial' }
  });
  expect(adapterSendMessage.mock.calls[1]?.[0]).toMatchObject({ providerThreadId: 'thread-partial' });
  await expect(listThreads()).resolves.toMatchObject([{ providerThreadId: 'thread-partial' }]);
});

it('keeps an unsaved conversation tied to the place it was opened from', async () => {
  adapterSendMessage.mockImplementationOnce(timeOutAfterStarting);
  await send('first');

  await expect(send('second', {
    openingLocation: { nodeId: 'node-2', type: 'node' }, providerThreadId: 'thread-partial'
  })).resolves.toMatchObject({ failure: { category: 'protocol_error' } });
  expect(adapterSendMessage).toHaveBeenCalledOnce();
});

it('keeps the window on the saved conversation when its replacement thread fails', async () => {
  adapterSendMessage
    .mockResolvedValueOnce({
      message: { text: 'Answer', threadId: 'thread-old', turnId: 'turn-1' },
      provider: 'codex-app-server', state: 'ready'
    })
    .mockImplementationOnce(timeOutAfterStarting);
  await send('first');
  agentControl.mockResolvedValue({ capabilities: ['materials.read'], state: 'running' });
  const sender = createSender();

  await send('second', { providerThreadId: 'thread-old' }, sender);

  expect(sender.send).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ kind: 'started' }));
  expect(sender.send.mock.calls[0]?.[1]).not.toHaveProperty('providerThreadId');
});

async function timeOutAfterStarting(input: {
  clientTurnId: string;
  onEvent?: (event: Record<string, unknown>) => void;
}) {
  input.onEvent?.({
    clientTurnId: input.clientTurnId, kind: 'started',
    provider: 'codex-app-server', providerThreadId: 'thread-partial'
  });
  return { failure: { category: 'timeout' }, provider: 'codex-app-server', state: 'failed' };
}

function createSender() {
  return { isDestroyed: () => false, once: vi.fn(), removeListener: vi.fn(), send: vi.fn() };
}

function send(message: string, overrides: Record<string, unknown> = {}, sender = createSender()) {
  return handleAssistantCommand(NATIVE_COMMANDS.assistantSendMessage, {
    clientTurnId: `client-${message}`, message, openingLocation: { type: 'workspace' },
    provider: 'codex-app-server', ...overrides
  }, sender as never);
}

function listThreads() {
  return handleAssistantCommand(NATIVE_COMMANDS.assistantListThreadIndex, {});
}
