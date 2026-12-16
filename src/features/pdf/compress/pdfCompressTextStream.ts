const DELIMITERS = new Set(['(', ')', '<', '>', '[', ']', '{', '}', '/', '%']);
const TEXT_SHOW_OPS = new Set(['Tj', 'TJ', "'", '"']);

export function isPdfSpace(char: string) {
  return char === ' ' || char === '\n' || char === '\r' || char === '\t' || char === '\f' || char === '\0';
}

/** Skips a literal string starting at `start` (an opening parenthesis), honouring nesting and escapes. */
export function skipPdfString(text: string, start: number) {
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
export function skipPdfInlineImage(text: string, start: number) {
  const end = /\sEI(?=[\s]|$)/g;
  end.lastIndex = start;
  const match = end.exec(text);
  return match ? match.index + match[0].length : text.length;
}

export interface TextStreamScanResult {
  hasText: boolean;
  hadInvisibleText: boolean;
  rewritten: string | null;
}

/**
 * Tokenizes a PDF content stream to detect text-showing operators and invisible OCR rendering mode (`3 Tr`)
 * without touching literal strings, comments or inline images.
 */
export function scanTextStream(content: string, reveal: boolean): TextStreamScanResult {
  let hasText = false;
  let hadInvisibleText = false;
  const edits: Array<{ end: number; start: number }> = [];
  let prevNum: { end: number; start: number; value: string } | null = null;
  let index = 0;

  while (index < content.length) {
    const char = content[index]!;
    if (isPdfSpace(char)) { index += 1; continue; }
    if (char === '%') {
      while (index < content.length && content[index] !== '\n' && content[index] !== '\r') index += 1;
      continue;
    }
    if (char === '(') { index = skipPdfString(content, index); prevNum = null; continue; }
    if (char === '<' || char === '>' || char === '[' || char === ']' || char === '{' || char === '}') {
      if (char === '<' && content[index + 1] !== '<') {
        const close = content.indexOf('>', index);
        index = close < 0 ? content.length : close + 1;
      } else {
        index += content[index + 1] === char && (char === '<' || char === '>') ? 2 : 1;
      }
      prevNum = null;
      continue;
    }
    const start = index;
    let end = index + 1;
    while (end < content.length && !isPdfSpace(content[end]!) && !DELIMITERS.has(content[end]!)) end += 1;
    const token = content.slice(start, end);
    index = end;

    if (/^[+-]?(\d|\.\d)/.test(token)) {
      prevNum = { end, start, value: token };
      continue;
    }
    if (char === '/') { prevNum = null; continue; }
    if (TEXT_SHOW_OPS.has(token)) {
      hasText = true;
    } else if (token === 'Tr' && prevNum?.value === '3') {
      hadInvisibleText = true;
      if (reveal) edits.push({ end: prevNum.end, start: prevNum.start });
    } else if (token === 'ID') {
      index = skipPdfInlineImage(content, index);
    }
    prevNum = null;
  }

  if (!reveal || edits.length === 0) return { hadInvisibleText, hasText, rewritten: null };
  let out = '';
  let cursor = 0;
  for (const edit of edits) {
    out += `${content.slice(cursor, edit.start)}0`;
    cursor = edit.end;
  }
  out += content.slice(cursor);
  return { hadInvisibleText, hasText, rewritten: out };
}
