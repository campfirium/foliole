import { CornerDownRight, MessageSquare, MessageSquareText, X } from 'lucide-react';
import { createPortal } from 'react-dom';

import { cn } from '../../shared/lib/utils';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { appFloatingSurfaceClassName } from '../../shared/ui';
import { startedAnnotationNoteProps } from '../hooks/startedAnnotationNote';

import { AnnotationNotePanel } from './AnnotationNotePanel';
import { AnnotationToolbarButton } from './AnnotationToolbarButton';
import { openImmersiveAideWithQuote, useImmersiveReadingActive, type ImmersiveAideQuote } from './immersiveAidePanel';
import { useAnnotationNote } from './useAnnotationNote';

function ExistingHighlightActions(props: {
  onAddAnnotation: () => void;
  onAskAide?: (() => void) | undefined;
  onDelete: () => void;
  onOpen: () => void;
}) {
  const t = useTranslation();
  return (
    <div className={cn(appFloatingSurfaceClassName('popover'), 'flex items-center gap-1 px-1.5 py-1')} role="toolbar" style={{ opacity: 'var(--app-selection-toolbar-opacity)' }}>
      <AnnotationToolbarButton label={t('desktop.highlightToolbar.close')} onClick={props.onDelete}>
        <X aria-hidden="true" size={19} strokeWidth={2} />
      </AnnotationToolbarButton>
      <AnnotationToolbarButton label={t('desktop.highlightToolbar.addComment')} onClick={props.onAddAnnotation}>
        <MessageSquare aria-hidden="true" size={19} strokeWidth={2} />
      </AnnotationToolbarButton>
      <AnnotationToolbarButton label={t('desktop.highlightToolbar.open')} onClick={props.onOpen}>
        <CornerDownRight aria-hidden="true" size={19} strokeWidth={2} />
      </AnnotationToolbarButton>
      {props.onAskAide ? (
        <AnnotationToolbarButton label="Aide" onClick={props.onAskAide}>
          <MessageSquareText aria-hidden="true" size={19} strokeWidth={2} />
        </AnnotationToolbarButton>
      ) : null}
    </div>
  );
}

// Reading mode only: opens Aide beside the text and quotes this highlight in the next message.
function useExistingHighlightAideAction(quote: ImmersiveAideQuote | undefined, onClose: () => void) {
  const isReadingMode = useImmersiveReadingActive();
  if (!isReadingMode || !quote) return undefined;
  return () => {
    onClose();
    openImmersiveAideWithQuote(quote);
  };
}

export function ExistingHighlightToolbar(props: {
  existingHighlightNodeId?: string | undefined;
  existingHighlightQuote?: ImmersiveAideQuote | undefined;
  existingNote?: string | null;
  initialNoteOpen?: boolean;
  left: number;
  noteSubject?: object | null;
  onClose: () => void;
  onDeleteExistingHighlight: () => void;
  onOpenExistingHighlight: () => void;
  top: number;
}) {
  const onAskAide = useExistingHighlightAideAction(props.existingHighlightQuote, props.onClose);
  const note = useAnnotationNote({
    initialOpen: Boolean(props.initialNoteOpen),
    nodeId: props.existingHighlightNodeId,
    onCreateNote: () => null,
    savedNote: props.existingNote,
    subject: props.noteSubject
  });

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="fixed z-floating"
      data-annotation-toolbar="true"
      {...startedAnnotationNoteProps(note.isOpen && note.started)}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => event.stopPropagation()}
      style={{ left: props.left, top: props.top }}
    >
      <ExistingHighlightActions
        onAddAnnotation={note.open}
        onDelete={() => { void note.flush(); props.onDeleteExistingHighlight(); }}
        onOpen={props.onOpenExistingHighlight}
        onAskAide={onAskAide}
      />
      {note.isOpen ? (
        <AnnotationNotePanel
          draft={note.draft}
          left={props.left}
          onChange={note.change}
          onClose={note.started ? props.onClose : note.close}
          top={props.top + 42}
        />
      ) : null}
    </div>,
    document.body
  );
}
