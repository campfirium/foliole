import { EditorSelection, type SelectionRange } from '@codemirror/state';
import type { Command, EditorView, KeyBinding } from '@codemirror/view';

import { findEditorFormattingCommand, type EditorFormattingCommandId, type EditorShortcutMap } from '../../../shared/commands/editorFormattingShortcuts';
import { APP_COMMAND_IDS } from '../../../shared/commands/ids';
import { toggleStrongInLines } from '../model/strongToggle';

import { resolveEditorDisplayMode } from './liveMarkdownState';
import { isStrongCaretSupported, strongSpansAt } from './strongCaretSpans';

function directed(range: SelectionRange, from: number, to: number): [number, number] {
  return range.anchor <= range.head ? [from, to] : [to, from];
}

function preserveDirection(range: SelectionRange, from: number, to: number) {
  return EditorSelection.range(...directed(range, from, to));
}

function isStandaloneAsterisk(content: string, from: number, to: number) {
  return content[from - 1] !== '*' && content[to] !== '*';
}

function hasExactMarker(content: string, from: number, to: number, marker: string) {
  if (content.slice(from, to) !== marker) return false;
  return marker !== '*' || isStandaloneAsterisk(content, from, to);
}

function createFormattingChange(content: string, range: SelectionRange, marker: string) {
  const markerLength = marker.length;
  const selected = content.slice(range.from, range.to);
  const leftFrom = range.from - markerLength;
  const rightTo = range.to + markerLength;

  if (
    leftFrom >= 0
    && hasExactMarker(content, leftFrom, range.from, marker)
    && hasExactMarker(content, range.to, rightTo, marker)
  ) {
    return {
      changes: { from: leftFrom, to: rightTo, insert: selected },
      range: preserveDirection(range, leftFrom, range.to - markerLength)
    };
  }

  const includesMarkers = range.to - range.from >= markerLength * 2
    && hasExactMarker(content, range.from, range.from + markerLength, marker)
    && hasExactMarker(content, range.to - markerLength, range.to, marker);
  if (includesMarkers) {
    return {
      changes: { from: range.from, to: range.to, insert: selected.slice(markerLength, -markerLength) },
      range: preserveDirection(range, range.from, range.to - markerLength * 2)
    };
  }

  return {
    changes: { from: range.from, to: range.to, insert: `${marker}${selected}${marker}` },
    range: preserveDirection(range, range.from + markerLength, range.to + markerLength)
  };
}

function toggleMarkdownInlineFormat(marker: string): Command {
  return (view) => {
    if (view.state.readOnly) return false;
    const content = view.state.doc.toString();
    view.dispatch({
      ...view.state.changeByRange((range) => createFormattingChange(content, range, marker)),
      userEvent: 'input.format'
    });
    return true;
  };
}

const toggleMarkdownStrong = toggleMarkdownInlineFormat('**');

/** At a bold edge the shortcut switches the caret side; inside bold text it removes the whole span. */
function toggleStrongAtCaret(view: EditorView): boolean {
  const { head } = view.state.selection.main;
  const span = strongSpansAt(view.state, head).find((candidate) => candidate.from <= head && head <= candidate.to);
  if (!span) return toggleMarkdownStrong(view);
  const otherSide = new Map([
    [span.from, span.contentFrom], [span.contentFrom, span.from],
    [span.contentTo, span.to], [span.to, span.contentTo]
  ]).get(head);
  view.dispatch(otherSide !== undefined ? { selection: { anchor: otherSide } } : {
    changes: [{ from: span.from, to: span.contentFrom }, { from: span.contentTo, to: span.to }],
    userEvent: 'input.format'
  });
  return true;
}

const toggleStrong: Command = (view) => {
  const { doc, readOnly, selection } = view.state;
  if (readOnly) return false;
  const { main } = selection;
  if (selection.ranges.length !== 1 || resolveEditorDisplayMode(view.state) === 'source' || !isStrongCaretSupported()) {
    return toggleMarkdownStrong(view);
  }
  if (main.empty) return toggleStrongAtCaret(view);
  const lines = [];
  for (let number = doc.lineAt(main.from).number; number <= doc.lineAt(main.to).number; number += 1) {
    const line = doc.line(number);
    lines.push({ from: line.from, spans: strongSpansAt(view.state, line.from), text: line.text });
  }
  const changes = view.state.changes(toggleStrongInLines(lines, main.from, main.to));
  if (changes.empty) return true;
  const from = changes.mapPos(main.from, 1);
  view.dispatch({
    changes,
    selection: EditorSelection.single(...directed(main, from, Math.max(from, changes.mapPos(main.to, -1)))),
    userEvent: 'input.format'
  });
  return true;
};

export const markdownFormattingCommands: Record<EditorFormattingCommandId, Command> = {
  [APP_COMMAND_IDS.toggleBold]: toggleStrong,
  [APP_COMMAND_IDS.toggleItalic]: toggleMarkdownInlineFormat('*')
};

/** Reads the shortcut map on every key press, so changes in settings apply to open editors. */
export function createMarkdownFormattingKeyBinding(getShortcutMap: () => EditorShortcutMap = () => ({})): KeyBinding {
  return {
    any: (view, event) => {
      const commandId = findEditorFormattingCommand(event, getShortcutMap());
      return commandId ? markdownFormattingCommands[commandId](view) : false;
    }
  };
}
