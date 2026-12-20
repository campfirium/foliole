import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import type { NativeCommandArgs } from '../../../lib/platform/nativeContract';
import type { PdfDocumentPreference } from '../../../lib/platform/pdfDocumentPreference';
import { APP_SETTINGS_STORAGE_KEYS } from '../config/appSettings';

import { getDemoRuntimeState } from './runtime/demoRuntime';
import { getRuntimeInvoke } from './runtimeInvoke';

// Both start with the Demo storage prefix, so resetting the Demo clears them with the rest of its local data.
const DEMO_PDF_PREFERENCES_STORAGE_KEY = 'foliole-demo-pdf-preferences-v1';
const DEMO_APP_SETTINGS_STORAGE_KEY = 'foliole-demo-app-settings-v1';
let bundledDemoPdfViews: Record<string, unknown> = {};

/** Views of the Demo's bundled PDFs; anything the visitor saved for the same document wins. */
export function registerDemoPdfReadingViews(views: Record<string, unknown>) {
  bundledDemoPdfViews = views;
}

function toStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }

  const normalized: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === 'string') {
      normalized[key] = item;
    }
  }
  return normalized;
}

/** The web Demo has no native settings store, so settings saved here (such as History pins) stay in the browser. */
export async function loadRuntimeAppSettingsState(): Promise<Record<string, string> | null> {
  if (getDemoRuntimeState().isDemo) return readDemoSettings(DEMO_APP_SETTINGS_STORAGE_KEY);
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }

  try {
    return toStringRecord(await runtimeInvoke(NATIVE_COMMANDS.loadAppSettingsState));
  } catch {
    return null;
  }
}

export function saveRuntimeAppSettingsState(settings: Record<string, string>) {
  if (getDemoRuntimeState().isDemo) {
    return Promise.resolve(writeDemoSettings(DEMO_APP_SETTINGS_STORAGE_KEY, { ...readDemoSettings(DEMO_APP_SETTINGS_STORAGE_KEY), ...settings }));
  }
  return saveRuntimeSettings({ settings });
}

/** The PDF reader's settings; the web Demo has no native settings store, so it keeps them in the browser. */
export async function loadRuntimePdfDocumentSettings(): Promise<Record<string, string> | null> {
  if (getDemoRuntimeState().isDemo) return withBundledDemoPdfViews(readDemoPdfPreferences());
  return loadRuntimeAppSettingsState();
}

export function saveRuntimePdfDocumentPreference(pdfPreference: PdfDocumentPreference) {
  if (getDemoRuntimeState().isDemo) return Promise.resolve(writeDemoPdfPreference(pdfPreference));
  return saveRuntimeSettings({ pdfPreference });
}

/** Reader-wide PDF settings such as automatic width expansion, kept beside the per-document preferences in the Demo. */
export function saveRuntimePdfReaderSettings(settings: Record<string, string>) {
  if (getDemoRuntimeState().isDemo) return Promise.resolve(writeDemoPdfPreferences({ ...readDemoPdfPreferences(), ...settings }));
  return saveRuntimeAppSettingsState(settings);
}

function withBundledDemoPdfViews(settings: Record<string, string>) {
  if (Object.keys(bundledDemoPdfViews).length === 0) return settings;
  const key = APP_SETTINGS_STORAGE_KEYS.pdfDocumentViews;
  let saved: Record<string, unknown>;
  try {
    saved = JSON.parse(settings[key] ?? '{}') as Record<string, unknown>;
  } catch {
    return settings;
  }
  return { ...settings, [key]: JSON.stringify({ ...bundledDemoPdfViews, ...saved }) };
}

function readDemoPdfPreferences() {
  return readDemoSettings(DEMO_PDF_PREFERENCES_STORAGE_KEY);
}

function writeDemoPdfPreferences(settings: Record<string, string>) {
  return writeDemoSettings(DEMO_PDF_PREFERENCES_STORAGE_KEY, settings);
}

function readDemoSettings(storageKey: string): Record<string, string> {
  try {
    return toStringRecord(JSON.parse(globalThis.localStorage?.getItem(storageKey) ?? '{}'));
  } catch {
    return {};
  }
}

function writeDemoPdfPreference(pdfPreference: PdfDocumentPreference) {
  const settings = readDemoPdfPreferences();
  const key = pdfPreference.kind === 'topBars'
    ? APP_SETTINGS_STORAGE_KEYS.pdfTopBarsPreferences
    : APP_SETTINGS_STORAGE_KEYS.pdfDocumentViews;
  let records: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(settings[key] ?? '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) records = parsed as Record<string, unknown>;
  } catch {
    records = {};
  }
  records[pdfPreference.fingerprint] = pdfPreference.kind === 'topBars' ? pdfPreference.enabled : pdfPreference.view;
  return writeDemoPdfPreferences({ ...settings, [key]: JSON.stringify(records) });
}

function writeDemoSettings(storageKey: string, settings: Record<string, string>) {
  try {
    globalThis.localStorage?.setItem(storageKey, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

async function saveRuntimeSettings(args: NativeCommandArgs<typeof NATIVE_COMMANDS.saveAppSettingsState>) {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return false;
  }

  try {
    await runtimeInvoke(NATIVE_COMMANDS.saveAppSettingsState, args);
    return true;
  } catch {
    return false;
  }
}
