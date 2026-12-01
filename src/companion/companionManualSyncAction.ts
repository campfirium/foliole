export type CompanionManualSyncAction = {
  runId: string;
  started: boolean;
  status: 'running' | 'starting' | 'terminal';
  terminalResult: 'completed' | 'failed' | 'pending' | null;
  failedAt?: string;
  failureMessage?: string;
};

export function startCompanionManualSyncAction(runId: string): CompanionManualSyncAction {
  return { runId, started: true, status: 'starting', terminalResult: null };
}

export function markCompanionManualSyncActionRunning(
  action: CompanionManualSyncAction
): CompanionManualSyncAction {
  return { ...action, started: true, status: 'running' };
}

export function finishCompanionManualSyncAction(
  action: CompanionManualSyncAction,
  terminalResult: NonNullable<CompanionManualSyncAction['terminalResult']>
): CompanionManualSyncAction {
  return { ...action, status: 'terminal', terminalResult };
}

/** Keeps this action's own cause, because later rounds replace or clear the shared error. */
export function failCompanionManualSyncAction(
  action: CompanionManualSyncAction,
  failureMessage: string
): CompanionManualSyncAction {
  return { ...finishCompanionManualSyncAction(action, 'failed'), failedAt: new Date().toISOString(), failureMessage };
}

/** A failure stops being current once a later sync has confirmed this library. */
export function isCompanionManualSyncFailureCurrent(
  action: CompanionManualSyncAction | null | undefined,
  lastSyncedAt: string | null
) {
  if (action?.status !== 'terminal' || action.terminalResult !== 'failed') return false;
  return !(action.failedAt && lastSyncedAt && Date.parse(lastSyncedAt) > Date.parse(action.failedAt));
}
