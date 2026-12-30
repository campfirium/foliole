import { EditorView } from '@codemirror/view';

import { setCodeMirrorSelectionRanges } from './codeMirrorEditorAdapterActions';
import { isPositionNearViewportRatio, readEditorScrollMetrics, resolveDocumentPositionAtViewportY,
  resolvePositionViewportTop, revealEditorPosition } from './codeMirrorEditorAdapterView';
import { clampEditorPosition } from './codeMirrorEditorPosition';
import { getEditorLineBlockHeight, setEditorScrollTop } from './codeMirrorEditorViewport';
import { getCodeMirrorFocusedRange, setCodeMirrorFocusedRange } from './codeMirrorFocusedRange';
import { resolvePositionClientRect } from './codeMirrorPositionClientRect';
import { holdReadingPosition, releaseReadingAnchor } from './codeMirrorReadingAnchor';
import { restoreEditorSelection, revealEditorSelection, revealEditorSelectionCentered,
  revealEditorSelectionNearest } from './codeMirrorSelectionActions';
import { toEditorPrimarySelection, toEditorSelectionRanges } from './codeMirrorSelectionRanges';
import { resolvePrimaryVisiblePosition } from './codeMirrorVisiblePosition';
import type { EditorRevealOptions, EditorScrollMetrics, EditorSelection } from './EditorAdapter';
import { canSelectSourceRange, isPositionInRenderedTable, resolveRenderedTableCaretRect,
  resolveRenderedTablePositionAtPoint } from './liveMarkdownTableGeometry';
import { resolveRenderedTableSelection } from './liveMarkdownTableSelection';

export abstract class CodeMirrorEditorNavigation {
  protected abstract view: EditorView;

  getDocumentPositionAtViewportY(clientY: number) { return resolveDocumentPositionAtViewportY(this.view, clientY); }
  getDocumentPositionAtClientPoint(clientX: number, clientY: number) {
    return resolveRenderedTablePositionAtPoint(this.view.contentDOM, clientX, clientY) ??
      this.view.posAtCoords({ x: clientX, y: clientY }, false);
  }
  getRenderedTableSelection() { return resolveRenderedTableSelection(this.view.contentDOM); }
  canSelectSourceRange(range: EditorSelection) { return canSelectSourceRange(this.view.contentDOM, range); }
  getDocumentPositionAtDomPoint(node: Node, offset: number) {
    return this.view.contentDOM.contains(node) ? this.view.posAtDOM(node, offset) : null;
  }
  getPrimaryVisiblePosition() { return resolvePrimaryVisiblePosition(this.view); }
  getPositionClientRect(position: number) {
    return isPositionInRenderedTable(this.view.contentDOM, position)
      ? resolveRenderedTableCaretRect(this.view.contentDOM, position)
      : resolvePositionClientRect(this.view, this.clampPosition(position));
  }
  getPositionViewportTop(position: number) {
    return resolvePositionViewportTop(this.view, this.clampPosition(position))?.viewportTop ?? null;
  }
  isPositionNearViewportRatio(position: number, ratio: number, toleranceRatio?: number) {
    return isPositionNearViewportRatio(this.view, this.clampPosition(position), ratio, toleranceRatio);
  }
  getViewportRect() { return this.view.scrollDOM.getBoundingClientRect(); }
  revealPosition(position: number) {
    releaseReadingAnchor(this.view);
    revealEditorPosition(this.view, this.clampPosition(position));
  }
  revealReadingPosition(position: number) { holdReadingPosition(this.view, this.clampPosition(position)); }
  getSelection(): EditorSelection { return toEditorPrimarySelection(this.view.state.selection); }
  getSelectionRanges(): EditorSelection[] { return toEditorSelectionRanges(this.view.state.selection); }
  setNativeSelection(selection: EditorSelection) {
    this.setSelection(selection);
    const native = this.view.contentDOM.ownerDocument.getSelection();
    if (!native) return;
    const start = this.view.domAtPos(selection.from, 1);
    const end = this.view.domAtPos(selection.to, -1);
    native.setBaseAndExtent(start.node, start.offset, end.node, end.offset);
  }
  setSelection(selection: EditorSelection) { this.setSelectionRanges([selection]); }
  setSelectionRanges(selections: EditorSelection[]) {
    setCodeMirrorSelectionRanges(this.view, selections, (position) => this.clampPosition(position));
  }
  revealSelection(selection: EditorSelection, options?: EditorRevealOptions) {
    releaseReadingAnchor(this.view);
    revealEditorSelection(this.view, selection, (position) => this.clampPosition(position), undefined, options);
  }
  revealSelectionCentered(selection: EditorSelection, options?: EditorRevealOptions) {
    releaseReadingAnchor(this.view);
    revealEditorSelectionCentered(this.view, selection, (position) => this.clampPosition(position), options);
  }
  revealSelectionNearest(selection: EditorSelection, options?: EditorRevealOptions) {
    releaseReadingAnchor(this.view);
    revealEditorSelectionNearest(this.view, selection, (position) => this.clampPosition(position), options);
  }
  revealSelectionAtViewportRatio(selection: EditorSelection, ratio: number, options?: EditorRevealOptions) {
    releaseReadingAnchor(this.view);
    revealEditorSelection(this.view, selection, (position) => this.clampPosition(position), ratio, options);
  }
  restoreSelection(selection: EditorSelection, options?: EditorRevealOptions) {
    releaseReadingAnchor(this.view);
    restoreEditorSelection(this.view, selection, (position) => this.clampPosition(position), options);
  }
  getFocusedRange() { return getCodeMirrorFocusedRange(this.view); }
  setFocusedRange(range: EditorSelection | null) { setCodeMirrorFocusedRange(this.view, range); }
  protected clampPosition(position: number) {
    return clampEditorPosition(position, this.view.state.doc.length);
  }
  getScrollTop() { return this.view.scrollDOM.scrollTop; }
  getLineBlockHeight(lineNumber: number) { return getEditorLineBlockHeight(this.view, lineNumber); }
  setScrollTop(scrollTop: number) {
    releaseReadingAnchor(this.view);
    setEditorScrollTop(this.view, scrollTop);
  }
  getScrollMetrics(): EditorScrollMetrics { return readEditorScrollMetrics(this.view); }
}
