import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';

import { getCompanionRuntimeCapability } from '../../../shared/platform/companionRuntimeCapabilities';
import { collectStrongSpans, type StrongSpan } from '../model/strongSpans';

import { resolveEditorDisplayMode } from './liveMarkdownState';

const CODE_BLOCK_NODES = new Set(['CodeBlock', 'FencedCode']);

/** Phones keep the previous behavior until their input methods are verified with the two-sided caret. */
export function isStrongCaretSupported() {
  const { kind } = getCompanionRuntimeCapability();
  return kind !== 'android-native' && kind !== 'ios-native';
}

function isInsideCodeBlock(state: EditorState, position: number) {
  for (let node: ReturnType<ReturnType<typeof syntaxTree>['resolveInner']> | null = syntaxTree(state).resolveInner(position, 1); node; node = node.parent) {
    if (CODE_BLOCK_NODES.has(node.name)) return true;
  }
  return false;
}

/** Bold spans with hidden markers on the line at `position`. */
export function strongSpansAt(state: EditorState, position: number): StrongSpan[] {
  if (resolveEditorDisplayMode(state) === 'source' || !isStrongCaretSupported()) return [];
  const line = state.doc.lineAt(position);
  const spans = collectStrongSpans(line.text, line.from);
  return spans.length > 0 && isInsideCodeBlock(state, line.from) ? [] : spans;
}
