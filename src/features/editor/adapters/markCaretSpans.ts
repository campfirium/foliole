import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';

import { getCompanionRuntimeCapability } from '../../../shared/platform/companionRuntimeCapabilities';
import { collectHiddenMarkerRuns, collectInlineMarkSpans, type InlineMarkSpan } from '../model/inlineMarkSpans';

import { resolveEditorDisplayMode } from './liveMarkdownState';

const CODE_BLOCK_NODES = new Set(['CodeBlock', 'FencedCode']);

/** Phones, in the app or a browser, keep the previous behavior until their input methods are verified with the two-sided caret. */
export function isMarkCaretSupported() {
  const { kind } = getCompanionRuntimeCapability();
  if (kind === 'android-native' || kind === 'ios-native') return false;
  return window.matchMedia?.('(pointer: coarse)').matches !== true;
}

function isInsideCodeBlock(state: EditorState, position: number) {
  for (let node: ReturnType<ReturnType<typeof syntaxTree>['resolveInner']> | null = syntaxTree(state).resolveInner(position, 1); node; node = node.parent) {
    if (CODE_BLOCK_NODES.has(node.name)) return true;
  }
  return false;
}

/** Styled spans with hidden markers on the line at `position`. */
export function inlineMarkSpansAt(state: EditorState, position: number): InlineMarkSpan[] {
  if (resolveEditorDisplayMode(state) === 'source' || !isMarkCaretSupported()) return [];
  const line = state.doc.lineAt(position);
  const spans = collectInlineMarkSpans(line.text, line.from);
  return spans.length > 0 && isInsideCodeBlock(state, line.from) ? [] : spans;
}

export function hiddenMarkerRunsAt(state: EditorState, position: number) {
  return collectHiddenMarkerRuns(inlineMarkSpansAt(state, position));
}
