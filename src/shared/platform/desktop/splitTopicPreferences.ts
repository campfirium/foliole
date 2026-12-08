import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import type { NativeSplitTopicPreferences } from '../../../../lib/platform/nativeSplitTopicPreferencesContract';
import { getDemoRuntimeState } from '../runtime/demoRuntime';
import { getRuntimeInvoke } from '../runtimeInvoke';

// Starts with the Demo storage prefix, so resetting the Demo clears it.
const DEMO_SPLIT_TOPIC_PREFERENCES_KEY = 'foliole-demo-split-topic-preferences-v1';

export const DEFAULT_SPLIT_TOPIC_PREFERENCES: NativeSplitTopicPreferences = {
  delimiter: '---',
  disposition: 'replace',
  keepDelimiter: false
};

export async function loadSplitTopicPreferences(): Promise<NativeSplitTopicPreferences> {
  if (getDemoRuntimeState().isDemo) return readDemoSplitTopicPreferences();
  const invoke = getRuntimeInvoke();
  if (!invoke) return DEFAULT_SPLIT_TOPIC_PREFERENCES;
  return invoke(NATIVE_COMMANDS.loadSplitTopicPreferences);
}

export async function saveSplitTopicPreferences(preferences: NativeSplitTopicPreferences) {
  if (getDemoRuntimeState().isDemo) {
    globalThis.localStorage.setItem(DEMO_SPLIT_TOPIC_PREFERENCES_KEY, JSON.stringify(preferences));
    return preferences;
  }
  const invoke = getRuntimeInvoke();
  if (!invoke) throw new Error('Split Topic preferences are unavailable');
  return invoke(NATIVE_COMMANDS.saveSplitTopicPreferences, preferences);
}

function readDemoSplitTopicPreferences(): NativeSplitTopicPreferences {
  try {
    const stored: unknown = JSON.parse(globalThis.localStorage.getItem(DEMO_SPLIT_TOPIC_PREFERENCES_KEY) ?? 'null');
    if (!stored || typeof stored !== 'object') return DEFAULT_SPLIT_TOPIC_PREFERENCES;
    const value = stored as Partial<NativeSplitTopicPreferences>;
    return {
      delimiter: typeof value.delimiter === 'string' ? value.delimiter : DEFAULT_SPLIT_TOPIC_PREFERENCES.delimiter,
      disposition: value.disposition === 'keep-as-parent' ? 'keep-as-parent' : 'replace',
      keepDelimiter: value.keepDelimiter === true
    };
  } catch {
    return DEFAULT_SPLIT_TOPIC_PREFERENCES;
  }
}
