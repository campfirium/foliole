import { act, fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import type { ElectronAPI } from '../../../shared/platform/electronApi';
import type { RuntimeKeyboardInputPayload } from '../../../shared/platform/nativeHotkeyRecordingRuntime';
import type { HotkeySettingItem } from '../model/hotkeySettings';

import { SettingsPanel } from './SettingsPanel';
import { createProps, renderWithMouseGestureProvider } from './SettingsPanel.testUtils';

const CREATE_FOLDER_HOTKEY: HotkeySettingItem = {
  commandId: 'workspace.createFolder',
  title: 'Create Folder',
  section: 'Create',
  primaryShortcutLabel: 'Ctrl+Alt+F',
  secondaryShortcutLabel: '',
  shortcutSummaryLabel: 'Ctrl+Alt+F',
  isCustomized: false
};

function renderSettings(category: string) {
  const onClose = vi.fn();
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} onClose={onClose} />, {
    hotkeySettings: { hotkeyItems: [CREATE_FOLDER_HOTKEY] }
  });
  fireEvent.click(screen.getByRole('button', { name: category }));
  return onClose;
}

function pressEscape() {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
}

it('closes an open font menu before closing settings', () => {
  const onClose = renderSettings('Typography');
  const textFont = screen.getByLabelText('Text font');
  fireEvent.click(textFont);

  pressEscape();

  expect(textFont).toHaveAttribute('aria-expanded', 'false');
  expect(onClose).not.toHaveBeenCalled();
  pressEscape();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('cancels shortcut recording before closing settings', () => {
  const onClose = renderSettings('Hotkeys');
  const shortcut = screen.getByRole('button', { name: 'Shortcut for Create Folder' });
  fireEvent.click(shortcut);
  expect(shortcut).toHaveTextContent('Press hotkey...');

  pressEscape();

  expect(shortcut).not.toHaveTextContent('Press hotkey...');
  expect(onClose).not.toHaveBeenCalled();
  pressEscape();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('cancels search by hotkey before closing settings', () => {
  const onClose = renderSettings('Hotkeys');
  fireEvent.click(screen.getByRole('button', { name: 'Search by hotkey' }));
  const search = screen.getByRole('searchbox', { name: 'Search hotkeys' });
  const recordingPlaceholder = search.getAttribute('placeholder');

  pressEscape();

  expect(search).not.toHaveAttribute('placeholder', recordingPlaceholder);
  expect(onClose).not.toHaveBeenCalled();
  pressEscape();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('cancels mouse gesture recording before closing settings', async () => {
  const onClose = vi.fn();
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} onClose={onClose} />, {
    publicCommandItems: [
      { enabled: true, id: 'app.scrollDocumentBottom', keywords: [], section: 'Navigation', title: 'Scroll to bottom' }
    ]
  });
  fireEvent.click(screen.getByRole('button', { name: 'Mouse gestures' }));
  const before = screen.getAllByRole('dialog').length;
  // Unbound commands are offered once searched.
  fireEvent.change(screen.getByRole('textbox', { name: 'Search commands' }), { target: { value: 'scroll' } });
  fireEvent.click(screen.getByRole('button', { name: /Scroll to bottom/ }));
  expect(screen.getAllByRole('dialog', { hidden: true }).length).toBeGreaterThan(before);

  pressEscape();

  expect(screen.getAllByRole('dialog')).toHaveLength(before);
  expect(onClose).not.toHaveBeenCalled();
});

it('cancels recording when a physical Escape arrives only through native forwarding', async () => {
  const handlers = new Set<(payload: RuntimeKeyboardInputPayload) => void>();
  window.electronAPI = {
    invoke: vi.fn(async () => null),
    onManagedInboxUpdated: () => () => undefined,
    onNativeKeyboardInput: (handler: (payload: RuntimeKeyboardInputPayload) => void) => {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    onNativeMenuCommand: () => () => undefined,
    onWindowResized: () => () => undefined,
    setNativeHotkeyRecordingActive: vi.fn()
  } as unknown as ElectronAPI;
  const onClose = renderSettings('Hotkeys');
  const shortcut = screen.getByRole('button', { name: 'Shortcut for Create Folder' });
  fireEvent.click(shortcut);

  await act(async () => {
    handlers.forEach((handler) => handler({ altKey: false, code: 'Escape', controlKey: false, key: 'Escape', metaKey: false, shiftKey: false, type: 'keyDown' }));
    await new Promise((resolve) => window.setTimeout(resolve, 0));
  });

  expect(shortcut).not.toHaveTextContent('Press hotkey...');
  expect(onClose).not.toHaveBeenCalled();
  delete window.electronAPI;
});
