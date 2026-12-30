import type { StructureDragKind } from './structureDropSlots';

const CARD_WIDTH = 420;
const EDGE = 12;
const MAX_WIDTH = 560;
const MAX_HEIGHT_RATIO = 0.45;
/** Below this a tall chapter is cut off at the bottom instead of shrinking further. */
const MIN_SCALE = 0.35;
const OWN_ATTRIBUTES = ['aria-current', 'data-current', 'data-flash', 'data-lifted', 'data-structure-id', 'data-structure-drag', 'role', 'tabindex'];

/** Everything that moves along: a chapter with its sections, a section with its subsections. Null when it is only the element itself. */
function findWhole(source: HTMLElement, kind: StructureDragKind) {
  if (kind === 'sub') return null;
  const whole = source.closest<HTMLElement>(kind === 'chapter' ? '.structure-lane' : '.structure-group');
  return whole?.querySelector('.structure-card') ? whole : null;
}

function cloneForGhost(element: HTMLElement) {
  const clone = element.cloneNode(true) as HTMLElement;
  for (const part of [clone, ...clone.querySelectorAll<HTMLElement>('*')]) OWN_ATTRIBUTES.forEach(name => part.removeAttribute(name));
  return clone;
}

/** What follows the pointer. A chapter or a group is drawn whole, smaller if needed, so the places to drop stay in sight. */
export function createStructureGhost(source: HTMLElement, kind: StructureDragKind, viewHeight: number) {
  const whole = findWhole(source, kind);
  if (!whole) {
    const ghost = cloneForGhost(source);
    ghost.classList.add('structure-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.width = `${Math.min(source.getBoundingClientRect().width, CARD_WIDTH)}px`;
    return { ghost, scale: 1 };
  }
  const box = whole.getBoundingClientRect();
  const margin = kind === 'chapter' ? EDGE : 0;
  const right = Math.max(...[...whole.querySelectorAll('.structure-card, h2')].map(part => part.getBoundingClientRect().right));
  const width = Math.min(box.width, right - box.left + margin);
  const maxHeight = viewHeight * MAX_HEIGHT_RATIO;
  const scale = Math.min(1, MAX_WIDTH / width, Math.max(MIN_SCALE, maxHeight / box.height));
  const clone = cloneForGhost(whole);
  Object.assign(clone.style, { transform: `scale(${scale})`, transformOrigin: '0 0', width: `${box.width}px` });
  const ghost = document.createElement('div');
  ghost.className = 'structure-ghost';
  ghost.dataset.whole = '';
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, { height: `${Math.min(box.height * scale, maxHeight)}px`, width: `${width * scale}px` });
  ghost.append(clone);
  return { ghost, scale };
}
