import type { MarkdownDataImageSize } from './markdownImageDataUrl.js';

type Length = { kind: 'px'; value: number } | { kind: 'other' } | null;

function readLength(root: string, name: string): Length {
  const match = new RegExp(`\\s${name}\\s*=\\s*["']\\s*([0-9]*\\.?[0-9]+)\\s*([a-z%]*)\\s*["']`, 'iu').exec(root);
  if (!match) return null;
  return match[2] && match[2].toLowerCase() !== 'px' ? { kind: 'other' } : { kind: 'px', value: Number(match[1]) };
}

/**
 * Natural size from the root element: width and height in pixels, else the viewBox extent.
 * A size written in other units (ex, em, %) has no pixel size of its own, so none is reported and the
 * image element keeps the size its styling gives it.
 */
export function readSvgDimensions(prefix: string): MarkdownDataImageSize | null {
  const start = prefix.indexOf('<svg');
  const end = start < 0 ? -1 : prefix.indexOf('>', start);
  if (end < 0) return null;
  const root = prefix.slice(start, end);
  const width = readLength(root, 'width');
  const height = readLength(root, 'height');
  if (width?.kind === 'other' || height?.kind === 'other') return null;
  if (width && height && width.value > 0 && height.value > 0) {
    return { height: Math.round(height.value), width: Math.round(width.value) };
  }
  const box = /\sviewBox\s*=\s*["']\s*[-+0-9.eE]+[\s,]+[-+0-9.eE]+[\s,]+([0-9]*\.?[0-9]+)[\s,]+([0-9]*\.?[0-9]+)\s*["']/u.exec(root);
  if (!box || !Number(box[1]) || !Number(box[2])) return null;
  return { height: Math.round(Number(box[2])), width: Math.round(Number(box[1])) };
}
