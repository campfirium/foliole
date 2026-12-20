import { useState } from 'react';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import type { EditorAdapter } from '../features/editor/adapters/EditorAdapter';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import type { CompanionHighlightRead, CompanionHighlightReadGuard } from '../shared/platform/companion/reading/companionHighlightRead';
import { getDevanagariSelectionMode } from '../shared/platform/supportLog/androidDevanagariSelectionMode';
import { resolveWebLookupTitle } from '../shared/platform/webLookupEntries';
import type { SelectionCommandPayload } from '../shared/selectionCommandPayload';
import { AppButton, appFloatingSurfaceClassName } from '../shared/ui';

import { CompanionClozeGuardDialog } from './CompanionClozeGuardDialog';
import type { CompanionExistingHighlightTarget } from './companionExistingHighlightActions';
import { CompanionHighlightRangeHandles } from './CompanionHighlightRangeHandles';
import type { CompanionHighlightRangeHandler } from './companionHighlightRangePersistence';
import { CompanionSelectionNotePanel, CompanionSelectionToolbarActions } from './CompanionSelectionToolbarControls';
import { useCompanionHighlightSession } from './useCompanionHighlightSession';
import { useCompanionSelectionApply } from './useCompanionSelectionApply';

export type CompanionSelectionAnnotationKind = 'cloze' | 'highlight' | 'note';

export interface CompanionSelectionAnnotationToolbarState {
  selectedText?: string;
  adjustableRange?: { from: number; to: number };
  existingHighlight?: CompanionExistingHighlightTarget;
  left: number;
  noteLeft: number;
  noteTop: number;
  payload: SelectionCommandPayload | null;
  top: number;
}

interface CompanionSelectionAnnotationToolbarProps {
  editor?: EditorAdapter | null | undefined;
  parentNodeId?: string | undefined;
  scrollSurface?: HTMLElement | null | undefined;
  snapshot?: WorkspaceSnapshot | null | undefined;
  onAdjustExistingHighlightRange?: CompanionHighlightRangeHandler | undefined;
  onAddExistingHighlightNote: (nodeId: string, originalText: string, note: string, guard?: CompanionHighlightReadGuard) => Promise<void> | void;
  onApply: (kind: CompanionSelectionAnnotationKind, payload: SelectionCommandPayload, note?: string) => Promise<void | boolean> | void | boolean;
  onClose: () => void;
  onOpenExistingHighlight?: ((nodeId: string) => void) | undefined;
  onDeleteExistingHighlight: (nodeId: string, guard?: CompanionHighlightReadGuard) => Promise<void> | void;
  loadExistingHighlight?: ((nodeId: string) => Promise<CompanionHighlightRead>) | undefined;
  onSelectParagraph?: (() => void) | undefined;
  getExpandedParagraphText?: (() => string | undefined) | undefined;
  resolveSelectionPayload?: () => SelectionCommandPayload | null;
  state: CompanionSelectionAnnotationToolbarState | null;
}

function resolveToolbarTitle(props: CompanionSelectionAnnotationToolbarProps) {
  return props.parentNodeId && props.snapshot ? resolveWebLookupTitle(props.parentNodeId, props.snapshot.nodesById) : null;
}

function resolveApplyPayload(props: CompanionSelectionAnnotationToolbarProps) {
  return props.resolveSelectionPayload ? props.resolveSelectionPayload() : props.state?.payload ?? null;
}

export function CompanionSelectionAnnotationToolbar(props: CompanionSelectionAnnotationToolbarProps) {
  if (!props.state) return null;
  const payload = props.state.payload;
  // Recalculating the same selection generates new anchor IDs while a write may still be pending.
  const sessionKey = props.state.existingHighlight?.nodeId ?? JSON.stringify([
    payload?.parentNodeId, payload?.entries.map((entry) => entry.locator), payload?.clozeContent
  ]);
  return <ToolbarSession key={sessionKey} {...props} />;
}

function resolveCopyText(props: CompanionSelectionAnnotationToolbarProps) {
  if (props.state?.existingHighlight) return props.state.existingHighlight.originalText;
  const paragraphText = props.getExpandedParagraphText?.();
  if (paragraphText !== undefined) return paragraphText;
  if (props.state?.selectedText !== undefined) return props.state.selectedText;
  if (getDevanagariSelectionMode() && props.editor?.getDocumentPositionAtDomPoint) {
    return window.getSelection()?.toString() ?? '';
  }
  return resolveApplyPayload(props)?.selectionText ?? '';
}

function useSelectionNote(props: CompanionSelectionAnnotationToolbarProps) {
  const [draft, setDraft] = useState('');
  const [isOpen, setOpen] = useState(false);
  const [selection, setSelection] = useState<SelectionCommandPayload | null>(null);
  return { draft, setDraft, isOpen, selection,
    open() {
      if (!props.state?.existingHighlight) {
        const payload = resolveApplyPayload(props);
        if (!payload) return;
        setSelection(payload);
      }
      setOpen(true);
    },
    close() {
      setSelection(null);
      setOpen(false);
    }
  };
}

