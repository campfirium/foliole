import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../../shared/localization/LocalizationProvider', () => ({
  useTranslation: () => (key: string) => key,
  useLocalization: () => ({ locale: 'en', t: (key: string) => key })
}));
vi.mock('../../features/review/components/useReviewCalendar', () => ({ useReviewCalendar: () => ({
  months: [new Date(2026, 5, 1)], today: '2026-06-01',
  counts: () => ({ items: 0, topics: null }), failed: false, retry: vi.fn()
}) }));
vi.mock('../../features/review/components/useForegroundTimeHistory', () => ({ useForegroundTimeHistory: () => ({
  totalDurationMs: 0, duration: () => 0, failed: false, retry: vi.fn()
}) }));

import { ReviewCalendarDialog } from '../../features/review/components/ReviewCalendarDialog';
import { requestReviewCalendarOpen } from '../../features/review/model/reviewCalendarRequests';

import { useImmersiveReadingMode } from './useImmersiveReadingMode';

afterEach(cleanup);

function ReadingModeWithStatistics(props: { onToggle: () => void }) {
  useImmersiveReadingMode({
    activeNodeId: 'node-1',
    editorAdapterRef: { current: null },
    isImmersiveMode: true,
    isStudyMode: false,
    nodesById: {},
    trashedNodeIds: [],
    getReadingPositionSelection: () => null,
    getReadingPositionSyncState: () => null,
    setReadingPositionSelection: vi.fn(),
    onToggleImmersiveMode: props.onToggle
  } as unknown as Parameters<typeof useImmersiveReadingMode>[0]);
  return <ReviewCalendarDialog />;
}

it('closes review statistics on the first Esc and leaves reading mode on the next', async () => {
  const onToggle = vi.fn();
  render(<ReadingModeWithStatistics onToggle={onToggle} />);
  act(() => requestReviewCalendarOpen());
  const dialog = await screen.findByRole('dialog');

  fireEvent.keyDown(dialog, { key: 'Escape' });

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(onToggle).not.toHaveBeenCalled();

  fireEvent.keyDown(document.body, { key: 'Escape' });

  expect(onToggle).toHaveBeenCalledTimes(1);
});
