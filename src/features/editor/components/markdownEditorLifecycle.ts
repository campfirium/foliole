import { useEffect, useLayoutEffect, useRef, type MutableRefObject } from 'react';

import {
  markEditorContentSyncCompleted,
  markEditorContentSyncStarted
} from '../../../shared/platform/performanceDiagnosticsProbe';
import {
  isEditorInputDiagnosticEnabled,
  logEditorInputDiagnostic,
  readEditorInputDiagnosticTime
} from '../../../store/workspaceEditorInputDiagnostics';
import { FORMULA_CLOZE_PRESENTATION_CHANGE_EVENT } from '../../formula-cloze/model/formulaClozePresentation';
import { IMAGE_CLOZE_PRESENTATION_CHANGE_EVENT } from '../../image-cloze/model/imageClozePresentation';
import { CodeMirrorEditorAdapter } from '../adapters/CodeMirrorEditorAdapter';
import type { EditorDiffDecorations, EditorViewportMode } from '../adapters/EditorAdapter';
import { CLOZE_REVEAL_CHANGE_EVENT } from '../model/clozeRevealChange';
import type { EditorRestoreSelectionMode } from '../model/editorRestoreCommand';

import {
  useEditorSelectionRestoreExecution,
  useEditorSelectionRestorePreparation,
  useEditorSelectionRestoreRefs
} from './markdownEditorSelectionRestore';
import type { EditorViewState } from './markdownEditorTypes';

function useEditorContentSync(
  adapterRef: MutableRefObject<CodeMirrorEditorAdapter | null>,
  nodeId: string | null,
  value: string,
  lineDiffDecorations: EditorDiffDecorations | null | undefined
) {
  const previousNodeIdRef = useRef<string | null>(nodeId);
  useLayoutEffect(() => {
    const diagnosticsEnabled = isEditorInputDiagnosticEnabled();
    const startedAt = diagnosticsEnabled ? readEditorInputDiagnosticTime() : 0;
    const adapter = adapterRef.current;
    const previousContent = adapter?.getContent() ?? '';
    if (nodeId) {
      markEditorContentSyncStarted(nodeId, `content:${value.length}`);
    }
    adapter?.setContent(value);
    // The scroller is shared across documents; without this the new document's first frame sits at the
    // previous document's scroll offset until the reading position restore lands.
    if (previousNodeIdRef.current !== nodeId) {
      previousNodeIdRef.current = nodeId;
      adapter?.setScrollTop(0);
    }
    if (previousContent !== value) {
      adapter?.refreshImageClozePresentation?.();
    }
    if (nodeId) {
      markEditorContentSyncCompleted(nodeId, `content:${value.length}`);
    }
    if (diagnosticsEnabled) {
      logEditorInputDiagnostic('editor-content-sync', {
        changed: previousContent !== value,
        nodeId,
        previousLength: previousContent.length,
        totalMs: readEditorInputDiagnosticTime() - startedAt,
        valueLength: value.length
      });
    }
  }, [adapterRef, nodeId, value]);

  useEffect(() => {
    adapterRef.current?.setDiffDecorations(lineDiffDecorations ?? null);
  }, [adapterRef, lineDiffDecorations]);
}

export function useEditorLayoutEffects(
  adapterRef: MutableRefObject<CodeMirrorEditorAdapter | null>,
  nodeId: string | null,
  readingRestoreCommandId: string | null | undefined,
  readingRestoreScrollTop: number | undefined,
  readingSelection: EditorViewState['selection'] | null | undefined,
  readingSelectionMode: EditorRestoreSelectionMode | undefined,
  readingTargetViewportMode: EditorViewportMode | null | undefined,
  readingTargetViewportRatio: number | null | undefined,
  beginApplyingReadingPosition: ((selection: NonNullable<EditorViewState['selection']>, reason: string, commandId?: string) => void) | undefined,
  completeApplyingReadingPosition: ((reason: string, selection?: NonNullable<EditorViewState['selection']>, commandId?: string) => void) | undefined,
  _setReadingPositionSelection: ((selection: NonNullable<EditorViewState['selection']>) => void) | undefined,
  shouldSuppressSelectionRestore: (() => boolean) | undefined,
  value: string,
  lineDiffDecorations: EditorDiffDecorations | null | undefined
) {
  const restoreRefs = useEditorSelectionRestoreRefs();
  useEditorSelectionRestorePreparation({
    beginApplyingReadingPosition,
    completeApplyingReadingPosition,
    nodeId,
    readingRestoreCommandId,
    readingRestoreScrollTop,
    readingSelection,
    readingSelectionMode,
    readingTargetViewportMode,
    restoreRefs
  });
  useEditorContentSync(adapterRef, nodeId, value, lineDiffDecorations);
  useEditorSelectionRestoreExecution({
    adapterRef,
    beginApplyingReadingPosition,
    completeApplyingReadingPosition,
    nodeId,
    readingRestoreCommandId,
    readingRestoreScrollTop,
    readingSelection,
    readingSelectionMode,
    readingTargetViewportMode,
    readingTargetViewportRatio,
    restoreRefs,
    shouldSuppressSelectionRestore,
    value
  });
}

export function useEditorAppearanceEffects(
  adapterRef: MutableRefObject<CodeMirrorEditorAdapter | null>,
  hideTitleHeading: boolean,
  nodeId: string | null
) {
  useLayoutEffect(() => {
    adapterRef.current?.setHideTitleHeading(hideTitleHeading);
  }, [adapterRef, hideTitleHeading]);

  useLayoutEffect(() => {
    if (typeof adapterRef.current?.setNodeId === 'function') {
      adapterRef.current.setNodeId(nodeId);
    }
  }, [adapterRef, nodeId]);

  useLayoutEffect(() => {
    if (!nodeId) {
      return;
    }
    const handlePresentationChange = (event: Event) => {
      const detail = (event as CustomEvent<{ editorNodeId?: string }>).detail;
      if (detail?.editorNodeId !== nodeId) {
        return;
      }
      adapterRef.current?.refreshImageClozePresentation?.();
    };

    const handleRevealChange = (event: Event) => {
      if ((event as CustomEvent<{ editorNodeId?: string }>).detail?.editorNodeId === nodeId) adapterRef.current?.syncClozeMasks?.();
    };

    window.addEventListener(CLOZE_REVEAL_CHANGE_EVENT, handleRevealChange);
    window.addEventListener(IMAGE_CLOZE_PRESENTATION_CHANGE_EVENT, handlePresentationChange as EventListener);
    window.addEventListener(FORMULA_CLOZE_PRESENTATION_CHANGE_EVENT, handlePresentationChange as EventListener);
    return () => {
      window.removeEventListener(CLOZE_REVEAL_CHANGE_EVENT, handleRevealChange);
      window.removeEventListener(IMAGE_CLOZE_PRESENTATION_CHANGE_EVENT, handlePresentationChange as EventListener);
      window.removeEventListener(FORMULA_CLOZE_PRESENTATION_CHANGE_EVENT, handlePresentationChange as EventListener);
    };
  }, [adapterRef, nodeId]);
}
