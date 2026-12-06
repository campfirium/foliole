import type { NativeAssistantThreadMessageRecord } from '../../lib/platform/nativeAssistantContract.js';

import { readAideSkill, type AideSkillCatalog } from './aideSkillLibrary.js';

/** Total instruction text carried into one follow-up; skills past it are left for the model to read again. */
export const MAX_AIDE_FOLLOW_UP_SKILL_CHARS = 12_000;

/** Skills an earlier reply in this thread followed, oldest first, without repeats. */
export function listSkillsUsedEarlier(history: readonly NativeAssistantThreadMessageRecord[]) {
  const names: string[] = [];
  for (const message of history) {
    for (const name of message.role === 'assistant' ? message.skillsUsed ?? [] : []) {
      if (!names.includes(name)) names.push(name);
    }
  }
  return names;
}

/**
 * The current text of skills used earlier and still listed for this reply. A skill that was turned off, deleted
 * or changed is never replayed from the old transcript; what the folder holds now is what the model gets.
 */
export async function loadFollowUpSkills(
  history: readonly NativeAssistantThreadMessageRecord[],
  catalog: AideSkillCatalog | undefined
) {
  const loaded: Array<{ instructions: string; name: string }> = [];
  if (!catalog) return loaded;
  let remaining = MAX_AIDE_FOLLOW_UP_SKILL_CHARS;
  for (const name of listSkillsUsedEarlier(history).reverse()) {
    if (!catalog.skills.some((skill) => skill.name === name)) continue;
    const skill = await readAideSkill(catalog.root, name);
    if (!skill || skill.instructions.length > remaining) continue;
    remaining -= skill.instructions.length;
    loaded.push({ instructions: skill.instructions, name });
  }
  return loaded.reverse();
}

export function formatFollowUpSkills(skills: ReadonlyArray<{ instructions: string; name: string }>) {
  if (!skills.length) return '';
  return [
    '',
    'Skills already followed earlier in this conversation (current text; keep following them unless the person says otherwise):',
    ...skills.flatMap((skill) => [`## ${skill.name}`, skill.instructions])
  ].join('\n');
}
