import { waitForPreparedBody } from '../../shared/lib/documents/preparedBodyWait';
import { hasWorkspaceRuntimeRepository } from '../../shared/platform/workspaceRuntimeRepository';
import { isNodeDocumentLoaded } from '../../store/workspaceRendererBoundary';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { loadDesktopNodeDocument } from './desktopNodeDocumentLoad';
import { createPreparedLoadOptions } from './usePreparedNodeSelectionActions';

interface WaitingStep {
  finished: Promise<void>;
  release: () => void;
}

let waitingStep: WaitingStep | null = null;

// Back, forward, parent and last child are relative moves: pressing again must add a step, not replace the one still
// waiting for its body. The waiting step opens its target at once, then the new one starts from there.
export async function finishWaitingNavigationStep() {
  while (waitingStep) {
    waitingStep.release();
    await waitingStep.finished;
  }
}

export function needsPreparedBody(nodeId: string) {
  const node = useWorkspaceStore.getState().nodesById[nodeId];
  return Boolean(node && !isNodeDocumentLoaded(node) && hasWorkspaceRuntimeRepository());
}

export async function runAfterPreparedBody(nodeId: string, isCurrent: () => boolean, move: () => Promise<void>) {
  let release = () => {};
  let finish = () => {};
  const released = new Promise<void>((resolve) => { release = resolve; });
  const step: WaitingStep = { finished: new Promise<void>((resolve) => { finish = resolve; }), release };
  waitingStep = step;
  try {
    const load = loadDesktopNodeDocument(nodeId, createPreparedLoadOptions(nodeId, isCurrent), isCurrent);
    await waitForPreparedBody(Promise.race([load, released]));
    if (isCurrent()) await move();
  } finally {
    if (waitingStep === step) waitingStep = null;
    finish();
  }
}
