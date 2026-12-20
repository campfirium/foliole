import { collectMarkdownInlineRanges } from './markdownInlineProjection';

export interface StrongSpan {
  contentFrom: number;
  contentTo: number;
  from: number;
  marker: string;
  to: number;
}

/** Bold spans of one line whose opening and closing markers match. */
export function collectStrongSpans(lineText: string, lineFrom: number): StrongSpan[] {
  if (!lineText.includes('**') && !lineText.includes('__')) return [];
  return collectMarkdownInlineRanges(lineText, lineFrom).flatMap((range) => {
    if (range.kind !== 'strong' || range.contentTo <= range.contentFrom) return [];
    const marker = lineText.slice(range.from - lineFrom, range.contentFrom - lineFrom);
    const closing = lineText.slice(range.contentTo - lineFrom, range.to - lineFrom);
    if (marker !== closing || (marker !== '**' && marker !== '__')) return [];
    return [{ contentFrom: range.contentFrom, contentTo: range.contentTo, from: range.from, marker, to: range.to }];
  });
}
