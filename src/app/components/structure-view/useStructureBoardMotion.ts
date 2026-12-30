import { useLayoutEffect, useRef, type RefObject } from 'react';

import type { StructureOutline } from '../../../features/structure-view/model/structureSections';

const DURATION = 180;

function readPlaces(board: HTMLElement) {
  const origin = board.getBoundingClientRect();
  return new Map([...board.querySelectorAll<HTMLElement>('.structure-card[data-structure-id]')].map(card => {
    const box = card.getBoundingClientRect();
    return [card.dataset.structureId!, { card, x: box.left - origin.left, y: box.top - origin.top }];
  }));
}

/** Slides cards from their old place to the new one when their order or level changes; typing never moves anything. */
export function useStructureBoardMotion(board: RefObject<HTMLDivElement | null>, outline: StructureOutline | null, layoutKey: string) {
  const previous = useRef<{ order: string; places: ReturnType<typeof readPlaces> } | null>(null);
  useLayoutEffect(() => {
    if (!board.current) return;
    const order = outline?.sections.map(section => `${section.id}:${section.level}`).join() ?? '';
    const places = readPlaces(board.current);
    const before = previous.current;
    previous.current = { order, places };
    if (!before || before.order === order) return;
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    for (const [id, { card, x, y }] of places) {
      const old = before.places.get(id);
      if (!old || (old.x === x && old.y === y)) continue;
      card.animate([{ transform: `translate(${old.x - x}px, ${old.y - y}px)` }, { transform: 'none' }], { duration: DURATION, easing: 'ease-out' });
    }
  }, [board, layoutKey, outline]);
}
