import { useEffect, useLayoutEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';

import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import type { FormulaClozeCreatePayload, FormulaClozeSourcePayload } from '../../features/formula-cloze/model/formulaCloze';
import { buildFormulaClozeSourcePayload } from '../../features/formula-cloze/model/formulaCloze';
import {
  FORMULA_CLOZE_CREATE_EVENT,
  type FormulaClozeCreateEventDetail
} from '../../features/formula-cloze/model/formulaClozeEvents';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { shouldRemindLongClozeFront } from '../../shared/selectionClozeGuard';

import { confirmLongClozeSource, showClozeSaveFailed } from './longClozeFrontRequest';

export function useFormulaClozeEventBridge(args: {
  activeNode?: Node;
  activeNodeId: string | null;
  createFormulaClozeNode: (
    parentNodeId: string,
    payload: FormulaClozeCreatePayload,
    sourcePayload: FormulaClozeSourcePayload
  ) => Promise<string | null> | string | null;
  editorRef: MutableRefObject<EditorAdapter | null>;
  flushPendingEditorDraft: () => boolean;
}) {
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  useEffect(() => {
    const handleFormulaClozeCreate = async (event: Event) => {
      const detail = (event as CustomEvent<FormulaClozeCreateEventDetail>).detail;
      if (!args.activeNodeId || !detail?.occurrenceKey) {
        return;
      }

      const sourcePayload = buildFormulaClozeSourcePayload(
        args.editorRef.current?.getContent() ?? args.activeNode?.content ?? '',
        detail.formulaRange
      );
      if (!sourcePayload) return;
      if (shouldRemindLongClozeFront(sourcePayload.promptContent) && !await confirmLongClozeSource(latest)) return;
      latest.current.flushPendingEditorDraft();
      // The question now holds the whole topic, so it can be refused for its size.
      const createdId = await Promise.resolve(latest.current.createFormulaClozeNode(args.activeNodeId, detail, sourcePayload)).catch(() => null);
      if (!createdId) showClozeSaveFailed();
    };

    window.addEventListener(FORMULA_CLOZE_CREATE_EVENT, handleFormulaClozeCreate as EventListener);
    return () => {
      window.removeEventListener(FORMULA_CLOZE_CREATE_EVENT, handleFormulaClozeCreate as EventListener);
    };
  }, [args]);
}
