import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

import { collectHiddenMarkerRuns, collectInlineMarkSpans, type InlineMarkSpan } from '../model/inlineMarkSpans';

import { resolveEditorDisplayMode } from './liveMarkdownState';

const CODE_BLOCK_NODES = new Set(['CodeBlock', 'FencedCode']);

/** Android keyboards compose nearly all text, so a composition there is ordinary typing. */
export function isComposingMarkedText(view: EditorView) {
  return view.composing && !navigator.userAgent.includes('Android');
}

function isInsideCodeBlock(state: EditorState, position: number) {
  for (let node: ReturnType<ReturnType<typeof syntaxTree>['resolveInner']> | null = syntaxTree(state).resolveInner(position, 1); node; node = node.parent) {
    if (CODE_BLOCK_NODES.has(node.name)) return true;
  }
  return false;
}

/** Styled spans with hidden markers on the line at `position`. */
export function inlineMarkSpansAt(state: EditorState, position: number): InlineMarkSpan[] {
  if (resolveEditorDisplayMode(state) === 'source') return [];
  const line = state.doc.lineAt(position);
  const spans = collectInlineMarkSpans(line.text, line.from);
  return spans.length > 0 && isInsideCodeBlock(state, line.from) ? [] : spans;
}

export function hiddenMarkerRunsAt(state: EditorState, position: number) {
  return collectHiddenMarkerRuns(inlineMarkSpansAt(state, position));
}
