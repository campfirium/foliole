// @vitest-environment node
import { expect, it, vi } from 'vitest';

import { CodexAppServerAdapter } from './codexAppServerAdapter.js';
import { FakeCodexProcess, testMkdirSync, writeMessage } from './codexAppServerAdapter.testSupport.js';

it('keeps narration apart from the answer so the reply starts with its own first line', async () => {
  const turn = await startTurn();
  turn.item('started', { id: 'a', phase: 'commentary', text: '' });
  turn.delta('a', 'I will draft an outline.');
  turn.item('completed', { id: 'a', phase: 'commentary', text: 'I will draft an outline.' });
  turn.item('started', { id: 'b', phase: 'final_answer', text: '' });
  turn.delta('b', '[Weekly]\n\n### Done');
  turn.complete();

  const reply = { progress: ['I will draft an outline.'], text: '[Weekly]\n\n### Done' };
  await expect(turn.result).resolves.toMatchObject({ message: reply, state: 'ready' });
  expect(turn.events.at(-1)).toMatchObject({ kind: 'completed', ...reply });
});

it('moves text that arrived before its phase out of the reply without repeating it', async () => {
  const turn = await startTurn();
  turn.delta('a', 'Checking');
  turn.item('started', { id: 'a', phase: 'commentary', text: '' });
  expect(turn.events.at(-1)).toMatchObject({ kind: 'delta', progress: ['Checking'], text: '' });
  turn.item('completed', { id: 'a', phase: 'commentary', text: 'Checking the notes.' });
  turn.delta('b', 'Answer');
  turn.item('completed', { id: 'b', phase: null, text: 'Answer.' });
  turn.complete();

  await expect(turn.result).resolves.toMatchObject({
    message: { progress: ['Checking the notes.'], text: 'Answer.' }
  });
});

it('keeps every message of unknown phase in the reply as separate paragraphs', async () => {
  const turn = await startTurn();
  turn.delta('a', 'First');
  turn.delta('b', '## Second');
  turn.complete();

  const result = await turn.result;
  expect(result.message?.text).toBe('First\n\n## Second');
  expect(result.message).not.toHaveProperty('progress');
});

it('answers with the last narration when the turn completes with nothing else', async () => {
  const turn = await startTurn();
  turn.item('completed', { id: 'a', phase: 'commentary', text: 'Looking.' });
  turn.item('completed', { id: 'b', phase: 'commentary', text: 'Nothing matches.' });
  turn.complete();

  await expect(turn.result).resolves.toMatchObject({
    message: { progress: ['Looking.'], text: 'Nothing matches.' }, state: 'ready'
  });
});

it('reports narration and partial reply separately when the turn is interrupted', async () => {
  const turn = await startTurn();
  turn.item('completed', { id: 'a', phase: 'commentary', text: 'Looking.' });
  turn.complete('interrupted');

  await expect(turn.result).resolves.toMatchObject({ failure: { category: 'interrupted' }, state: 'failed' });
  const failed = turn.events.at(-1);
  expect(failed).toMatchObject({ kind: 'failed', progress: ['Looking.'] });
  expect(failed).not.toHaveProperty('text');
});

async function startTurn() {
  const process = new FakeCodexProcess();
  const events: unknown[] = [];
  const adapter = new CodexAppServerAdapter({
    appVersion: '0.6.5-test', command: 'codex', launcherCwd: 'C:\\Foliole\\Widgets\\Foliole Aide',
    mkdirSync: testMkdirSync, probeCommand: async () => true, spawnCommand: vi.fn(() => process), timeoutMs: 1_000
  });
  const result = adapter.sendMessage({
    clientTurnId: 'client-1', message: 'Weekly report', onEvent: (event) => events.push(event)
  });
  writeMessage(process, { id: 0, result: {} });
  await Promise.resolve();
  writeMessage(process, { id: 1, result: { thread: { id: 'thr_1' } } });
  // The fake stdout is read line by line on later ticks; events are inspected between messages.
  const send = (message: unknown) => {
    writeMessage(process, message);
  };
  return {
    complete: (status = 'completed') => send({ method: 'turn/completed', params: { turn: { status } } }),
    delta: (itemId: string, delta: string) => send({ method: 'item/agentMessage/delta', params: { delta, itemId } }),
    events,
    item: (stage: 'completed' | 'started', item: { id: string; phase: string | null; text: string }) =>
      send({ method: `item/${stage}`, params: { item: { type: 'agentMessage', ...item } } }),
    result
  };
}
