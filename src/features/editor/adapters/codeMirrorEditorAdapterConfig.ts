import { defaultKeymap, redo, selectParentSyntax, toggleComment, undo } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorState, Prec, type Extension } from '@codemirror/state';
import { Decoration, EditorView, highlightActiveLine, keymap, type ViewUpdate } from '@codemirror/view';

import { getCompanionRuntimeCapability } from '../../../shared/platform/companionRuntimeCapabilities';
import type { ExternalLinkOpenRequest } from '../../../shared/platform/externalLinkOpenRequest';
import { isAndroidSelectionTraceActive, traceAndroidSelection } from '../../../shared/platform/supportLog/androidSelectionTrace';
import { folioleMarkdownLanguageExtensions } from '../model/folioleMarkdownParser';

import { documentEdgeKeysReachTheEdge } from './codeMirrorDocumentEdgeKeys';
import { withDocumentStartAtVeryTop } from './codeMirrorDocumentStart';
import {
  type CodeMirrorEditorAdapterOptions,
  type EditorDocumentChangeMeta,
  createReadOnlyExtensions,
  createLiveMarkdownReconfigureEffect
} from './codeMirrorEditorAdapterSupport';
import { focusedRangeExtension } from './codeMirrorFocusedRange';
import { lineTextMarks } from './codeMirrorLineText';
import { createMappedDecorationsExtension } from './codeMirrorMappedDecorations';
import { createMarkdownFormattingKeyBinding } from './codeMirrorMarkdownFormatting';
import { syncParagraphMarkerSelectionVisibility } from './codeMirrorParagraphMarkerState';
import { scrollbarGrip } from './codeMirrorScrollbarGrip';
import { structuredListKeymap } from './codeMirrorStructuredListKeymap';
import { createTextAnchorDecorationsExtension } from './codeMirrorTextAnchorState';
import { preserveDevanagariConjunctPointerSelection } from './devanagariPointerSelection';
import { editorDiffDecorationsStateField } from './lineDiffDecorations';
import { createLiveMarkdownExtensions } from './liveMarkdown';
import { createApplicationCutExtensions } from './liveMarkdownInteractions';
import { createLiveMarkdownStateExtensions, editorDisplayModeOverrideFacet, frontmatterMetaFieldsOverrideFacet, nodeFrontmatterField, trailingDividerFacet } from './liveMarkdownState';
import { trailingDividerExtension } from './liveMarkdownTrailingDivider';
import { markdownInputAssist } from './markdownInputAssist';

const folioleDefaultKeymap = withDocumentStartAtVeryTop(defaultKeymap.filter(
  (binding) => binding.run !== toggleComment && binding.run !== selectParentSyntax && binding.run !== undo && binding.run !== redo
));

// Let a selection drag reach the scroll zone before the pointer hits the window edge.
const editorBottomScrollMargin = EditorView.scrollMargins.of(() => ({ bottom: 16 }));

function createEditorUpdateListener(args: {
  nodeId: string | null;
  onDocChanged: (content: string | null, meta: EditorDocumentChangeMeta, update: ViewUpdate) => void;
}) {
  return EditorView.updateListener.of((update) => {
    if (isAndroidSelectionTraceActive() && update.state.readOnly &&
      update.view.contentDOM.getAttribute('role') === 'document' && (update.selectionSet || update.viewportChanged || update.focusChanged)) {
      const { from, to } = update.state.selection.main;
      traceAndroidSelection('editor-update', [from, to, Number(update.selectionSet), Number(update.viewportChanged),
        Number(update.focusChanged), Number(update.view.hasFocus), Number(update.transactions.some(tr => tr.isUserEvent('select.pointer')))]);
    }
    if (update.selectionSet) {
      syncParagraphMarkerSelectionVisibility(update.view);
    }
    if (!update.docChanged) {
      return;
    }
    args.onDocChanged(null, { contentLength: update.state.doc.length, isComposing: update.view.composing, nodeId: args.nodeId }, update);
  });
}

