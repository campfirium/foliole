import type { StructureBlock, StructureLane } from '../../../features/structure-view/model/structureBoard';
import { findSectionIndex, findSubtreeEnd, type StructureOutline } from '../../../features/structure-view/model/structureSections';

export type StructureDragKind = 'chapter' | 'section' | 'sub';
export interface Box { bottom: number; left: number; right: number; top: number }

/** A place to drop: in front of `beforeId`, or at the end of the text, drawn as a thin line. */
export interface StructureDropSlot { beforeId: string | null; height: number; kind: StructureDragKind; left: number; top: number; width: number }

export interface StructureDropArea {
  /** Where a card is; null when it is folded away. A chapter's opening text is a card under the chapter's id. */
  cardBox: (id: string) => Box | null;
  headBox: (chapterId: string) => Box | null;
  laneBox: (index: number) => Box | null;
  lanes: readonly StructureLane[];
  outline: StructureOutline;
  /** Cards in one column are separated by a line across, side by side ones by a line down. */
  singleColumn: boolean;
}

const LINE = 2;
const HALF_GAP = 5;
const INSIDE_GROUP = -3;

function lineAt(box: Box, args: { across: boolean; after: boolean; beforeId: string | null; kind: StructureDragKind; out: number }): StructureDropSlot {
  const { across, after, beforeId, kind, out } = args;
  return across
    ? { beforeId, height: LINE, kind, left: box.left, top: after ? box.bottom + out - 1 : box.top - out - 1, width: box.right - box.left }
    : { beforeId, height: box.bottom - box.top, kind, left: after ? box.right + out - 1 : box.left - out - 1, top: box.top, width: LINE };
}

export function readIdAfter(outline: StructureOutline, id: string) {
  return outline.sections[findSubtreeEnd(outline, findSectionIndex(outline, id))]?.id ?? null;
}

function readChapterSlots(area: StructureDropArea) {
  return area.lanes.flatMap((lane, index) => {
    const box = area.laneBox(index);
    if (!lane.chapter || !box) return [];
    const line = { across: true, kind: 'chapter', out: 0 } as const;
    return [
      lineAt(box, { ...line, after: false, beforeId: lane.chapter.id }),
      lineAt(box, { ...line, after: true, beforeId: readIdAfter(area.outline, lane.chapter.id) })
    ];
  });
}

/** A section on its own can join a group that is already there; a subsection can follow any section. */
function canJoinGroup(block: StructureBlock, kind: StructureDragKind, isAlone: boolean) {
  return kind === 'sub' || (isAlone && block.subs.length > 0);
}

function readBlockSlots(area: StructureDropArea, block: StructureBlock, drag: { isAlone: boolean; kind: StructureDragKind }) {
  const box = area.cardBox(block.section.id);
  const lastBox = area.cardBox((block.subs.at(-1) ?? block.section).id);
  if (!box || !lastBox) return [];
  const across = area.singleColumn;
  const next = readIdAfter(area.outline, block.section.id);
  const slots = [
    lineAt(box, { across, after: false, beforeId: block.section.id, kind: 'section', out: HALF_GAP }),
    lineAt(lastBox, { across, after: true, beforeId: next, kind: 'section', out: HALF_GAP })
  ];
  if (!canJoinGroup(block, drag.kind, drag.isAlone)) return slots;
  const inside = block.subs.flatMap(sub => {
    const subBox = area.cardBox(sub.id);
    return subBox ? [lineAt(subBox, { across, after: false, beforeId: sub.id, kind: 'sub', out: HALF_GAP })] : [];
  });
  return [...slots, ...inside, lineAt(lastBox, { across, after: true, beforeId: next, kind: 'sub', out: INSIDE_GROUP })];
}

function readLaneSlots(area: StructureDropArea, lane: StructureLane, drag: { isAlone: boolean; kind: StructureDragKind }) {
  const slots = lane.blocks.flatMap(block => readBlockSlots(area, block, drag));
  if (slots.length) return slots;
  const beforeId = lane.chapter ? readIdAfter(area.outline, lane.chapter.id)
    : area.lanes.find(candidate => candidate.chapter)?.chapter?.id ?? null;
  const intro = lane.intros.at(-1);
  const introBox = intro && area.cardBox(intro.id);
  if (introBox) return [lineAt(introBox, { across: area.singleColumn, after: true, beforeId, kind: 'section', out: HALF_GAP })];
  const headBox = lane.chapter && area.headBox(lane.chapter.id);
  return headBox ? [lineAt(headBox, { across: true, after: true, beforeId, kind: 'section', out: 0 })] : [];
}

function readSlots(area: StructureDropArea, y: number, drag: { isAlone: boolean; kind: StructureDragKind }) {
  if (drag.kind === 'chapter') return readChapterSlots(area);
  const under = area.lanes.findIndex((_, index) => {
    const box = area.laneBox(index);
    return box !== null && y >= box.top && y <= box.bottom;
  });
  return (under < 0 ? area.lanes : [area.lanes[under]!]).flatMap(lane => readLaneSlots(area, lane, drag));
}

/** Lines count as further away across their thickness, so the pointer has to be beside one to pick it. */
function distance(slot: StructureDropSlot, x: number, y: number) {
  const gap = (point: number, from: number, length: number) => Math.max(from - point, 0, point - from - length);
  return Math.hypot(gap(x, slot.left, slot.width), (slot.width > slot.height ? 2 : 4) * gap(y, slot.top, slot.height));
}

/** The nearest place under the pointer, or null when letting go there would leave everything as it is. */
export function findStructureDropSlot(area: StructureDropArea, drag: { id: string; kind: StructureDragKind }, point: { x: number; y: number }) {
  const index = findSectionIndex(area.outline, drag.id);
  if (index < 0) return null;
  const end = findSubtreeEnd(area.outline, index);
  const slots = readSlots(area, point.y, { isAlone: end === index + 1, kind: drag.kind });
  const nearest = slots.reduce<StructureDropSlot | null>((best, slot) =>
    !best || distance(slot, point.x, point.y) < distance(best, point.x, point.y) ? slot : best, null);
  if (!nearest) return null;
  const isInside = area.outline.sections.slice(index, end).some(section => section.id === nearest.beforeId);
  const isSamePlace = nearest.kind === drag.kind && nearest.beforeId === (area.outline.sections[end]?.id ?? null);
  return isInside || isSamePlace ? null : nearest;
}
