import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFNumber, PDFRawStream, PDFRef, type PDFObject, type PDFPageLeaf } from 'pdf-lib';

import { name, numberOf } from './pdfCompressImageSource';
import { isPdfSpace, skipPdfInlineImage, skipPdfString } from './pdfCompressTextStream';

/** A PDF transformation matrix [a b c d e f]. */
export type PdfMatrix = readonly [number, number, number, number, number, number];

export interface ImagePlacementInches {
  heightInches: number;
  widthInches: number;
}

export const IDENTITY_MATRIX: PdfMatrix = [1, 0, 0, 1, 0, 0];

export function multiplyMatrix(m: PdfMatrix, n: PdfMatrix): PdfMatrix {
  return [
    m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]
  ];
}

const DELIMITERS = new Set(['(', ')', '<', '>', '[', ']', '{', '}', '/', '%']);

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
    if (isPdfSpace(char)) { index += 1; continue; }
    if (char === '%') { while (index < content.length && content[index] !== '\n' && content[index] !== '\r') index += 1; continue; }
    if (char === '(') { index = skipPdfString(content, index); operands.push('()'); continue; }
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
    while (end < content.length && !isPdfSpace(content[end]!) && !DELIMITERS.has(content[end]!)) end += 1;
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
      index = skipPdfInlineImage(content, index);
    }
    operands.length = 0;
  }
}

/** How wide, in points, a unit image square becomes under `matrix`: the image's drawn width. */
export function drawnWidth(matrix: PdfMatrix) {
  return Math.hypot(matrix[0], matrix[1]);
}

/** How tall, in points, a unit image square becomes under `matrix`: the image's drawn height. */
export function drawnHeight(matrix: PdfMatrix) {
  return Math.hypot(matrix[2], matrix[3]);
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

function pageUserUnit(page: PDFPageLeaf) {
  const unit = numberOf(page, 'UserUnit');
  return unit && unit > 0 ? unit : 1;
}

/**
 * The widest and tallest drawn dimensions, in inches, of each image (keyed by object ref), plus the
 * 1-based pages that draw any image and all Form XObject refs reached from pages.
 */
export function pageImages(doc: PDFDocument) {
  const placements = new Map<string, ImagePlacementInches>();
  const formRefs = new Set<PDFRef>();
  const pages: number[] = [];
  const note = (key: string, widthInches: number, heightInches: number) => {
    const prev = placements.get(key);
    placements.set(key, {
      heightInches: Math.max(prev?.heightInches ?? 0, heightInches),
      widthInches: Math.max(prev?.widthInches ?? 0, widthInches)
    });
  };
  const visit = (content: string, resources: PDFDict | undefined, matrix: PdfMatrix, unit: number, depth: number) => {
    const xObjects = resources?.lookup(name('XObject'));
    if (!(xObjects instanceof PDFDict)) return false;
    let drew = false;
    forEachXObjectDraw(content, matrix, (resource, placed) => {
      const ref = xObjects.get(name(resource));
      const object = ref instanceof PDFRef ? doc.context.lookup(ref) : undefined;
      if (ref instanceof PDFRef && isImage(object)) {
        drew = true;
        note(ref.toString(), (drawnWidth(placed) * unit) / 72, (drawnHeight(placed) * unit) / 72);
      } else if (ref instanceof PDFRef && object instanceof PDFRawStream && depth < 4) {
        formRefs.add(ref);
        const own = object.dict.lookup(name('Resources'));
        const formMatrix = object.dict.lookup(name('Matrix'));
        const local = formMatrix instanceof PDFArray && formMatrix.size() === 6
          ? formMatrix.asArray().map((entry) => (entry instanceof PDFNumber ? entry.asNumber() : 0)) as unknown as PdfMatrix
          : IDENTITY_MATRIX;
        let text = '';
        try { text = decodeContent(object); } catch { /* unreadable form */ }
        if (visit(text, own instanceof PDFDict ? own : resources, multiplyMatrix(local, placed), unit, depth + 1)) drew = true;
      }
    });
    return drew;
  };
  const unplaced = new Map<string, ImagePlacementInches>();
  doc.getPages().forEach((page, index) => {
    const resources = page.node.Resources();
    const unit = pageUserUnit(page.node);
    const content = pageContentRefs(doc, page.node).map((ref) => {
      const stream = doc.context.lookup(ref);
      try { return stream instanceof PDFRawStream ? decodeContent(stream) : ''; } catch { return ''; }
    }).join('\n');
    let drawsImage = visit(content, resources, IDENTITY_MATRIX, unit, 0);
    const xObjects = resources?.lookup(name('XObject'));
    if (xObjects instanceof PDFDict) {
      const box = page.getMediaBox();
      for (const value of xObjects.values()) {
        if (!(value instanceof PDFRef) || !isImage(doc.context.lookup(value))) continue;
        drawsImage = true;
        if (!unplaced.has(value.toString())) {
          unplaced.set(value.toString(), { heightInches: (box.height * unit) / 72, widthInches: (box.width * unit) / 72 });
        }
      }
    }
    if (drawsImage) pages.push(index + 1);
  });
  for (const [key, dims] of unplaced) if (!placements.has(key)) placements.set(key, dims);
  return { formRefs, pages, placements };
}
