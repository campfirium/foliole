import { afterEach, expect, it, vi } from 'vitest';

import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import { saveNodeOpenStateToRuntime } from '../../shared/platform/runtime/nodeOpenStateRuntimeRepository';
import { showDemoOperationNotice } from '../../shared/ui/DemoOperationNotice';

import { runDemoCommandPreview } from './appPaletteDemoCommand';

vi.mock('../../shared/platform/runtime/demoRuntime', () => ({ getDemoRuntimeState: () => ({ isDemo: true }) }));
vi.mock('../../shared/ui/DemoOperationNotice', () => ({ showDemoOperationNotice: vi.fn() }));

afterEach(() => vi.clearAllMocks());

it('shows the Demo notice only for commands the Demo cannot run', () => {
  const t = vi.fn();
  expect(runDemoCommandPreview(APP_COMMAND_IDS.exportCurrentArticle, t)).toBe(true);
  expect(showDemoOperationNotice).toHaveBeenCalledTimes(1);
  for (const id of [APP_COMMAND_IDS.splitTopic, APP_COMMAND_IDS.openReviewCalendar, APP_COMMAND_IDS.openMaterialHistory]) {
    expect(runDemoCommandPreview(id, t)).toBe(false);
  }
});

it('records Demo open times for History', async () => {
  await expect(saveNodeOpenStateToRuntime('node-1', '2026-12-08T00:00:00.000Z'))
    .resolves.toEqual({ nodeId: 'node-1', lastOpenedAt: '2026-12-08T00:00:00.000Z' });
});
