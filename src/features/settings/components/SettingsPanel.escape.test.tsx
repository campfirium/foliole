import { renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { onWindowEscape } from '../../../shared/platform/keyboard';

import { useSettingsPanelEscape } from './useSettingsPanelChrome';

beforeEach(() => {
  window.localStorage.clear();
  delete window.electronAPI;
});

function pressEscape() {
  window.dispatchEvent(new KeyboardEvent('keydown', { cancelable: true, key: 'Escape' }));
}

function renderSettingsEscape(onClose: () => void, searchQuery = '') {
  renderHook(() => useSettingsPanelEscape(false, { current: searchQuery }, onClose));
}

it('closes settings from the shared Escape stack', () => {
  const onClose = vi.fn();
  renderSettingsEscape(onClose);

  pressEscape();

  expect(onClose).toHaveBeenCalledTimes(1);
});

it('lets settings search consume Escape before closing settings', () => {
  const onClose = vi.fn();
  const closeBelow = vi.fn();
  const unlisten = onWindowEscape(closeBelow);
  renderSettingsEscape(onClose, 'feedback');

  pressEscape();

  expect(onClose).not.toHaveBeenCalled();
  expect(closeBelow).not.toHaveBeenCalled();
  unlisten();
});
