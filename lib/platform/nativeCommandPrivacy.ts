import { NATIVE_COMMANDS } from './nativeCommands.js';

const SENSITIVE_NATIVE_COMMAND_ARGS = new Set<string>([
  NATIVE_COMMANDS.sendArticleToEdge,
  NATIVE_COMMANDS.readSuperMemoSource,
  NATIVE_COMMANDS.activateSavedSuperMemoSource,
  NATIVE_COMMANDS.previewSuperMemoImport,
  NATIVE_COMMANDS.runSuperMemoImport,
  NATIVE_COMMANDS.saveWebDavRelayDirectory,
  NATIVE_COMMANDS.saveWebDavSetupDraft,
  NATIVE_COMMANDS.confirmWebDavCredentialDelivery,
  NATIVE_COMMANDS.convertDiveDirectory,
  NATIVE_COMMANDS.assistantSaveByokSettings,
  NATIVE_COMMANDS.assistantSaveModelDraft,
  NATIVE_COMMANDS.assistantTestModel,
  NATIVE_COMMANDS.assistantSaveCustomInstructions,
  NATIVE_COMMANDS.connectFoliolePublishSettings,
  NATIVE_COMMANDS.saveEditorOperationHistory,
  NATIVE_COMMANDS.saveSystemEntryDisplayNames,
  NATIVE_COMMANDS.saveWebPageRule,
  NATIVE_COMMANDS.deleteWebPageRule,
  NATIVE_COMMANDS.saveDesktopReminder,
  NATIVE_COMMANDS.saveDiscoursePublishSettings,
  NATIVE_COMMANDS.saveWordPressPublishDraft,
  NATIVE_COMMANDS.connectWordPressPublishSettings
]);

export function canRecordNativeCommandArgs(command: string) {
  return !SENSITIVE_NATIVE_COMMAND_ARGS.has(command);
}
