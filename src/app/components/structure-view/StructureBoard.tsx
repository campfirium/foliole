import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import { buildStructureBoard, numberStructure } from '../../../features/structure-view/model/structureBoard';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';

import type { StructureCardProps } from './StructureCard';
import { shareStructureCardLines } from './structureCardLines';
import { StructureLaneSection } from './StructureLaneSection';
import { StructureSectionEditor } from './StructureSectionEditor';
import { openStructureSection, revealStructureSection } from './structureViewEditor';
import { readStructureMarkdown } from './structureViewEdits';
import { setStructureEditing, useStructureLayout, useStructureViewStore } from './structureViewStore';
import { useStructureBoardDrag } from './useStructureBoardDrag';
import { useStructureBoardMotion } from './useStructureBoardMotion';

const GRID = { gap: 10, padding: 24, track: 192 };

function useBoardColumns(board: React.RefObject<HTMLDivElement | null>) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = board.current;
    if (!element) return undefined;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [board]);
  return { columns: Math.max(1, Math.floor((width - GRID.padding + GRID.gap) / (GRID.track + GRID.gap))), width };
}

/** With the text beside it, a card leads there; on its own, it opens an editor in its place. */
function useBoardActions(connection: EditorAdapterConnection) {
  const hasText = useStructureLayout().text;
  const open = useCallback((id: string, kind: StructureCardProps['kind']) => {
    if (hasText) openStructureSection(connection, id);
    else if (revealStructureSection(connection, id)) setStructureEditing({ id, kind: kind === 'intro' ? 'intro' : 'text' });
  }, [connection, hasText]);
  const editTitle = useCallback((id: string, caret: number) => {
    if (revealStructureSection(connection, id)) setStructureEditing({ caret, id, kind: 'title' });
  }, [connection]);
  const readText = useCallback((id: string) => readStructureMarkdown(connection, id, 'subtree'), [connection]);
  return { editTitle, open, readText };
}

export function StructureBoard({ connection }: { connection: EditorAdapterConnection }) {
  const t = useTranslation();
  const board = useRef<HTMLDivElement>(null);
  const outline = useStructureViewStore(state => state.outline);
  const lines = useStructureViewStore(state => state.lines);
  const currentId = useStructureViewStore(state => state.currentId);
  const foldedIds = useStructureViewStore(state => state.foldedIds);
  const { columns, width } = useBoardColumns(board);
  const lanes = useMemo(() => outline ? buildStructureBoard(outline) : [], [outline]);
  const numbers = useMemo(() => numberStructure(lanes), [lanes]);
  const editing = useStructureViewStore(state => state.editing);
  const flashId = useStructureViewStore(state => state.flashId);
  const { editTitle, open, readText } = useBoardActions(connection);

  const { isDragging, start } = useStructureBoardDrag(board, connection);

  useLayoutEffect(() => {
    if (board.current) shareStructureCardLines(board.current, lines);
  }, [columns, foldedIds, lanes, lines, width]);
  useStructureBoardMotion(board, outline, `${columns}:${width}:${lines}:${foldedIds.size}`);
  useEffect(() => {
    if (currentId) board.current?.querySelector('.structure-card[aria-current], .structure-chapter[data-current]')?.scrollIntoView({ block: 'nearest' });
  }, [currentId]);

  return (
    <div aria-label={t('desktop.structureView.structure')} className="structure-board-scroll app-scrollbar" data-undo-history-owner={editing ? undefined : 'content'} role="region">
      <div className="structure-board" data-dragging={isDragging || undefined} onPointerDown={start} ref={board}>
        {outline ? lanes.map(lane => (
          <StructureLaneSection
            columns={columns}
            connection={connection}
            currentId={currentId}
            editing={editing}
            flashId={flashId}
            isFolded={Boolean(lane.chapter && foldedIds.has(lane.chapter.id))}
            key={lane.chapter?.id ?? 'opening'}
            lane={lane}
            lines={lines}
            numbers={numbers}
            onEditTitle={editTitle}
            onOpen={open}
            onReadText={readText}
            outline={outline}
          />
        )) : null}
      </div>
      {editing && editing.kind !== 'title' ? (
        <StructureSectionEditor connection={connection} id={editing.id} isIntro={editing.kind === 'intro'} key={editing.id} width={width} />
      ) : null}
    </div>
  );
}
