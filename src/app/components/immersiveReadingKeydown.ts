import { resolveCurrentParagraphSelection, resolveParagraphSelection } from '../../features/editor/model/readingParagraphs';
import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import { matchesShortcutSet } from '../../shared/commands/shortcuts';
import type { CommandShortcutSet } from '../../shared/commands/types';

import { isDocumentOutlinePinnedOpen, requestDocumentOutline } from './documentOutlineRequests';
import { closeImmersiveAide, isImmersiveAideOpen, toggleImmersiveAide } from './immersiveAidePanel';
import { isImmersiveDialogTarget, isImmersiveEditableElement, isImmersiveEscapeKey } from './immersiveReadingKeyboard';
import type { ImmersiveKeydownSource } from './immersiveReadingKeydownTypes';
import { blurImmersiveActiveElement, clearParagraphMarker } from './immersiveReadingMarker';
import { runImmersiveSelectionAction } from './immersiveReadingSelectionActions';
import { getDefaultImmersiveShortcutMap, resolveImmersiveShortcutSet, type ImmersiveShortcutMap } from './immersiveReadingShortcuts';
import { revealSelectionForImmersiveBand, shouldRevealSelectionInImmersiveBand } from './immersiveReadingViewportBand';

function handleImmersiveExit(args: {
  isImmersiveEditing: boolean;
  props: ImmersiveKeydownSource;
  setIsImmersiveEditing: (value: boolean) => void;
  toggleImmersiveReading: () => void;
}) {
  const { props, isImmersiveEditing, setIsImmersiveEditing } = args;
  if (isImmersiveEditing) {
    clearParagraphMarker(props.editorAdapterRef);
    blurImmersiveActiveElement();
    setIsImmersiveEditing(false);
    return;
  }
  clearParagraphMarker(props.editorAdapterRef);
  requestDocumentOutline('dismiss');
  closeImmersiveAide();
  args.toggleImmersiveReading();
}

function selectParagraph(args: {
  getReadingSelection: () => { from: number; to: number } | null;
  direction: 'backward' | 'forward';
  markNextProgrammaticScroll: () => void;
  setReadingSelection: (selection: { from: number; to: number }, source?: string) => void;
  props: ImmersiveKeydownSource;
}) {
  const editor = args.props.editorAdapterRef.current;
  if (!editor) {
    return;
  }
  const editorSelection = editor.getSelection();
  const readingSelection = args.getReadingSelection();
  const currentSelection =
    editorSelection.from === 0 &&
    editorSelection.to === 0 &&
    readingSelection &&
    (readingSelection.from !== 0 || readingSelection.to !== 0)
      ? readingSelection
      : editorSelection;
  const movementBaseSelection = resolveCurrentParagraphSelection(editor.getContent(), currentSelection) ?? currentSelection;
  const nextSelection = resolveParagraphSelection({
    content: editor.getContent(),
    currentSelection: movementBaseSelection,
    direction: args.direction
  });
  if (!nextSelection) {
    return;
  }
  const positionSelection = { from: nextSelection.from, to: nextSelection.from };
  args.setReadingSelection(positionSelection, 'immersive-keydown');
  editor.setSelection(positionSelection);
  editor.setParagraphMarker?.(nextSelection);
  if (shouldRevealSelectionInImmersiveBand({
    direction: args.direction,
    props: args.props,
    selection: nextSelection
  })) {
    args.markNextProgrammaticScroll();
    revealSelectionForImmersiveBand({
      direction: args.direction,
      props: args.props,
      selection: positionSelection
    });
  }
}

// Esc inside an open Aide menu (model picker and the like) closes that menu, not the Aide panel.
function isPopupMenuTarget(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest('[role="menu"], [role="listbox"]'));
}

function handleImmersivePrimaryKey(args: {
  event: KeyboardEvent;
  isImmersiveEditing: boolean;
  props: ImmersiveKeydownSource;
  setIsImmersiveEditing: (value: boolean) => void;
  setIsShortcutsOverlayOpen: (value: boolean | ((current: boolean) => boolean)) => void;
  toggleImmersiveReading: () => void;
}) {
  if (args.event.key === 'Escape') {
    if (isImmersiveAideOpen() && isPopupMenuTarget(args.event.target)) return false;
    args.event.preventDefault();
    if (isImmersiveAideOpen()) {
      closeImmersiveAide();
      args.props.editorAdapterRef.current?.focus();
      return true;
    }
    if (isDocumentOutlinePinnedOpen()) {
      requestDocumentOutline('dismiss');
      return true;
    }
    args.setIsShortcutsOverlayOpen(false);
    handleImmersiveExit(args);
    return true;
  }
  if (args.event.key === 'Enter') {
    if (!args.props.editorAdapterRef.current) {
      return true;
    }
    args.event.preventDefault();
    clearParagraphMarker(args.props.editorAdapterRef);
    args.setIsImmersiveEditing(true);
    args.setIsShortcutsOverlayOpen(false);
    return true;
  }
  if (args.event.key === '?' || (args.event.key === '/' && args.event.shiftKey)) {
    args.event.preventDefault();
    args.setIsShortcutsOverlayOpen((current) => !current);
    return true;
  }
  return false;
}

