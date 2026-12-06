import type { AideAttachedContextSettings } from '../core/assistant/aideAttachedContextSettings.js';
import type { AideToolPermissionSettings } from '../core/assistant/aideToolPermissionSettings.js';

import type { NativeAssistantFailure } from './nativeAssistantContract.js';
import { NATIVE_COMMANDS } from './nativeCommands.js';

export const NATIVE_ASSISTANT_CODEX_MODEL_ID = 'codex';
export const CURRENT_ASSISTANT_MODEL_TOOL_CONTRACT_VERSION = 1;

export type NativeAssistantCustomModelState =
  | 'configured'
  | 'not_configured'
  | 'secure_storage_unavailable';

export interface NativeAssistantCustomModel {
  api_key_length: number;
  endpoint: string;
  has_api_key: boolean;
  id: string;
  model: string;
  state: NativeAssistantCustomModelState;
  tool_contract_version: number;
}

export interface NativeAssistantModelSettings {
  models: NativeAssistantCustomModel[];
  selected_model_id: string;
}

export interface NativeAssistantModelInput {
  api_key?: string;
  endpoint: string;
  id?: string;
  model: string;
}

export interface NativeAssistantModelDraftInput {
  api_key?: string;
  endpoint: string;
  id: string;
  model: string;
}

export type NativeAssistantModelTestResult =
  | { settings: NativeAssistantModelSettings; state: 'ready' }
  | {
      failure: NativeAssistantFailure;
      settings: NativeAssistantModelSettings;
      state: 'failed';
    };

/** Per-device text Aide adds to its system instructions on every message. */
export const NATIVE_ASSISTANT_CUSTOM_INSTRUCTIONS_MAX_LENGTH = 2000;

export interface NativeAssistantCustomInstructions {
  text: string;
}

/** One Aide skill folder as the management page shows it. */
export interface NativeAssistantSkillSummary {
  description: string;
  enabled: boolean;
  /** The folder holds files besides SKILL.md (such as scripts); Aide cannot read or run them. */
  hasOtherFiles: boolean;
  name: string;
}

export interface NativeAssistantSkillDetail {
  body: string;
  description: string;
  /** Fingerprint of the file as read; a save is refused when the file no longer matches it. */
  hash: string;
  name: string;
}

export type NativeAssistantManageSkillArgs =
  | { action: 'delete'; name: string }
  | { action: 'save'; body: string; description: string; expectedHash: string; name: string }
  | { action: 'setEnabled'; enabled: boolean; name: string };

export type NativeAssistantManageSkillResult =
  | { state: 'changed' | 'unsafe' }
  | { message: string; state: 'invalid' }
  | { hash: string; state: 'saved' }
  | { state: 'deleted' | 'enabledChanged' };

export type NativeAssistantModelSettingsCommandMap = {
  [NATIVE_COMMANDS.assistantListSkills]: {
    args: undefined;
    result: { skills: NativeAssistantSkillSummary[] };
  };
  [NATIVE_COMMANDS.assistantReadSkill]: {
    args: { name: string };
    result: NativeAssistantSkillDetail | null;
  };
  [NATIVE_COMMANDS.assistantManageSkill]: {
    args: NativeAssistantManageSkillArgs;
    result: NativeAssistantManageSkillResult;
  };
  [NATIVE_COMMANDS.assistantLoadModelSettings]: {
    args: undefined;
    result: NativeAssistantModelSettings;
  };
  [NATIVE_COMMANDS.assistantSaveModelDraft]: {
    args: NativeAssistantModelDraftInput;
    result: NativeAssistantModelSettings;
  };
  [NATIVE_COMMANDS.assistantTestModel]: {
    args: NativeAssistantModelInput;
    result: NativeAssistantModelTestResult;
  };
  [NATIVE_COMMANDS.assistantDeleteModel]: {
    args: { id: string };
    result: NativeAssistantModelSettings;
  };
  [NATIVE_COMMANDS.assistantSelectModel]: {
    args: { id: string };
    result: NativeAssistantModelSettings;
  };
  [NATIVE_COMMANDS.assistantLoadCustomInstructions]: {
    args: undefined;
    result: NativeAssistantCustomInstructions;
  };
  [NATIVE_COMMANDS.assistantSaveCustomInstructions]: {
    args: NativeAssistantCustomInstructions;
    result: NativeAssistantCustomInstructions;
  };
  [NATIVE_COMMANDS.assistantLoadAttachedContextSettings]: {
    args: undefined;
    result: AideAttachedContextSettings;
  };
  [NATIVE_COMMANDS.assistantSaveAttachedContextSettings]: {
    args: { settings: AideAttachedContextSettings };
    result: AideAttachedContextSettings;
  };
  [NATIVE_COMMANDS.assistantLoadToolPermissions]: {
    args: undefined;
    result: AideToolPermissionSettings;
  };
  [NATIVE_COMMANDS.assistantSaveToolPermissions]: {
    args: { settings: AideToolPermissionSettings };
    result: AideToolPermissionSettings;
  };
};
