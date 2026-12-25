import { shell, type WebContents } from 'electron';

import { createDefaultAideToolPermissionSettings } from '../../lib/core/assistant/aideToolPermissionSettings.js';
import type { NativeAssistantHelpLabels, NativeAssistantProviderId, NativeAssistantTurnEvent } from '../../lib/platform/nativeAssistantContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import type { readLibraryConnectionLifetime } from '../database/libraryConnectionLifetime.js';

import type { AideSkillCatalog } from './aideSkillLibrary.js';
import { createAideToolSession, type AideToolSession } from './aideToolSession.js';
import { findWebAddresses, readAideArticleAddresses, rememberAideWebAddresses } from './aideWebAccess.js';
import { cancelAideWriteApprovals, requestAideWriteApproval } from './aideWriteApprovals.js';
import { describeAideWriteRequests } from './aideWriteChangeDescriptions.js';
import { loadFolioleAideToolPermissionSettings } from './folioleAideToolPermissionSettings.js';

const IPC_ASSISTANT_TURN_EVENT_CHANNEL = 'foliole:assistant-turn-event';

export async function createTurnToolSession(input: {
  clientTurnId: string;
  helpLabels: NativeAssistantHelpLabels;
  library: ReturnType<typeof readLibraryConnectionLifetime>;
  linkedMaterialIds: readonly string[];
  /** What the person wrote for this turn. */
  message: string;
  provider: NativeAssistantProviderId;
  sender: WebContents | undefined;
  skills: AideSkillCatalog;
}) {
  const { clientTurnId, helpLabels, library, linkedMaterialIds, provider, sender, skills } = input;
  const settings = await runWithDatabaseConnectionOwner(loadFolioleAideToolPermissionSettings)
    .catch(createDefaultAideToolPermissionSettings);
  if (!sender) {
    const unattended = createAideToolSession(settings, undefined, linkedMaterialIds);
    await rememberGivenAddresses(unattended, input);
    return { ...unattended, helpLabels, skills, trashSkill: trashSkillFolder, writeLibraryGeneration: library.generation };
  }
  const send = createAssistantTurnEventSender(sender, clientTurnId);
  const session = createAideToolSession(settings, async (requests, turnSignal) => {
    const signal = turnSignal ? AbortSignal.any([library.signal, turnSignal]) : library.signal;
    if (signal.aborted || sender.isDestroyed()) return false;
    const cancel = () => cancelAideWriteApprovals(clientTurnId);
    sender.once('destroyed', cancel);
    try {
      const changes = await runWithDatabaseConnectionOwner(() =>
        signal.aborted ? null : describeAideWriteRequests(requests));
      if (!changes || sender.isDestroyed()) return false;
      return await requestAideWriteApproval({
        changes, clientTurnId, signal,
        emit: (approval) => send({ approval, clientTurnId, kind: 'approval_requested', provider }),
        onAbort: (approvalId) => {
          try {
            send({ approvalId, clientTurnId, kind: 'approval_cancelled', provider });
          } catch {
            // The window may have gone away while the approval was being withdrawn.
          }
        }
      });
    } finally {
      sender.removeListener('destroyed', cancel);
    }
  }, linkedMaterialIds);
  await rememberGivenAddresses(session, input);
  session.helpLabels = helpLabels;
  session.skills = skills;
  session.trashSkill = trashSkillFolder;
  session.writeLibraryGeneration = library.generation;
  return session;
}

/** Read before the reply starts, so nothing it writes into an article counts as that article's address. */
async function rememberGivenAddresses(session: AideToolSession, input: { linkedMaterialIds: readonly string[]; message: string }) {
  const articles = await runWithDatabaseConnectionOwner(() => readAideArticleAddresses(input.linkedMaterialIds)).catch(() => []);
  rememberAideWebAddresses(session, [...findWebAddresses(input.message), ...articles]);
}

function trashSkillFolder(target: string) {
  return shell.trashItem(target);
}

export function createAssistantTurnEventSender(sender: WebContents, clientTurnId: string) {
  return (event: NativeAssistantTurnEvent) => {
    if (event.clientTurnId !== clientTurnId || sender.isDestroyed()) return;
    sender.send(IPC_ASSISTANT_TURN_EVENT_CHANNEL, event);
  };
}
