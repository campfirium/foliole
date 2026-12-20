import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { getPlatformDefaultCommandShortcuts } from '../../shared/commands/defaultShortcuts';
import { EDITOR_FORMATTING_COMMAND_IDS } from '../../shared/commands/editorFormattingShortcuts';
import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import { getCommandShortcutOverrides } from '../../shared/commands/keymap';
import { getShortcutSetShortcuts, getShortcutSignature } from '../../shared/commands/shortcuts';
import { translate } from '../../shared/localization/translations';

import { buildHotkeySettings } from './appHotkeySettings';
import { APP_SHORTCUT_COMMAND_IDS, useCommandShortcutState } from './reviewHotkeysState';

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue('Win32');
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Windows');
});

afterEach(() => { vi.restoreAllMocks(); });

function update(commandId: string, label: string) {
  const { result } = renderHook(() => useCommandShortcutState(APP_SHORTCUT_COMMAND_IDS));
  let status = '';
  act(() => {
    status = result.current.updateShortcut(commandId, 'primary', label).status;
  });
  return status;
}

it('blocks another command from taking the bold shortcut', () => {
  expect(update(APP_COMMAND_IDS.publishToDiscourse, 'Ctrl+B')).toBe('blocked');
  expect(getCommandShortcutOverrides()).toEqual({});
});

it.each(['Ctrl+F', 'Ctrl+I', 'B', 'Shift+B'])('blocks %s for bold', (label) => {
  expect(update(APP_COMMAND_IDS.toggleBold, label)).toBe('blocked');
});

it('lets another command take the key once bold has moved', () => {
  expect(update(APP_COMMAND_IDS.toggleBold, 'Ctrl+G')).toBe('applied');
  expect(update(APP_COMMAND_IDS.publishToDiscourse, 'Ctrl+B')).toBe('applied');
});

it.each(['MacIntel', 'Win32'])('keeps the default formatting shortcuts free on %s', (platform) => {
  const defaults = Object.entries(getPlatformDefaultCommandShortcuts({ includeBrowserReservedShortcuts: true, platform }));
  for (const id of EDITOR_FORMATTING_COMMAND_IDS) {
    const own = getShortcutSetShortcuts(defaults.find(([commandId]) => commandId === id)?.[1]).map(getShortcutSignature);
    expect(own).toHaveLength(1);
    expect(defaults.filter(([, set]) => getShortcutSetShortcuts(set).some((item) => own.includes(getShortcutSignature(item))))).toHaveLength(1);
  }
});

it('lists Bold and Italic and flags a key shared since before', () => {
  const shared = { primary: { ctrlKey: true, key: 'b' } };
  const { hotkeyItems } = buildHotkeySettings([
    { enabled: true, id: APP_COMMAND_IDS.publishToDiscourse, shortcuts: shared, title: 'Publish to Discourse' }
  ], {
    overrides: {},
    resetAllShortcuts: vi.fn(),
    resetShortcut: vi.fn(),
    shortcutMap: { [APP_COMMAND_IDS.publishToDiscourse]: shared, [APP_COMMAND_IDS.toggleBold]: shared },
    updateShortcut: vi.fn()
  }, { locale: 'en', t: (key, params) => translate('en', key, params) });
  const item = (id: string) => hotkeyItems.find((candidate) => candidate.commandId === id);
  expect(item(APP_COMMAND_IDS.toggleBold)).toMatchObject({
    conflictMessage: 'Same shortcut as “Publish to Discourse”.', primaryShortcutLabel: 'Ctrl+B', section: 'Editor', title: 'Bold'
  });
  expect(item(APP_COMMAND_IDS.publishToDiscourse)?.conflictMessage).toBe('Same shortcut as “Bold”.');
  expect(item(APP_COMMAND_IDS.toggleItalic)?.conflictMessage).toBeUndefined();
});
