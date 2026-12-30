import { type Compartment } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

import type { EditorNodeLinkPreviewRequest } from '../model/nodeLinkPreview';
import { describeKeptText, STRUCTURE_EDIT_EVENT } from '../model/structureEditKeptText';

import { createBodyBudgetExtension } from './codeMirrorBodyBudget';
import type {
  CodeMirrorEditorAdapterOptions
} from './codeMirrorEditorAdapterSupport';
import { createCodeMirrorEditorControllers } from './codeMirrorEditorControllers';
import { applyCodeMirrorLocalizedImageChanges } from './codeMirrorLocalizedImageChanges';
import { createCodeMirrorOutlineExtension } from './codeMirrorOutline';
import type { CodeMirrorTextHistoryController } from './codeMirrorTextHistory';
import { createCodeMirrorEditorView } from './createCodeMirrorEditorView';
import type { EditorBodyOverflow, EditorContentChangeMeta, EditorTextAnchorDecoration } from './EditorAdapter';
import type { EditorExternalChangeBuffer } from './editorExternalChangeBuffer';
import { editorImageReferences } from './editorImageReferences';

interface CodeMirrorEditorAdapterRuntimeArgs {
  textHistory: CodeMirrorTextHistoryController;
  hasBodyOverflowListener: () => boolean;
  onBodyOverflow: (request: EditorBodyOverflow) => void;
  diffDecorationsCompartment: Compartment;
  getContent: () => string;
  getNodeId: () => string | null;
  getView: () => EditorView;
  getOnChange: () => ((content: string, meta?: EditorContentChangeMeta) => void) | undefined;
  host: HTMLElement;
  hideTitleHeading: boolean;
  imageClozePresentationVersion: number;
  isApplyingExternalContent: () => boolean;
  isApplyingHistoryReplay: () => boolean;
  liveMarkdownCompartment: Compartment;
  liveMarkdownStateCompartment: Compartment;
  onOpenNodeLink: ((title: string) => void) | null;
  onPreviewNodeLink: ((request: EditorNodeLinkPreviewRequest | null) => void) | null;
  onPastedAnchors: ((payload: { anchors: import('../model/anchorClipboardPayload').ClipboardAnchorRange[]; content: string; nodeId: string }) => void) | null;
  setApplyingExternalContent: (value: boolean) => void;
  onSetContent: (content: string) => void;
  options: CodeMirrorEditorAdapterOptions;
  paragraphMarkerCompartment: Compartment;
  readOnlyCompartment: Compartment;
  searchDecorationsCompartment: Compartment;
  textAnchorDecorations: readonly EditorTextAnchorDecoration[];
  textAnchorDecorationsCompartment: Compartment;
}

function createEditorControllers(args: CodeMirrorEditorAdapterRuntimeArgs) {
  const controllers = createCodeMirrorEditorControllers({
    applyLocalizedContent: (localized, contentSnapshot, changes, retainDisplay) => {
      if (changes?.length) {
        args.textHistory.runExternal(args.getView(), () => applyCodeMirrorLocalizedImageChanges({
          changes, contentSnapshot, nodeId: args.getNodeId(), retainDisplay, view: args.getView(),
          setApplyingExternalContent: args.setApplyingExternalContent
        }));
        controllers.remoteImageLocalization.schedule();
      } else args.onSetContent(localized);
      args.options.onDocumentInput?.({
        contentLength: localized.length,
        isComposing: false,
        nodeId: args.getNodeId()
      });
      const newImageReferences = changes?.flatMap(change => change.resource ? [change.resource] : []);
      args.getOnChange()?.(localized, { nodeId: args.getNodeId(), ...(newImageReferences?.length ? { newImageReferences } : {}) });
    },
    getContent: args.getContent,
    getNodeId: args.getNodeId,
    host: args.host,
    isApplyingExternalContent: args.isApplyingExternalContent,
    onFlush: (content, nodeId, newImageReferences) => {
      const onChange = args.getOnChange();
      if (!onChange) {
        return;
      }
      onChange(content, { nodeId, ...(newImageReferences?.length ? { newImageReferences } : {}) });
      args.textHistory.settle(args.getView());
      controllers.remoteImageLocalization.schedule();
    }
  });
  return {
    externalChangeBuffer: controllers.externalChangeBuffer,
    remoteImageLocalization: controllers.remoteImageLocalization
  };
}

