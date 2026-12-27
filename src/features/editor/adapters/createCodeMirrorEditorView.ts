import { type Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView, type ViewUpdate } from '@codemirror/view';

import { createCodeMirrorEditorExtensions } from './codeMirrorEditorAdapterConfig';
import {
  type CodeMirrorEditorAdapterOptions,
  type EditorDocumentChangeMeta
} from './codeMirrorEditorAdapterSupport';
import { remeasureCodeMirrorAfterMountRefresh } from './codeMirrorMountRemeasure';
import { stabilizeCodeMirrorTextSize } from './codeMirrorStableTextSize';

export function createCodeMirrorEditorView(args: {
  bodyBudgetExtension?: Extension;
  outlineExtension?: Extension;
  textHistoryExtension?: Extension;
  diffDecorationsCompartment: Compartment;
  textAnchorDecorations: readonly import('./EditorAdapter').EditorTextAnchorDecoration[];
  hideTitleHeading: boolean;
  host: HTMLElement;
  imageClozePresentationVersion: number;
  localDocumentPath?: string | null;
  liveMarkdownCompartment: Compartment;
  liveMarkdownStateCompartment: Compartment;
  nodeId: string | null;
  onCompositionEnd: () => void;
  onDocChanged: (content: string | null, meta: EditorDocumentChangeMeta, update: ViewUpdate) => void;
  options: CodeMirrorEditorAdapterOptions;
  paragraphMarkerCompartment: Compartment;
  readOnlyCompartment: Compartment;
  searchDecorationsCompartment: Compartment;
  textAnchorDecorationsCompartment: Compartment;
}) {
  const view = new EditorView({
    parent: args.host,
    state: EditorState.create({
      doc: args.options.initialContent,
      extensions: [args.outlineExtension ?? [], args.bodyBudgetExtension ?? [], args.textHistoryExtension ?? [], ...createCodeMirrorEditorExtensions({
        diffDecorationsCompartment: args.diffDecorationsCompartment,
        textAnchorDecorations: args.textAnchorDecorations,
        hideTitleHeading: args.hideTitleHeading,
        imageClozePresentationVersion: args.imageClozePresentationVersion,
        localDocumentPath: args.options.localDocumentPath ?? null,
        liveMarkdownCompartment: args.liveMarkdownCompartment,
        liveMarkdownStateCompartment: args.liveMarkdownStateCompartment,
        nodeId: args.nodeId,
        onCompositionEnd: args.onCompositionEnd,
        onDocChanged: args.onDocChanged,
        options: args.options,
        paragraphMarkerCompartment: args.paragraphMarkerCompartment,
        readOnlyCompartment: args.readOnlyCompartment,
        searchDecorationsCompartment: args.searchDecorationsCompartment,
        textAnchorDecorationsCompartment: args.textAnchorDecorationsCompartment
      })]
    })
  });
  stabilizeCodeMirrorTextSize(view);
  remeasureCodeMirrorAfterMountRefresh(view);
  return view;
}
