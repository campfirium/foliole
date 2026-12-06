import { shell } from 'electron';

import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import {
  listManagedAideSkills,
  loadDisabledAideSkills,
  manageAideSkill,
  readManagedAideSkill
} from '../assistant/aideSkillManagement.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';

import { resolveAssistantSkillsRoot } from './assistantAdapterRuntime.js';

/** Skill management for the Aide settings page; the Skills folder is the source of truth. */
export function handleAssistantSkillCommand(command: string, args: Record<string, unknown>) {
  const skillsRoot = resolveAssistantSkillsRoot();
  if (command === NATIVE_COMMANDS.assistantListSkills) {
    return runWithDatabaseConnectionOwner(async () => ({ skills: await listManagedAideSkills(skillsRoot, loadDisabledAideSkills()) }));
  }
  if (command === NATIVE_COMMANDS.assistantReadSkill) return readManagedAideSkill(skillsRoot, args.name);
  if (command === NATIVE_COMMANDS.assistantManageSkill) {
    return runWithDatabaseConnectionOwner(() => manageAideSkill(skillsRoot, args, (target) => shell.trashItem(target)));
  }
  return undefined;
}
