import { ChevronsDownUp, ChevronsUpDown, FileText, Focus, LayoutGrid, MessageSquareText, Redo2, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';

import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import { getEditorOperationSession } from '../../../features/editor/model/editorOperationHistory';
import { APP_COMMAND_IDS } from '../../../shared/commands/ids';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton } from '../../../shared/ui';
import { useWorkspaceStore } from '../../../store/workspaceStore';

import { StructureCardsMenu } from './StructureCardsMenu';
import { toggleStructureFocus } from './structureViewEditor';
import {
  readStructureChapterIds, toggleAllStructureFolds, toggleStructureViewPane, useStructureLayout, useStructureViewStore
} from './structureViewStore';

interface StructureViewBarProps {
  connection: EditorAdapterConnection;
  nodeId: string;
  onRunCommand?: ((commandId: string) => void) | undefined;
  title: string;
}

function BarButton(props: { disabled?: boolean; icon: ReactNode; label: string; onClick: () => void; pressed?: boolean }) {
  return (
    <AppIconButton
      aria-pressed={props.pressed}
      className="size-[30px]"
      disabled={props.disabled}
      icon={props.icon}
      label={props.label}
      onClick={props.onClick}
      title={props.label}
    />
  );
}

function FoldAllButton() {
  const t = useTranslation();
  const outline = useStructureViewStore(state => state.outline);
  const foldedIds = useStructureViewStore(state => state.foldedIds);
  const chapterIds = readStructureChapterIds(outline);
  const isAllFolded = chapterIds.length > 0 && chapterIds.every(id => foldedIds.has(id));
  return (
    <BarButton
      disabled={!chapterIds.length}
      icon={isAllFolded ? <ChevronsUpDown className="size-4" /> : <ChevronsDownUp className="size-4" />}
      label={t(isAllFolded ? 'desktop.structureView.expandAll' : 'desktop.structureView.collapseAll')}
      onClick={toggleAllStructureFolds}
    />
  );
}

function FocusButton({ connection }: Pick<StructureViewBarProps, 'connection'>) {
  const t = useTranslation();
  const isFocused = useStructureViewStore(state => state.focusedId !== null);
  const hasSections = useStructureViewStore(state => state.outline?.sections.some(section => section.rank !== 'title') ?? false);
  return (
    <BarButton
      disabled={!isFocused && !hasSections}
      icon={<Focus className="size-4" />}
      label={t(isFocused ? 'desktop.structureView.showAll' : 'desktop.structureView.focus')}
      onClick={() => toggleStructureFocus(connection)}
      pressed={isFocused}
    />
  );
}

/** Runs the shared commands, which save typed text before stepping through history. */
function HistoryButtons({ nodeId, onRunCommand }: Pick<StructureViewBarProps, 'nodeId' | 'onRunCommand'>) {
  const t = useTranslation();
  const canUndo = useWorkspaceStore(state => getEditorOperationSession(state.editorOperationHistory, nodeId).undoStack.length > 0);
  const canRedo = useWorkspaceStore(state => getEditorOperationSession(state.editorOperationHistory, nodeId).redoStack.length > 0);
  return (
    <>
      <BarButton disabled={!canUndo} icon={<Undo2 className="size-4" />} label={t('desktop.command.undo')} onClick={() => onRunCommand?.(APP_COMMAND_IDS.undo)} />
      <BarButton disabled={!canRedo} icon={<Redo2 className="size-4" />} label={t('desktop.command.redo')} onClick={() => onRunCommand?.(APP_COMMAND_IDS.redo)} />
    </>
  );
}

export function StructureViewBar(props: StructureViewBarProps) {
  const t = useTranslation();
  const layout = useStructureLayout();
  return (
    <div className="structure-bar" data-pane={layout.text ? 'text' : 'board'} data-undo-history-owner="content">
      {layout.board ? <><FoldAllButton /><StructureCardsMenu /></> : null}
      <p className="structure-bar-title">{layout.text ? '' : props.title}</p>
      {layout.text ? <FocusButton connection={props.connection} /> : null}
      <HistoryButtons nodeId={props.nodeId} onRunCommand={props.onRunCommand} />
      <i />
      <BarButton icon={<LayoutGrid className="size-4" />} label={t('desktop.structureView.structure')} onClick={() => toggleStructureViewPane('board')} pressed={layout.board} />
      <BarButton icon={<FileText className="size-4" />} label={t('desktop.structureView.text')} onClick={() => toggleStructureViewPane('text')} pressed={layout.text} />
      <BarButton icon={<MessageSquareText className="size-4" />} label={t('desktop.structureView.aide')} onClick={() => toggleStructureViewPane('aide')} pressed={layout.aide} />
    </div>
  );
}
