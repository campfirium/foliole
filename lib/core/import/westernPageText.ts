import { analyse } from 'chardet';

/**
 * Old Western pages often declare no encoding, and their few accented letters give the detector too little to be
 * sure. This reads such a page as windows-1252, which browsers use for ISO-8859-1 too, only while its bytes look
 * like nothing else: multi-byte and non-Latin scripts put their high bytes side by side.
 */

const NO_BREAK_SPACE = 0xa0;
/** Bytes windows-1252 leaves unassigned; Shift_JIS writes its punctuation with 0x81. */
const UNASSIGNED = new Set([0x81, 0x8d, 0x8f, 0x90, 0x9d]);
/** A florin sign in Western text, and the lead byte of Shift_JIS katakana. */
const SHIFT_JIS_KATAKANA_LEAD = 0x83;
/** Symbols in windows-1252 that are letters such as ł, ż, ž or ť in Central European encodings. */
const CENTRAL_EUROPEAN_LETTERS = new Set([0x9f, 0xa1, 0xa3, 0xa5, 0xa6, 0xaf, 0xb1, 0xb3, 0xb5, 0xb9, 0xbb, 0xbe, 0xbf]);
/** Quotes, dashes and the ellipsis, which in Western text often touch an accented letter: l’été, «état». */
const PUNCTUATION = new Set([0x85, 0x91, 0x92, 0x93, 0x94, 0x96, 0x97, 0xab, 0xbb]);
/** How much of the non-ASCII text may sit side by side in a way Western words do not. */
const MAX_CROWDED_SHARE = 0.1;
const WESTERN_DETECTIONS = new Set(['ISO-8859-1', 'windows-1252']);
/** Latin alphabets whose letters windows-1252 would show as other letters. */
const OTHER_LATIN_DETECTIONS = new Set(['ISO-8859-2', 'windows-1250', 'ISO-8859-9', 'windows-1254']);
const SAMPLE_REACH = 60;
const SAMPLE_MAX_BYTES = 16 * 1024;

function isAsciiLetter(byte: number | undefined) {
  return byte !== undefined && ((byte >= 0x41 && byte <= 0x5a) || (byte >= 0x61 && byte <= 0x7a));
}

/** An ASCII letter, or a byte that is an accented letter in Latin encodings. */
function isLetter(byte: number | undefined) {
  return isAsciiLetter(byte) || (byte !== undefined && byte >= 0xc0);
}

/** A non-ASCII byte that stands for part of a word or a symbol, so not a space or punctuation. */
function isHighText(byte: number | undefined) {
  return byte !== undefined && byte >= 0x80 && byte !== NO_BREAK_SPACE && !PUNCTUATION.has(byte);
}

/** Two accented letters inside a word, such as öß or éé; anything else in a row is another script's habit. */
function isWordPair(bytes: Uint8Array, start: number, end: number) {
  return end - start === 2 && bytes[start]! >= 0xc0 && bytes[start + 1]! >= 0xc0 &&
    (isAsciiLetter(bytes[start - 1]) || isAsciiLetter(bytes[end]));
}

/**
 * The text around the non-ASCII characters. The detector judges the language by this alone: over a whole page,
 * markup and code listings outweigh the few words that tell Czech or Turkish from English.
 */
function textAroundNonAscii(bytes: Uint8Array) {
  const sample: number[] = [];
  let taken = 0;
  for (let index = 0; index < bytes.length && sample.length < SAMPLE_MAX_BYTES; index += 1) {
    if (!isHighText(bytes[index])) continue;
    const start = Math.max(taken, index - SAMPLE_REACH);
    taken = Math.min(bytes.length, index + SAMPLE_REACH);
    if (start < taken) sample.push(...bytes.subarray(start, taken), 0x20);
  }
  const text = String.fromCharCode(...sample).replace(/<[^<>]*>/g, ' ');
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

/** Whether the words read at least as much like Central European or Turkish text as like Western text. */
function looksLikeOtherLatin(bytes: Uint8Array) {
  const candidates = analyse(textAroundNonAscii(bytes));
  const best = (names: Set<string>) => candidates.find((candidate) => names.has(candidate.name))?.confidence ?? 0;
  const other = best(OTHER_LATIN_DETECTIONS);
  return other > 0 && other >= best(WESTERN_DETECTIONS);
}

/** Null when the bytes could be something other than Western text. */
export function readUndeclaredWesternPage(bytes: Uint8Array): string | null {
  let high = 0;
  let crowded = 0;
  let runStart = -1;
  for (let index = 0; index <= bytes.length; index += 1) {
    const byte = bytes[index];
    if (byte !== undefined && byte >= 0x80 && byte !== NO_BREAK_SPACE) {
      if (UNASSIGNED.has(byte) || byte === SHIFT_JIS_KATAKANA_LEAD) return null;
      if (CENTRAL_EUROPEAN_LETTERS.has(byte) && isLetter(bytes[index - 1]) && isLetter(bytes[index + 1])) return null;
    }
    if (isHighText(byte)) {
      high += 1;
      if (runStart < 0) runStart = index;
    } else if (runStart >= 0) {
      if (index - runStart > 1 && !isWordPair(bytes, runStart, index)) crowded += index - runStart;
      runStart = -1;
    }
  }
  if (crowded > high * MAX_CROWDED_SHARE) return null;
  // A page whose only non-ASCII bytes are spaces and punctuation reads the same in every Latin encoding.
  if (high > 0 && (!WESTERN_DETECTIONS.has(analyse(bytes)[0]?.name ?? '') ||
      looksLikeOtherLatin(bytes))) return null;
  return new TextDecoder('windows-1252').decode(bytes);
}
