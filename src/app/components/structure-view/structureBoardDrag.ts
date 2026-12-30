import { buildStructureBoard } from '../../../features/structure-view/model/structureBoard';
import { findSectionIndex, findSubtreeEnd, type StructureOutline } from '../../../features/structure-view/model/structureSections';

import { createStructureGhost } from './structureDragGhost';
import { findStructureDropSlot, type StructureDragKind, type StructureDropArea, type StructureDropSlot } from './structureDropSlots';

const START_DISTANCE = 6;
const SCROLL_EDGE = 60;
const SCROLL_STEP = 12;
const GRIP = { x: 400, y: 90 };

export interface StructureDragSource { element: HTMLElement; id: string; kind: StructureDragKind }

/** What a press lands on, or null for buttons, a chapter's opening text and anything else that stays put. */
export function readStructureDragSource(target: EventTarget | null): StructureDragSource | null {
  if (!(target instanceof Element) || target.closest('button, input, textarea, [contenteditable]')) return null;
  const element = target.closest<HTMLElement>('[data-structure-drag]');
  const id = element?.dataset.structureId;
  return element && id ? { element, id, kind: element.dataset.structureDrag as StructureDragKind } : null;
}

function findIn(board: HTMLElement, kind: 'card' | 'chapter', id: string) {
  return board.querySelector<HTMLElement>(`.structure-${kind}[data-structure-id="${CSS.escape(id)}"]`);
}

function createDropArea(board: HTMLElement, outline: StructureOutline): StructureDropArea {
  const grid = board.querySelector('.structure-grid');
  return {
    cardBox: id => findIn(board, 'card', id)?.getBoundingClientRect() ?? null,
    headBox: id => findIn(board, 'chapter', id)?.getBoundingClientRect() ?? null,
    laneBox: index => board.querySelectorAll('.structure-lane')[index]?.getBoundingClientRect() ?? null,
    lanes: buildStructureBoard(outline),
    outline,
    singleColumn: !grid || getComputedStyle(grid).gridTemplateColumns.split(' ').length < 2
  };
}

function markLifted(board: HTMLElement, outline: StructureOutline, source: StructureDragSource) {
  const index = findSectionIndex(outline, source.id);
  const elements = source.kind === 'chapter' ? [source.element.closest('.structure-lane')]
    : outline.sections.slice(index, findSubtreeEnd(outline, index)).map(section => findIn(board, 'card', section.id));
  elements.forEach(element => element?.setAttribute('data-lifted', ''));
  return () => elements.forEach(element => element?.removeAttribute('data-lifted'));
}

/** What was picked up and the line showing where it would land. Drawn outside React, which would redraw the board on every move. */
export class StructureBoardDrag {
  private area: StructureDropArea;
  private dropLine = document.createElement('div');
  private frame = 0;
  private ghost: HTMLElement;
  private grip: { x: number; y: number };
  private restore: () => void;
  private slot: StructureDropSlot | null = null;

  constructor(private board: HTMLElement, private scroller: HTMLElement, private source: StructureDragSource,
    private readonly outline: StructureOutline, private point: { x: number; y: number }) {
    const box = source.element.getBoundingClientRect();
    this.area = createDropArea(board, outline);
    const { ghost, scale } = createStructureGhost(source.element, source.kind, scroller.clientHeight);
    this.ghost = ghost;
    this.grip = { x: Math.min((point.x - box.left) * scale, GRIP.x), y: Math.min((point.y - box.top) * scale, GRIP.y) };
    this.restore = markLifted(board, outline, source);
    this.dropLine.className = 'structure-drop-line';
    board.append(this.ghost, this.dropLine);
    this.aim();
    this.frame = requestAnimationFrame(this.scrollNearEdge);
  }

  move(point: { x: number; y: number }) {
    this.point = point;
    this.aim();
  }

  /** Whether the board still shows the text this drag started from. */
  matches(outline: StructureOutline | null) {
    return outline?.content === this.outline.content;
  }

  finish() {
    cancelAnimationFrame(this.frame);
    this.ghost.remove();
    this.dropLine.remove();
    this.restore();
    return this.slot;
  }

  private aim() {
    const slot = findStructureDropSlot(this.area, this.source, this.point);
    this.slot = slot;
    this.ghost.style.translate = `${this.point.x - this.grip.x}px ${this.point.y - this.grip.y}px`;
    this.dropLine.hidden = !slot;
    if (!slot) return;
    // A place scrolled out of sight is shown at the edge of the board, never over the bar above it.
    const view = this.scroller.getBoundingClientRect();
    const top = Math.min(Math.max(slot.top, view.top), view.bottom - 2);
    const height = Math.max(2, Math.min(slot.top + slot.height, view.bottom) - top);
    Object.assign(this.dropLine.style, { height: `${height}px`, left: `${slot.left}px`, top: `${top}px`, width: `${slot.width}px` });
  }

  private scrollNearEdge = () => {
    const { bottom, top } = this.scroller.getBoundingClientRect();
    const step = this.point.y < top + SCROLL_EDGE ? -SCROLL_STEP : this.point.y > bottom - SCROLL_EDGE ? SCROLL_STEP : 0;
    if (step) {
      this.scroller.scrollBy(0, step);
      this.aim();
    }
    this.frame = requestAnimationFrame(this.scrollNearEdge);
  };
}

export function hasStructureDragStarted(from: { x: number; y: number }, to: { x: number; y: number }) {
  return Math.hypot(to.x - from.x, to.y - from.y) >= START_DISTANCE;
}
