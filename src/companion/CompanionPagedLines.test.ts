import { afterEach, expect, it, vi } from 'vitest';

import { findCompanionCutLine } from './companionPagedLines';
import { turnCompanionReadingPage } from './companionPagedReading';

// Visible body 0..100 with 30px lines laid out from the top of the content.
function mount(lineCount: number, lineHeight = 30) {
  const surface = document.createElement('section');
  const article = document.createElement('div');
  article.dataset.companionArticleDocument = 'true';
  surface.append(article);
  document.body.append(surface);
  for (let i = 0; i < lineCount; i++) article.append(document.createTextNode(String(i)));
  Object.defineProperties(surface, { clientHeight: { value: 100 }, scrollHeight: { value: lineCount * lineHeight } });
  const rect = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 100, width: 100 }) as DOMRect;
  surface.getBoundingClientRect = () => rect(0, 100);
  article.getBoundingClientRect = () => rect(-surface.scrollTop, lineCount * lineHeight);
  vi.spyOn(document, 'createRange').mockImplementation(() => {
    let index = 0;
    return {
      selectNodeContents(node: Node) { index = Number(node.textContent); },
      getClientRects: () => [rect(index * lineHeight - surface.scrollTop, lineHeight)]
    } as unknown as Range;
  });
  return surface;
}

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });

it('starts the next page at the first line that was not fully shown and returns without cutting', () => {
  const surface = mount(20);
  turnCompanionReadingPage(surface, 1);
  expect(surface.scrollTop).toBe(90);
  turnCompanionReadingPage(surface, 1);
  expect(surface.scrollTop).toBe(180);
  turnCompanionReadingPage(surface, -1);
  expect(surface.scrollTop).toBe(90);
  expect(findCompanionCutLine(surface, 0)).toBeNull();
});

it('does not repeat or skip a line that ends exactly on the page edge', () => {
  const surface = mount(20, 25);
  turnCompanionReadingPage(surface, 1);
  expect(surface.scrollTop).toBe(100);
});

it('pages by the viewport through a block taller than the page', () => {
  const surface = mount(3, 250);
  turnCompanionReadingPage(surface, 1);
  expect(surface.scrollTop).toBe(100);
});