function blurActiveCodeMirrorElement(view: EditorView) {
  const activeElement = document.activeElement;
  if (!(activeElement instanceof HTMLElement) || !view.dom.contains(activeElement)) {
    return;
  }
  activeElement.blur();
}

function blurCodeMirrorEditorOnEscape(event: KeyboardEvent, view: EditorView) {
  if (event.key !== 'Escape' || event.defaultPrevented) {
    return false;
  }
  blurActiveCodeMirrorElement(view);
  window.setTimeout(() => blurActiveCodeMirrorElement(view), 0);
  return false;
}

const escapeBlurKeymap = [{
  key: 'Escape',
  run: (view: EditorView) => {
    blurActiveCodeMirrorElement(view);
    window.setTimeout(() => blurActiveCodeMirrorElement(view), 0);
    return true;
  }
}];

function createEditorInputExtensions(options: CodeMirrorEditorAdapterOptions) {
  return [
    ...(options.readOnlyInteractionMode === 'document' ? [] : [editorBottomScrollMargin]),
    ...(options.readOnlyInteractionMode === 'document' && getCompanionRuntimeCapability().kind === 'android-native'
      ? [] : [preserveDevanagariConjunctPointerSelection]),
    Prec.highest(keymap.of(structuredListKeymap)),
    keymap.of([...escapeBlurKeymap, createMarkdownFormattingKeyBinding(options.getCommandShortcutMap), ...folioleDefaultKeymap]),
    documentEdgeKeysReachTheEdge,
    ...createApplicationCutExtensions(options.applicationCutEnabled === true)
  ];
}

function createReadOnlyInteractionExtensions(options: CodeMirrorEditorAdapterOptions) {
  if (options.readOnlyInteractionMode !== 'document') {
    return [];
  }
  return [
    EditorView.editorAttributes.of({
      'aria-readonly': 'true',
      role: 'document',
      tabindex: '-1'
    }),
    EditorView.contentAttributes.of({
      'aria-readonly': 'true',
      inputmode: 'none',
      role: 'document',
      // CodeMirror mirrors selections in non-focusable documents even when blurred.
      // Let Android keep its native selection while the reader is unfocused.
      tabindex: getCompanionRuntimeCapability().kind === 'android-native' ? '0' : '-1'
    })
  ];
}

function createReadOnlyDocumentDomHandlers(options: CodeMirrorEditorAdapterOptions) {
  if (options.readOnlyInteractionMode !== 'document') {
    return {};
  }
  const blurReadOnlyDocument = (_event: FocusEvent, view: EditorView) => {
    if (view.dom.contains(document.activeElement)) traceAndroidSelection('blur');
    blurActiveCodeMirrorElement(view);
    window.setTimeout(() => {
      if (view.dom.contains(document.activeElement)) traceAndroidSelection('blur');
      blurActiveCodeMirrorElement(view);
    }, 0);
    return false;
  };
  return {
    focus: blurReadOnlyDocument,
    focusin: blurReadOnlyDocument
  };
}

function createEditorOptionFacets(options: CodeMirrorEditorAdapterOptions): Extension[] {
  return [
    editorDisplayModeOverrideFacet.of(options.displayMode ?? null),
    frontmatterMetaFieldsOverrideFacet.of(options.frontmatterMetaFields ?? null),
    trailingDividerFacet.of(options.trailingDivider === true),
    nodeFrontmatterField.init(() => options.nodeFrontmatter ?? null)
  ];
}

