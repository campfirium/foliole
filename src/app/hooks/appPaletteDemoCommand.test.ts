import { afterEach, expect, it, vi } from 'vitest';

import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import { mergeRuntimeReadwiseTopicHighlights } from '../../shared/platform/readwiseTopicMerge';
import { saveNodeOpenStateToRuntime } from '../../shared/platform/runtime/nodeOpenStateRuntimeRepository';
import { showDemoOperationNotice } from '../../shared/ui/DemoOperationNotice';

import { runDemoCommandPreview } from './appPaletteDemoCommand';

vi.mock('../../shared/platform/runtime/demoRuntime', () => ({ getDemoRuntimeState: () => ({ isDemo: true }) }));
vi.mock('../../shared/ui/DemoOperationNotice', () => ({ showDemoOperationNotice: vi.fn() }));

afterEach(() => vi.clearAllMocks());

it('shows the Demo notice for desktop-library commands instead of opening a dialog that fails', () => {
  const t = vi.fn();
  for (const id of [APP_COMMAND_IDS.splitTopic, APP_COMMAND_IDS.openReviewCalendar, APP_COMMAND_IDS.mergeHighlightsIntoTopic]) {
    expect(runDemoCommandPreview(id, t)).toBe(true);
  }
  expect(showDemoOperationNotice).toHaveBeenCalledTimes(3);
  expect(runDemoCommandPreview(APP_COMMAND_IDS.openMaterialHistory, t)).toBe(false);
});

it('records Demo open times for History and treats Readwise merges as nothing to merge', async () => {
  await expect(saveNodeOpenStateToRuntime('node-1', '2026-12-08T00:00:00.000Z'))
    .resolves.toEqual({ nodeId: 'node-1', lastOpenedAt: '2026-12-08T00:00:00.000Z' });
  await expect(mergeRuntimeReadwiseTopicHighlights('node-1'))
    .resolves.toEqual({ node_id: 'node-1', merged_highlight_count: 0, status: 'noop' });
});
