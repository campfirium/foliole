import { collectImageMatches, type MarkdownImageMatch } from '../../editor/model/markdownImageMatches';
import { collectMarkdownMathRanges } from '../../editor/model/markdownMathRanges';
import { createFormulaClozePresentationRegion, type FormulaClozePresentationRegion } from '../../formula-cloze/model/formulaCloze';
import { findFormulaClozeTarget, isSameFormulaText } from '../../formula-cloze/model/formulaClozeTarget';

import { getImageClozeLocator } from './imageCloze';

type AnchorLink = Parameters<typeof getImageClozeLocator>[0];

interface ClozeCard {
  anchorLink?: AnchorLink;
  content: string;
}

/** How a card answers: in its own pane as a whole, or on the question's image or formula, still covered or already open. */
export type ClozeAnswerPlacement = 'separate' | 'covered' | 'open';

/** The image or formula an answer repeats from its question. */
export interface RepeatedClozeVisual {
  formula?: FormulaClozePresentationRegion | undefined;
  imageKeys?: readonly string[] | undefined;
}

export interface RepeatedVisualRange {
  from: number;
  to: number;
  /** Line breaks still needed before text written after the visual stands in its own paragraph. */
  missingBreaks: number;
  ownLine: boolean;
}

// The saved display width is left out: resizing the question image does not make the answer a different picture.
function pictureKey(image: MarkdownImageMatch) {
  return JSON.stringify([image.attachmentId, image.alt, image.crop ?? null, image.focus ?? null, image.linkHref ?? null]);
}

export function listQuestionImageKeys(content: string, attachmentId: string) {
  return collectImageMatches(0, content).filter(image => image.attachmentId === attachmentId).map(pictureKey);
}

/** Whether the question still shows the asked image or formula, so opening its mask answers the card there. */
export function canRevealClozeInPlace(card: ClozeCard | null | undefined) {
  if (!card?.anchorLink) return false;
  const image = getImageClozeLocator(card.anchorLink);
  if (image) return listQuestionImageKeys(card.content, image.attachmentId).length > 0;
  const formula = createFormulaClozePresentationRegion(card.anchorLink);
  return formula !== null && findFormulaClozeTarget(formula, card.content) !== null;
}

function findRepeatedVisual(answer: string, visual: RepeatedClozeVisual) {
  const { formula, imageKeys } = visual;
  if (imageKeys?.length) return collectImageMatches(0, answer).find(image => imageKeys.includes(pictureKey(image)));
  return formula && collectMarkdownMathRanges(answer).find(range => isSameFormulaText(formula, range));
}

/** The repeated visual in an answer. One on lines of its own takes the blank lines after it along. */
export function findRepeatedVisualRange(answer: string, visual: RepeatedClozeVisual): RepeatedVisualRange | null {
  const match = findRepeatedVisual(answer, visual);
  if (!match) return null;
  const lineStart = match.from === 0 ? 0 : answer.lastIndexOf('\n', match.from - 1) + 1;
  const rest = answer.slice(match.to);
  const ownLine = !answer.slice(lineStart, match.from).trim() && /^[^\S\n]*(?:\n|$)/.test(rest);
  if (!ownLine) return { from: match.from, to: match.to, missingBreaks: 0, ownLine };
  const gap = /^\s*$|^\s*\n/.exec(rest)?.[0] ?? '';
  return { from: lineStart, to: match.to + gap.length, missingBreaks: Math.max(0, 3 - gap.split('\n').length), ownLine };
}
