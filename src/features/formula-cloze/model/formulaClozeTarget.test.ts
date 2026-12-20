import { expect, it } from 'vitest';

import { buildFormulaClozeSourcePayload, buildFormulaOccurrenceKey } from './formulaCloze';
import { findFormulaClozeTarget, resolveFormulaClozeTargetKey } from './formulaClozeTarget';

const formula = '$x+1$';

function regionAt(content: string, from: number) {
  return { display: 'inline' as const, formulaSource: formula,
    occurrenceKey: buildFormulaOccurrenceKey({ display: 'inline', from, to: from + formula.length, tex: content.slice(from + 1, from + formula.length - 1) }) };
}

it('keeps the whole passage in the question and the formula alone as the answer', () => {
  const content = `\n\nBefore ${formula} after\n`;
  const from = content.indexOf(formula);
  expect(buildFormulaClozeSourcePayload(content, { from, to: from + formula.length }))
    .toEqual({ promptContent: `Before ${formula} after`, revealContent: formula });
});

it('finds the asked copy of a repeated formula after the question was trimmed', () => {
  const content = `\n\nFirst ${formula}, then ${formula}.`;
  const card = content.trim();
  const second = card.lastIndexOf(formula);
  const region = regionAt(content, content.lastIndexOf(formula));
  expect(findFormulaClozeTarget(region, card)?.from).toBe(second);
  expect(resolveFormulaClozeTargetKey(region, card)).toBe(regionAt(card, second).occurrenceKey);
});

it('keeps matching by text where the formula appears once, as on cards made before', () => {
  const region = regionAt(`Before ${formula}`, 7);
  expect(resolveFormulaClozeTargetKey(region, formula)).toBeNull();
  expect(resolveFormulaClozeTargetKey(region, 'No formula here')).toBeNull();
  expect(findFormulaClozeTarget(region, formula)?.from).toBe(0);
});
