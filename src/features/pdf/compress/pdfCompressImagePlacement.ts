import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFNumber, PDFRawStream, PDFRef, type PDFObject, type PDFPageLeaf } from 'pdf-lib';

import { name } from './pdfCompressImageSource';

/** A PDF transformation matrix [a b c d e f]. */
export type PdfMatrix = readonly [number, number, number, number, number, number];

export const IDENTITY_MATRIX: PdfMatrix = [1, 0, 0, 1, 0, 0];

export function multiplyMatrix(m: PdfMatrix, n: PdfMatrix): PdfMatrix {
  return [
    m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]
  ];
}

const DELIMITERS = new Set(['(', ')', '<', '>', '[', ']', '{', '}', '/', '%']);

function isSpace(char: string) {
  return char === ' ' || char === '\n' || char === '\r' || char === '\t' || char === '\f' || char === '\0';
}

/** Skips a literal string starting at `start` (an opening parenthesis), honouring nesting and escapes. */
function skipString(text: string, start: number) {
  let depth = 0;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\\') index += 1;
    else if (char === '(') depth += 1;
    else if (char === ')' && (depth -= 1) === 0) return index + 1;
  }
  return text.length;
}

/** Skips inline image data from its ID operator to the EI that closes it. */
function skipInlineImage(text: string, start: number) {
  const end = /\sEI(?=[\s]|$)/g;
  end.lastIndex = start;
  const match = end.exec(text);
  return match ? match.index + match[0].length : text.length;
}

/**
 * Calls `draw` with each XObject name a content stream paints and the matrix in force when it does.
 * Only the operators that place things matter here (q, Q, cm, Do); text, paths and colors are passed over.
 */
export function forEachXObjectDraw(content: string, base: PdfMatrix, draw: (name: string, matrix: PdfMatrix) => void) {
  const stack: PdfMatrix[] = [];
  let matrix = base;
  const operands: string[] = [];
  let index = 0;
  while (index < content.length) {
    const char = content[index]!;
    if (isSpace(char)) { index += 1; continue; }
    if (char === '%') { while (index < content.length && content[index] !== '\n' && content[index] !== '\r') index += 1; continue; }
    if (char === '(') { index = skipString(content, index); operands.push('()'); continue; }
    if (char === '<' || char === '>' || char === '[' || char === ']' || char === '{' || char === '}') {
      if (char === '<' && content[index + 1] !== '<') {
        const close = content.indexOf('>', index);
        index = close < 0 ? content.length : close + 1;
        operands.push('<>');
      } else {
        index += content[index + 1] === char && (char === '<' || char === '>') ? 2 : 1;
      }
      continue;
    }
    let end = index + 1;
    while (end < content.length && !isSpace(content[end]!) && !DELIMITERS.has(content[end]!)) end += 1;
    const token = content.slice(index, end);
    index = end;
    if (char === '/' || /^[+-]?(\d|\.\d)/.test(token)) { operands.push(token); continue; }
    if (token === 'q') stack.push(matrix);
    else if (token === 'Q') matrix = stack.pop() ?? base;
    else if (token === 'cm' && operands.length >= 6) {
      const values = operands.slice(-6).map(Number);
      if (values.every(Number.isFinite)) matrix = multiplyMatrix(values as unknown as PdfMatrix, matrix);
    } else if (token === 'Do' && operands.at(-1)?.startsWith('/')) {
      draw(operands.at(-1)!.slice(1), matrix);
    } else if (token === 'ID') {
      index = skipInlineImage(content, index);
    }
    operands.length = 0;
  }
}

/** How wide, in points, a unit image square becomes under `matrix`: the image's drawn width. */
export function drawnWidth(matrix: PdfMatrix) {
  return Math.hypot(matrix[0], matrix[1]);
}

export function isImage(object: PDFObject | undefined): object is PDFRawStream {
  return object instanceof PDFRawStream && object.dict.lookup(name('Subtype')) === name('Image');
}

export function decodeContent(stream: PDFRawStream) {
  const bytes = decodePDFRawStream(stream).decode();
  let text = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return text;
}

export function pageContentRefs(doc: PDFDocument, only?: PDFPageLeaf) {
  const refs: PDFRef[] = [];
  for (const page of only ? [only] : doc.getPages().map((entry) => entry.node)) {
    const contents = page.get(name('Contents'));
    if (contents instanceof PDFRef) refs.push(contents);
    else if (contents instanceof PDFArray) {
      for (const entry of contents.asArray()) if (entry instanceof PDFRef) refs.push(entry);
    }
  }
  return refs;
}

/**
 * The widest drawn width, in inches, of each image (keyed by object number), and the pages that draw any
 * image. Widths come from the matrices the content streams draw with, through nested forms; an image the
 * scan cannot place counts as spanning its page, which can only make the engine keep more pixels.
 */
export function pageImages(doc: PDFDocument) {
  const widths = new Map<string, number>();
  const pages: number[] = [];
  const note = (key: string, inches: number) => widths.set(key, Math.max(widths.get(key) ?? 0, inches));
  const visit = (content: string, resources: PDFDict | undefined, matrix: PdfMatrix, depth: number) => {
    const xObjects = resources?.lookup(name('XObject'));
    if (!(xObjects instanceof PDFDict)) return false;
    let drew = false;
    forEachXObjectDraw(content, matrix, (resource, placed) => {
      const ref = xObjects.get(name(resource));
      const object = ref instanceof PDFRef ? doc.context.lookup(ref) : undefined;
      if (ref instanceof PDFRef && isImage(object)) {
        drew = true;
        note(ref.toString(), drawnWidth(placed) / 72);
      } else if (object instanceof PDFRawStream && depth < 4) {
        const own = object.dict.lookup(name('Resources'));
        const formMatrix = object.dict.lookup(name('Matrix'));
        const local = formMatrix instanceof PDFArray && formMatrix.size() === 6
          ? formMatrix.asArray().map((entry) => (entry instanceof PDFNumber ? entry.asNumber() : 0)) as unknown as PdfMatrix
          : IDENTITY_MATRIX;
        let text = '';
        try { text = decodeContent(object); } catch { /* an unreadable form draws nothing we can place */ }
        if (visit(text, own instanceof PDFDict ? own : resources, multiplyMatrix(local, placed), depth + 1)) drew = true;
      }
    });
    return drew;
  };
  const unplaced = new Map<string, number>();
  doc.getPages().forEach((page, index) => {
    const resources = page.node.Resources();
    const content = pageContentRefs(doc, page.node).map((ref) => {
      const stream = doc.context.lookup(ref);
      try { return stream instanceof PDFRawStream ? decodeContent(stream) : ''; } catch { return ''; }
    }).join('\n');
    let drawsImage = visit(content, resources, IDENTITY_MATRIX, 0);
    const xObjects = resources?.lookup(name('XObject'));
    if (xObjects instanceof PDFDict) {
      for (const value of xObjects.values()) {
        if (!(value instanceof PDFRef) || !isImage(doc.context.lookup(value))) continue;
        drawsImage = true;
        if (!unplaced.has(value.toString())) unplaced.set(value.toString(), page.getMediaBox().width / 72);
      }
    }
    if (drawsImage) pages.push(index + 1);
  });
  for (const [key, inches] of unplaced) if (!widths.has(key)) widths.set(key, inches);
  return { pages, widths };
}
