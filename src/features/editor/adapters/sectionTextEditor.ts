import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorState, Prec } from '@codemirror/state';
import { EditorView, highlightActiveLine, keymap } from '@codemirror/view';

import type { EditorShortcutMap } from '../../../shared/commands/editorFormattingShortcuts';
import { folioleMarkdownLanguageExtensions } from '../model/folioleMarkdownParser';

import { lineTextMarks } from './codeMirrorLineText';
import { createMarkdownFormattingKeyBinding } from './codeMirrorMarkdownFormatting';
import { structuredListKeymap } from './codeMirrorStructuredListKeymap';
import { EMPTY_EDITOR_TEXT_ANCHOR_DECORATIONS } from './EditorAdapter';
import { createLiveMarkdownExtensions } from './liveMarkdown';
import { createLiveMarkdownStateExtensions } from './liveMarkdownState';
import { markdownInputAssist } from './markdownInputAssist';

/** A place in the window and the words that were shown right after it. */
export interface TextPoint { words: string; x: number; y: number }

export interface SectionTextEditor {
  destroy(): void;
  focus(): void;
  getCaret(): number;
  getText(): string;
  isComposing(): boolean;
  /** At an offset, or before a point's words; the character nearest to the point when they read differently here. */
  placeCaret(at: TextPoint | number): void;
}

/** Marks inside the words can cut them short here, so fewer of them are tried until some match. */
function findNearestWords(text: string, words: string, near: number) {
  for (let length = words.length; length > 1; length -= 1) {
    const part = words.slice(0, length);
    let nearest: number | null = null;
    for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + 1)) {
      if (nearest === null || Math.abs(at - near) < Math.abs(nearest - near)) nearest = at;
    }
    if (nearest !== null) return nearest;
  }
  return null;
}

/** A small editor for one part of a text, with its own undo; whoever opens it writes the result back in one step. */
export function createSectionTextEditor(host: HTMLElement, options: {
  getCommandShortcutMap?: (() => EditorShortcutMap) | undefined; label: string; nodeId: string | null; text: string;
}): SectionTextEditor {
  const view = new EditorView({
    parent: host,
    state: EditorState.create({
      doc: options.text,
      extensions: [
        markdown({ base: markdownLanguage, extensions: folioleMarkdownLanguageExtensions }),
        history(),
        Prec.highest(keymap.of(structuredListKeymap)),
        keymap.of([createMarkdownFormattingKeyBinding(options.getCommandShortcutMap), ...historyKeymap, ...defaultKeymap]),
        EditorView.lineWrapping, highlightActiveLine(), lineTextMarks, markdownInputAssist,
        EditorView.contentAttributes.of({ 'aria-label': options.label }),
        createLiveMarkdownExtensions(),
        createLiveMarkdownStateExtensions({
          hideTitleHeading: false, imageClozePresentationVersion: 0, nodeId: options.nodeId, onOpenNodeLink: null,
          textAnchorDecorations: EMPTY_EDITOR_TEXT_ANCHOR_DECORATIONS
        })
      ],
      selection: { anchor: options.text.length }
    })
  });
  view.focus();
  return {
    destroy: () => view.destroy(),
    focus: () => view.focus(),
    getCaret: () => view.state.selection.main.head,
    getText: () => view.state.doc.toString(),
    isComposing: () => view.composing,
    placeCaret: at => {
      if (typeof at === 'number') return view.dispatch({ scrollIntoView: true, selection: { anchor: at } });
      const { words, x, y } = at;
      const near = view.posAtCoords({ x, y }, false);
      view.dispatch({ selection: { anchor: findNearestWords(view.state.doc.toString(), words, near) ?? near } });
    }
  };
}
