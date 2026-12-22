import { definedProps } from '../../shared/lib/definedProps';
import type { CreateAnnotation } from '../../store/annotationAutosave';
import type { SelectionCommandPayload } from '../contextCommands';
import type { LongClozeGuardOptions } from '../hooks/editorClozeGuardrail';

import { EditorContextMenu } from './EditorContextMenu';
import type { WorkspaceEditorContextMenu } from './WorkspaceLayout';

interface DocumentPanelContextMenuProps {
  canSendToEdge?: boolean;
  contextMenu: WorkspaceEditorContextMenu | null;
  onCloseContextMenu: () => void;
  onCopyImage: () => void;
  onCreateHighlight: () => void;
  onCreateNote: CreateAnnotation;
  onDeleteExistingHighlight: () => void;
  onOpenExistingHighlight: () => void;
  onRepairTable?: () => void;
  onConfigureFormatCleanup?: () => void;
  onRunCommand?: (commandId: string) => void;
  onCreateCloze: (options?: LongClozeGuardOptions) => void;
  onCreateClozeFromPayload?: (payload: SelectionCommandPayload, options?: LongClozeGuardOptions) => string | null;
  onCreateHighlightFromPayload?: (payload: SelectionCommandPayload) => string | null;
  onCutImage: () => void;
  onDeleteImage: () => void;
  onExportImage: () => void;
}

export function DocumentPanelContextMenu({
  canSendToEdge,
  contextMenu,
  onCloseContextMenu,
  onCopyImage,
  onCreateHighlight,
  onCreateNote,
  onDeleteExistingHighlight,
  onOpenExistingHighlight,
  onRepairTable,
  onConfigureFormatCleanup,
  onRunCommand,
  onCreateCloze,
  onCreateClozeFromPayload,
  onCreateHighlightFromPayload,
  onCutImage,
  onDeleteImage,
  onExportImage
}: DocumentPanelContextMenuProps) {
  if (!contextMenu) {
    return null;
  }

  return (
    <EditorContextMenu
      kind={contextMenu.kind}
      left={contextMenu.left}
      noteSubject={contextMenu.payload ?? contextMenu.existingHighlight ?? null}
      {...definedProps({
        canSendToEdge,
        mode: contextMenu.mode,
        existingHighlightNodeId: contextMenu.existingHighlight?.nodeId,
        existingNote: contextMenu.existingHighlight?.note,
        existingHighlightQuote: resolveExistingHighlightQuote(contextMenu.existingHighlight),
        initialNoteOpen: contextMenu.initialNoteOpen,
        notePanelLeft: contextMenu.notePanelLeft,
        notePanelTop: contextMenu.notePanelTop
      })}
      onClose={onCloseContextMenu}
      onCopyImage={onCopyImage}
      onCreateCloze={onCreateCloze}
      onCreateClozeFromPayload={onCreateClozeFromPayload ?? (() => null)}
      onCreateHighlight={onCreateHighlight}
      onCreateHighlightFromPayload={onCreateHighlightFromPayload ?? (() => null)}
      onCreateNote={onCreateNote}
      onDeleteExistingHighlight={onDeleteExistingHighlight}
      onOpenExistingHighlight={onOpenExistingHighlight}
      {...definedProps({ onConfigureFormatCleanup, onRepairTable, onRunCommand })}
      onCutImage={onCutImage}
      onDeleteImage={onDeleteImage}
      onExportImage={onExportImage}
      selectionPayload={contextMenu.payload}
      top={contextMenu.top}
      webLookupDocumentText={contextMenu.webLookupDocumentText}
      webLookupPayload={contextMenu.webLookupPayload}
      webLookupTitle={contextMenu.webLookupTitle}
      {...definedProps({ repairTableAvailable: contextMenu.repairTableAvailable })}
    />
  );
}

function resolveExistingHighlightQuote(
  highlight: { locator?: { from: number; to: number }; originalText: string } | null | undefined
) {
  if (!highlight?.originalText) return undefined;
  return highlight.locator
    ? { from: highlight.locator.from, text: highlight.originalText, to: highlight.locator.to }
    : { text: highlight.originalText };
}
