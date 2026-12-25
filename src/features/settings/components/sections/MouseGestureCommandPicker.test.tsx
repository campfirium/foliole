import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { LocalizationProvider } from '../../../../shared/localization/LocalizationProvider';

import { MouseGestureCommandPicker } from './MouseGestureCommandPicker';

const COMMANDS = Array.from({ length: 40 }, (_, index) => ({
  enabled: true,
  id: `command-${index}`,
  title: `Command ${index}`
}));

function PickerHarness() {
  const [open, setOpen] = useState(false);
  return (
    <LocalizationProvider>
      <MouseGestureCommandPicker
        commandId={null}
        commands={COMMANDS}
        gestureLabel="Up"
        onChange={() => undefined}
        onOpenChange={setOpen}
        open={open}
      />
    </LocalizationProvider>
  );
}

function openPicker() {
  render(<PickerHarness />);
  fireEvent.keyDown(screen.getByRole('button', { name: 'Choose command for Up' }), {
    key: 'Enter'
  });
  const search = screen.getByLabelText('Filter commands');
  const list = document.querySelector('[data-mouse-gesture-command-list="true"]');
  if (!(list instanceof HTMLDivElement)) throw new Error('command list is unavailable');
  return { list, search };
}

describe('MouseGestureCommandPicker', () => {
  it('scrolls the command list when the wheel is over the focused search field', () => {
    const { list, search } = openPicker();

    expect(list.scrollTop).toBe(0);
    fireEvent.wheel(search, { deltaY: 120 });
    expect(list.scrollTop).toBe(120);
  });

  it('leaves the wheel over the command list to native scrolling', () => {
    const { list } = openPicker();

    fireEvent.wheel(screen.getByText('Command 3'), { deltaY: 120 });
    expect(list.scrollTop).toBe(0);
  });
});
