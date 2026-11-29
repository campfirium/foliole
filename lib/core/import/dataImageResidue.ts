/**
 * Recognizes what is left of an inline image that can no longer be restored. Everything here errs toward
 * keeping the text: only raster data that proves to be a cut image counts.
 */
import { classifyAttachmentBytes } from '../../platform/attachmentByteClassification.js';
import { normalizeSafeMarkdownDataImageUrl } from '../../platform/markdownImageDataUrl.js';

import { isCompleteImage } from './dataImageCompleteness.js';
import { UNIMPORTABLE_IMAGE_PLACEHOLDER, type TextReplacement } from './importDataImages.js';

// Shorter data is more likely a sample typed by hand than the remains of a real picture.
const MIN_HEAD_CHARS = 256;
const MIN_TAIL_CHARS = 1000;
const MAX_IMAGE_BYTES = 32 * 1024 * 1024;
const RASTER = /^data:image\/(png|jpe?g|gif|webp);base64,(.*)$/is;
const OPEN_HEAD = /(?:!\[[^\]\n]*\]\(<?|<img\b[^<>\n]*?\bsrc\s*=\s*["']?)(data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/]*={0,2})/gi;
// What may follow the payload of an image that is still closed.
const CLOSER = /^(?:>?(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'))?[ \t]*\)|["'])/;
const BASE64_RUN = /[A-Za-z0-9+/]+={0,2}/g;
const TAIL_CLOSER = /^(?:(?:[ \t]+"[^"\n]*")?\)|["'][^<>\n]*\/?>)/;

function decodeBytes(base64: string) {
  try {
    return Uint8Array.from(globalThis.atob(base64), character => character.charCodeAt(0));
  } catch {
    return null;
  }
}

// Some images display without a perfect ending, so those endings do not prove a cut.
function endsLikeWholeImage(bytes: Uint8Array, mimeType: string) {
  if (mimeType === 'image/gif') return bytes.at(-1) === 0;
  if (mimeType !== 'image/jpeg') return false;
  let end = bytes.length;
  while (end > 2 && bytes[end - 1] === 0) end -= 1;
  return bytes[end - 2] === 0xff && bytes[end - 1] === 0xd9;
}

/** True for raster data that starts as the declared format but is not a whole image. */
export function isDataImageResidue(destination: string) {
  const match = RASTER.exec(normalizeSafeMarkdownDataImageUrl(destination) ?? destination);
  if (!match) return false;
  const payload = match[2]!;
  if (payload.length < MIN_HEAD_CHARS || (payload.length / 4) * 3 > MAX_IMAGE_BYTES) return false;
  const mimeType = `image/${match[1]!.toLowerCase().replace('jpg', 'jpeg')}`;
  const head = decodeBytes(payload.slice(0, 64));
  if (!head || classifyAttachmentBytes(head) !== mimeType) return false;
  const bytes = decodeBytes(payload);
  return !bytes || (!isCompleteImage(bytes, mimeType) && !endsLikeWholeImage(bytes, mimeType));
}

const clip = (breakpoints: readonly number[], from: number, to: number) =>
  breakpoints.reduce((end, point) => point > from && point < end ? point : end, to);

// An image whose closing characters were lost with a removed part.
function openHeads(content: string, breakpoints: readonly number[]) {
  return [...content.matchAll(OPEN_HEAD)].flatMap((match): TextReplacement[] => {
    const from = match.index;
    const dataFrom = from + match[0].length - match[1]!.length;
    const matchedTo = from + match[0].length;
    const to = clip(breakpoints, dataFrom, matchedTo);
    if (to === matchedTo && CLOSER.test(content.slice(to, to + 512))) return [];
    return isDataImageResidue(content.slice(dataFrom, to))
      ? [{ from, to, text: UNIMPORTABLE_IMAGE_PLACEHOLDER }] : [];
  });
}

// PNG and JPEG end in fixed bytes, and padded base64 ends on a group boundary, so the last characters
// alone show that a run is the end of an image.
function endsImage(run: string) {
  const bytes = decodeBytes(run.slice(-24));
  if (!bytes || bytes.length < 12) return false;
  const ending = String.fromCharCode(...bytes.slice(-8));
  return ending === 'IEND\xae\x42\x60\x82' || (bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9);
}

// The rest of an image whose beginning was lost: no `data:` is left, only its ending and closer.
function looseTails(content: string, breakpoints: readonly number[]) {
  return [...content.matchAll(BASE64_RUN)].flatMap((match): TextReplacement[] => {
    if (match[0].length < MIN_TAIL_CHARS) return [];
    const end = match.index + match[0].length;
    const from = breakpoints.reduce((start, point) => point > start && point < end ? point : start, match.index);
    // A comma means the run still belongs to a `data:` address, handled as a whole image elsewhere.
    if (end - from < MIN_TAIL_CHARS || content[from - 1] === ',') return [];
    const closer = TAIL_CLOSER.exec(content.slice(end, end + 512));
    return closer && endsImage(content.slice(from, end))
      ? [{ from, to: end + closer[0].length, text: UNIMPORTABLE_IMAGE_PLACEHOLDER }] : [];
  });
}

/** Residue that Markdown no longer reads as an image. `breakpoints` mark where a part was removed. */
export function collectBrokenImageText(content: string, breakpoints: readonly number[] = []) {
  return [...openHeads(content, breakpoints), ...looseTails(content, breakpoints)];
}