function createEditorViewRuntime(
  args: CodeMirrorEditorAdapterRuntimeArgs,
  externalChangeBuffer: EditorExternalChangeBuffer
) {
  return createCodeMirrorEditorView({
    outlineExtension: createCodeMirrorOutlineExtension(args),
    textHistoryExtension: args.textHistory.extension(args.options),
    bodyBudgetExtension: createBodyBudgetExtension((transaction) => {
      const nodeId = args.getNodeId();
      if (!nodeId) return;
      const request = { nodeId, previousContent: transaction.startState.doc.toString(), content: transaction.newDoc.toString() };
      queueMicrotask(() => args.onBodyOverflow(request));
    }, () => args.hasBodyOverflowListener() && Boolean(args.getNodeId()) && !args.isApplyingExternalContent()),
    diffDecorationsCompartment: args.diffDecorationsCompartment,
    hideTitleHeading: args.hideTitleHeading,
    host: args.host,
    imageClozePresentationVersion: args.imageClozePresentationVersion,
    localDocumentPath: args.options.localDocumentPath ?? null,
    liveMarkdownCompartment: args.liveMarkdownCompartment,
    liveMarkdownStateCompartment: args.liveMarkdownStateCompartment,
    nodeId: args.getNodeId(),
    onCompositionEnd: () => externalChangeBuffer.handleCompositionEnd(),
    onDocChanged: (content, meta, update) => {
      const onChange = args.getOnChange();
      if (!onChange || args.isApplyingExternalContent()) {
        return;
      }
      const nodeId = args.getNodeId();
      if (args.isApplyingHistoryReplay()) {
        const historySave = args.textHistory.getReplaySave();
        onChange(content ?? args.getContent(), { nodeId, origin: 'history', ...(historySave ? { historySave } : {}),
          ...(args.textHistory.isReplayingStructureEdit() ? { keptText: describeKeptText(update.changes, update.startState.doc) } : {}) });
        return;
      }
      const textTransactions = args.textHistory.collect(update, nodeId);
      const inputMeta = {
        ...meta,
        nodeId,
        origin: 'user' as const,
        ...(update.state.field(editorImageReferences, false)?.length
          ? { newImageReferences: update.state.field(editorImageReferences) } : {}),
        ...(textTransactions.length ? { textTransactions } : {})
      };
      args.options.onDocumentInput?.(inputMeta);
      if (update.transactions.some(transaction => transaction.isUserEvent(STRUCTURE_EDIT_EVENT))) {
        externalChangeBuffer.discardPending();
        onChange(content ?? args.getContent(), { nodeId, origin: 'structure', keptText: describeKeptText(update.changes, update.startState.doc) });
        return;
      }
      externalChangeBuffer.handleDocumentChange(content, inputMeta);
    },
    options: args.options,
    paragraphMarkerCompartment: args.paragraphMarkerCompartment,
    readOnlyCompartment: args.readOnlyCompartment,
    searchDecorationsCompartment: args.searchDecorationsCompartment,
    textAnchorDecorations: args.textAnchorDecorations,
    textAnchorDecorationsCompartment: args.textAnchorDecorationsCompartment
  });
}

export function createCodeMirrorEditorAdapterRuntime(args: CodeMirrorEditorAdapterRuntimeArgs) {
  const { externalChangeBuffer, remoteImageLocalization } = createEditorControllers(args);
  const view: EditorView = createEditorViewRuntime(args, externalChangeBuffer);
  return { externalChangeBuffer, remoteImageLocalization, view };
}
