import { EditorSelection, type SelectionRange } from '@codemirror/state';
import type { Command, EditorView, KeyBinding } from '@codemirror/view';

import { findEditorFormattingCommand, type EditorFormattingCommandId, type EditorShortcutMap } from '../../../shared/commands/editorFormattingShortcuts';
import { APP_COMMAND_IDS } from '../../../shared/commands/ids';
import { toggleMarkInLines } from '../model/inlineMarkToggle';

import { resolveEditorDisplayMode } from './liveMarkdownState';
import { pendingMarkEndAt } from './markCaretPending';
import { hiddenMarkerRunsAt, isMarkCaretSupported, inlineMarkSpansAt } from './markCaretSpans';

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

type ShortcutMark = 'emphasis' | 'strong';

const PLAIN_TOGGLES: Record<ShortcutMark, Command> = {
  emphasis: toggleMarkdownInlineFormat('*'),
  strong: toggleMarkdownInlineFormat('**')
};

/** At a styled edge the shortcut switches the caret side; inside the styled text it removes the whole span. */
function toggleMarkAtCaret(view: EditorView, kind: ShortcutMark): boolean {
  const { head } = view.state.selection.main;
  if (pendingMarkEndAt(view.state, head)?.kinds.includes(kind)) {
    view.dispatch({ selection: { anchor: head } });
    return true;
  }
  const edge = hiddenMarkerRunsAt(view.state, head).find((run) =>
    run.from <= head && head <= run.to && run.spans.some((span) => span.kind === kind));
  const span = edge?.spans.find((candidate) => candidate.kind === kind)
    ?? inlineMarkSpansAt(view.state, head).find((candidate) => candidate.kind === kind && candidate.from <= head && head <= candidate.to);
  if (!span) return PLAIN_TOGGLES[kind](view);
  if (edge) {
    const inside = span.contentFrom <= head && head <= span.contentTo;
    const anchor = edge.closing ? (inside ? span.to : span.contentTo) : (inside ? span.from : span.contentFrom);
    view.dispatch({ selection: { anchor } });
    return true;
  }
  view.dispatch({
    changes: [{ from: span.from, to: span.contentFrom }, { from: span.contentTo, to: span.to }],
    userEvent: 'input.format'
  });
  return true;
}

const toggleMark = (kind: ShortcutMark): Command => (view) => {
  const { doc, readOnly, selection } = view.state;
  if (readOnly) return false;
  const { main } = selection;
  if (selection.ranges.length !== 1 || resolveEditorDisplayMode(view.state) === 'source' || !isMarkCaretSupported()) {
    return PLAIN_TOGGLES[kind](view);
  }
  if (main.empty) return toggleMarkAtCaret(view, kind);
  const lines = [];
  for (let number = doc.lineAt(main.from).number; number <= doc.lineAt(main.to).number; number += 1) {
    const line = doc.line(number);
    lines.push({ from: line.from, spans: inlineMarkSpansAt(view.state, line.from), text: line.text });
  }
  const changes = view.state.changes(toggleMarkInLines(lines, kind, main.from, main.to));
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
  [APP_COMMAND_IDS.toggleBold]: toggleMark('strong'),
  [APP_COMMAND_IDS.toggleItalic]: toggleMark('emphasis')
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
