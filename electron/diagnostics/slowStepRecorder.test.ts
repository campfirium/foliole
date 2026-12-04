// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

import { createSlowStepRecorder } from './slowStepRecorder.js';

const append = vi.hoisted(() => vi.fn<(entry: { payload: unknown }) => Promise<void>>(async () => undefined));
vi.mock('./diagnosticLog.js', () => ({ appendDiagnosticLog: append }));

beforeEach(() => append.mockClear());

function run(times: number[]) {
  const recorder = createSlowStepRecorder('sync_group_overview_slow', () => times.shift()!);
  recorder.step('groupStateMs');
  recorder.step('relayUsageMs');
  recorder.finish();
}

it('records each step of a slow run', () => {
  run([0, 40, 2700, 2700]);
  expect(append.mock.calls[0]![0].payload).toEqual({ durationMs: 2700, groupStateMs: 40, relayUsageMs: 2660 });
});

it('stays silent when the run is quick', () => {
  run([0, 10, 20, 20]);
  expect(append).not.toHaveBeenCalled();
});
