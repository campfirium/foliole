import { useCallback, useEffect, useState } from 'react';

import { clearWebPageRepairRequest, useWebPageRepairRequest, type WebPageRepairTarget } from '../../features/webPageRepair/webPageRepairRequest';
import { webPageRepairPrompt } from '../../features/webPageRepair/webPageRepairText';
import { useTranslation } from '../../shared/localization/LocalizationProvider';

import type { useWorkspaceRightSidebarAssistantPanelController } from './useWorkspaceRightSidebarAssistantPanelController';

/**
 * Puts a requested page in Aide's input, unsent, for the person to say what is wrong. It starts a new
 * conversation, except when something unsent is there: then it goes below that text, where it was typed.
 * Returns the page while its text is still there unsent, and how to take that text out again.
 */
export function useWebPageRepairDraft(
  controller: ReturnType<typeof useWorkspaceRightSidebarAssistantPanelController>,
  onFocusInput: () => void
) {
  const t = useTranslation();
  const [drafted, setDrafted] = useState<{ prompt: string; target: WebPageRepairTarget } | null>(null);
  const pending = useWebPageRepairRequest((state) => state.pending);
  useEffect(() => {
    // A message on its way may still come back into the input when it fails.
    if (!pending || controller.sending) return;
    clearWebPageRepairRequest();
    const prompt = webPageRepairPrompt(pending, t);
    setDrafted({ prompt: prompt.trimEnd(), target: pending });
    const typed = controller.messageText.trimEnd();
    const hasDraft = Boolean(typed) || controller.imageDrafts.length > 0 ||
      (!controller.selectedRecord && controller.linkedMaterialIds.length > 0);
    if (!hasDraft) controller.handleNewThread();
    if (!typed.includes(prompt.trimEnd())) controller.setMessageText(typed ? `${typed}\n\n${prompt}` : prompt);
    onFocusInput();
  }, [controller, onFocusInput, pending, t]);
  const { messageText, sending, setMessageText } = controller;
  const remove = useCallback(() => {
    if (drafted) setMessageText(messageText.replace(drafted.prompt, '').trim());
    setDrafted(null);
  }, [drafted, messageText, setMessageText]);
  return drafted && !sending && messageText.includes(drafted.prompt) ? { remove, target: drafted.target } : null;
}
