import { describe, expect, it, vi } from 'vitest';

import { resolvePrimaryVisiblePosition } from './codeMirrorVisiblePosition';

describe('resolvePrimaryVisiblePosition', () => {
  it('uses the selected visible line coordinates instead of the generic content column', () => {
    const line = document.createElement('div');
    line.className = 'cm-line';
    line.textContent = '| row | value |';
    Object.defineProperty(line, 'getBoundingClientRect', {
      value: () => ({ bottom: 196, height: 24, left: 220, right: 620, top: 172, width: 400 })
    });

    const posAtCoords = vi.fn(({ x, y }: { x: number; y: number }) =>
      x >= 220 && x < 620 && y >= 172 && y < 196 ? 64955 : null
    );
    const view = {
      contentDOM: {
        getBoundingClientRect: () => ({ left: 40, right: 760, width: 720 }),
        querySelectorAll: () => [line]
      },
      documentTop: 150,
      lineBlockAtHeight: vi.fn(() => ({ from: 3157 })),
      posAtCoords,
      scrollDOM: {
        getBoundingClientRect: () => ({ bottom: 420, height: 300, top: 120 })
      }
    } as never;

    expect(resolvePrimaryVisiblePosition(view)).toBe(64955);
  });

  it.each([
    { name: 'a long paragraph after a short one', first: [122, 146], second: [160, 900], expected: 2 },
    { name: 'a short paragraph after a long one', first: [-600, 170], second: [186, 210], expected: 1 },
    { name: 'the closer paragraph when the reading line falls in a gap', first: [-600, 150], second: [168, 900], expected: 2 }
  ] as const)('picks $name by the reading line, not by paragraph length', ({ first, second, expected }) => {
    const lines = [first, second].map(([top, bottom]) => {
      const line = document.createElement('div');
      line.className = 'cm-line';
      line.textContent = 'Text';
      Object.defineProperty(line, 'getBoundingClientRect', {
        value: () => ({ bottom, height: bottom - top, left: 40, right: 760, top, width: 720 })
      });
      return line;
    });
    const posAtCoords = ({ y }: { x: number; y: number }) =>
      [first, second].findIndex(([top, bottom]) => y >= top && y < bottom) + 1;
    const view = {
      contentDOM: { querySelectorAll: () => lines },
      posAtCoords,
      // The reading line sits at 120 + 300 * 0.15 = 165.
      scrollDOM: { getBoundingClientRect: () => ({ bottom: 420, height: 300, top: 120 }) }
    } as never;

    expect(resolvePrimaryVisiblePosition(view)).toBe(expected);
  });
});
