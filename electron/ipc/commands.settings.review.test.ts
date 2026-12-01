// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

import { handleInvokeRequest, resetCommandsSettingsTestDoubles } from './commands.settings.testSupport.js';

beforeEach(() => {
  resetCommandsSettingsTestDoubles();
});

it('handles review scheduler storage commands', { meta: { calibratedMs: 15000 } }, async () => {
  await expect(handleInvokeRequest({ command: 'load_review_scheduler_settings' })).resolves.toMatchObject({
    desiredRetention: 0.9
  });
  await expect(
    handleInvokeRequest({
      command: 'save_review_scheduler_settings',
      args: {
        settings: {
          desiredRetention: 0.8,
          maximumIntervalDays: 180,
          newDayStartsAtHour: 6,
          newItemLoadBalancingDays: 14,
          enableShortTerm: true,
          pushQueue: {
            priorityRatio: 7,
            queueMixRatio: { reading: 2, fsrs: 4 },
            readingIntervalGrowthFactorRange: { min: 1.08, max: 1.42 }
          }
        }
      }
    })
  ).resolves.toMatchObject({
    desiredRetention: 0.8,
    maximumIntervalDays: 180,
    newDayStartsAtHour: 6,
    newItemLoadBalancingDays: 14,
    enableShortTerm: true,
    pushQueue: {
      priorityRatio: 7,
      queueMixRatio: { reading: 2, fsrs: 4 },
      readingIntervalGrowthFactorRange: { min: 1.08, max: 1.42 }
    }
  });
});

it('dates a window save at the time it happens, not with the loaded time it sends back', async () => {
  await handleInvokeRequest({
    command: 'save_review_scheduler_settings',
    args: { settings: { desiredRetention: 0.85, updatedAt: '1970-01-01T00:00:00.000Z' } }
  });

  const { saveReviewSchedulerSettings } = await import('../reviewSchedulerSettings.js');
  expect(vi.mocked(saveReviewSchedulerSettings).mock.lastCall?.[0])
    .toEqual({ desiredRetention: 0.85, updatedAt: undefined });
});
