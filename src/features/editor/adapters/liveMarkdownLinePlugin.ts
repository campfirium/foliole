import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';

import { logEditorInputDiagnostic, readEditorInputDiagnosticTime } from '../../../store/workspaceEditorInputDiagnostics';
import { withMarkdownProjectionCache } from '../model/markdownProjectionParse';
import { getMarkdownSyntaxVisibility } from '../model/markdownSyntaxSetting';

import { readVisibleMarkdownSyntaxTree } from './codeMirrorMarkdownSyntaxTree';
import { buildPreviewAtomicRangeSet } from './liveMarkdownAtomicRanges';
import { buildPreviewDecorationSet, buildSourceDecorationSet, type PreviewMarkdownParse } from './liveMarkdownDecorations';
import { updateMarkdownImageWidgetDomRange } from './liveMarkdownImageWidgetDom';
import { haveLineMarksChanged } from './liveMarkdownLineMarks';
import { getEditedMathRange, isSameEditedMathRange } from './liveMarkdownMathEditState';
import { haveRepeatedClozeVisualChanged, omitRepeatedClozeVisual } from './liveMarkdownRepeatedClozeVisual';
import {
  activeNodeIdFacet,
  hideTitleHeadingFacet,
  imageClozePresentationVersionFacet,
  localDocumentPathFacet,
  missingAttachmentResourceFacet,
  resolveEditorDisplayMode,
  textAnchorDecorationsFacet
} from './liveMarkdownState';
import { shouldRefreshLineDecorations } from './liveMarkdownViewport';

const MARKDOWN_INSERTION_CONTEXT_PATTERN = /[\\`*_~={}[\]()#+\-!|<>]/;
const LINE_MARKDOWN_DECORATION_CONTEXT_PATTERN = /[\\`*_~={}[\]()#+|<>]/;
const LINE_MARKDOWN_STRUCTURAL_CONTEXT_PATTERN = /^\s*(?:[-+]\s|\d+[.)]\s|>{1,}\s|#{1,6}\s|---+\s*$|___+\s*$)/;

function getCursorLineNumber(view: EditorView) {
  if (!view.hasFocus) return null;
  const cursor = view.state.selection.main.head;
  return view.state.doc.lineAt(cursor).number;
}

function parsePreviewMarkdown(view: EditorView): PreviewMarkdownParse {
  const startedAt = readEditorInputDiagnosticTime();
  const source = view.state.doc.toString();
  const markdownTree = readVisibleMarkdownSyntaxTree(view);
  logEditorInputDiagnostic('live-markdown-parse', {
    sourceLength: source.length,
    totalMs: readEditorInputDiagnosticTime() - startedAt
  });
  return { markdownTree, source };
}

function buildLineDecorations(view: EditorView, parsedPreviewMarkdown: PreviewMarkdownParse): DecorationSet {
  const startedAt = readEditorInputDiagnosticTime();
  const decorations = resolveEditorDisplayMode(view.state) === 'source'
    ? buildSourceDecorationSet(view)
    : buildPreviewDecorationSet(view, parsedPreviewMarkdown, {
      activePosition: view.hasFocus ? view.state.selection.main.head : null,
      cursorLineNumber: getCursorLineNumber(view),
      editedMathRange: getEditedMathRange(view.state),
      hideTitleHeading: view.state.facet(hideTitleHeadingFacet),
      imageClozePresentationVersion: view.state.facet(imageClozePresentationVersionFacet),
      localDocumentPath: view.state.facet(localDocumentPathFacet),
      markdownSyntaxVisible: getMarkdownSyntaxVisibility() === 'visible',
      onMissingAttachmentResource: view.state.facet(missingAttachmentResourceFacet),
      nodeId: view.state.facet(activeNodeIdFacet)
    });
  logEditorInputDiagnostic('live-markdown-decorations', {
    totalMs: readEditorInputDiagnosticTime() - startedAt
  });
  return decorations;
}

function buildAtomicRanges(view: EditorView, parsedPreviewMarkdown: PreviewMarkdownParse, decorations: DecorationSet): DecorationSet {
  const startedAt = readEditorInputDiagnosticTime();
  const ranges = buildPreviewAtomicRangeSet(
    parsedPreviewMarkdown,
    getEditedMathRange(view.state),
    decorations,
    resolveEditorDisplayMode(view.state)
  );
  logEditorInputDiagnostic('live-markdown-atomic-ranges', {
    totalMs: readEditorInputDiagnosticTime() - startedAt
  });
  return ranges;
}

/** Both passes read the same lines, so each line is parsed once per build. */
function buildLineSets(view: EditorView, parsedPreviewMarkdown: PreviewMarkdownParse) {
  return withMarkdownProjectionCache(() => {
    const decorations = omitRepeatedClozeVisual(view.state, buildLineDecorations(view, parsedPreviewMarkdown));
    return { atomicRanges: buildAtomicRanges(view, parsedPreviewMarkdown, decorations), decorations };
  });
}

export function shouldReparsePreviewMarkdown(update: Pick<ViewUpdate, 'docChanged' | 'viewportChanged'>) {
  return update.docChanged || update.viewportChanged;
}

export function hasMarkdownDecorationContext(lineText: string) {
  return LINE_MARKDOWN_DECORATION_CONTEXT_PATTERN.test(lineText) ||
    LINE_MARKDOWN_STRUCTURAL_CONTEXT_PATTERN.test(lineText);
}

export function isPlainTextInputChange(update: ViewUpdate) {
  let plainTextInput = false;
  let changeCount = 0;
  update.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    changeCount += 1;
    if (changeCount > 1 || fromA !== toA) {
      plainTextInput = false;
      return;
    }
    const text = inserted.toString();
    const lineText = update.startState.doc.lineAt(fromA).text;
    // Writing on a blank line can turn it from the space between paragraphs into a paragraph.
    plainTextInput = text.length > 0 &&
      lineText.trim().length > 0 &&
      !/[\n\r]/.test(text) &&
      !MARKDOWN_INSERTION_CONTEXT_PATTERN.test(text) &&
      !hasMarkdownDecorationContext(lineText);
  });
  return plainTextInput;
}

