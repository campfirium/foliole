import { describe, expect, it } from 'vitest';

import {
  fitFloatingWindowRect,
  getDefaultFloatingWindowSize,
  placeFloatingWindow,
  resizeFloatingWindowRect
} from './floatingWindowGeometry';

const viewport = { height: 1000, width: 1600 };
const start = { height: 800, width: 800, x: 784, y: 16 };

describe('floating window geometry', () => {
  it('opens at half the width and most of the height, and can be made much smaller', () => {
    expect(getDefaultFloatingWindowSize(viewport)).toEqual({ height: 800, width: 800 });
    expect(fitFloatingWindowRect({ height: 100, width: 100, x: 500, y: 500 }, viewport)).toEqual({ height: 240, width: 360, x: 500, y: 500 });
  });

  it('moves only the dragged side and stops at the edge of the app window', () => {
    // Already against the right edge: pulling right must not push the window left.
    expect(resizeFloatingWindowRect(start, 'e', { x: 200, y: 0 }, viewport)).toEqual(start);
    expect(resizeFloatingWindowRect(start, 'w', { x: 300, y: 50 }, viewport)).toEqual({ ...start, width: 500, x: 1084 });
    expect(resizeFloatingWindowRect(start, 'w', { x: -5000, y: 0 }, viewport)).toEqual({ ...start, width: 1568, x: 16 });
    expect(resizeFloatingWindowRect(start, 'se', { x: -100, y: 5000 }, viewport)).toEqual({ ...start, height: 968, width: 700 });
  });

  it('keeps the opposite side in place at the smallest size', () => {
    expect(resizeFloatingWindowRect(start, 'nw', { x: 5000, y: 5000 }, viewport)).toEqual({ height: 240, width: 360, x: 1224, y: 576 });
  });

  it('fits into an app window smaller than the smallest size', () => {
    expect(fitFloatingWindowRect(start, { height: 200, width: 300 })).toEqual({ height: 168, width: 268, x: 16, y: 16 });
  });

  it('opens away from the click and offsets further windows', () => {
    const size = { height: 700, width: 800 };
    expect(placeFloatingWindow({ anchorX: 320, size, top: 80, viewport })).toEqual({ ...size, x: 784, y: 96 });
    expect(placeFloatingWindow({ anchorX: 1240, size, top: 80, viewport })).toEqual({ ...size, x: 16, y: 96 });
    expect(placeFloatingWindow({ index: 1, size, top: 80, viewport })).toEqual({ ...size, x: 756, y: 124 });
  });
});
