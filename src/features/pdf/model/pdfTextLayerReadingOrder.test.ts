import { afterEach, describe, expect, it } from 'vitest';

import { applyPdfTextLayerReadingOrder, sortByPdfContentOrder } from './pdfTextLayerReadingOrder';

const PAGE_HEIGHT = 800;
const UPRIGHT_VIEW = [1, 0, 0, -1, 0, PAGE_HEIGHT];

function line(str: string, left: number, top: number, width = 240, dir = 'ltr') {
  return { dir, height: 12, str, transform: [12, 0, 0, 12, left, PAGE_HEIGHT - top - 12], width };
}

function column(name: string, left: number, top: number, count: number, width = 240) {
  return Array.from({ length: count }, (_, index) => line(`${name}${index + 1} `, left, top + index * 16, width));
}

function renderLayer(items: ReturnType<typeof line>[], view = UPRIGHT_VIEW, lineBreaks = true) {
  const layer = document.createElement('div');
  for (const item of items) {
    const span = document.createElement('span');
    span.setAttribute('role', 'presentation');
    span.textContent = item.str;
    layer.append(span, ...(lineBreaks ? [document.createElement('br')] : []));
  }
  const end = document.createElement('div');
  end.className = 'endOfContent';
  layer.append(end);
  document.body.append(layer);
  const changed = applyPdfTextLayerReadingOrder(layer, { items }, view);
  return { changed, layer, text: layer.textContent?.trim() };
}

function dragText(layer: HTMLElement, from: string, to: string) {
  const find = (text: string) => Array.from(layer.querySelectorAll('span')).find(span => span.textContent === `${text} `)?.firstChild;
  const start = find(from);
  const end = find(to);
  const selection = window.getSelection();
  if (!start || !end || !selection) throw new Error('Text is missing');
  selection.setBaseAndExtent(start, 0, end, to.length);
  return selection.getRangeAt(0).cloneContents().textContent?.trim();
}

afterEach(() => {
  window.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
});

describe('PDF text layer reading order', () => {
  it('selects only the text between the two ends when the right column is stored first', () => {
    const { layer } = renderLayer([...column('R', 320, 100, 4), ...column('L', 40, 100, 4)]);
    expect(dragText(layer, 'L3', 'R2')).toBe('L3 L4 R1 R2');
  });

  it('keeps a summary box above the columns out of a drag between them', () => {
    const { layer } = renderLayer([
      ...column('R', 320, 300, 6), ...column('BL', 40, 100, 4), ...column('BR', 320, 100, 4),
      line('Title ', 40, 270, 60), ...column('L', 40, 300, 6), line('166 ', 40, 440, 20)
    ]);
    expect(dragText(layer, 'L5', 'R2')).toBe('L5 L6 R1 R2');
    expect(dragText(layer, 'BL3', 'BR2')).toBe('BL3 BL4 BR1 BR2');
    expect(layer.textContent?.trim()).toBe(
      'BL1 BL2 BL3 BL4 BR1 BR2 BR3 BR4 Title L1 L2 L3 L4 L5 L6 R1 R2 R3 R4 R5 R6 166');
  });

  it('keeps columns with inner gaps whole', () => {
    const { text } = renderLayer([
      ...column('R', 320, 100, 3), ...column('S', 320, 200, 3), ...column('L', 40, 100, 3), ...column('M', 40, 200, 3)
    ]);
    expect(text).toBe('L1 L2 L3 M1 M2 M3 R1 R2 R3 S1 S2 S3');
  });

  it('orders three columns and ignores a page title as a column', () => {
    const { text } = renderLayer([
      ...column('C', 420, 100, 3, 160), ...column('B', 230, 100, 3, 160), line('Title ', 40, 60, 540), ...column('A', 40, 100, 3, 160)
    ]);
    expect(text).toBe('Title A1 A2 A3 B1 B2 B3 C1 C2 C3');
  });

  it.each([
    ['left column first', [...column('L', 40, 100, 4), ...column('R', 320, 100, 4)]],
    ['a single column', column('L', 40, 100, 8, 500)],
    ['a narrow sidebar stored last', [...column('M', 200, 100, 6, 360), ...column('S', 40, 100, 4, 100)]],
    ['a footnote stored before the text above it', [...column('N', 40, 600, 3, 400), ...column('T', 40, 100, 8, 500)]],
    ['chart labels beside each other', [...column('y', 320, 100, 4, 40), ...column('x', 240, 100, 4, 40), ...column('T', 40, 300, 6, 500)]],
    ['right-to-left text', [...column('R', 320, 100, 4), ...column('L', 40, 100, 4)].map(item => ({ ...item, dir: 'rtl' }))],
    ['table rows', [1, 2, 3, 4].flatMap(row => [line(`a${row} `, 40, row * 20, 60), line(`b${row} `, 240, row * 20, 60)])]
  ])('leaves %s as stored', (_, items) => {
    const { changed, text } = renderLayer(items);
    expect(changed).toBe(false);
    expect(text).toBe(items.map(item => item.str).join('').trim());
  });

  it('leaves the layer alone when its spans do not match the PDF text', () => {
    const items = [...column('R', 320, 100, 4), ...column('L', 40, 100, 4)];
    const { layer } = renderLayer([]);
    layer.innerHTML = '<span role="presentation">other</span>';
    expect(applyPdfTextLayerReadingOrder(layer, { items }, UPRIGHT_VIEW)).toBe(false);
  });

  it('breaks the line where the text stored last now meets the next column', () => {
    const { layer } = renderLayer([...column('R', 320, 100, 3), ...column('L', 40, 100, 3)], UPRIGHT_VIEW, false);
    const last = Array.from(layer.querySelectorAll('span')).find(span => span.textContent === 'L3 ');
    expect(last?.nextElementSibling?.tagName).toBe('BR');
    expect(last?.nextElementSibling?.nextElementSibling?.textContent).toBe('R1 ');
  });

  it('still gives search the stored text order', () => {
    const { layer } = renderLayer([...column('R', 320, 100, 3), ...column('L', 40, 100, 3)]);
    const spans = sortByPdfContentOrder(Array.from(layer.querySelectorAll('span')));
    expect(spans.map(span => span.textContent).join('').trim()).toBe('R1 R2 R3 L1 L2 L3');
  });
});
