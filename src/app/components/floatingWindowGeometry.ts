export interface FloatingWindowSize {
  height: number;
  width: number;
}

export interface FloatingWindowRect extends FloatingWindowSize {
  x: number;
  y: number;
}

/** The sides of the window a drag moves; the other sides stay where they are. */
export type FloatingWindowEdge = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

const VIEWPORT_MARGIN = 16;
const STACK_OFFSET = 28;
const MIN_WIDTH = 360;
const MIN_HEIGHT = 240;
const DEFAULT_WIDTH_RATIO = 0.5;
const DEFAULT_HEIGHT_RATIO = 0.8;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function getFullFloatingWindowRect(viewport: FloatingWindowSize): FloatingWindowRect {
  return {
    height: Math.max(0, viewport.height - VIEWPORT_MARGIN * 2),
    width: Math.max(0, viewport.width - VIEWPORT_MARGIN * 2),
    x: VIEWPORT_MARGIN,
    y: VIEWPORT_MARGIN
  };
}

/** The smallest size, which gives way when the app window itself is smaller. */
function getMinSize(viewport: FloatingWindowSize): FloatingWindowSize {
  const full = getFullFloatingWindowRect(viewport);
  return { height: Math.min(MIN_HEIGHT, full.height), width: Math.min(MIN_WIDTH, full.width) };
}

export function getDefaultFloatingWindowSize(viewport: FloatingWindowSize): FloatingWindowSize {
  return { height: viewport.height * DEFAULT_HEIGHT_RATIO, width: viewport.width * DEFAULT_WIDTH_RATIO };
}

/** Keeps a window whole inside the app window, shrinking it only when it does not fit. */
export function fitFloatingWindowRect(rect: FloatingWindowRect, viewport: FloatingWindowSize): FloatingWindowRect {
  const full = getFullFloatingWindowRect(viewport);
  const min = getMinSize(viewport);
  const height = Math.round(clamp(rect.height, min.height, full.height));
  const width = Math.round(clamp(rect.width, min.width, full.width));
  return {
    height,
    width,
    x: Math.round(clamp(rect.x, full.x, full.x + full.width - width)),
    y: Math.round(clamp(rect.y, full.y, full.y + full.height - height))
  };
}

export function resizeFloatingWindowRect(
  start: FloatingWindowRect,
  edge: FloatingWindowEdge,
  delta: { x: number; y: number },
  viewport: FloatingWindowSize
): FloatingWindowRect {
  const full = getFullFloatingWindowRect(viewport);
  const min = getMinSize(viewport);
  let left = start.x;
  let top = start.y;
  let right = start.x + start.width;
  let bottom = start.y + start.height;
  if (edge.includes('w')) left = clamp(left + delta.x, full.x, right - min.width);
  if (edge.includes('e')) right = clamp(right + delta.x, left + min.width, full.x + full.width);
  if (edge.includes('n')) top = clamp(top + delta.y, full.y, bottom - min.height);
  if (edge.includes('s')) bottom = clamp(bottom + delta.y, top + min.height, full.y + full.height);
  return { height: bottom - top, width: right - left, x: left, y: top };
}

/** Opens on the side away from the click, each further window a little inside the one before. */
export function placeFloatingWindow(args: {
  anchorX?: number | undefined;
  index?: number;
  size: FloatingWindowSize;
  top?: number | undefined;
  viewport: FloatingWindowSize;
}): FloatingWindowRect {
  const { anchorX, index = 0, size, top = 0, viewport } = args;
  const offset = VIEWPORT_MARGIN + index * STACK_OFFSET;
  const onLeft = anchorX !== undefined && anchorX >= viewport.width / 2;
  const { height, width } = fitFloatingWindowRect({ ...size, x: 0, y: 0 }, viewport);
  return fitFloatingWindowRect({
    height, width, x: onLeft ? offset : viewport.width - width - offset, y: top + offset
  }, viewport);
}
