import type { EditorScrollMetrics } from '../../editor/adapters/EditorAdapter';

const ADVANCE_READY_MIN_REMAINING_PX = 120;
const ADVANCE_READY_VIEWPORT_RATIO = 0.2;

/** The text has ended and leaves at least `clearancePx` free above the bottom of the viewport. */
export function isTextEndClearFromMetrics(metrics: EditorScrollMetrics, clearancePx: number) {
  const contentPaddingBottom = Math.max(metrics.contentPaddingBottom ?? 0, 0);
  return metrics.clientHeight > 0 &&
    metrics.scrollTop + metrics.clientHeight - (metrics.scrollHeight - contentPaddingBottom) >= clearancePx;
}

export function isReadActionAdvanceReadyFromMetrics(metrics: EditorScrollMetrics) {
  const viewportBottom = metrics.scrollTop + metrics.clientHeight;
  const contentPaddingBottom = Math.max(metrics.contentPaddingBottom ?? 0, 0);
  const realContentBottom = Math.max(metrics.scrollHeight - contentPaddingBottom, 0);
  const remainingRealContentPx = realContentBottom - viewportBottom;
  const thresholdPx = Math.max(ADVANCE_READY_MIN_REMAINING_PX, metrics.clientHeight * ADVANCE_READY_VIEWPORT_RATIO);
  return remainingRealContentPx <= thresholdPx;
}