type ImmersiveReadingCommand = 'next' | 'previous' | 'highlight' | 'note' | 'outline' | 'aide';

const IMMERSIVE_READING_COMMAND_BY_ID: ReadonlyArray<readonly [string, ImmersiveReadingCommand]> = [
  [APP_COMMAND_IDS.immersivePreviousParagraph, 'previous'],
  [APP_COMMAND_IDS.immersiveNextParagraph, 'next'],
  [APP_COMMAND_IDS.immersiveHighlightParagraph, 'highlight'],
  [APP_COMMAND_IDS.immersiveCreateNote, 'note'],
  [APP_COMMAND_IDS.immersiveToggleOutline, 'outline'],
  [APP_COMMAND_IDS.immersiveToggleAide, 'aide']
];

function resolveImmersiveReadingCommand(event: KeyboardEvent, shortcutMap: ImmersiveShortcutMap) {
  return IMMERSIVE_READING_COMMAND_BY_ID.find(([commandId]) =>
    matchesShortcutSet(event, resolveImmersiveShortcutSet(shortcutMap, commandId))
  )?.[1] ?? null;
}

function handleImmersiveReadingKey(args: {
  command: ImmersiveReadingCommand;
  event: KeyboardEvent;
  getReadingSelection: () => { from: number; to: number } | null;
  markNextProgrammaticScroll: () => void;
  props: ImmersiveKeydownSource;
  setReadingSelection: (selection: { from: number; to: number }, source?: string) => void;
}) {
  if (args.command === 'next' || args.command === 'previous') {
    args.event.preventDefault();
    requestDocumentOutline('dismiss');
    selectParagraph({
      getReadingSelection: args.getReadingSelection,
      direction: args.command === 'previous' ? 'backward' : 'forward',
      markNextProgrammaticScroll: args.markNextProgrammaticScroll,
      setReadingSelection: args.setReadingSelection,
      props: args.props
    });
    return;
  }
  if (args.command === 'outline') {
    args.event.preventDefault();
    requestDocumentOutline('toggle');
    return;
  }
  if (args.command === 'aide') {
    args.event.preventDefault();
    toggleImmersiveAide();
    return;
  }
  if (runImmersiveSelectionAction({ getReadingSelection: args.getReadingSelection, props: args.props, type: args.command })) {
    args.event.preventDefault();
  }
}

export function handleImmersiveKeydown(args: {
  canToggleImmersiveMode: boolean;
  event: KeyboardEvent;
  getReadingSelection: () => { from: number; to: number } | null;
  isImmersiveEditing: boolean;
  markNextProgrammaticScroll: () => void;
  props: ImmersiveKeydownSource;
  setReadingSelection: (selection: { from: number; to: number }, source?: string) => void;
  setIsImmersiveEditing: (value: boolean) => void;
  setIsShortcutsOverlayOpen: (value: boolean | ((current: boolean) => boolean)) => void;
  toggleImmersiveReading: () => void;
  toggleShortcuts: CommandShortcutSet | undefined;
  readingShortcuts?: ImmersiveShortcutMap;
}) {
  if (args.event.defaultPrevented || args.event.repeat || args.event.isComposing) {
    return;
  }
  if (matchesShortcutSet(args.event, args.toggleShortcuts)) {
    if (args.canToggleImmersiveMode || args.props.isImmersiveMode) {
      args.event.preventDefault();
      if (args.props.isImmersiveMode) {
        requestDocumentOutline('dismiss');
        closeImmersiveAide();
      }
      args.toggleImmersiveReading();
    }
    return;
  }
  if (!args.props.isImmersiveMode || isImmersiveDialogTarget(args.event.target)) {
    return;
  }
  const hasCommandModifier = args.event.altKey || args.event.ctrlKey || args.event.metaKey;
  if (!hasCommandModifier && isImmersiveEscapeKey(args.event)) {
    handleImmersivePrimaryKey(args);
    return;
  }
  if (isImmersiveEditableElement(args.event.target)) {
    return;
  }
  if (!hasCommandModifier && handleImmersivePrimaryKey(args)) {
    return;
  }
  if (args.isImmersiveEditing) {
    return;
  }
  const command = resolveImmersiveReadingCommand(args.event, args.readingShortcuts ?? getDefaultImmersiveShortcutMap());
  if (!command) {
    return;
  }
  handleImmersiveReadingKey({
    command,
    event: args.event,
    getReadingSelection: args.getReadingSelection,
    markNextProgrammaticScroll: args.markNextProgrammaticScroll,
    props: args.props,
    setReadingSelection: args.setReadingSelection
  });
}
