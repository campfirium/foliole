import { matchesAgentControlLibraryGeneration } from '../agentControl/agentControlLibraryGuard.js';

import { readAideSkill, type AideSkillCatalog } from './aideSkillLibrary.js';
import { inspectAideSkillTarget, readAideSkillDraft, writeAideSkill } from './aideSkillWrite.js';
import { confirmAideWrites, type AideToolSession } from './aideToolSession.js';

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

export const AIDE_SAVE_SKILL_TOOL = {
  description: 'Save a Foliole Aide skill for lasting use, or replace an existing one, after the person confirms. Pass the complete instructions every time.',
  inputSchema: {
    additionalProperties: false,
    properties: {
      body: { description: 'The complete instructions the skill gives.', minLength: 1, type: 'string' },
      description: { description: 'One sentence saying when the skill applies.', minLength: 1, type: 'string' },
      name: { description: 'Lowercase English letters and digits joined by single hyphens, such as weekly-report.', minLength: 1, type: 'string' }
    },
    required: ['name', 'description', 'body'],
    type: 'object'
  } as Record<string, unknown>,
  name: 'save_skill'
};

export const AIDE_SKILL_TOOLS = [AIDE_SKILL_TOOL, AIDE_SAVE_SKILL_TOOL];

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

type SkillToolOutcome = { ok: boolean; payload: unknown };

export async function executeAideSaveSkillTool(
  args: unknown,
  session: AideToolSession | undefined,
  signal?: AbortSignal
): Promise<SkillToolOutcome> {
  const root = session?.skills?.root;
  if (!session || !root) return fail('tool_unavailable', 'Skills cannot be saved for this reply.');
  const parsed = readAideSkillDraft(args);
  if ('message' in parsed) return fail('invalid_arguments', parsed.message);
  const { draft } = parsed;
  const generation = session.writeLibraryGeneration;
  if (!matchesAgentControlLibraryGeneration(generation)) return fail('library_changed');
  const target = await inspectAideSkillTarget(root, draft.name);
  if (!target) return fail('skill_not_writable', 'This skill name cannot be written. Choose another name.');
  const approved = await confirmAideWrites(session, [{
    arguments: { ...draft, ...(target.previous ? { previous: target.previous } : {}) },
    tool: AIDE_SAVE_SKILL_TOOL.name
  }], signal);
  if (!matchesAgentControlLibraryGeneration(generation)) return fail('library_changed');
  if (!approved) {
    return fail('write_declined', 'The person did not allow this change, so nothing was saved. Do not retry it unless they ask.');
  }
  try {
    const outcome = await writeAideSkill(root, draft, target.hash);
    if (outcome === 'changed') {
      return fail('skill_changed', 'The skill was changed while the person was deciding, so nothing was saved. Tell the person it was changed elsewhere, and read it again with read_skill before saving.');
    }
    if (outcome === 'unsafe') return fail('skill_not_writable', 'This skill name cannot be written. Choose another name.');
  } catch {
    return fail('write_failed');
  }
  return {
    ok: true,
    payload: {
      name: draft.name,
      note: 'Saved. It is available from the next reply, not this one.',
      replaced: target.hash !== null
    }
  };
}

function fail(error: string, message?: string): SkillToolOutcome {
  return { ok: false, payload: message ? { error, message } : { error } };
}
