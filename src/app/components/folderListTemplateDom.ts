import {
  FOLDER_LIST_FIELDS,
  defaultFolderListFieldPart,
  type FolderListField,
  type FolderListFieldPart,
  type FolderListViewLine
} from '../../../lib/platform/folderListViewLook';

// Gives the caret a place to stand on both sides of an atomic field block.
const CARET_SPACE = '\u200b';

/** Creates an empty non-editable inline host that React portals a FolderListFieldChip into. */
export function createFieldHost(field: FolderListField, asBlock = false) {
  const host = document.createElement('span');
  host.contentEditable = 'false';
  host.draggable = true;
  host.dataset.field = field;
  host.className = asBlock ? 'my-0.5 block w-fit max-w-full' : 'my-0.5 inline-flex max-w-full align-middle';
  return host;
}

/** Draws the template lines into the contentEditable root, reusing stable chip hosts and reflecting right alignment. */
export function fillTemplate(
  root: HTMLElement,
  lines: readonly FolderListViewLine[],
  getHost: (field: FolderListField) => HTMLSpanElement,
  includeImage: boolean
) {
  root.replaceChildren(...lines.flatMap((line) => {
    const row = document.createElement('div');
    const hasRight = line.some((part) => 'field' in part && part.field !== 'image' && part.align === 'right');
    row.className = hasRight ? 'flex min-h-[28px] flex-wrap items-center' : 'min-h-[28px]';
    let pushedRight = false;
    let prevWasField = false;
    for (const part of line) {
      if ('text' in part) {
        row.append(part.text);
        prevWasField = false;
      } else if (part.field !== 'image') {
        const host = getHost(part.field);
        const pushRight = part.align === 'right' && !pushedRight;
        if (pushRight) pushedRight = true;
        const margin = pushRight ? ' ml-auto' : prevWasField ? ' ml-1' : '';
        host.className = `my-0.5 inline-flex max-w-full align-middle${margin}`;
        row.append(CARET_SPACE, host, CARET_SPACE);
        prevWasField = true;
      } else if (includeImage) {
        const host = getHost('image');
        host.className = 'mb-1.5 mt-0.5 flex aspect-[4/3] w-full items-center justify-center rounded-sm bg-[rgb(var(--role-ink-rgb)/0.04)]';
        row.append(host);
      }
    }
    return row.childNodes.length > 0 ? [row] : [];
  }));
}

/** Reads lines back from whatever typing, pasting and dragging left in the DOM, keeping field settings intact. */
export function readTemplate(root: HTMLElement, prevLines: readonly FolderListViewLine[]): FolderListViewLine[] {
  const prevParts = new Map<FolderListField, FolderListFieldPart>();
  for (const line of prevLines) {
    for (const part of line) {
      if ('field' in part) prevParts.set(part.field, part);
    }
  }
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
        if (field) add(prevParts.get(field) ?? defaultFolderListFieldPart(field));
        else walk(child);
        if (breaks) current = null;
      }
    }
  };
  walk(root);
  return lines;
}

/** Puts a field chip at the remembered caret, or on a new line when the caret has not been in the template. */
export function insertFieldHost(root: HTMLElement, host: HTMLElement, range: Range | null, ownLine = false) {
  if (!ownLine && range && root.contains(range.startContainer)) {
    const inside = (range.startContainer.parentElement ?? root).closest('[data-field]');
    if (inside && root.contains(inside)) range.setStartAfter(inside);
    range.collapse(true);
    const after = document.createTextNode(CARET_SPACE);
    range.insertNode(after);
    range.insertNode(host);
    range.insertNode(document.createTextNode(CARET_SPACE));
    const selection = window.getSelection();
    root.focus();
    selection?.collapse(after, after.length);
    return;
  }
  const row = document.createElement('div');
  row.className = 'min-h-[28px]';
  if (ownLine) {
    row.append(host);
    root.prepend(row);
  } else {
    row.append(CARET_SPACE, host, CARET_SPACE);
    root.append(row);
  }
}

/** Finds which line a dragged block should land before or after. */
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
  row.className = 'min-h-[28px]';
  const previous = [...root.children].find((child) => child.contains(block));
  row.append(CARET_SPACE, block, CARET_SPACE);
  if (spot.after) spot.line.after(row);
  else spot.line.before(row);
  if (previous && !previous.textContent?.split(CARET_SPACE).join('').trim() && previous.children.length === 0) previous.remove();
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
