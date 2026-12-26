import { useCallback, type MutableRefObject } from 'react';

import { splitNodeFrontmatterAndBody } from '../../../lib/core/markdown/leadingFrontmatter';
import { createEditorTextReplaySave } from '../../features/editor/model/editorTextReplaySave';
import { clearRuntimeWatchedSourceUpdate } from '../../shared/platform/nodeSourceRuntimeRepository';

import type { DocumentPanelSectionProps } from './documentPanelSectionTypes';
import type { SourceUpdateDraft } from './sourceUpdateDraftState';
import type { useNodeSourceUpdatePreview } from './useNodeSourceUpdatePreview';

/** Writes the accepted text the way "set as body" does and reports whether it reached disk. */
async function saveBody(
  onNodeContentChange: DocumentPanelSectionProps['onNodeContentChange'], nodeId: string, content: string
) {
  let reportFailure!: (saved: boolean) => void;
  const failed = new Promise<boolean>(resolve => { reportFailure = resolve; });
  const historySave = createEditorTextReplaySave(() => reportFailure(false));
  const { body, frontmatter } = splitNodeFrontmatterAndBody(content);
  // A file without a YAML field leaves the topic's own field alone.
  onNodeContentChange(nodeId, body, { historySave, ...(frontmatter ? { frontmatter } : {}) });
  if (historySave.status === 'unbound') return false;
  return Promise.race([historySave.completion, failed]);
}

export function useWatchedSourceUpdateActions(args: {
  clearPanel: () => void;
  props: DocumentPanelSectionProps;
  sourceUpdateDraftRef: MutableRefObject<SourceUpdateDraft | null>;
  sourceUpdatePreview: ReturnType<typeof useNodeSourceUpdatePreview>;
}) {
  const preview = args.sourceUpdatePreview.value;
  const signature = preview?.sourceSignature;

  const accept = useCallback(async () => {
    if (!preview || !signature) return;
    const draft = args.sourceUpdateDraftRef.current;
    const content = draft && draft.content !== draft.baseContent ? draft.content : preview.updatedContent;
    // A failed save keeps the panel and the notice so the user can retry.
    if (!await saveBody(args.props.onNodeContentChange, preview.sourceNodeId, content)) return;
    await clearRuntimeWatchedSourceUpdate(preview.sourceNodeId, signature);
    args.clearPanel();
  }, [args, preview, signature]);

  const dismiss = useCallback(async () => {
    if (!preview || !signature) return;
    await clearRuntimeWatchedSourceUpdate(preview.sourceNodeId, signature);
    // Dismissing answers the file change only; the user's own edits on the left still count.
    const draft = args.sourceUpdateDraftRef.current;
    if (draft?.nodeId && draft.content !== draft.baseContent) {
      args.props.onNodeContentChange(draft.nodeId, draft.content);
    }
    args.clearPanel();
  }, [args, preview, signature]);

  return signature ? { accept, dismiss } : null;
}
