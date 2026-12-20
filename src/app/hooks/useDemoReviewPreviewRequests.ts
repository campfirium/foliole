import { useEffect, useRef } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { subscribeDemoReviewPreviewRequests } from '../../shared/platform/runtime/demoReviewPreviewRequest';
import { getDemoRuntimeState } from '../../shared/platform/runtime/demoRuntime';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { openDemoReviewPreview } from '../../store/demoReviewPreview';
import { useWorkspaceStore } from '../../store/workspaceStore';

/** Opens the Item picked from the demo's list menu or document menu in Flow. */
export function useDemoReviewPreviewRequests(args: {
  flushPendingEditorDraft: () => void;
  openNotesView: () => void;
  startStudyMode: (options: { force: true }) => void;
}) {
  const t = useTranslation();
  const latest = useRef({ ...args, t });
  latest.current = { ...args, t };
  useEffect(() => subscribeDemoReviewPreviewRequests(nodeId => {
    if (!getDemoRuntimeState().isDemo) return;
    latest.current.flushPendingEditorDraft();
    void openDemoReviewPreview(useWorkspaceStore, nodeId).then(opened => {
      if (!opened) {
        showAppRuntimeNotice(latest.current.t('desktop.reviewSession.mode.unavailable.recommended'));
        return;
      }
      latest.current.openNotesView();
      latest.current.startStudyMode({ force: true });
    });
  }), []);
}
