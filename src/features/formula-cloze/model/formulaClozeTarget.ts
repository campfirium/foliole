import type { MarkdownMathRange } from '../../editor/model/markdownMathExtension';
import { collectMarkdownMathRanges } from '../../editor/model/markdownMathRanges';

import { buildFormulaOccurrenceKey, type FormulaClozePresentationRegion } from './formulaCloze';

type FormulaIdentity = Pick<FormulaClozePresentationRegion, 'display' | 'formulaSource' | 'occurrenceKey'>;

function normalizeFormulaText(value: string) {
  return value.replace(/\r\n/g, '\n').trim();
}

function getFormulaSourceTex(source: string) {
  const trimmed = source.trim();
  if (trimmed.startsWith('$$') && trimmed.endsWith('$$')) return normalizeFormulaText(trimmed.slice(2, -2));
  if (trimmed.startsWith('\\[') && trimmed.endsWith('\\]')) return normalizeFormulaText(trimmed.slice(2, -2));
  if (trimmed.startsWith('$') && trimmed.endsWith('$')) return normalizeFormulaText(trimmed.slice(1, -1));
  if (trimmed.startsWith('\\(') && trimmed.endsWith('\\)')) return normalizeFormulaText(trimmed.slice(2, -2));
  return normalizeFormulaText(trimmed);
}

export function isSameFormulaText(region: FormulaIdentity, range: Pick<MarkdownMathRange, 'display' | 'tex'>) {
  return region.display === range.display && getFormulaSourceTex(region.formulaSource) === normalizeFormulaText(range.tex);
}

/** The card's own copy of the asked formula. Trimming and later edits move it, so the closest copy stands for it. */
export function findFormulaClozeTarget(region: FormulaIdentity, content: string) {
  const matches = collectMarkdownMathRanges(content).filter(range => isSameFormulaText(region, range));
  const from = Number(region.occurrenceKey.split(':')[1]);
  return matches.reduce<MarkdownMathRange | null>((best, range) =>
    !best || Math.abs(range.from - from) < Math.abs(best.from - from) ? range : best, null);
}

/** Only a card that repeats the asked formula needs one copy singled out; null keeps matching by the formula's text. */
export function resolveFormulaClozeTargetKey(region: FormulaIdentity, content: string) {
  const tex = getFormulaSourceTex(region.formulaSource);
  const first = content.indexOf(tex);
  if (!tex || first < 0 || content.indexOf(tex, first + tex.length) < 0) return null;
  const target = findFormulaClozeTarget(region, content);
  return target && buildFormulaOccurrenceKey(target);
}
