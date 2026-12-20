import { collectImageMatches, type MarkdownImageMatch } from '../../editor/model/markdownImageMatches';
import { getFormulaClozeLocator } from '../../formula-cloze/model/formulaCloze';

import { getImageClozeLocator } from './imageCloze';

interface ClozeCard {
  anchorLink?: { id: string; kind: string; locator?: unknown } | null | undefined;
  content: string;
  reveal?: string | null | undefined;
}

// The saved display width is left out: resizing the question image does not make the answer a different picture.
function pictureKey(image: MarkdownImageMatch) {
  return JSON.stringify([image.attachmentId, image.alt, image.crop ?? null, image.focus ?? null, image.linkHref ?? null]);
}

function isQuestionImage(content: string, answer: string, attachmentId: string) {
  const [image, ...others] = collectImageMatches(0, answer);
  if (!image || others.length > 0 || image.attachmentId !== attachmentId || image.from !== 0 || image.to !== answer.length) return false;
  return content.includes(answer) ||
    collectImageMatches(0, content).some(candidate => pictureKey(candidate) === pictureKey(image));
}

/**
 * Whether the answer only repeats the question's own image or formula, so opening the mask shows all of it.
 * An answer the user has written to still needs its own pane.
 */
export function canRevealClozeInPlace(card: ClozeCard | null | undefined) {
  const answer = card?.reveal?.trim();
  if (!card || !answer) return false;
  const image = getImageClozeLocator(card.anchorLink as Parameters<typeof getImageClozeLocator>[0]);
  if (image) return isQuestionImage(card.content, answer, image.attachmentId);
  const formula = getFormulaClozeLocator(card.anchorLink);
  return formula !== null && answer === formula.formulaSource.trim() && card.content.includes(answer);
}
