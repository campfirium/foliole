import { estimateAideTokens } from '../../lib/core/assistant/aideTokenEstimate.js';
import {
  createDefaultAideToolPermissionSettings,
  listAideDisabledToolNames,
  type AideToolPermissionSettings
} from '../../lib/core/assistant/aideToolPermissionSettings.js';
import type { NativeAssistantHelpLabels } from '../../lib/platform/nativeAssistantContract.js';

import type { AideReadScope } from './aideReadScope.js';
import type { AideSkillCatalog } from './aideSkillLibrary.js';

export interface AideWriteRequest {
  arguments: Record<string, unknown>;
  tool: string;
}

/** Asks the person to allow a batch of changes; resolves false when declined or nobody can answer. */
export type AideWriteApprover = (requests: AideWriteRequest[], signal?: AbortSignal) => Promise<boolean>;

// One per reply: the tool switches in force for it and what its read tools have consumed so far.
export interface AideToolSession {
  /** True while a change waits for the person, so idle timeouts do not end the reply. */
  awaitingApproval: boolean;
  /** Present only when "ask before changing" is on. */
  confirmWrites?: AideWriteApprover;
  /** Asks before a web page is opened at an address Aide may have made up; not tied to the write setting. */
  confirmOpenPage: AideWriteApprover;
  disabledTools: ReadonlySet<string>;
  /** Interface names for the help search, in the person's language and wording. */
  helpLabels?: NativeAssistantHelpLabels;
  /** The AI permission settings in force, shown to the model so it can say what it may read or change. */
  permissions?: AideToolPermissionSettings;
  readBudget: number;
  /** Present when the reply knows its current materials; without it reads are not limited by place. */
  readScope?: AideReadScope;
  readUsed: number;
  /** The question now before the person, so that calls made together ask one after another. */
  question?: Promise<unknown>;
  /** Present when the reply offers Foliole Aide skills. */
  skills?: AideSkillCatalog;
  /** Moves a skill folder to the Trash; absent where the platform cannot. */
  trashSkill?: (target: string) => Promise<void>;
  /** Skills this reply read successfully, in first-use order; shown under the reply and remembered for follow-ups. */
  skillsUsed?: string[];
  /** Connection generation that owns this reply's writes. */
  writeLibraryGeneration?: string;
  /** Web pages this reply may open without asking: the ones it was given, and the links on pages it opened. */
  webAddresses: Set<string>;
}

export function createAideToolSession(
  settings: AideToolPermissionSettings = createDefaultAideToolPermissionSettings(),
  approver?: AideWriteApprover,
  currentMaterialIds?: readonly string[]
): AideToolSession {
  return {
    awaitingApproval: false,
    // With nobody to ask, an "ask first" reply cannot make changes at all.
    ...(settings.askBeforeWrite ? { confirmWrites: approver ?? (async () => false) } : {}),
    confirmOpenPage: approver ?? (async () => false),
    disabledTools: new Set(listAideDisabledToolNames(settings)),
    permissions: settings,
    readBudget: settings.readBudget,
    ...(currentMaterialIds ? { readScope: {
      currentIds: currentMaterialIds,
      manage: { dives: settings.write.manageDives, indexes: settings.write.manageIndexes, trash: settings.write.trash },
      scopes: settings.read
    } } : {}),
    readUsed: 0,
    webAddresses: new Set()
  };
}

export async function confirmAideWrites(
  session: AideToolSession | undefined,
  requests: AideWriteRequest[],
  signal?: AbortSignal
) {
  const confirm = session?.confirmWrites;
  if (!confirm || !requests.length) return true;
  return askAidePerson(session, () => confirm(requests, signal));
}

/** Puts one question to the person once any earlier one is answered; a question that fails counts as declined. */
export function askAidePerson(session: AideToolSession, ask: () => Promise<boolean>): Promise<boolean> {
  const answer = (session.question ?? Promise.resolve()).then(async () => {
    session.awaitingApproval = true;
    try {
      return await ask();
    } catch {
      return false;
    } finally {
      session.awaitingApproval = false;
    }
  });
  session.question = answer;
  return answer;
}

export function isAideToolOffered(session: AideToolSession | undefined, toolName: string) {
  return !session?.disabledTools.has(toolName);
}

// Charges a read result against the reply's budget; a result that does not fit is not delivered.
export function chargeAideReadResult(session: AideToolSession | undefined, text: string) {
  if (!session) return { ok: true as const };
  const tokens = estimateAideTokens(text);
  const remaining = Math.max(0, session.readBudget - session.readUsed);
  if (tokens > remaining) return { ok: false as const, remaining };
  session.readUsed += tokens;
  return { ok: true as const };
}
