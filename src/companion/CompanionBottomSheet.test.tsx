import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../shared/localization/testLocalization';

import { CompanionBottomSheet } from './CompanionBottomSheet';

describe('CompanionBottomSheet', () => {
  it('offers Close to dismiss the sheet without implying cancellation or a separate confirm', () => {
    const onOpenChange = vi.fn();
    renderWithLocalization(
      <CompanionBottomSheet onOpenChange={onOpenChange} open title="Actions">
        <div>Actions</div>
      </CompanionBottomSheet>
    );

    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('keeps mobile sheets bounded and internally scrollable', () => {
    renderWithLocalization(
      <CompanionBottomSheet onOpenChange={vi.fn()} open title="Sheet">
        <div>Sheet body</div>
      </CompanionBottomSheet>
    );

    const dialog = screen.getByRole('dialog', { name: 'Sheet' });
    expect(dialog.className).toContain('companion-sheet');
    expect(screen.getByText('Sheet body').parentElement?.className).toContain('overflow-y-auto');
  });

  it.each([
    ['closes a sheet pulled down far enough', 0, 200, true],
    ['springs back after a short pull', 0, 20, false],
    ['leaves a pull on a scrolled list to the list', 80, 200, false]
  ])('%s', (_name, scrollTop, distance, closes) => {
    const onOpenChange = vi.fn();
    renderWithLocalization(
      <CompanionBottomSheet onOpenChange={onOpenChange} open title="Sheet">
        <div>Sheet body</div>
      </CompanionBottomSheet>
    );
    const row = screen.getByText('Sheet body');
    row.parentElement!.scrollTop = scrollTop;
    const at = (clientY: number) => ({ touches: [{ clientX: 0, clientY }], changedTouches: [{ clientX: 0, clientY }] });

    fireEvent.touchStart(row, at(100));
    fireEvent.touchMove(row, at(100 + distance));
    fireEvent.touchEnd(row, { touches: [], changedTouches: [{ clientX: 0, clientY: 100 + distance }] });

    expect(onOpenChange.mock.calls).toEqual(closes ? [[false]] : []);
    expect(screen.getByRole('dialog').style.transform).toBe('');
  });
});
