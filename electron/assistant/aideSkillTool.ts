import { matchesAgentControlLibraryGeneration } from '../agentControl/agentControlLibraryGuard.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';

import { isAideSkillName, readAideSkill, type AideSkillCatalog } from './aideSkillLibrary.js';
import { listManagedAideSkills, loadDisabledAideSkills, manageAideSkill, type ManageAideSkillAction } from './aideSkillManagement.js';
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

export const AIDE_MANAGE_SKILL_TOOL = {
  description: 'List every Foliole Aide skill with whether it is switched on (action list), or after the person confirms, move one to the Trash (delete), switch it off (disable) or switch it back on (enable).',
  inputSchema: {
    additionalProperties: false,
    properties: {
      action: { enum: ['list', 'delete', 'disable', 'enable'], type: 'string' },
      name: { description: 'The skill name; required except for list.', minLength: 1, type: 'string' }
    },
    required: ['action'],
    type: 'object'
  } as Record<string, unknown>,
  name: 'manage_skill'
};

export const AIDE_SKILL_TOOLS = [AIDE_SKILL_TOOL, AIDE_SAVE_SKILL_TOOL, AIDE_MANAGE_SKILL_TOOL];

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

// Confirmation cards are told apart by what will happen, so each action is its own change type.
const MANAGE_CHANGE_TOOLS: Record<ManageAideSkillAction, string> = {
  delete: 'delete_skill', disable: 'disable_skill', enable: 'enable_skill'
};

export async function executeAideManageSkillTool(
  args: unknown,
  session: AideToolSession | undefined,
  signal?: AbortSignal
): Promise<SkillToolOutcome> {
  const root = session?.skills?.root;
  if (!session || !root) return fail('tool_unavailable', 'Skills cannot be managed for this reply.');
  const { action, name } = (args ?? {}) as { action?: unknown; name?: unknown };
  if (action === 'list') {
    const skills = await runWithDatabaseConnectionOwner(() => listManagedAideSkills(root, loadDisabledAideSkills())).catch(() => null);
    return skills ? { ok: true, payload: { skills } } : fail('read_failed');
  }
  if ((action !== 'delete' && action !== 'disable' && action !== 'enable') || typeof name !== 'string' || !isAideSkillName(name)) {
    return fail('invalid_arguments', 'Pass action as list, delete, disable or enable, and the skill name for all but list.');
  }
  const skill = (await runWithDatabaseConnectionOwner(() => listManagedAideSkills(root, loadDisabledAideSkills())).catch(() => []))
    .find((candidate) => candidate.name === name);
  if (!skill) return fail('skill_not_found', 'No skill with this name exists. Use action list to see the names.');
  if (action === 'delete' && !session.trashSkill) return fail('tool_unavailable', 'Skills cannot be deleted for this reply.');
  if ((action === 'disable' && !skill.enabled) || (action === 'enable' && skill.enabled)) {
    return { ok: true, payload: { name, note: action === 'disable' ? 'Already switched off.' : 'Already switched on.' } };
  }
  const generation = session.writeLibraryGeneration;
  if (!matchesAgentControlLibraryGeneration(generation)) return fail('library_changed');
  const approved = await confirmAideWrites(session, [{
    arguments: { description: skill.description, name },
    tool: MANAGE_CHANGE_TOOLS[action]
  }], signal);
  if (!matchesAgentControlLibraryGeneration(generation)) return fail('library_changed');
  if (!approved) {
    return fail('write_declined', 'The person did not allow this change, so nothing was changed. Do not retry it unless they ask.');
  }
  const outcome = await runWithDatabaseConnectionOwner(
    () => manageAideSkill(root, action, name, (target) => session.trashSkill!(target))
  ).catch(() => 'unsafe' as const);
  if (outcome !== 'done') return fail('skill_not_writable', 'This skill could not be changed.');
  return {
    ok: true,
    payload: {
      name,
      note: action === 'delete'
        ? 'Moved to the Trash; the person can restore it from there. It is gone from the next reply.'
        : `Switched ${action === 'enable' ? 'on' : 'off'}. This applies from the next reply, not this one.`
    }
  };
}

function fail(error: string, message?: string): SkillToolOutcome {
  return { ok: false, payload: message ? { error, message } : { error } };
}
