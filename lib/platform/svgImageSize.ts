import type { MarkdownDataImageSize } from './markdownImageDataUrl.js';

function readLength(root: string, name: string) {
  const match = new RegExp(`\\s${name}\\s*=\\s*["']\\s*([0-9]*\\.?[0-9]+)\\s*(px)?\\s*["']`, 'u').exec(root);
  return match ? Number(match[1]) : null;
}

/** Natural size from the root element: width and height in pixels, else the viewBox extent. */
export function readSvgDimensions(prefix: string): MarkdownDataImageSize | null {
  const start = prefix.indexOf('<svg');
  const end = start < 0 ? -1 : prefix.indexOf('>', start);
  if (end < 0) return null;
  const root = prefix.slice(start, end);
  const width = readLength(root, 'width');
  const height = readLength(root, 'height');
  if (width && height) return { height: Math.round(height), width: Math.round(width) };
  const box = /\sviewBox\s*=\s*["']\s*[-+0-9.eE]+[\s,]+[-+0-9.eE]+[\s,]+([0-9]*\.?[0-9]+)[\s,]+([0-9]*\.?[0-9]+)\s*["']/u.exec(root);
  if (!box || !Number(box[1]) || !Number(box[2])) return null;
  return { height: Math.round(Number(box[2])), width: Math.round(Number(box[1])) };
}
