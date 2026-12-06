// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-aide-skill-continuation';

vi.mock('./paths.js', () => ({ resolveAppPaths: () => ({ app_data_dir: mockedAppDataDir }) }));

import type { NativeAssistantAgentControlContext } from '../../lib/platform/nativeAssistantContract.js';
import { closeAssistantHistoryConnection } from '../database/assistantHistoryConnection.js';
import { upsertAssistantThreadIndex } from '../database/assistantThreadIndex.js';
import { appendAssistantThreadMessages } from '../database/assistantThreadMessages.js';

import { prepareAssistantThreadContinuation } from './assistantThreadContinuation.js';

const STOPPED: NativeAssistantAgentControlContext = { capabilities: [], state: 'stopped' };
let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-aide-skill-continuation-'));
  mockedAppDataDir = tempRoot;
});

afterEach(async () => {
  closeAssistantHistoryConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

function saveThread(providerThreadId: string, skillToolVersion: number, withMessages = true) {
  upsertAssistantThreadIndex({
    agentToolVersion: 0, location: { type: 'workspace' }, message: 'Old question',
    provider: 'codex-app-server', providerThreadId, skillToolVersion
  });
  if (withMessages) appendAssistantThreadMessages([
    { id: 'turn:user', provider: 'codex-app-server', providerThreadId, role: 'user', text: 'Old question' }
  ]);
}

it('continues a thread that only reads skills once skills exist, so it gains the manage action', async () => {
  saveThread('thread-reads-only', 2);

  const prepared = await prepareAssistantThreadContinuation('codex-app-server', 'thread-reads-only', STOPPED, true);

  expect(prepared).toMatchObject({ continuedFromThreadId: 'thread-reads-only', skillToolVersion: 3 });
  expect(prepared).not.toHaveProperty('providerThreadId');
});

it('continues a thread without skill actions once skills exist, even without Agent tools', async () => {
  saveThread('thread-old', 0);

  const prepared = await prepareAssistantThreadContinuation('codex-app-server', 'thread-old', STOPPED, true);

  expect(prepared).toMatchObject({
    agentToolVersion: 0, continuedFromThreadId: 'thread-old', skillToolVersion: 3,
    continuationMessages: [{ role: 'user', text: 'Old question' }]
  });
  expect(prepared).not.toHaveProperty('providerThreadId');
});

it('resumes the same thread when it has the skill actions, no skills exist, or no history was saved', async () => {
  saveThread('thread-current', 3);
  saveThread('thread-old', 0);
  saveThread('thread-bare', 0, false);

  for (const [threadId, hasSkills] of [['thread-current', true], ['thread-old', false], ['thread-bare', true]] as const) {
    await expect(prepareAssistantThreadContinuation('codex-app-server', threadId, STOPPED, hasSkills))
      .resolves.toMatchObject({ providerThreadId: threadId });
  }
});
