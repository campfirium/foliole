import { AIDE_HELP_TOOL, executeAideHelpTool } from './aideHelpTool.js';
import {
  AIDE_MANAGE_SKILL_TOOL, AIDE_SAVE_SKILL_TOOL, AIDE_SKILL_TOOL, AIDE_SKILL_TOOLS,
  executeAideManageSkillTool, executeAideSaveSkillTool, executeAideSkillTool
} from './aideSkillTool.js';
import type { AideToolSession } from './aideToolSession.js';

/** Actions of Aide itself, offered whether or not the library can be read or changed. */
export function listAideOwnTools(offerSkills: boolean) {
  return offerSkills ? [AIDE_HELP_TOOL, ...AIDE_SKILL_TOOLS] : [AIDE_HELP_TOOL];
}

/** Resolves null when the tool is not one of Aide's own. */
export async function executeAideOwnTool(
  request: { arguments: unknown; tool: string },
  session: AideToolSession | undefined,
  signal: AbortSignal | undefined
): Promise<{ ok: boolean; payload: unknown } | null> {
  switch (request.tool) {
    case AIDE_HELP_TOOL.name: return executeAideHelpTool(request.arguments, session?.helpLabels);
    case AIDE_SKILL_TOOL.name: return executeSkill(request.arguments, session);
    case AIDE_SAVE_SKILL_TOOL.name: return executeAideSaveSkillTool(request.arguments, session, signal);
    case AIDE_MANAGE_SKILL_TOOL.name: return executeAideManageSkillTool(request.arguments, session, signal);
    default: return null;
  }
}

async function executeSkill(args: unknown, session: AideToolSession | undefined) {
  const outcome = await executeAideSkillTool(args, session?.skills);
  if (outcome.ok && session) {
    const name = (outcome.payload as { name: string }).name;
    if (!session.skillsUsed?.includes(name)) session.skillsUsed = [...(session.skillsUsed ?? []), name];
  }
  return outcome;
}
