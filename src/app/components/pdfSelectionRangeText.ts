const INVISIBLE_PDF_TEXT_PATTERN = /[\u00ad\u200b-\u200d\u2060\ufeff]/g;

function removeUnsupportedControls(value: string) {
  return Array.from(value).filter((character) => {
    const code = character.charCodeAt(0);
    return code !== 0x7f && (code > 0x1f || code === 0x09 || code === 0x0a);
  }).join('');
}

export function normalizePdfRangeText(value: string | null | undefined) {
  return removeUnsupportedControls((value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(INVISIBLE_PDF_TEXT_PATTERN, ''))
    .trim();
}

// Scripts that run words together, plus the CJK and full-width punctuation set among them.
const UNSPACED_CHARACTER = '[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Bopomofo}' +
  '\\p{Script=Thai}\\p{Script=Lao}\\p{Script=Khmer}\\p{Script=Myanmar}\\u3000-\\u303f\\u30a0-\\u30ff\\uff00-\\uff60]';
const ENDS_UNSPACED = new RegExp(`${UNSPACED_CHARACTER}$`, 'u');
const STARTS_UNSPACED = new RegExp(`^${UNSPACED_CHARACTER}`, 'u');
// A hyphen or dash attached to the word before it; it stays as written and the next line follows directly.
const ENDS_WITH_ATTACHED_HYPHEN = /\S[-\u00ad\u2010\u2011\u2013\u2014]$/;

function needsSpaceAtLineBreak(before: string, after: string) {
  return before !== '' && !/\s$/.test(before) && !/^\s/.test(after) &&
    !ENDS_WITH_ATTACHED_HYPHEN.test(before) && !ENDS_UNSPACED.test(before) && !STARTS_UNSPACED.test(after);
}

/** The PDF.js text layer marks the end of a line with a `br`, which `textContent` drops. */
function readTextWithLineBreaks(fragment: DocumentFragment) {
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let text = '';
  let lineBroken = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof HTMLBRElement) lineBroken = true;
    if (!(node instanceof Text) || !node.data) continue;
    if (lineBroken && needsSpaceAtLineBreak(text, node.data)) text += ' ';
    lineBroken = false;
    text += node.data;
  }
  return text;
}

export function resolvePdfRangeText(range: Range) {
  return normalizePdfRangeText(readTextWithLineBreaks(range.cloneContents()));
}
