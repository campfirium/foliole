import { ArrowLeft, ChevronsDownUp, ChevronsUpDown, FileText, Focus, MessageSquareText } from 'lucide-react';
import type { ReactNode } from 'react';

import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton } from '../../../shared/ui';

import { StructureCardsMenu } from './StructureCardsMenu';
import { requestStructureViewToggle } from './structureViewAvailability';
import { toggleStructureFocus } from './structureViewEditor';
import { canShowStructureText } from './structureViewLayout';
import {
  readStructureChapterIds, setStructureAideShown, setStructureTextVisible, toggleAllStructureFolds, useStructureLayout, useStructureViewStore
} from './structureViewStore';

interface StructureViewBarProps {
  connection: EditorAdapterConnection;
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

/** A pane that is closed leaves a button here; an open one is closed by dragging its divider. */
function ClosedPaneButtons() {
  const t = useTranslation();
  const layout = useStructureLayout();
  const hasRoomForText = useStructureViewStore(state => canShowStructureText(state.windowWidth));
  return (
    <>
      {layout.text || !hasRoomForText ? null : (
        <BarButton icon={<FileText className="size-4" />} label={t('desktop.structureView.showText')} onClick={() => setStructureTextVisible(true)} />
      )}
      {layout.aide ? null : (
        <BarButton icon={<MessageSquareText className="size-4" />} label={t('desktop.structureView.showAide')} onClick={() => setStructureAideShown(true)} />
      )}
    </>
  );
}

export function StructureViewBar(props: StructureViewBarProps) {
  const t = useTranslation();
  const { text } = useStructureLayout();
  const title = <p className="structure-bar-title" title={props.title}>{props.title}</p>;
  return (
    <>
      <div className="structure-bar" data-pane="board" data-undo-history-owner="content">
        <BarButton icon={<ArrowLeft className="size-4" />} label={t('desktop.structureView.leave')} onClick={requestStructureViewToggle} />
        {text ? <span className="flex-1" /> : title}
        {text ? <FocusButton connection={props.connection} /> : null}
        <FoldAllButton />
        <StructureCardsMenu />
        {text ? null : <ClosedPaneButtons />}
      </div>
      {text ? <div className="structure-bar" data-pane="text" data-undo-history-owner="content">{title}<ClosedPaneButtons /></div> : null}
    </>
  );
}
