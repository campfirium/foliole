import { ArrowRight } from 'lucide-react';
import { useEffect, useMemo, useState, type MutableRefObject } from 'react';

import { findNextSequentialReadingTopic } from '../../../lib/core/review/sequentialReadingNextTopic';
import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import { isTextEndClearFromMetrics } from '../../features/review/model/readActionAdvanceReady';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { getDemoRuntimeNowIso } from '../../shared/platform/runtime/demoRuntime';
import { AppButton } from '../../shared/ui';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { submitReadingReviewFeedback, useReadingReviewFeedbackState } from '../hooks/readingReviewFeedbackState';
import { readReviewTopicAfterFlush } from '../hooks/readReviewTopicAfterFlush';

// One button, the blank line under it, and a little air above.
const BUTTON_ROW_CLEARANCE_PX = 80;

function useTextEndClear(editorAdapterRef: MutableRefObject<EditorAdapter | null>, nodeId: string) {
  const [clearNodeId, setClearNodeId] = useState<string | null>(null);
  useEffect(() => {
    let frame = 0;
    let unsubscribe: (() => void)[] = [];
    // The editor is mounted after the topic is chosen and may be replaced while the topic stays.
    const connect = () => {
      unsubscribe.forEach(stop => stop());
      unsubscribe = [];
      const adapter = editorAdapterRef.current;
      if (!adapter) {
        setClearNodeId(null);
        frame = requestAnimationFrame(connect);
        return;
      }
      const update = () => {
        if (editorAdapterRef.current !== adapter) return connect();
        setClearNodeId(isTextEndClearFromMetrics(adapter.getScrollMetrics(), BUTTON_ROW_CLEARANCE_PX) ? nodeId : null);
      };
      unsubscribe = [adapter.onScroll(update), ...(adapter.onResize ? [adapter.onResize(update)] : [])];
      update();
    };
    connect();
    return () => {
      cancelAnimationFrame(frame);
      unsubscribe.forEach(stop => stop());
    };
  }, [editorAdapterRef, nodeId]);
  return clearNodeId === nodeId;
}

function useNextTopicId(nodeId: string, enabled: boolean) {
  const nodesById = useWorkspaceStore(state => state.nodesById);
  const nodeOrder = useWorkspaceStore(state => state.nodeOrder);
  const trashedNodeIds = useWorkspaceStore(state => state.trashedNodeIds);
  const canContinue = useWorkspaceStore(state => Boolean(state.reviewSession.daily) && !state.reviewSession.dive &&
    state.reviewSessionMode !== 'review-first');
  return useMemo(() => enabled && canContinue
    ? findNextSequentialReadingTopic({ currentNodeId: nodeId, nodesById, nodeOrder, trashedNodeIds }) : null,
  [enabled, canContinue, nodeId, nodesById, nodeOrder, trashedNodeIds]);
}

/** Read or Dismiss at the end of a topic and go straight on to the next one of the same book or folder. */
export function FlowNextTopicActions({ editorAdapterRef, nodeId }: {
  editorAdapterRef: MutableRefObject<EditorAdapter | null>;
  nodeId: string;
}) {
  const t = useTranslation();
  const isTextEndClear = useTextEndClear(editorAdapterRef, nodeId);
  const nextTopicId = useNextTopicId(nodeId, isTextEndClear);
  const { isSubmitting } = useReadingReviewFeedbackState(nodeId);
  if (!nextTopicId) return null;
  const choices = [
    { key: 'companion.reading.readNextTopic', run: () => readReviewTopicAfterFlush(getDemoRuntimeNowIso(), { nextTopicId }) },
    { key: 'companion.reading.dismissNextTopic',
      run: () => useWorkspaceStore.getState().dismissReviewTopic(getDemoRuntimeNowIso(), { nextTopicId }) }
  ] as const;
  return (
    <div className="absolute inset-x-0 bottom-full mb-6 flex flex-wrap justify-center gap-3 px-4">
      {choices.map(choice => (
        <AppButton className="pointer-events-auto" disabled={isSubmitting} key={choice.key} size="md"
          onClick={() => void submitReadingReviewFeedback(nodeId, choice.run)}>
          {t(choice.key)}
          <ArrowRight aria-hidden="true" className="size-4" />
        </AppButton>
      ))}
    </div>
  );
}
