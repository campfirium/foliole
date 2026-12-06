// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({ app_data_dir: mockedAppDataDir })
}));

import {
  closeAssistantHistoryConnection,
  openAssistantHistoryConnection,
  resolveAssistantHistoryDatabasePath
} from './assistantHistoryConnection.js';
import { listAssistantThreadIndex, upsertAssistantThreadIndex } from './assistantThreadIndex.js';
import { appendAssistantThreadMessages, listAssistantThreadMessages } from './assistantThreadMessages.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-aide-history-db-'));
  mockedAppDataDir = path.join(tempRoot, 'user-data');
});

afterEach(async () => {
  closeAssistantHistoryConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

it('bootstraps a versioned device-local history database and reopens it', () => {
  const connection = openAssistantHistoryConnection();
  expect(connection.dbPath).toBe(path.join(mockedAppDataDir, 'Aide', 'history.db'));
  expect(connection.sqlite.pragma('user_version', { simple: true })).toBe(7);
  upsertAssistantThreadIndex({
    location: { type: 'workspace' },
    message: 'Device-local prompt',
    provider: 'codex-app-server',
    providerThreadId: 'thread-local'
  });

  closeAssistantHistoryConnection();

  expect(resolveAssistantHistoryDatabasePath()).toBe(connection.dbPath);
  expect(listAssistantThreadIndex()).toEqual([
    expect.objectContaining({ providerThreadId: 'thread-local' })
  ]);
});

it('upgrades v1 text history without changing its messages', () => {
  const connection = openAssistantHistoryConnection();
  upsertAssistantThreadIndex({
    location: { type: 'workspace' },
    message: 'Keep this text history',
    provider: 'codex-app-server',
    providerThreadId: 'thread-v1'
  });
  connection.sqlite.exec('DROP TABLE assistant_thread_message_images');
  connection.sqlite.exec('DROP TABLE assistant_image_attachments');
  connection.sqlite.exec('ALTER TABLE assistant_thread_index DROP COLUMN linked_material_ids');
  connection.sqlite.exec('ALTER TABLE assistant_thread_index DROP COLUMN skill_tool_version');
  connection.sqlite.exec('ALTER TABLE assistant_thread_messages DROP COLUMN attached_material_id');
  connection.sqlite.exec('ALTER TABLE assistant_thread_messages DROP COLUMN attached_context');
  connection.sqlite.exec('ALTER TABLE assistant_thread_messages DROP COLUMN progress');
  connection.sqlite.pragma('user_version = 1');
  closeAssistantHistoryConnection();

  const upgraded = openAssistantHistoryConnection();
  expect(upgraded.sqlite.pragma('user_version', { simple: true })).toBe(7);
  expect(upgraded.sqlite.prepare('SELECT attached_material_id, attached_context FROM assistant_thread_messages').all()).toEqual([]);
  expect(listAssistantThreadIndex()).toEqual([
    expect.objectContaining({ providerThreadId: 'thread-v1', title: 'Keep this text history' })
  ]);
  expect(upgraded.sqlite.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'assistant_thread_message_images'"
  ).get()).toEqual({ name: 'assistant_thread_message_images' });
});

it('upgrades v4 history by marking its threads as created without skill actions', () => {
  const connection = openAssistantHistoryConnection();
  upsertAssistantThreadIndex({
    location: { type: 'workspace' },
    message: 'Thread before skills',
    provider: 'codex-app-server',
    providerThreadId: 'thread-v4'
  });
  connection.sqlite.exec('ALTER TABLE assistant_thread_index DROP COLUMN skill_tool_version');
  connection.sqlite.exec('ALTER TABLE assistant_thread_messages DROP COLUMN progress');
  connection.sqlite.pragma('user_version = 4');
  closeAssistantHistoryConnection();

  expect(listAssistantThreadIndex()).toEqual([
    expect.objectContaining({ providerThreadId: 'thread-v4', skillToolVersion: 0 })
  ]);
});

it('upgrades v5 history by keeping its messages and adding room for process messages', () => {
  upsertAssistantThreadIndex({
    location: { type: 'workspace' },
    message: 'Thread before process messages',
    provider: 'codex-app-server',
    providerThreadId: 'thread-v5'
  });
  appendAssistantThreadMessages([{
    id: 'turn:assistant', provider: 'codex-app-server', providerThreadId: 'thread-v5',
    role: 'assistant', text: 'Older reply'
  }]);
  const connection = openAssistantHistoryConnection();
  connection.sqlite.exec('ALTER TABLE assistant_thread_messages DROP COLUMN progress');
  connection.sqlite.pragma('user_version = 5');
  closeAssistantHistoryConnection();

  const upgraded = listAssistantThreadMessages('codex-app-server', 'thread-v5');

  expect(upgraded).toEqual([expect.objectContaining({ text: 'Older reply' })]);
  expect(upgraded[0]).not.toHaveProperty('progress');
  expect(openAssistantHistoryConnection().sqlite.pragma('user_version', { simple: true })).toBe(7);
});

it('upgrades v6 history by adding room for the skills a reply used, and keeps them across reopening', () => {
  upsertAssistantThreadIndex({
    location: { type: 'workspace' },
    message: 'Thread before skill labels',
    provider: 'codex-app-server',
    providerThreadId: 'thread-v6'
  });
  appendAssistantThreadMessages([{
    id: 'turn:assistant', provider: 'codex-app-server', providerThreadId: 'thread-v6',
    role: 'assistant', text: 'Reply before skill labels'
  }]);
  const connection = openAssistantHistoryConnection();
  connection.sqlite.exec('ALTER TABLE assistant_thread_messages DROP COLUMN skills_used');
  connection.sqlite.pragma('user_version = 6');
  closeAssistantHistoryConnection();

  expect(listAssistantThreadMessages('codex-app-server', 'thread-v6')[0]).not.toHaveProperty('skillsUsed');
  appendAssistantThreadMessages([{
    id: 'turn2:assistant', provider: 'codex-app-server', providerThreadId: 'thread-v6',
    role: 'assistant', skillsUsed: ['weekly-report', 'meeting-notes'], text: 'Reply with skills'
  }]);
  closeAssistantHistoryConnection();

  expect(openAssistantHistoryConnection().sqlite.pragma('user_version', { simple: true })).toBe(7);
  expect(listAssistantThreadMessages('codex-app-server', 'thread-v6')[1]).toEqual(
    expect.objectContaining({ skillsUsed: ['weekly-report', 'meeting-notes'], text: 'Reply with skills' })
  );
});

it('rejects an unsupported history schema instead of silently rebuilding it', () => {
  const connection = openAssistantHistoryConnection();
  connection.sqlite.pragma('user_version = 99');
  closeAssistantHistoryConnection();

  expect(() => openAssistantHistoryConnection()).toThrow('unsupported_assistant_history_schema_99');
});
