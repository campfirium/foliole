import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

import { expect, it, vi } from 'vitest';

const PRELOAD_PATH = path.resolve(process.cwd(), 'electron', 'preload.cjs');
const CHANNEL = 'foliole:assistant-turn-event';

function subscribeTurnEvents() {
  const exposeInMainWorld = vi.fn();
  const ipcOn = vi.fn();
  const sandboxRequire = vi.fn((specifier: string) => {
    if (specifier === 'electron') {
      return {
        contextBridge: { exposeInMainWorld },
        ipcRenderer: { invoke: vi.fn(), on: ipcOn, removeListener: vi.fn(), send: vi.fn() }
      };
    }
    throw new Error(`unsupported require: ${specifier}`);
  });
  vm.runInNewContext(readFileSync(PRELOAD_PATH, 'utf8'), {
    __filename: PRELOAD_PATH,
    exports: {},
    module: { exports: {} },
    process: { env: {} },
    require: sandboxRequire
  }, { filename: PRELOAD_PATH });
  const handler = vi.fn();
  exposeInMainWorld.mock.calls[0]?.[1].onAssistantTurnEvent(handler);
  const call = ipcOn.mock.calls.find(([channel]) => channel === CHANNEL);
  return { emit: (payload: unknown) => call?.[1]({}, payload), handler };
}

it('forwards write approval requests with only the fields the card shows', () => {
  const { emit, handler } = subscribeTurnEvents();
  emit({
    approval: {
      changes: [{
        details: [{ field: 'parent', value: '' }, { field: 'secret', value: 'x' }],
        extra: 'dropped',
        target: 'BYOK Agent Control Topic',
        tool: 'create_material'
      }],
      id: 'approval-1'
    },
    clientTurnId: 'turn-1',
    kind: 'approval_requested',
    provider: 'openai-compatible'
  });
  expect(handler).toHaveBeenCalledTimes(1);
  expect(handler.mock.calls[0]?.[0]).toMatchObject({
    approval: {
      changes: [{ details: [{ field: 'parent', value: '' }], target: 'BYOK Agent Control Topic', tool: 'create_material' }],
      id: 'approval-1'
    },
    clientTurnId: 'turn-1',
    kind: 'approval_requested'
  });
  expect(JSON.stringify(handler.mock.calls[0]?.[0])).not.toContain('dropped');
});

it('keeps every selector of a web page rule on the confirmation card', () => {
  const { emit, handler } = subscribeTurnEvents();
  const details = ['contentSelector', 'titleSelector', 'removeSelector', 'linksSelector', 'subscription'].map((field) => ({ field, value: field }));
  emit({
    approval: { changes: [{ details, target: 'blog.example', tool: 'save_web_page_rule' }], id: 'approval-3' },
    clientTurnId: 'turn-1', kind: 'approval_requested', provider: 'codex-app-server'
  });
  expect(handler.mock.calls[0]?.[0].approval.changes[0].details).toEqual(details);
});

it('keeps the current version and the when-to-use line of a skill on the confirmation card', () => {
  const { emit, handler } = subscribeTurnEvents();
  emit({
    approval: {
      changes: [{
        details: [
          { field: 'previous', value: 'old description\n\nOld body' },
          { field: 'description', value: 'new description' },
          { field: 'content', value: 'New body' }
        ],
        target: 'weekly-report',
        tool: 'save_skill'
      }],
      id: 'approval-2'
    },
    clientTurnId: 'turn-1',
    kind: 'approval_requested',
    provider: 'codex-app-server'
  });
  expect(handler.mock.calls[0]?.[0].approval.changes[0].details.map((detail: { field: string }) => detail.field))
    .toEqual(['previous', 'description', 'content']);
});

it('drops approval requests without a usable approval and unknown kinds', () => {
  const { emit, handler } = subscribeTurnEvents();
  emit({ clientTurnId: 'turn-1', kind: 'approval_requested' });
  emit({ approval: { changes: [{}], id: 'a' }, clientTurnId: 'turn-1', kind: 'approval_requested' });
  emit({ clientTurnId: 'turn-1', kind: 'unknown' });
  expect(handler).not.toHaveBeenCalled();
});

it('forwards cancellation for a specific approval through the sandbox bridge', () => {
  const { emit, handler } = subscribeTurnEvents();
  emit({ clientTurnId: 'turn-1', kind: 'approval_cancelled' });
  emit({ approvalId: 'approval-1', clientTurnId: 'turn-1', kind: 'approval_cancelled' });
  expect(handler).toHaveBeenCalledTimes(1);
  expect(handler.mock.calls[0]?.[0]).toMatchObject({
    approvalId: 'approval-1', clientTurnId: 'turn-1', kind: 'approval_cancelled'
  });
});

it('forwards distinct question and answer details and keeps an explicit empty body', () => {
  const { emit, handler } = subscribeTurnEvents();
  const changes = [
    { details: [{ field: 'question', value: 'New question' }, { field: 'answer', value: 'New answer' }], tool: 'update_material' },
    { details: [{ field: 'content', value: '' }], tool: 'update_material' }
  ];
  emit({ approval: { changes, id: 'approval-2' }, clientTurnId: 'turn-1', kind: 'approval_requested' });
  expect(handler).toHaveBeenCalledWith(expect.objectContaining({ approval: { changes, id: 'approval-2' } }));
});

it('forwards the process messages of a turn through the sandbox bridge', () => {
  const { emit, handler } = subscribeTurnEvents();
  emit({ clientTurnId: 'turn-1', kind: 'delta', progress: ['Looking.', 7], text: '' });
  expect(handler.mock.calls[0]?.[0]).toMatchObject({ progress: ['Looking.'], text: '' });
});

it('keeps the channel of a turn so live replies reach the conversation that sent them', () => {
  const { emit, handler } = subscribeTurnEvents();
  emit({ clientTurnId: 'turn-1', kind: 'delta', provider: 'openai-compatible', text: 'Hello' });
  expect(handler.mock.calls[0]?.[0]).toMatchObject({ provider: 'openai-compatible' });
});

it('keeps the channel and failure category of a failed turn', () => {
  const { emit, handler } = subscribeTurnEvents();
  emit({ clientTurnId: 'turn-1', failure: { category: 'timeout' }, kind: 'failed', provider: 'openai-compatible' });
  emit({ clientTurnId: 'turn-2', failure: { category: 'timeout' }, kind: 'failed' });
  expect(handler.mock.calls[0]?.[0]).toMatchObject({ failure: { category: 'timeout' }, kind: 'failed', provider: 'openai-compatible' });
  expect(handler.mock.calls[1]?.[0]).toMatchObject({ provider: 'codex-app-server' });
});
