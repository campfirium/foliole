import { beforeEach, expect, it, vi } from 'vitest';

import { FULL_TEXT_SEARCH_INDEX_STRATEGY_SETTING_KEY } from '../../../lib/core/database/fullTextSearchIndexStrategy';
import type { NativeInvoke } from '../../../lib/platform/nativeContract';

import { loadRuntimeAppSettingsState, saveRuntimeAppSettingsState } from './appSettingsState';

function createMockElectronApi(invoke: NativeInvoke) {
  return {
    invoke,
    onManagedInboxUpdated: () => () => undefined,
    onNativeMenuCommand: () => () => undefined,
    onWindowResized: () => () => undefined
  };
}

beforeEach(() => {
  delete window.electronAPI;
});

it('loads runtime app settings through the platform bridge', async () => {
  const invoke = vi.fn().mockResolvedValue({
    'foliole-ui-font-preset': 'inter',
    invalid: 42
  });
  window.electronAPI = createMockElectronApi(invoke);

  await expect(loadRuntimeAppSettingsState()).resolves.toEqual({
    'foliole-ui-font-preset': 'inter'
  });
  expect(invoke).toHaveBeenCalledWith('load_app_settings_state');
});

it('returns null when runtime app settings load is unavailable', async () => {
  await expect(loadRuntimeAppSettingsState()).resolves.toBeNull();
});

it('saves runtime app settings through the platform bridge', async () => {
  const invoke = vi.fn().mockResolvedValue(null);
  window.electronAPI = createMockElectronApi(invoke);

  await expect(saveRuntimeAppSettingsState({ 'foliole-ui-font-preset': 'inter' })).resolves.toBe(true);
  expect(invoke).toHaveBeenCalledWith('save_app_settings_state', {
    settings: { 'foliole-ui-font-preset': 'inter' }
  });
});

it('round-trips the full-text search index strategy through the platform bridge', async () => {
  const invoke = vi.fn().mockResolvedValue(null);
  window.electronAPI = createMockElectronApi(invoke);

  await expect(saveRuntimeAppSettingsState({
    [FULL_TEXT_SEARCH_INDEX_STRATEGY_SETTING_KEY]: 'cjk-trigram'
  })).resolves.toBe(true);
  expect(invoke).toHaveBeenCalledWith('save_app_settings_state', {
    settings: { [FULL_TEXT_SEARCH_INDEX_STRATEGY_SETTING_KEY]: 'cjk-trigram' }
  });
});

it('keeps web Demo PDF document preferences and reader settings in browser storage under the Demo prefix', async () => {
  vi.resetModules();
  vi.doMock('./runtime/demoRuntime', () => ({ getDemoRuntimeState: () => ({ isDemo: true }) }));
  try {
    window.localStorage.clear();
    const demo = await import('./appSettingsState');
    await expect(demo.loadRuntimePdfDocumentSettings()).resolves.toEqual({});
    await expect(demo.saveRuntimePdfDocumentPreference({ kind: 'topBars', fingerprint: 'fp', enabled: false })).resolves.toBe(true);
    const view = { mode: 'auto' as const, automatic: null, manual: null };
    await expect(demo.saveRuntimePdfDocumentPreference({ kind: 'readingView', fingerprint: 'fp', view })).resolves.toBe(true);
    const settings = await demo.loadRuntimePdfDocumentSettings();
    expect(JSON.parse(settings?.['foliole-pdf-top-bars-preferences'] ?? 'null')).toEqual({ fp: false });
    expect(JSON.parse(settings?.['foliole-pdf-document-views'] ?? 'null')).toEqual({ fp: view });
    await expect(demo.saveRuntimePdfReaderSettings({ 'foliole-pdf-auto-expand-width': 'true' })).resolves.toBe(true);
    const withReaderSetting = await demo.loadRuntimePdfDocumentSettings();
    expect(withReaderSetting?.['foliole-pdf-auto-expand-width']).toBe('true');
    expect(JSON.parse(withReaderSetting?.['foliole-pdf-top-bars-preferences'] ?? 'null')).toEqual({ fp: false });
    expect(Object.keys(window.localStorage).every((key) => key.startsWith('foliole-demo-'))).toBe(true);
  } finally {
    window.localStorage.clear();
    vi.doUnmock('./runtime/demoRuntime');
    vi.resetModules();
  }
});

it('keeps web Demo app settings such as History pins in browser storage under the Demo prefix', async () => {
  vi.resetModules();
  vi.doMock('./runtime/demoRuntime', () => ({ getDemoRuntimeState: () => ({ isDemo: true }) }));
  try {
    window.localStorage.clear();
    const demo = await import('./appSettingsState');
    await expect(demo.loadRuntimeAppSettingsState()).resolves.toEqual({});
    await expect(demo.saveRuntimeAppSettingsState({ 'material-history-pins': '["a"]' })).resolves.toBe(true);
    await expect(demo.saveRuntimeAppSettingsState({ 'material-history-last-edit': 'b' })).resolves.toBe(true);
    await expect(demo.loadRuntimeAppSettingsState()).resolves.toEqual({
      'material-history-last-edit': 'b',
      'material-history-pins': '["a"]'
    });
    await expect(demo.loadRuntimePdfDocumentSettings()).resolves.toEqual({});
    expect(Object.keys(window.localStorage).every((key) => key.startsWith('foliole-demo-'))).toBe(true);
  } finally {
    window.localStorage.clear();
    vi.doUnmock('./runtime/demoRuntime');
    vi.resetModules();
  }
});