function ToolbarSession(props: CompanionSelectionAnnotationToolbarProps) {
  const note = useSelectionNote(props);
  const [deleting, setDeleting] = useState(false);
  const session = useCompanionHighlightSession(props.state?.existingHighlight, props.loadExistingHighlight);
  const creation = useCompanionSelectionApply({ ...props, resolvePayload: () => note.selection ?? resolveApplyPayload(props) });
  const state = props.state!;
  const isExistingHighlight = Boolean(state.existingHighlight);
  const hideDeletedControls = deleting && (session.saving || !session.error || session.saved);
  const draft = isExistingHighlight ? session.draft : note.draft;
  const disabled = isExistingHighlight ? session.loading || !session.ready || session.saving || session.saved : creation.saving || creation.saved || Boolean(creation.guardPayload);
  function applyExistingNote() {
    const target = state.existingHighlight;
    if (!target) return;
    session.save(() => props.onAddExistingHighlightNote(target.nodeId, target.originalText, session.draft, session.guard), props.onClose);
  }
  function deleteExistingHighlight() {
    const target = state.existingHighlight;
    if (!target) return;
    void session.save(() => {
      setDeleting(true);
      return props.onDeleteExistingHighlight(target.nodeId, session.guard);
    }, props.onClose);
  }
  return (
    <div className="fixed z-floating select-none [--shadow-popover:none]" data-companion-selection-toolbar="true"
      onContextMenu={(event) => event.preventDefault()} onPointerDown={(event) => event.stopPropagation()}
      style={{ left: state.left, top: state.top }}>
      {!hideDeletedControls && state.existingHighlight && props.onAdjustExistingHighlightRange ? <CompanionHighlightRangeHandles
        editor={props.editor ?? null} parentNodeId={props.parentNodeId} nodeId={state.existingHighlight.nodeId}
        snapshot={props.snapshot ?? null} scrollSurface={props.scrollSurface ?? null} disabled={disabled || note.isOpen}
        onCommit={(nodeId, range) => session.save(async () => {
          if (!session.guard || !props.editor) throw new Error('companion_highlight_node_unavailable');
          const result = await props.onAdjustExistingHighlightRange!(nodeId, range, props.editor.getContent(), session.guard);
          if (!result) throw new Error('companion_highlight_node_unavailable');
        }, () => {})} /> : null}
      {creation.guardPayload ? <CompanionClozeGuardDialog
        disabled={creation.saving || creation.saved} onCancel={creation.cancelGuard} onConfirm={creation.confirmGuard}
        status={creation.error ? <CreationStatus creation={creation} /> : null} /> : null}
      {!hideDeletedControls ? <CompanionSelectionToolbarActions isExistingHighlight={isExistingHighlight} isCloze={state.existingHighlight?.kind === 'cloze'} disabled={disabled}
        getCopyText={() => resolveCopyText(props)} titleText={resolveToolbarTitle(props)}
        onSelectParagraph={!isExistingHighlight && props.editor?.setNativeSelection ? props.onSelectParagraph : undefined}
        onCopied={props.onClose} onAddNote={note.open} onApply={creation.apply} onDeleteExistingHighlight={deleteExistingHighlight}
        onOpenExistingHighlight={props.onOpenExistingHighlight ? () => {
          if (!state.existingHighlight || disabled) return;
          props.onOpenExistingHighlight?.(state.existingHighlight.nodeId);
          props.onClose();
        } : undefined} /> : null}
      {!note.isOpen && !isExistingHighlight && creation.error ? <div className={`${appFloatingSurfaceClassName('popover')} mt-2 w-64 rounded-md p-2 text-sm`}>
        <CreationStatus creation={creation} />
      </div> : null}
      {!note.isOpen && (session.loading || session.error) ? <div className={`${appFloatingSurfaceClassName('popover')} mt-2 w-64 rounded-md p-2 text-sm`}>
        <HighlightStatus session={session} onClose={props.onClose} />
      </div> : null}
      {note.isOpen ? <CompanionSelectionNotePanel draft={draft} disabled={disabled} status={isExistingHighlight ? <HighlightStatus session={session} onClose={props.onClose} /> : creation.error ? <CreationStatus creation={creation} /> : null}
        left={state.noteLeft} top={state.noteTop}
        onCancel={note.close} onChange={isExistingHighlight ? session.setDraft : note.setDraft}
        onSave={() => isExistingHighlight ? applyExistingNote() : creation.apply('note', note.draft)} /> : null}
    </div>
  );
}

function HighlightStatus({ session, onClose }: { session: ReturnType<typeof useCompanionHighlightSession>; onClose(): void }) {
  const t = useTranslation();
  if (session.loading) return <p role="status">{t('companion.selection.loading')}</p>;
  if (!session.error) return null;
  return <div className="mb-2 text-sm" role="alert">
    <p>{t(session.saved ? 'companion.selection.changesSavedRefreshError' : session.ready ? 'companion.selection.saveError' : 'companion.selection.loadError')}</p>
    {session.saved ? <AppButton disabled={session.saving || !session.canRetry} onClick={() => session.save(() => {}, onClose)}>{t('companion.selection.refresh')}</AppButton> : null}
    {!session.ready && session.canRetry ? <AppButton onClick={session.retry}>{t('companion.selection.retry')}</AppButton> : null}
  </div>;
}

function CreationStatus({ creation }: { creation: ReturnType<typeof useCompanionSelectionApply> }) {
  const t = useTranslation();
  return <div role="alert">
    <p>{t(creation.saved ? 'companion.selection.savedRefreshError' : 'companion.selection.createError')}</p>
    {creation.saved ? <AppButton disabled={creation.saving} onClick={creation.retryRefresh}>{t('companion.selection.refresh')}</AppButton> : null}
  </div>;
}
