import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';

import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import { getCommandShortcutOverrides } from '../../shared/commands/keymap';

import { APP_SHORTCUT_COMMAND_IDS, useCommandShortcutState } from './reviewHotkeysState';

beforeEach(() => localStorage.clear());

function update(commandId: string, label: string) {
  const { result } = renderHook(() => useCommandShortcutState(APP_SHORTCUT_COMMAND_IDS));
  let status = '';
  act(() => {
    status = result.current.updateShortcut(commandId, 'primary', label).status;
  });
  return status;
}

it.each(['J', '?', 'Shift+?', 'Escape', '[', ']'])('blocks %s for the Feed save command', (label) => {
  expect(update(APP_COMMAND_IDS.feedSave, label)).toBe('blocked');
  expect(getCommandShortcutOverrides()).toEqual({});
});

it('blocks an application-wide command from taking a Feed key', () => {
  expect(update(APP_COMMAND_IDS.toggleRightSidebar, 'J')).toBe('blocked');
});

it('lets Feed share keys with Immersive Reading and review, and take a free key', () => {
  expect(update(APP_COMMAND_IDS.immersiveCreateNote, 'J')).toBe('applied');
  expect(update(APP_COMMAND_IDS.reviewNavigateDown, 'K')).toBe('applied');
  expect(update(APP_COMMAND_IDS.feedSave, 'L')).toBe('applied');
  expect(update(APP_COMMAND_IDS.feedSave, 'S')).toBe('applied');
});
