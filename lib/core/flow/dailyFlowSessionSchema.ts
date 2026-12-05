import { z } from 'zod';

import { definedProps } from '../definedProps.js';

import { cycleStateSchema } from './cycleFlowTypes.js';




export const diveFlowScopeSchema = z.object({ id: z.string().min(1), topicIds: z.array(z.string().min(1)) }).strict();
const queuePosition = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const diveCursor = diveFlowScopeSchema.extend({
  memberIds: z.array(z.string().min(1)).optional(),
  mode: z.enum(['recommended', 'review-first', 'reading-only']),
  phase: z.enum(['initial', 'today', 'topics', 'deep']),
  deepAvailable: z.boolean().optional(),
  targetExpired: z.boolean().optional(),
  relearnIds: z.array(z.string().min(1)).optional(),
  position: queuePosition,
  limit: queuePosition,
  hasWork: z.boolean(),
  waitingIds: z.array(z.string()).optional(),
  resumeAfter: queuePosition.optional(),
  revisitIds: z.array(z.string()).optional(),
  timedResume: z.object({ key: z.number().int().positive(), after: queuePosition }).optional(),
  stop: z.enum(['empty', 'finished', 'waiting']).nullable()
}).transform(value => definedProps(value));

export const dailyFlowSessionSchema = z.object({
  dive: diveCursor.optional(), candidateMembershipHash: z.string().optional(), rebuildSourceRevision: z.number().int().nonnegative().optional(), dayWindow: z.object({ start: z.string().datetime(), end: z.string().datetime() }).optional(), flowFormat: z.enum(['legacy-queue-v1', 'cycle-v1']).optional(), cycle: cycleStateSchema.optional(), daily: z.object({ scope: z.string(), dayKey: z.string(), revision: z.number().int().nonnegative() }).optional(), currentNodeId: z.string().nullable(), isAnswerRevealed: z.boolean(),
  queueNodeIds: z.array(z.string()), totalNodeCount: z.number(), completedAt: z.string().nullable().optional(),
  continueNodeId: z.string().nullable().optional(), currentItemStartedAt: z.string().nullable().optional(),
  readingElapsedMs: z.number().optional(), readTopicCount: z.number().optional(), reviewElapsedMs: z.number().optional(),
  reviewedItemCount: z.number().optional(), nextReviewDueAt: z.string().nullable().optional(),
  sessionStartedAt: z.string().nullable().optional(), soonNodeIds: z.array(z.string()).optional(),
  hiddenSoonNodeIds: z.array(z.string()).optional() }).transform(value => definedProps(value));
