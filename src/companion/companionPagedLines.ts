// T915-2: pages follow the rendered line boxes, so a page edge never runs through a line.
export type CompanionLineBox = { top: number; bottom: number };

const ATOMIC_TAGS = new Set(['IMG', 'SVG', 'VIDEO', 'CANVAS', 'TR', 'HR']);
const TOLERANCE_PX = 1;

function crosses(box: CompanionLineBox, y: number) {
  return box.top < y - TOLERANCE_PX && box.bottom > y + TOLERANCE_PX;
}

/** A glyph rect is shorter than its line; the half leading belongs to the line as well. */
function lineBoxes(text: Node): CompanionLineBox[] {
  const range = document.createRange();
  range.selectNodeContents(text);
  if (typeof range.getClientRects !== 'function') return [];
  const lineHeight = text.parentElement ? parseFloat(getComputedStyle(text.parentElement).lineHeight) || 0 : 0;
  return Array.from(range.getClientRects(), rect => {
    const leading = Math.max(0, (lineHeight - rect.height) / 2);
    return { top: rect.top - leading, bottom: rect.bottom + leading };
  });
}

function collect(node: Node, y: number, found: CompanionLineBox[]) {
  if (node.nodeType === Node.TEXT_NODE) {
    found.push(...lineBoxes(node).filter(box => crosses(box, y)));
    return;
  }
  if (!(node instanceof Element)) return;
  const rect = node.getBoundingClientRect();
  // Boxless wrappers report no height; their children still have to be visited.
  if (rect.height > 0 && (rect.bottom <= y || rect.top >= y)) return;
  if (ATOMIC_TAGS.has(node.tagName.toUpperCase())) {
    if (crosses(rect, y)) found.push({ top: rect.top, bottom: rect.bottom });
    return;
  }
  node.childNodes.forEach(child => collect(child, y, found));
}

/** The line (or unbreakable block) that a horizontal edge at viewport `y` would cut through. */
export function findCompanionCutLine(surface: HTMLElement, y: number): CompanionLineBox | null {
  const documents = surface.querySelectorAll('[data-companion-article-document]');
  const found: CompanionLineBox[] = [];
  (documents.length ? Array.from(documents) : [surface]).forEach(root => collect(root, y, found));
  if (!found.length) return null;
  return { top: Math.min(...found.map(box => box.top)), bottom: Math.max(...found.map(box => box.bottom)) };
}

/** Where a visible review bar starts, including the status line it carries above itself. */
function reviewBarTop(surface: HTMLElement) {
  const bar = surface.querySelector('.companion-review-footer');
  const rects = bar ? [bar, ...bar.querySelectorAll('[role="status"]')].map(part => part.getBoundingClientRect()) : [];
  return Math.min(Infinity, ...rects.filter(rect => rect.height > 0).map(rect => rect.top));
}

/** The part of the surface a page of text may use. Text behind the review bar has not been read yet. */
export function companionPageViewport(surface: HTMLElement) {
  const style = getComputedStyle(surface);
  const rect = surface.getBoundingClientRect();
  const top = rect.top + (parseFloat(style.paddingTop) || 0);
  const end = Math.min(rect.top + surface.clientHeight, reviewBarTop(surface));
  const height = end - (parseFloat(style.paddingBottom) || 0) - top;
  return { rect, top, bottom: top + height, height };
}
