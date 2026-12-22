import type { CreateAnnotation } from '../../store/annotationAutosave';
import type { SelectionCommandPayload } from '../contextCommands';
import type { LongClozeGuardOptions } from '../hooks/editorClozeGuardrail';

import type { ImmersiveAideQuote } from './immersiveAidePanel';

export interface EditorContextMenuProps {
  canSendToEdge?: boolean;
  existingHighlightNodeId?: string;
  existingNote?: string | null;
  existingHighlightQuote?: ImmersiveAideQuote;
  kind: 'image' | 'selection';
  left: number;
  initialNoteOpen?: boolean;
  mode?: 'annotation-toolbar' | 'context-menu' | 'existing-highlight-toolbar';
  /** What the note is about; another subject starts another note. */
  noteSubject?: object | null;
  notePanelLeft?: number;
  notePanelTop?: number;
  repairTableAvailable?: boolean;
  selectionPayload?: SelectionCommandPayload | null | undefined;
  top: number;
  webLookupDocumentText?: string | null | undefined;
  webLookupPayload?: SelectionCommandPayload | null | undefined;
  webLookupTitle?: string | null | undefined;
  onClose: () => void;
  onCopyImage: () => void;
  onCreateHighlight: () => void;
  onCreateNote: CreateAnnotation;
  onDeleteExistingHighlight: () => void;
  onOpenExistingHighlight: () => void;
  onRepairTable?: () => void;
  onConfigureFormatCleanup?: () => void;
  onRunCommand?: (commandId: string) => void;
  onCreateCloze: (options?: LongClozeGuardOptions) => void;
  onCreateClozeFromPayload: (payload: SelectionCommandPayload, options?: LongClozeGuardOptions) => string | null;
  onCreateHighlightFromPayload: (payload: SelectionCommandPayload) => string | null;
  onCutImage: () => void;
  onDeleteImage: () => void;
  onExportImage: () => void;
}
