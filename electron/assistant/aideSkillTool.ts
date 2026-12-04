import { readAideSkill, type AideSkillCatalog } from './aideSkillLibrary.js';

// Skill actions belong to Aide itself: they need neither Agent Control nor the material read budget.
export const AIDE_SKILL_TOOL = {
  description: 'Read the instructions of one Foliole Aide skill listed for this reply, by its name.',
  inputSchema: {
    additionalProperties: false,
    properties: { name: { minLength: 1, type: 'string' } },
    required: ['name'],
    type: 'object'
  } as Record<string, unknown>,
  name: 'read_skill'
};

export async function executeAideSkillTool(args: unknown, catalog: AideSkillCatalog | undefined) {
  const name = (args as { name?: unknown } | null)?.name;
  if (typeof name !== 'string' || !name) {
    return { ok: false, payload: { error: 'invalid_arguments', message: 'Pass the skill name as name.' } };
  }
  const listed = catalog?.skills.some((skill) => skill.name === name);
  const skill = listed && catalog ? await readAideSkill(catalog.root, name) : null;
  if (!skill) {
    return { ok: false, payload: { error: 'skill_not_found', message: 'No skill with this name is available for this reply.' } };
  }
  return {
    ok: true,
    payload: {
      instructions: skill.instructions,
      name: skill.name,
      ...(skill.hasOtherFiles ? { note: 'This skill folder has other files or scripts. Aide cannot read or run them.' } : {})
    }
  };
}
