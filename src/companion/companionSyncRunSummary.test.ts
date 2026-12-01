import { describe, expect, it } from 'vitest';

import type { CompanionDesktopSyncResult } from '../shared/platform/companionDesktopSyncObjects';

import { buildCompanionSyncRunSummary } from './companionSyncRunSummary';

function syncResult(overrides: Partial<CompanionDesktopSyncResult> = {}): CompanionDesktopSyncResult {
  return {
    appliedNodeIds: [],
    appliedObjectIds: [],
    appliedPackBlobCount: 0,
    appliedPackObjectCount: 0,
    appliedReviewOpIds: [],
    attachmentResourceError: null,
    changedObjectIds: [],
    localDirtyCount: 0,
    pendingAckCount: 0,
    pushConflictCount: 0,
    pushedNodeIds: [],
    pushedObjectIds: [],
    pushedReviewOpIds: [],
    pushError: null,
    pushIssueCount: 0,
    pushRejectedCount: 0,
    remainingAttachmentResourceBytes: 0,
    remainingAttachmentResourceCount: 0,
    remainingFailedAttachmentResourceBytes: 0,
    remainingFailedAttachmentResourceCount: 0,
    remainingStructureChangeCount: 0,
    requestedObjectIds: [],
    transferredAttachmentCount: 0,
    ...overrides
  };
}

describe('buildCompanionSyncRunSummary', () => {
  it('aggregates pull and push work into one changes count', () => {
    expect(buildCompanionSyncRunSummary({
      occurredAt: '2026-05-09T06:42:08.000Z',
      result: syncResult({
        appliedPackObjectCount: 3,
        pushedObjectIds: ['topic:1'],
        pushedReviewOpIds: ['review:1'],
        transferredAttachmentCount: 1,
      }),
      startedAt: '2026-05-09T06:42:00.000Z'
    })).toMatchObject({
      change_count: 6,
      duration_ms: 8_000
    });
  });

  it('keeps per-type counts in the diagnostic record without changing the changes count', () => {
    const summary = buildCompanionSyncRunSummary({
      occurredAt: '2026-05-09T06:42:08.000Z',
      result: syncResult({
        appliedObjectTypeCounts: { node: 1, permanent_deletion: 2 },
        appliedPackObjectCount: 3,
        pushedObjectIds: ['setting:1'],
        pushedObjectTypeCounts: { setting: 1 },
        transferredAttachmentCount: 4
      }),
      startedAt: '2026-05-09T06:42:00.000Z'
    });
    expect(summary).toMatchObject({ attachment_count: 4, change_count: 8,
      received_by_type: { node: 1, permanent_deletion: 2 }, sent_by_type: { setting: 1 } });
  });

  it('separates desktop review from confirmation and send waiting states', () => {
    expect(buildCompanionSyncRunSummary({
      occurredAt: '2026-05-09T06:42:08.000Z',
      result: syncResult({ pendingAckCount: 2 }),
      startedAt: '2026-05-09T06:42:00.000Z'
    }).waiting_confirmation_count).toBe(2);

    expect(buildCompanionSyncRunSummary({
      occurredAt: '2026-05-09T06:42:08.000Z',
      result: syncResult({ pushConflictCount: 1, pushRejectedCount: 1 }),
      startedAt: '2026-05-09T06:42:00.000Z'
    }).desktop_review_count).toBe(2);
  });
});
