import { promises as fs } from 'node:fs';
import path from 'node:path';

import type {
  NativeAssistantManageSkillArgs,
  NativeAssistantManageSkillResult,
  NativeAssistantSkillDetail,
  NativeAssistantSkillSummary
} from '../../lib/platform/nativeAssistantModelSettingsContract.js';
import { loadJsonSetting, saveJsonSetting } from '../database/settingsStore.js';

import { isAideSkillName, readAideSkill } from './aideSkillLibrary.js';
import { inspectAideSkillTarget, readAideSkillDraft, writeAideSkill } from './aideSkillWrite.js';

export const FOLIOLE_AIDE_DISABLED_SKILLS_KEY = 'foliole_aide_disabled_skills';
const MAX_LISTED_SKILLS = 200;

/** Names the person switched off; only the switched-off ones are stored, so a new skill starts enabled. */
export function loadDisabledAideSkills(): Set<string> {
  const value = loadJsonSetting(FOLIOLE_AIDE_DISABLED_SKILLS_KEY);
  const names = value && typeof value === 'object' ? (value as { names?: unknown }).names : undefined;
  return new Set(Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string' && isAideSkillName(name)) : []);
}

function saveDisabledAideSkills(names: Set<string>) {
  saveJsonSetting(FOLIOLE_AIDE_DISABLED_SKILLS_KEY, { names: [...names].sort(), version: 1 });
}

export async function listManagedAideSkills(root: string, disabled: ReadonlySet<string>): Promise<NativeAssistantSkillSummary[]> {
  const names = (await fs.readdir(root).catch(() => [])).filter(isAideSkillName).sort().slice(0, MAX_LISTED_SKILLS);
  const skills: NativeAssistantSkillSummary[] = [];
  for (const name of names) {
    const skill = await readAideSkill(root, name);
    if (skill) skills.push({ description: skill.description, enabled: !disabled.has(name), hasOtherFiles: skill.hasOtherFiles, name });
  }
  return skills;
}

export async function readManagedAideSkill(root: string, name: unknown): Promise<NativeAssistantSkillDetail | null> {
  if (typeof name !== 'string' || !isAideSkillName(name)) return null;
  const state = await inspectAideSkillTarget(root, name);
  if (!state?.hash || !state.previous) return null;
  return { body: state.previous.body, description: state.previous.description, hash: state.hash, name };
}

export async function manageAideSkill(
  root: string,
  args: unknown,
  trash: (target: string) => Promise<void>
): Promise<NativeAssistantManageSkillResult> {
  const input = readManageArgs(args);
  if (!input) return { message: 'invalid_arguments', state: 'invalid' };
  if (input.action === 'setEnabled') {
    const disabled = loadDisabledAideSkills();
    if (input.enabled) disabled.delete(input.name);
    else disabled.add(input.name);
    saveDisabledAideSkills(disabled);
    return { state: 'enabledChanged' };
  }
  if (input.action === 'delete') return deleteSkill(root, input.name, trash);
  const parsed = readAideSkillDraft({ body: input.body, description: input.description, name: input.name });
  if ('message' in parsed) return { message: parsed.message, state: 'invalid' };
  const outcome = await writeAideSkill(root, parsed.draft, input.expectedHash);
  if (outcome !== 'saved') return { state: outcome };
  const saved = await inspectAideSkillTarget(root, input.name);
  return saved?.hash ? { hash: saved.hash, state: 'saved' } : { state: 'unsafe' };
}

async function deleteSkill(root: string, name: string, trash: (target: string) => Promise<void>): Promise<NativeAssistantManageSkillResult> {
  try {
    const realRoot = await fs.realpath(root);
    const directory = path.join(realRoot, name);
    const stats = await fs.lstat(directory);
    if (!stats.isDirectory() || stats.isSymbolicLink()) return { state: 'unsafe' };
    await trash(directory);
  } catch {
    return { state: 'unsafe' };
  }
  const disabled = loadDisabledAideSkills();
  if (disabled.delete(name)) saveDisabledAideSkills(disabled);
  return { state: 'deleted' };
}

function readManageArgs(args: unknown): NativeAssistantManageSkillArgs | null {
  const value = (args ?? {}) as Record<string, unknown>;
  const { name } = value;
  if (typeof name !== 'string' || !isAideSkillName(name)) return null;
  if (value.action === 'delete') return { action: 'delete', name };
  if (value.action === 'setEnabled' && typeof value.enabled === 'boolean') {
    return { action: 'setEnabled', enabled: value.enabled, name };
  }
  if (value.action === 'save' && typeof value.body === 'string' && typeof value.description === 'string'
    && typeof value.expectedHash === 'string') {
    return { action: 'save', body: value.body, description: value.description, expectedHash: value.expectedHash, name };
  }
  return null;
}
