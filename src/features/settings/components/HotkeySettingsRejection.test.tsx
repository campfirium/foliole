import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import type { RuntimeKeyboardInputPayload } from '../../../shared/platform/nativeHotkeyRecordingRuntime';

import { HotkeySettingsSection } from './HotkeySettingsSection';

beforeEach(() => {
  vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue('Win32');
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Windows');
});

afterEach(() => {
  delete window.electronAPI;
  vi.restoreAllMocks();
});

it('tells the user why a recorded shortcut was refused and keeps the current one', () => {
  let press: ((payload: RuntimeKeyboardInputPayload) => void) | undefined;
  window.electronAPI = {
    onNativeKeyboardInput: (handler: (payload: RuntimeKeyboardInputPayload) => void) => {
      press = handler;
      return () => undefined;
    },
    setNativeHotkeyRecordingActive: vi.fn()
  } as never;
  const onUpdate = vi.fn(() => ({ message: 'This shortcut is already used.', status: 'blocked' as const }));
  renderWithLocalization(
    <HotkeySettingsSection
      items={[{
        commandId: 'editor.toggleBold', isCustomized: false, primaryShortcutLabel: 'Ctrl+B', secondaryShortcutLabel: '',
        section: 'Editor', shortcutSummaryLabel: 'Ctrl+B', title: 'Bold'
      }]}
      onRequestedCommandConsumed={vi.fn()}
      onReset={vi.fn()}
      onResetAll={vi.fn()}
      onUpdate={onUpdate}
      requestedCommandId={null}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Shortcut for Bold' }));
  act(() => press?.({ altKey: false, code: 'KeyF', controlKey: true, key: 'f', metaKey: false, shiftKey: false, type: 'keyDown' }));

  expect(onUpdate).toHaveBeenCalledWith('editor.toggleBold', 'primary', 'Ctrl+F');
  expect(screen.getByText('This shortcut is already used.')).toBeInTheDocument();
});
