import { useCallback, useMemo, useState } from 'react';

import { resolveTopicPostponeDaysNextAt, resolveTopicPostponeDelayNextAt } from '../../../lib/core/review/topicPostponeDelay';
import { readTopicPostponeUnit, writeTopicPostponeUnit } from '../../features/settings/model/topicPostponeSettings';

import type { useWorkspaceSelectors } from './appControllerState';
import { useReviewTopicDelayTarget } from './useReviewTopicDelayTarget';

const DEFAULT_DELAY_LEVEL = 4;
const DATE_FORMATTER = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

function formatDueDate(level: number, now: string, reading: { intervalDurationMs: number; lastHandledAt: string } | null | undefined) {
  const nextAt = resolveTopicPostponeDelayNextAt({ level, now, reading: reading ?? { intervalDurationMs: 0, lastHandledAt: now } });
  return DATE_FORMATTER.format(new Date(nextAt));
}

export function useReviewTopicDelayPanel(args: {
  ws: Pick<ReturnType<typeof useWorkspaceSelectors>, 'activeNodeId' | 'nodesById' | 'setReviewTopicDelay' | 'trashedNodeIds'>;
}) {
  const { target, learningNode, close: closeTarget, open: openTarget, isCurrent, refresh } = useReviewTopicDelayTarget(args.ws);
  const [unit, setUnit] = useState(readTopicPostponeUnit);
  const changeUnit = useCallback((next: typeof unit) => {
    writeTopicPostponeUnit(next);
    setUnit(next);
  }, []);
  const [selectedLevel, setSelectedLevel] = useState(DEFAULT_DELAY_LEVEL);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const close = useCallback(() => {
    closeTarget();
    setSaveFailed(false);
    setIsSubmitting(false);
  }, [closeTarget]);
  const open = useCallback((nodeId?: string | null) => {
    if (!openTarget(nodeId)) return false;
    setUnit(readTopicPostponeUnit());
    setSelectedLevel(DEFAULT_DELAY_LEVEL);
    setSaveFailed(false);
    setIsSubmitting(false);
    return true;
  }, [openTarget]);
  const submit = useCallback(async (level: number) => {
    if (!target || isSubmitting || !learningNode) return false;
    setIsSubmitting(true);
    setSaveFailed(false);
    const params = [target.nodeId, level, target.openedAt, learningNode.reading ?? null] as const;
    const saved = unit === 'days'
      ? await args.ws.setReviewTopicDelay(...params, 'days')
      : await args.ws.setReviewTopicDelay(...params);
    if (!isCurrent(target)) return false;
    if (!saved) {
      setSaveFailed(true);
      setIsSubmitting(false);
      refresh(target);
      return false;
    }
    close();
    return true;
  }, [args.ws, close, isCurrent, isSubmitting, learningNode, refresh, target, unit]);
  const dueDateLabel = useMemo(() => target && !learningNode ? '…'
    : formatDueDate(selectedLevel, target?.openedAt ?? new Date().toISOString(), learningNode?.reading),
  [learningNode, selectedLevel, target]);
  const previewDays = useCallback((days: number) => {
    if (!target || !learningNode) return null;
    const reading = learningNode.reading ?? { intervalDurationMs: 0, lastHandledAt: target.openedAt };
    const nextAt = resolveTopicPostponeDaysNextAt(days, target.openedAt, reading);
    return nextAt ? DATE_FORMATTER.format(new Date(nextAt)) : null;
  }, [learningNode, target]);
  return useMemo(() => ({ changeUnit, close, dueDateLabel, saveFailed, isOpen: Boolean(target),
    isSubmitting: isSubmitting || Boolean(target && !learningNode), open, previewDays, selectedLevel, setSelectedLevel, submit, unit
  }), [changeUnit, close, dueDateLabel, saveFailed, isSubmitting, learningNode, open, previewDays, selectedLevel, submit, target, unit]);
}
