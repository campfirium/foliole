import {
  FOLDER_LIST_FIELDS,
  type FolderListField,
  type FolderListViewLine
} from '../../../lib/platform/folderListViewLook';

// Gives the caret a place to stand on both sides of a field block.
const CARET_SPACE = '\u200b';
const CHIP_CLASS = 'inline-flex select-none items-center whitespace-nowrap rounded-md bg-[rgb(var(--role-ink-rgb)/0.09)] pl-2 pr-1 text-[13px] leading-6 text-foreground cursor-grab';
const REMOVE_CLASS = 'cursor-pointer px-1 text-foreground/50 hover:text-foreground';

export interface FolderListTemplateLabels {
  field: (field: FolderListField) => string;
  remove: (field: FolderListField) => string;
}

export function createFieldChip(field: FolderListField, labels: FolderListTemplateLabels) {
  const chip = document.createElement('span');
  chip.className = CHIP_CLASS;
  chip.contentEditable = 'false';
  chip.draggable = true;
  chip.dataset.field = field;
  chip.append(labels.field(field));
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.tabIndex = -1;
  remove.className = REMOVE_CLASS;
  remove.dataset.remove = field;
  remove.setAttribute('aria-label', labels.remove(field));
  remove.textContent = '✕';
  chip.append(remove);
  return chip;
}

/** Draws the lines for editing. The image's block is supplied by the caller, or left out when it lives elsewhere. */
export function fillTemplate(
  root: HTMLElement, lines: readonly FolderListViewLine[], labels: FolderListTemplateLabels, imageBlock: HTMLElement | null
) {
  root.replaceChildren(...lines.flatMap((line) => {
    const row = document.createElement('div');
    for (const part of line) {
      if ('text' in part) row.append(part.text);
      else if (part.field !== 'image') row.append(CARET_SPACE, createFieldChip(part.field, labels), CARET_SPACE);
      else if (imageBlock) row.append(imageBlock);
    }
    return row.childNodes.length > 0 ? [row] : [];
  }));
}

/** Reads the lines back from whatever typing, pasting and dragging left on screen. */
export function readTemplate(root: HTMLElement): FolderListViewLine[] {
  const lines: FolderListViewLine[] = [];
  let current: FolderListViewLine | null = null;
  const add = (part: FolderListViewLine[number]) => {
    if (!current) lines.push(current = []);
    const last = current.at(-1);
    if (last && 'text' in last && 'text' in part) last.text += part.text;
    else current.push(part);
  };
  const walk = (parent: Node) => {
    for (const child of parent.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = (child.textContent ?? '').split(CARET_SPACE).join('').replace(/\u00a0/gu, ' ');
        if (text) add({ text });
      } else if (child instanceof HTMLElement) {
        const field = FOLDER_LIST_FIELDS.find((name) => name === child.dataset.field);
        const breaks = child.tagName === 'DIV' || child.tagName === 'BR';
        if (breaks) current = null;
        if (field) add({ field });
        else walk(child);
        if (breaks) current = null;
      }
    }
  };
  walk(root);
  return lines;
}

/** Puts a field at the caret, or on a new line when the caret has not been in the template yet. */
export function insertFieldChip(root: HTMLElement, chip: HTMLElement, range: Range | null) {
  if (range && root.contains(range.startContainer)) {
    const inside = (range.startContainer.parentElement ?? root).closest('[data-field]');
    if (inside && root.contains(inside)) range.setStartAfter(inside);
    range.collapse(true);
    const after = document.createTextNode(CARET_SPACE);
    range.insertNode(after);
    range.insertNode(chip);
    range.insertNode(document.createTextNode(CARET_SPACE));
    const selection = window.getSelection();
    root.focus();
    selection?.collapse(after, after.length);
    return;
  }
  const row = document.createElement('div');
  row.append(CARET_SPACE, chip, CARET_SPACE);
  root.append(row);
}

/** Where a block dropped between lines lands. */
export function findTemplateLine(root: HTMLElement, clientY: number, dragged: HTMLElement) {
  let line: Element | null = null;
  let after = false;
  for (const child of root.children) {
    if (child.contains(dragged) && child.children.length === 1) continue;
    const box = child.getBoundingClientRect();
    line ??= child;
    if (clientY > box.top + box.height / 2) {
      line = child;
      after = true;
    }
  }
  return line ? { after, line } : null;
}

export function moveBlockBetweenLines(root: HTMLElement, block: HTMLElement, clientY: number) {
  const spot = findTemplateLine(root, clientY, block);
  if (!spot) return;
  const row = document.createElement('div');
  const previous = [...root.children].find((child) => child.contains(block));
  row.append(CARET_SPACE, block, CARET_SPACE);
  if (spot.after) spot.line.after(row);
  else spot.line.before(row);
  if (previous && !previous.textContent?.split(CARET_SPACE).join('').trim()) previous.remove();
}

export function moveBlockToPoint(root: HTMLElement, block: HTMLElement, x: number, y: number) {
  const caret = document.caretPositionFromPoint?.(x, y);
  if (!caret || !root.contains(caret.offsetNode) || block.contains(caret.offsetNode)) return;
  const range = document.createRange();
  range.setStart(caret.offsetNode, caret.offset);
  const inside = caret.offsetNode.parentElement?.closest('[data-field]');
  if (inside && root.contains(inside)) range.setStartBefore(inside);
  range.collapse(true);
  range.insertNode(block);
  block.before(CARET_SPACE);
  block.after(CARET_SPACE);
}
