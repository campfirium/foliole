import { resolvePdfReadingOrder, type PdfTextBox } from './pdfReadingOrder';

const CONTENT_INDEX_ATTRIBUTE = 'data-pdf-content-index';

interface PdfTextItem {
  dir: string;
  height: number;
  str: string;
  transform: number[];
  width: number;
}

function readTextItems(textContent: unknown): PdfTextItem[] {
  const items: unknown = textContent && typeof textContent === 'object' ? Reflect.get(textContent, 'items') : null;
  return Array.isArray(items)
    ? items.filter((item: unknown): item is PdfTextItem =>
      !!item && typeof item === 'object' && 'str' in item && item.str !== '' && 'transform' in item && Array.isArray(item.transform))
    : [];
}

function toBox(item: PdfTextItem, view: number[]): PdfTextBox | null {
  if (!item.str.trim()) return null;
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = item.transform;
  const [va = 1, vb = 0, vc = 0, vd = -1, ve = 0, vf = 0] = view;
  const size = Math.hypot(va * c + vc * d, vb * c + vd * d);
  const directionX = va * a + vc * b;
  if (size <= 0 || directionX <= 0 || Math.abs(vb * a + vd * b) > 0.01 * directionX) return null;
  const left = va * e + vc * f + ve;
  const bottom = vb * e + vd * f + vf;
  return { bottom, left, right: left + item.width, size, top: bottom - size };
}

function createLineBreak() {
  const lineBreak = document.createElement('br');
  lineBreak.setAttribute('role', 'presentation');
  return lineBreak;
}

/**
 * Some PDFs store the right column before the left one. Browser selection follows DOM order, so a drag
 * from the left column to the right one would select everything except the text in between.
 * `view` is the transform of the page's upright viewport at scale 1.
 */
export function applyPdfTextLayerReadingOrder(layer: HTMLElement, textContent: unknown, view: number[]) {
  const items = readTextItems(textContent);
  const spans = Array.from(layer.querySelectorAll<HTMLElement>('span[role="presentation"]'));
  if (items.length === 0 || items.length !== spans.length) return false;
  if (spans.some(span => span.hasAttribute(CONTENT_INDEX_ATTRIBUTE))) return false;
  if (items.filter(item => item.dir === 'rtl').length * 2 > items.length) return false;
  const order = resolvePdfReadingOrder(items.map(item => toBox(item, view)));
  if (!order || order.length !== spans.length) return false;
  const ordered = document.createDocumentFragment();
  const lineBreaks = spans.map(span => span.nextElementSibling instanceof HTMLBRElement ? span.nextElementSibling : null);
  for (const [position, index] of order.entries()) {
    const span = spans[index];
    if (!span) continue;
    span.setAttribute(CONTENT_INDEX_ATTRIBUTE, String(index));
    ordered.append(span);
    const lineBreak = lineBreaks[index];
    if (lineBreak) ordered.append(lineBreak);
    // The text stored last has no line break of its own and would run into the column now after it.
    else if (order[position + 1] !== index + 1) ordered.append(createLineBreak());
  }
  layer.prepend(ordered);
  return true;
}

/** Search positions follow the stored text order, which is also the order of the saved PDF text. */
export function sortByPdfContentOrder(elements: HTMLElement[]) {
  if (!elements.some(element => element.hasAttribute(CONTENT_INDEX_ATTRIBUTE))) return elements;
  const position = (element: HTMLElement) => Number(element.getAttribute(CONTENT_INDEX_ATTRIBUTE) ?? 0);
  return [...elements].sort((left, right) => position(left) - position(right));
}
