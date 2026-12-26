import { useCallback, type MutableRefObject } from 'react';

import {
  dismissRuntimeNodeTextAlternative,
  promoteRuntimeNodeTextAlternative
} from '../../shared/platform/desktop/nodeTextAlternativeRuntimeRepository';
import {
  acceptRuntimeIncomingUpdate,
  dismissRuntimeIncomingUpdate,
  importRuntimeIncomingUpdateAsNew
} from '../../shared/platform/nodeSourceRuntimeRepository';

import type { DocumentPanelSectionProps } from './documentPanelSectionTypes';
import type { SourceUpdateDraft } from './sourceUpdateDraftState';
import type { useNodeSourceUpdatePreview } from './useNodeSourceUpdatePreview';
import { useWatchedSourceUpdateActions } from './useWatchedSourceUpdateActions';

export function useDocumentComparisonSourceActions(args: {
  clearPanel: () => void;
  props: DocumentPanelSectionProps;
  sourceUpdateDraftContent: string | null;
  sourceUpdateDraftRef: MutableRefObject<SourceUpdateDraft | null>;
  sourceUpdatePreview: ReturnType<typeof useNodeSourceUpdatePreview>;
}) {
  const preview = args.sourceUpdatePreview.value;
  const incomingUpdateId = preview?.incomingUpdateId ?? null;
  const alternativeId = preview?.alternativeId ?? null;

  const accept = useCallback(async () => {
    if (alternativeId && preview) {
      await promoteRuntimeNodeTextAlternative(preview.sourceNodeId, alternativeId);
      args.clearPanel();
      return;
    }
    if (!incomingUpdateId) return;
    const draft = args.sourceUpdateDraftRef.current;
    const content = draft && draft.content !== draft.baseContent
      ? draft.content
      : preview?.updatedContent ?? args.sourceUpdateDraftContent ?? args.props.editorContent;
    const result = await acceptRuntimeIncomingUpdate(incomingUpdateId, content);
    if (result?.status === 'accepted' && result.nodeId) {
      args.props.onNodeContentChange(result.nodeId, content, { publishLocal: false });
    }
    args.clearPanel();
  }, [alternativeId, args, incomingUpdateId, preview]);

  const dismiss = useCallback(async () => {
    if (alternativeId && preview) {
      await dismissRuntimeNodeTextAlternative(preview.sourceNodeId, alternativeId);
      args.clearPanel();
      return;
    }
    if (!incomingUpdateId) return;
    await dismissRuntimeIncomingUpdate(incomingUpdateId);
    args.clearPanel();
  }, [alternativeId, args, incomingUpdateId, preview]);

  const importAsNew = useCallback(async () => {
    if (!incomingUpdateId) return;
    await importRuntimeIncomingUpdateAsNew(incomingUpdateId);
    args.clearPanel();
  }, [args, incomingUpdateId]);

  const watched = useWatchedSourceUpdateActions(args);

  return {
    handleIncomingUpdateAccept: incomingUpdateId || alternativeId ? accept : watched?.accept,
    handleIncomingUpdateDismiss: incomingUpdateId || alternativeId ? dismiss : watched?.dismiss,
    handleIncomingUpdateImportAsNew: incomingUpdateId && !alternativeId ? importAsNew : undefined
  };
}
