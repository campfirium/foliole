export const APP_SETTINGS_PERSISTENCE_KINDS = {
  rendererPreference: 'renderer-preference',
  runtimeMirroredRendererSnapshot: 'runtime-mirrored-renderer-snapshot',
  desktopRuntimeState: 'desktop-runtime-state',
  crossHostSyncState: 'cross-host-sync-state',
  uiSessionOnly: 'ui-session-only'
} as const;

export type AppSettingsPersistenceKind =
  (typeof APP_SETTINGS_PERSISTENCE_KINDS)[keyof typeof APP_SETTINGS_PERSISTENCE_KINDS];

export interface AppSettingsClassification {
  kind: AppSettingsPersistenceKind;
  allowLocalStorage: boolean;
  allowRuntimeAppSettings: boolean;
}

export function createClassification(kind: AppSettingsPersistenceKind): AppSettingsClassification {
  return {
    kind,
    allowLocalStorage:
      kind === APP_SETTINGS_PERSISTENCE_KINDS.rendererPreference ||
      kind === APP_SETTINGS_PERSISTENCE_KINDS.runtimeMirroredRendererSnapshot,
    allowRuntimeAppSettings:
      kind === APP_SETTINGS_PERSISTENCE_KINDS.runtimeMirroredRendererSnapshot ||
      kind === APP_SETTINGS_PERSISTENCE_KINDS.desktopRuntimeState ||
      kind === APP_SETTINGS_PERSISTENCE_KINDS.crossHostSyncState
  };
}
