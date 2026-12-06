import type {
  NativeAssistantManageSkillArgs,
  NativeAssistantManageSkillResult,
  NativeAssistantSkillDetail,
  NativeAssistantSkillSummary
} from '../../../lib/platform/nativeAssistantModelSettingsContract';
import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';

import { getRuntimeInvoke } from './runtimeInvoke';

export async function listAssistantSkills(): Promise<NativeAssistantSkillSummary[] | null> {
  const invoke = getRuntimeInvoke();
  if (!invoke) return null;
  return (await invoke(NATIVE_COMMANDS.assistantListSkills)).skills;
}

export async function readAssistantSkill(name: string): Promise<NativeAssistantSkillDetail | null> {
  const invoke = getRuntimeInvoke();
  if (!invoke) return null;
  return invoke(NATIVE_COMMANDS.assistantReadSkill, { name });
}

export async function manageAssistantSkill(args: NativeAssistantManageSkillArgs): Promise<NativeAssistantManageSkillResult | null> {
  const invoke = getRuntimeInvoke();
  if (!invoke) return null;
  return invoke(NATIVE_COMMANDS.assistantManageSkill, args);
}
