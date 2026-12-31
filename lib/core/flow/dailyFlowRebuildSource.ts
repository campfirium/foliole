import type { DailyFlowCommitArgs } from './dailyFlowContract.js';
import type { CycleStored } from './dailyFlowStore.js';

// Reordering unseen work must not reject an already-displayed action; learning facts are checked next.
export function acceptsRebuiltFlowSource(stored: CycleStored, args: DailyFlowCommitArgs) {
  const source = args.sourceSession;
  const current = stored.session;
  if (!source || args.historyMode || args.token.revision > stored.revision) return false;
  const rebuilt = current.rebuildSourceRevision !== undefined && args.token.revision >= current.rebuildSourceRevision;
  // Dive actions are checked against their admitted shared row, not the global card. Preparing the shared list in the
  // background moves it on without recording an action, so equal totals mean that nothing was read or graded since.
  if (source.dive) return !args.navigation && source.sessionStartedAt === current.sessionStartedAt &&
    (rebuilt || (source.readTopicCount === current.readTopicCount && source.reviewedItemCount === current.reviewedItemCount));
  if (!rebuilt || !source.currentNodeId) return false;
  return source.currentNodeId === current.currentNodeId && source.currentItemStartedAt === current.currentItemStartedAt &&
    source.sessionStartedAt === current.sessionStartedAt;
}
