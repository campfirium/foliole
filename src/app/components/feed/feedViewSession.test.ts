import { renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { useFollowActiveRow } from './feedViewSession';

it('brings the open post into view when its row is drawn only after the list arrives, and again if the list jumps to the start', async () => {
  const container = document.createElement('div');
  const ref = { current: container };
  renderHook(() => useFollowActiveRow(ref, 'deep', 600));
  const row = document.createElement('div');
  row.dataset.active = 'true';
  row.scrollIntoView = vi.fn(() => { container.scrollTop = 400; });
  container.append(row);
  await waitFor(() => expect(row.scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' }));
  // A list still attaching to its scroll box puts the position back to the start.
  container.scrollTop = 0;
  await waitFor(() => expect(container.scrollTop).toBe(400));
  expect(row.scrollIntoView).toHaveBeenCalledTimes(2);
});
