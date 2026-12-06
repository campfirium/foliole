import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';

import type { NativeCommandRegistryEntry } from './nativeCommandRegistry.js';

export const NATIVE_ASSISTANT_COMMAND_REGISTRY = [
  { command: NATIVE_COMMANDS.assistantGetStatus, route: 'assistant', capability: 'assistant' },
  { command: NATIVE_COMMANDS.assistantListModels, route: 'assistant', capability: 'assistant' },
  { command: NATIVE_COMMANDS.assistantStartChatGptLogin, route: 'assistant', capability: 'assistant' },
  { command: NATIVE_COMMANDS.assistantSendMessage, route: 'assistant', capability: 'assistant' },
  { command: NATIVE_COMMANDS.assistantResolveWriteApproval, route: 'assistant', capability: 'assistant' },
  { command: NATIVE_COMMANDS.assistantLinkThreadMaterial, route: 'assistant', capability: 'assistant' },
  { command: NATIVE_COMMANDS.assistantUnlinkThreadMaterial, route: 'assistant', capability: 'assistant' },
  { command: NATIVE_COMMANDS.assistantListThreadIndex, route: 'assistant', capability: 'assistant' },
  { command: NATIVE_COMMANDS.assistantListThreadMessages, route: 'assistant', capability: 'assistant' },
  { command: NATIVE_COMMANDS.assistantReadImageAttachment, route: 'assistant', capability: 'read' },
  { command: NATIVE_COMMANDS.assistantArchiveThreadIndex, route: 'assistant', capability: 'assistant' },
  { command: NATIVE_COMMANDS.assistantRemoveThreadFromHistory, route: 'assistant', capability: 'assistant' },
  { command: NATIVE_COMMANDS.assistantGetStorageInfo, route: 'assistant', capability: 'read' },
  { command: NATIVE_COMMANDS.assistantOpenStorageLocation, route: 'assistant', capability: 'filesystemOpen' },
  { command: NATIVE_COMMANDS.assistantLoadModelSettings, route: 'assistant', capability: 'read' },
  { command: NATIVE_COMMANDS.assistantSaveModelDraft, route: 'assistant', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.assistantTestModel, route: 'assistant', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.assistantDeleteModel, route: 'assistant', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.assistantSelectModel, route: 'assistant', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.assistantLoadCustomInstructions, route: 'assistant', capability: 'read' },
  { command: NATIVE_COMMANDS.assistantSaveCustomInstructions, route: 'assistant', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.assistantLoadAttachedContextSettings, route: 'assistant', capability: 'read' },
  { command: NATIVE_COMMANDS.assistantSaveAttachedContextSettings, route: 'assistant', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.assistantLoadToolPermissions, route: 'assistant', capability: 'read' },
  { command: NATIVE_COMMANDS.assistantSaveToolPermissions, route: 'assistant', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.assistantListSkills, route: 'assistant', capability: 'read' },
  { command: NATIVE_COMMANDS.assistantReadSkill, route: 'assistant', capability: 'read' },
  { command: NATIVE_COMMANDS.assistantManageSkill, route: 'assistant', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.assistantLoadByokSettings, route: 'assistant', capability: 'read' },
  { command: NATIVE_COMMANDS.assistantSaveByokSettings, route: 'assistant', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.assistantSetProvider, route: 'assistant', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.assistantDisconnectByokSettings, route: 'assistant', capability: 'settingsMutation' }
] as const satisfies readonly NativeCommandRegistryEntry[];
