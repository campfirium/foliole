import { FSRS7_DEFAULT_WEIGHTS } from 'ts-fsrs/models/fsrs-7';
import { expect, it } from 'vitest';

import { REVIEW_TRAINING_ENGINE, type ReviewTrainingModel } from '../trainingModel.js';
import { DEFAULT_UNIFIED_PUSH_QUEUE_RULES } from '../unifiedPushQueueRules.js';

import { buildReviewQueuePlan, type ReviewQueueNode } from './reviewQueuePlanner.js';

const now = '2026-10-26T12:00:00.000Z';

function node(id: string, kind: 'folder' | 'item', parentNodeId: string | null, daysAgo = 0): ReviewQueueNode {
  const lastReviewAt = new Date(Date.parse(now) - daysAgo * 86_400_000).toISOString();
  return { id, kind, parentNodeId, priority: 5, content: id, reveal: kind === 'item' ? 'Answer' : null,
    createdAt: lastReviewAt, review: kind === 'item' ? { due: lastReviewAt, lastReviewAt, state: 2, stability: 10,
      stabilityFast: 2, difficulty: 5, elapsedDays: daysAgo, scheduledDays: daysAgo, reps: 3, lapses: 0 } : null };
}

// A slower stability scale makes the trained folder forget visibly faster than the default weights.
function model(folderId: string, enabled: boolean): ReviewTrainingModel {
  const weights = [...FSRS7_DEFAULT_WEIGHTS];
  weights[26] = weights[26]! * 0.5;
  return { folderId, enabled, weights, reviewCount: 1024, trainedAt: now, engine: REVIEW_TRAINING_ENGINE,
    candidate: { logLoss: 0.1, rmse: 0.1 }, baseline: { logLoss: 0.2, rmse: 0.2 } };
}

function order(reviewModels?: ReviewTrainingModel[]) {
  const nodes = [node('trained', 'folder', null), node('nested', 'folder', 'trained'),
    node('inside', 'item', 'nested', 5), node('outside', 'item', null, 6)];
  return buildReviewQueuePlan({ nodeOrder: nodes.map(value => value.id),
    nodesById: Object.fromEntries(nodes.map(value => [value.id, value])), now, trashedNodeIds: [],
    newDayStartsAtHour: 4, readingDayStartsAtHour: 4, pushQueueRules: DEFAULT_UNIFIED_PUSH_QUEUE_RULES,
    ...(reviewModels ? { reviewModels } : {}) }).fsrsQueueNodeIds;
}

it('orders items by the weights of the enabled model that covers them', () => {
  expect(order()).toEqual(['outside', 'inside']);
  expect(order([model('trained', true)])).toEqual(['inside', 'outside']);
});

it('keeps the default order for disabled or unrelated models', () => {
  expect(order([model('trained', false)])).toEqual(['outside', 'inside']);
  expect(order([model('elsewhere', true)])).toEqual(['outside', 'inside']);
});
