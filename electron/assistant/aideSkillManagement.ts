import { promises as fs } from 'node:fs';
import path from 'node:path';

import { loadJsonSetting, saveJsonSetting } from '../database/settingsStore.js';

import { isAideSkillName, readAideSkill } from './aideSkillLibrary.js';

export const FOLIOLE_AIDE_DISABLED_SKILLS_KEY = 'foliole_aide_disabled_skills';
const MAX_LISTED_SKILLS = 200;

/** One skill folder as Aide sees it when the person asks what skills exist. */
export interface ManagedAideSkill {
  description: string;
  enabled: boolean;
  /** The folder holds files besides SKILL.md (such as scripts); Aide cannot read or run them. */
  hasOtherFiles: boolean;
  name: string;
}

export type ManageAideSkillAction = 'delete' | 'disable' | 'enable';
export type ManageAideSkillOutcome = 'done' | 'unsafe';

/** Names the person switched off; only the switched-off ones are stored, so a new skill starts enabled. */
export function loadDisabledAideSkills(): Set<string> {
  const value = loadJsonSetting(FOLIOLE_AIDE_DISABLED_SKILLS_KEY);
  const names = value && typeof value === 'object' ? (value as { names?: unknown }).names : undefined;
  return new Set(Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string' && isAideSkillName(name)) : []);
}

function saveDisabledAideSkills(names: Set<string>) {
  saveJsonSetting(FOLIOLE_AIDE_DISABLED_SKILLS_KEY, { names: [...names].sort(), version: 1 });
}

export async function listManagedAideSkills(root: string, disabled: ReadonlySet<string>): Promise<ManagedAideSkill[]> {
  const names = (await fs.readdir(root).catch(() => [])).filter(isAideSkillName).sort().slice(0, MAX_LISTED_SKILLS);
  const skills: ManagedAideSkill[] = [];
  for (const name of names) {
    const skill = await readAideSkill(root, name);
    if (skill) skills.push({ description: skill.description, enabled: !disabled.has(name), hasOtherFiles: skill.hasOtherFiles, name });
  }
  return skills;
}

export async function manageAideSkill(
  root: string,
  action: ManageAideSkillAction,
  name: string,
  trash: (target: string) => Promise<void>
): Promise<ManageAideSkillOutcome> {
  if (!isAideSkillName(name)) return 'unsafe';
  if (action === 'delete') return deleteSkill(root, name, trash);
  const disabled = loadDisabledAideSkills();
  if (action === 'enable') disabled.delete(name);
  else disabled.add(name);
  saveDisabledAideSkills(disabled);
  return 'done';
}

async function deleteSkill(root: string, name: string, trash: (target: string) => Promise<void>): Promise<ManageAideSkillOutcome> {
  try {
    const realRoot = await fs.realpath(root);
    const directory = path.join(realRoot, name);
    const stats = await fs.lstat(directory);
    if (!stats.isDirectory() || stats.isSymbolicLink()) return 'unsafe';
    await trash(directory);
  } catch {
    return 'unsafe';
  }
  const disabled = loadDisabledAideSkills();
  if (disabled.delete(name)) saveDisabledAideSkills(disabled);
  return 'done';
}
