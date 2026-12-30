export interface EditorSelection {
  from: number;
  to: number;
}

export type EditorViewportMode = 'center' | 'nearest' | 'reading-position';

export interface EditorRevealOptions {
  preserveFocus?: boolean;
}

export interface EditorContentChangeMeta {
  historySave?: import('../model/editorTextReplaySave').EditorTextReplaySave;
  newImageReferences?: readonly import('../../../../lib/core/sync/localContentEditResources').ContentImageReference[];
  contentLength?: number;
  nodeId: string | null;
  origin?: 'history' | 'structure' | 'user';
  /** Set with an edit that moved passages, and with its undo or redo. */
  keptText?: readonly import('../../../../lib/core/anchors/keptTextRanges').KeptTextRange[];
  textTransactions?: readonly import('../model/editorOperationHistory').EditorTextHistoryInput[];
}

export interface EditorBodyOverflow {
  nodeId: string;
  previousContent: string;
  content: string;
}

export interface EditorSearchDecorations {
  activeIndex: number;
  matches: EditorSelection[];
}

export interface EditorTextAnchorDecoration {
  from: number;
  kind: 'cloze' | 'highlight';
  nodeId?: string;
  to: number;
}

export type EditorMissingAttachmentResourceHandler = (attachmentId: string) => Promise<void> | void;

export const EMPTY_EDITOR_TEXT_ANCHOR_DECORATIONS: readonly EditorTextAnchorDecoration[] = [];

export interface EditorScrollMetrics {
  clientHeight: number;
  contentPaddingBottom?: number;
  scrollHeight: number;
  scrollTop: number;
}

export interface EditorScrollEvent {
  userInitiated: boolean;
}

export interface EditorReplaceRangeOptions {
  userEvent?: string;
}

export type { EditorDiffDecorations } from './lineDiffDecorations';

export type EditorTextHistorySource = (nodeId: string | null) => {
  state: import('@codemirror/state').EditorState | null;
  boundary: object | null;
  presentation?: object;
} | null;

export interface EditorImageInsertion {
  /** Inserts at the position captured by `beginImageInsertion`; false when the target no longer applies. */
  apply(markdown: string, references: readonly import('../../../../lib/core/sync/localContentEditResources').ContentImageReference[]): boolean;
  release(): void;
}

export interface EditorAdapter {
  beginImageInsertion?(): EditorImageInsertion | null;
  readonly outline?: import('../model/editorOutline').EditorOutlineSource;
  bindTextHistorySource?(source: EditorTextHistorySource): void;
  onBodyOverflow?(listener: (request: EditorBodyOverflow) => void): () => void;
  destroy(): void;
  focus(): void;
  getContent(): string;
  getContentRevision?(): object | null;
  flushContentChanges?(): void;
  getDocumentPositionAtViewportY(clientY: number): number | null;
  /** Text selected inside a rendered table, which the editor's own selection never sees. */
  getRenderedTableSelection?(): EditorSelection | 'unmappable' | null;
  canSelectSourceRange?(range: EditorSelection): boolean;
  getDocumentPositionAtDomPoint?(node: Node, offset: number): number | null;
  getDocumentPositionAtClientPoint?(clientX: number, clientY: number): number | null;
  getPrimaryVisiblePosition?(): number | null;
  getPositionClientRect?(position: number): DOMRect | null;
  getPositionViewportTop?(position: number): number | null;
  isPositionNearViewportRatio?(position: number, ratio: number, toleranceRatio?: number): boolean;
  applyTextHistory?(entry: import('../model/editorOperationHistory').EditorTextEditOperationEntry, mode: 'redo' | 'undo', save?: import('../model/editorTextReplaySave').EditorTextReplaySave): boolean | import('../model/editorOperationHistory').EditorTextHistoryReplayResult;
  getViewportRect?(): DOMRect | null;
  revealPosition(position: number): void;
  revealReadingPosition?(position: number): void;
  revealSelectionCentered?(selection: EditorSelection, options?: EditorRevealOptions): void;
  revealSelectionNearest?(selection: EditorSelection, options?: EditorRevealOptions): void;
  revealSelectionAtViewportRatio?(selection: EditorSelection, ratio: number, options?: EditorRevealOptions): void;
  setParagraphMarker?(selection: EditorSelection | null): void;
  restoreSelection(selection: EditorSelection, options?: EditorRevealOptions): void;
  setContent(content: string): void;
  getSelection(): EditorSelection;
  getSelectionRanges(): EditorSelection[];
  revealSelection(selection: EditorSelection, options?: EditorRevealOptions): void;
  setNativeSelection?(selection: EditorSelection): void;
  setSelection(selection: EditorSelection): void;
  setSelectionRanges(selections: EditorSelection[]): void;
  getLineBlockHeight(lineNumber: number): number;
  getScrollTop(): number;
  setScrollTop(scrollTop: number): void;
  getScrollMetrics(): EditorScrollMetrics;
  replaceRange(from: number, to: number, content: string, options?: EditorReplaceRangeOptions): void;
  replaceSelection(content: string): void;
  /** Moves or rewrites sections as one undo step; false when nothing was written. */
  applyStructureEdit?(edit: import('./codeMirrorStructureEdit').EditorStructureEdit): boolean;
  /** Shows one range alone and closes the rest to typing; replacing the body clears it. */
  setFocusedRange?(range: EditorSelection | null): void;
  getFocusedRange?(): import('./codeMirrorFocusedRange').EditorFocusedRange | null;
  setTextAnchorDecorations?(textAnchorDecorations: readonly EditorTextAnchorDecoration[]): void;
  setReadingSelection?(range: EditorSelection | null): void;
  setHighlightRangePreview?(nodeId: string, range: EditorSelection | null): void;
  setReadOnly?(readOnly: boolean): void;
  setDiffDecorations(diffDecorations: import('./lineDiffDecorations').EditorDiffDecorations | null): void;
  setSearchDecorations(searchDecorations: EditorSearchDecorations | null): void;
  onContentChange(listener: (content: string, meta?: EditorContentChangeMeta) => void): () => void;
  onScroll(listener: (event: EditorScrollEvent) => void): () => void;
  /** Runs when the text or its viewport changes height, including when the editor leaves the page. */
  onResize?(listener: () => void): () => void;
}