export function createCodeMirrorEditorExtensions(args: {
  diffDecorationsCompartment: import('@codemirror/state').Compartment;
  textAnchorDecorations: readonly import('./EditorAdapter').EditorTextAnchorDecoration[];
  hideTitleHeading: boolean;
  imageClozePresentationVersion: number;
  localDocumentPath?: string | null;
  liveMarkdownCompartment: import('@codemirror/state').Compartment;
  liveMarkdownStateCompartment: import('@codemirror/state').Compartment;
  nodeId: string | null;
  onDocChanged: (content: string | null, meta: EditorDocumentChangeMeta, update: ViewUpdate) => void;
  onCompositionEnd: () => void;
  options: CodeMirrorEditorAdapterOptions;
  paragraphMarkerCompartment: import('@codemirror/state').Compartment;
  readOnlyCompartment: import('@codemirror/state').Compartment;
  searchDecorationsCompartment: import('@codemirror/state').Compartment;
  textAnchorDecorationsCompartment: import('@codemirror/state').Compartment;
}): Extension[] {
  return [
    markdown({ base: markdownLanguage, extensions: folioleMarkdownLanguageExtensions }),
    EditorState.allowMultipleSelections.of(true),
    ...createEditorInputExtensions(args.options),
    args.readOnlyCompartment.of(createReadOnlyExtensions(args.options.readOnly === true)),
    ...createReadOnlyInteractionExtensions(args.options),
    EditorView.lineWrapping, lineTextMarks, scrollbarGrip,
    highlightActiveLine(),
    markdownInputAssist,
    args.diffDecorationsCompartment.of(editorDiffDecorationsStateField),
    args.paragraphMarkerCompartment.of(createMappedDecorationsExtension(Decoration.none)),
    args.searchDecorationsCompartment.of(createMappedDecorationsExtension(Decoration.none)),
    args.textAnchorDecorationsCompartment.of(createTextAnchorDecorationsExtension(args.textAnchorDecorations)),
    args.liveMarkdownCompartment.of(args.options.liveMarkdownEnabled === false ? [] : createLiveMarkdownExtensions()),
    ...createEditorOptionFacets(args.options),
    [trailingDividerExtension, focusedRangeExtension],
    args.liveMarkdownStateCompartment.of(
      createLiveMarkdownStateExtensions({
        textAnchorDecorations: args.textAnchorDecorations,
        hideTitleHeading: args.hideTitleHeading,
        imageClozePresentationVersion: args.imageClozePresentationVersion,
        localDocumentPath: args.options.localDocumentPath ?? null,
        nodeId: args.nodeId,
        onMissingAttachmentResource: args.options.onMissingAttachmentResource ?? null,
        onOpenExternalLink: args.options.onOpenExternalLink ?? null,
        onOpenNodeLink: args.options.onOpenNodeLink ?? null,
        onPreviewNodeLink: args.options.onPreviewNodeLink ?? null,
        onPastedAnchors: args.options.onPastedAnchors ?? null
      })
    ),
    EditorView.domEventHandlers({
      compositionend: () => {
        args.onCompositionEnd();
        return false;
      },
      ...createReadOnlyDocumentDomHandlers(args.options),
      keydown: (event, view) => {
        return blurCodeMirrorEditorOnEscape(event, view);
      }
    }),
    createEditorUpdateListener(args)
  ];
}

export function createLiveMarkdownEffect(args: {
  compartment: import('@codemirror/state').Compartment;
  textAnchorDecorations: readonly import('./EditorAdapter').EditorTextAnchorDecoration[];
  hideTitleHeading: boolean;
  imageClozePresentationVersion: number;
  localDocumentPath?: string | null;
  nodeId: string | null;
  onMissingAttachmentResource?: import('./EditorAdapter').EditorMissingAttachmentResourceHandler | null;
  onOpenExternalLink?: ((request: ExternalLinkOpenRequest) => void) | null;
  onOpenNodeLink: ((title: string) => void) | null;
  onPreviewNodeLink?: ((request: import('../model/nodeLinkPreview').EditorNodeLinkPreviewRequest | null) => void) | null;
  onPastedAnchors?: ((payload: { anchors: import('../model/anchorClipboardPayload').ClipboardAnchorRange[]; content: string; nodeId: string }) => void) | null;
}) {
  return createLiveMarkdownReconfigureEffect(args);
}