export function shouldMapDocumentInputDecorations(args: {
  docChanged: boolean;
  editedMathRangeChanged: boolean;
  imageClozePresentationChanged: boolean;
  localDocumentPathChanged: boolean;
  nodeIdChanged: boolean;
  plainTextInputChange: boolean;
  textAnchorDecorationsChanged: boolean;
}) {
  return args.docChanged &&
    args.plainTextInputChange &&
    !args.nodeIdChanged &&
    !args.localDocumentPathChanged &&
    !args.imageClozePresentationChanged &&
    !args.textAnchorDecorationsChanged &&
    !args.editedMathRangeChanged;
}

function syncMappedMarkdownImageWidgetRanges(update: ViewUpdate) {
  const widgets = update.view.contentDOM.querySelectorAll<HTMLElement>('.cm-md-image-widget');
  for (const widget of widgets) {
    const from = Number(widget.dataset.mdImageFrom);
    const to = Number(widget.dataset.mdImageTo);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from >= to || to > update.startState.doc.length) continue;
    // Plain insertions outside image syntax preserve each occurrence, even for identical images.
    const nextFrom = update.changes.mapPos(from, 1);
    const nextTo = update.changes.mapPos(to, -1);
    if (nextFrom !== from || nextTo !== to) {
      updateMarkdownImageWidgetDomRange(widget, { from: nextFrom, to: nextTo });
    }
  }
}

export const markdownLinePlugin = ViewPlugin.fromClass(
  class {
    atomicRanges: DecorationSet;
    decorations: DecorationSet;
    cursorLineNumber: number | null;
    parsedPreviewMarkdown: PreviewMarkdownParse;
    previewParseDirty = false;

    constructor(view: EditorView) {
      this.parsedPreviewMarkdown = parsePreviewMarkdown(view);
      this.cursorLineNumber = getCursorLineNumber(view);
      ({ atomicRanges: this.atomicRanges, decorations: this.decorations } =
        buildLineSets(view, this.parsedPreviewMarkdown));
    }

    update(update: ViewUpdate) {
      const nodeIdChanged =
        update.startState.facet(activeNodeIdFacet) !== update.state.facet(activeNodeIdFacet);
      const localDocumentPathChanged =
        update.startState.facet(localDocumentPathFacet) !== update.state.facet(localDocumentPathFacet);
      const imageClozePresentationChanged =
        update.startState.facet(imageClozePresentationVersionFacet) !==
        update.state.facet(imageClozePresentationVersionFacet);
      const textAnchorDecorationsChanged =
        update.startState.facet(textAnchorDecorationsFacet) !== update.state.facet(textAnchorDecorationsFacet);
      const editedMathRangeChanged = !isSameEditedMathRange(
        getEditedMathRange(update.startState),
        getEditedMathRange(update.state)
      );
      const nextCursorLineNumber = getCursorLineNumber(update.view);
      const plainTextInputChange = isPlainTextInputChange(update);
      const shouldMapInputDecorations = shouldMapDocumentInputDecorations({
        docChanged: update.docChanged,
        editedMathRangeChanged,
        imageClozePresentationChanged,
        localDocumentPathChanged,
        nodeIdChanged,
        plainTextInputChange,
        textAnchorDecorationsChanged
      });

      if (shouldMapInputDecorations) {
        const startedAt = readEditorInputDiagnosticTime();
        this.atomicRanges = this.atomicRanges.map(update.changes);
        this.decorations = this.decorations.map(update.changes);
        syncMappedMarkdownImageWidgetRanges(update);
        logEditorInputDiagnostic('live-markdown-map-decorations', {
          totalMs: readEditorInputDiagnosticTime() - startedAt
        });
        this.cursorLineNumber = nextCursorLineNumber;
        this.previewParseDirty = true;
        return;
      }

      if (
        shouldRefreshLineDecorations(update, this.cursorLineNumber, nextCursorLineNumber) ||
        haveLineMarksChanged(update.startState, update.state) ||
        haveRepeatedClozeVisualChanged(update.startState, update.state) ||
        nodeIdChanged ||
        localDocumentPathChanged ||
        imageClozePresentationChanged ||
        textAnchorDecorationsChanged ||
        editedMathRangeChanged
      ) {
        if (this.previewParseDirty || shouldReparsePreviewMarkdown(update)) {
          this.parsedPreviewMarkdown = parsePreviewMarkdown(update.view);
          this.previewParseDirty = false;
        }
        ({ atomicRanges: this.atomicRanges, decorations: this.decorations } =
          buildLineSets(update.view, this.parsedPreviewMarkdown));
      }

      this.cursorLineNumber = nextCursorLineNumber;
    }
  },
  {
    decorations: (value) => value.decorations,
    provide: (plugin) => EditorView.atomicRanges.of((view) => view.plugin(plugin)?.atomicRanges ?? Decoration.none)
  }
);
