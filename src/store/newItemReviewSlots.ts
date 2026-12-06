import { readDiveNode } from '../../lib/core/nodes/dive.js';
import { resolveLatestFirstStudyDate, type StudyCapNode } from '../../lib/core/review/newItemLatestStudyDate.js';
import {
  allocateNewItemReviewDueDates as allocateSharedNewItemReviewDueDates,
  createInitialNewItemReviewProfile
} from '../../lib/core/review/newItemReviewSlots.js';
import { getCurrentReviewSchedulerSettings } from '../features/settings/model/reviewSchedulerSettings';
import { getDiveTargets } from '../shared/platform/desktop/diveTargetStore';

// Only an item's due date counts toward the load a new item is spread over.
type ReviewSlotNode = { kind: string; review?: { due: string } | null };
type NewItemSlotState = { nodesById: Record<string, ReviewSlotNode | undefined>; trashedNodeIds?: readonly string[] };
type DiveMembershipNode = StudyCapNode & NonNullable<Parameters<typeof readDiveNode>[0]>;

export function allocateNewItemReviewDueDates(args: {
  batchSize: number;
  latestFirstStudyDate?: string | null;
  newDayStartsAtHour?: number;
  newItemLoadBalancingDays?: number;
  nodes: Iterable<ReviewSlotNode | undefined>;
  now: string;
}) {
  const newDayStartsAtHour =
    args.newDayStartsAtHour ?? getCurrentReviewSchedulerSettings().newDayStartsAtHour;
  const newItemLoadBalancingDays =
    args.newItemLoadBalancingDays ?? getCurrentReviewSchedulerSettings().newItemLoadBalancingDays;
  return allocateSharedNewItemReviewDueDates({ ...args, newDayStartsAtHour, newItemLoadBalancingDays });
}

export function createNewItemReviewProfiles(args: {
  batchSize: number;
  parentNodeId: string | null;
  state: NewItemSlotState;
  now: string;
}) {
  return allocateNewItemReviewDueDates({
    batchSize: args.batchSize,
    latestFirstStudyDate: resolveStateLatestStudyDate({ parentNodeId: args.parentNodeId, state: args.state,
      now: args.now, targets: getDiveTargets(),
      newDayStartsAtHour: getCurrentReviewSchedulerSettings().newDayStartsAtHour }),
    nodes: Object.values(args.state.nodesById),
    now: args.now
  }).map((due) => createInitialNewItemReviewProfile(due));
}

export function resolveStateLatestStudyDate({ parentNodeId, state, now, targets, newDayStartsAtHour }: {
  parentNodeId: string | null;
  state: NewItemSlotState;
  now: string;
  targets: ReturnType<typeof getDiveTargets>;
  newDayStartsAtHour: number;
}) {
  const nodesById = state.nodesById as Record<string, DiveMembershipNode | undefined>;
  const dives = [...targets].flatMap(([diveId, target]) => {
    const dive = state.trashedNodeIds?.includes(diveId) ? null : readDiveNode(nodesById[diveId]);
    return dive ? [{ directSourceIds: dive.directSourceIds, target }] : [];
  });
  if (!dives.length) return null;
  return resolveLatestFirstStudyDate({ parentNodeId, dives, now, newDayStartsAtHour, readNode: (id) => nodesById[id] });
}
