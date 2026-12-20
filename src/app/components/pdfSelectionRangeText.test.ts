import { describe, expect, it } from 'vitest';

import { resolvePdfRangeText } from './pdfSelectionRangeText';

/** Mirrors the PDF.js text layer: one span per text run, followed by a `br` at each end of line. */
function readLines(...lines: string[]) {
  const layer = document.createElement('div');
  lines.forEach((line, index) => {
    const span = document.createElement('span');
    span.textContent = line;
    layer.append(span);
    if (index < lines.length - 1) {
      const lineBreak = document.createElement('br');
      lineBreak.setAttribute('role', 'presentation');
      layer.append(lineBreak);
    }
  });
  const range = document.createRange();
  range.selectNodeContents(layer);
  return resolvePdfRangeText(range);
}

describe('resolvePdfRangeText line breaks', () => {
  it.each([
    [['this paragraph starts', 'Left column'], 'this paragraph starts Left column'],
    [['this paragraph starts ', 'Left column'], 'this paragraph starts Left column'],
    [['this paragraph starts', ' Left column'], 'this paragraph starts Left column'],
    [['first', '', 'second'], 'first second'],
    [['one, two.', '“Three”'], 'one, two. “Three”'],
    [['한국어 문장', '다음 줄'], '한국어 문장 다음 줄']
  ])('separates the words of %j with a single space', (lines, expected) => {
    expect(readLines(...lines)).toBe(expected);
  });

  it.each([
    [['这是一段中', '文内容'], '这是一段中文内容'],
    [['日本語の文章', 'です。', '次の行'], '日本語の文章です。次の行'],
    [['コンピュー', 'ター'], 'コンピューター'],
    [['句子结束，', '下一行'], '句子结束，下一行'],
    [['使用', 'Foliole', '阅读'], '使用Foliole阅读']
  ])('joins the Chinese or Japanese lines %j without a space', (lines, expected) => {
    expect(readLines(...lines)).toBe(expected);
  });

  it.each([
    [['a well-', 'known fact'], 'a well-known fact'],
    [['an exam\u00ad', 'ple'], 'an example'],
    [['pages 10–', '20'], 'pages 10–20'],
    [['and then -', 'nothing'], 'and then - nothing']
  ])('keeps the end-of-line hyphen of %j as written', (lines, expected) => {
    expect(readLines(...lines)).toBe(expected);
  });

  it('adds nothing for a line break at either end of the selection', () => {
    expect(readLines('', 'only line', '')).toBe('only line');
  });
});
