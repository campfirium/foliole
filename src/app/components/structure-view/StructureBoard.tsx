import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import { buildStructureBoard, numberStructure } from '../../../features/structure-view/model/structureBoard';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';

import { shareStructureCardLines } from './structureCardLines';
import { StructureLaneSection } from './StructureLaneSection';
import { openStructureSection } from './structureViewEditor';
import { useStructureViewStore } from './structureViewStore';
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
  const open = useCallback((id: string) => openStructureSection(connection, id), [connection]);

  const { isDragging, start } = useStructureBoardDrag(board, connection);

  useLayoutEffect(() => {
    if (board.current) shareStructureCardLines(board.current, lines);
  }, [columns, foldedIds, lanes, lines, width]);
  useStructureBoardMotion(board, outline, `${columns}:${width}:${lines}:${foldedIds.size}`);
  useEffect(() => {
    if (currentId) board.current?.querySelector('.structure-card[aria-current], .structure-chapter[data-current]')?.scrollIntoView({ block: 'nearest' });
  }, [currentId]);

  return (
    <div aria-label={t('desktop.structureView.structure')} className="structure-board-scroll app-scrollbar" data-undo-history-owner="content" role="region">
      <div className="structure-board" data-dragging={isDragging || undefined} onPointerDown={start} ref={board}>
        {outline ? lanes.map(lane => (
          <StructureLaneSection
            columns={columns}
            currentId={currentId}
            isFolded={Boolean(lane.chapter && foldedIds.has(lane.chapter.id))}
            key={lane.chapter?.id ?? 'opening'}
            lane={lane}
            lines={lines}
            numbers={numbers}
            onOpen={open}
            outline={outline}
          />
        )) : null}
      </div>
    </div>
  );
}
