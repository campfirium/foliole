import { CornerDownRight, MessageSquare, MessageSquareText, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { cn } from '../../shared/lib/utils';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { appFloatingSurfaceClassName } from '../../shared/ui';

import { AnnotationNotePanel } from './AnnotationNotePanel';
import { AnnotationToolbarButton } from './AnnotationToolbarButton';
import { openImmersiveAideWithQuote, useImmersiveReadingActive, type ImmersiveAideQuote } from './immersiveAidePanel';
import { useAnnotationNoteSave } from './useAnnotationNoteSave';

function ExistingHighlightNotePanel(props: {
  draft: string;
  error: string | null;
  left: number;
  onClosePanel: () => void;
  onDraftChange: (value: string) => void;
  onSave: () => Promise<void>;
  savedNote: string | null | undefined;
  saving: boolean;
  top: number;
}) {
  return (
    <AnnotationNotePanel
      draft={props.draft}
      error={props.error}
      left={props.left}
      onCancel={props.onClosePanel}
      onChange={props.onDraftChange}
      onSave={() => void props.onSave()}
      savedNote={props.savedNote}
      saving={props.saving}
      top={props.top}
    />
  );
}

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
  existingHighlightQuote?: ImmersiveAideQuote | undefined;
  existingNote?: string | null;
  initialNoteOpen?: boolean;
  left: number;
  onClose: () => void;
  onCreateNote: (note: string) => boolean | Promise<boolean> | void;
  onDeleteExistingHighlight: () => void;
  onOpenExistingHighlight: () => void;
  top: number;
}) {
  const onAskAide = useExistingHighlightAideAction(props.existingHighlightQuote, props.onClose);
  const [noteDraft, setNoteDraft] = useState(props.existingNote ?? '');
  const [isNoteOpen, setIsNoteOpen] = useState(Boolean(props.initialNoteOpen));
  const noteSave = useAnnotationNoteSave({
    draft: noteDraft,
    onClose: props.onClose,
    onCreateNote: props.onCreateNote
  });
  useEffect(() => {
    setNoteDraft(props.existingNote ?? '');
    setIsNoteOpen(Boolean(props.initialNoteOpen));
    noteSave.clearError();
  }, [noteSave.clearError, props.existingNote, props.initialNoteOpen]);

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="fixed z-floating"
      data-annotation-toolbar="true"
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => event.stopPropagation()}
      style={{ left: props.left, top: props.top }}
    >
      <ExistingHighlightActions
        onAddAnnotation={() => setIsNoteOpen(true)}
        onDelete={props.onDeleteExistingHighlight}
        onOpen={props.onOpenExistingHighlight}
        onAskAide={onAskAide}
      />
      {isNoteOpen ? (
        <ExistingHighlightNotePanel
          draft={noteDraft}
          error={noteSave.error}
          left={props.left}
          onClosePanel={() => { setIsNoteOpen(false); noteSave.clearError(); }}
          onDraftChange={(value) => { setNoteDraft(value); noteSave.clearError(); }}
          onSave={noteSave.save}
          savedNote={props.existingNote}
          saving={noteSave.saving}
          top={props.top + 42}
        />
      ) : null}
    </div>,
    document.body
  );
}
