import { renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { useFollowActiveRow } from './feedViewSession';

it('brings the open post into view when its row is drawn only after the list arrives', async () => {
  const container = document.createElement('div');
  const ref = { current: container };
  renderHook(() => useFollowActiveRow(ref, 'deep', 600));
  const row = document.createElement('div');
  row.dataset.active = 'true';
  row.scrollIntoView = vi.fn();
  container.append(row);
  // Asked over several frames: a list still attaching puts its position back to the start after the first.
  await waitFor(() => expect(row.scrollIntoView).toHaveBeenCalledTimes(4));
  expect(row.scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest' });
});
