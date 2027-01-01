import { comparableText, findPassages, type BookPassage, type BookTextIndex } from './bookTextIndex.js';
import { findSimilarPassage } from './similarPassage.js';

export interface PlacementRequest {
  /** The device's own number for the place: a location or a page. Only its order and distances mean anything. */
  place: number | null;
  text: string;
}

export interface PlacementReference {
  place: number;
  position: number;
}

/** Below this many agreeing highlights the device's numbers say too little about the text. */
const MIN_REFERENCES = 3;
const MAX_OCCURRENCES = 200;
/** In the two books measured, an estimate was at most 430 characters off. */
const SCALES = { location: { near: 750, share: 0.1 }, page: { near: 2500, share: 0.2 } };

export type PlaceScale = keyof typeof SCALES;

/** The largest set of references whose order in the text is the order of their places. */
function agreeingReferences(references: PlacementReference[]) {
  const sorted = [...references].sort((left, right) => left.place - right.place || left.position - right.position);
  const previous = new Int32Array(sorted.length).fill(-1);
  const tails: number[] = [];
  sorted.forEach((reference, index) => {
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (sorted[tails[middle]!]!.position <= reference.position) low = middle + 1;
      else high = middle;
    }
    previous[index] = low > 0 ? tails[low - 1]! : -1;
    tails[low] = index;
  });
  const agreeing: PlacementReference[] = [];
  for (let index = tails.at(-1) ?? -1; index >= 0; index = previous[index]!) agreeing.unshift(sorted[index]!);
  return agreeing.length >= MIN_REFERENCES && agreeing.length * 2 > sorted.length ? agreeing : [];
}

function neighbours(references: PlacementReference[], place: number) {
  return { after: references.find((item) => item.place >= place), before: references.filter((item) => item.place <= place).at(-1) };
}

/** Where a place should be, by proportion between the references around it; null with none on one side. */
function estimate(references: PlacementReference[], place: number, scale: PlaceScale) {
  const { after, before } = neighbours(references, place);
  if (!after || !before) return null;
  const distance = after.position - before.position;
  const share = after.place === before.place ? 0.5 : (place - before.place) / (after.place - before.place);
  return { position: before.position + distance * share, reach: Math.max(SCALES[scale].near, distance * SCALES[scale].share) };
}

function contradictsOrder(references: PlacementReference[], place: number, position: number, scale: PlaceScale) {
  const { after, before } = neighbours(references, place);
  const { near } = SCALES[scale];
  return Boolean((before && position < before.position - near) || (after && position > after.position + near));
}

/** The one occurrence near the estimate, as long as no other one could be meant as well. */
function nearestPassage(passages: BookPassage[], expected: { position: number; reach: number }) {
  const sorted = passages.map((passage) => ({ distance: Math.abs(passage.position - expected.position), passage }))
    .sort((left, right) => left.distance - right.distance);
  const [nearest, next] = sorted;
  if (!nearest || nearest.distance > expected.reach) return null;
  return next && next.distance - nearest.distance < expected.reach * 2 ? null : nearest.passage;
}

/**
 * Finds each text in the whole book. A text that occurs once is placed there; the device's places then settle
 * texts that occur several times, find slightly different ones, and reject what is clearly out of order.
 */
export function placeInBook(index: BookTextIndex, requests: PlacementRequest[], input: {
  known: PlacementReference[];
  scale: PlaceScale;
}): Array<BookPassage | null> {
  const texts = requests.map(({ text }) => comparableText(text));
  const occurrences = findPassages(index, texts, MAX_OCCURRENCES);
  const unique = requests.flatMap(({ place }, at) => (
    place !== null && occurrences[at]!.length === 1 ? [{ place, position: occurrences[at]![0]!.position }] : []));
  const references = agreeingReferences([...input.known, ...unique]);
  return requests.map(({ place }, at) => {
    const passages = occurrences[at]!;
    if (passages.length === 1) {
      return place !== null && contradictsOrder(references, place, passages[0]!.position, input.scale) ? null : passages[0]!;
    }
    const expected = place === null ? null : estimate(references, place, input.scale);
    if (!expected || passages.length >= MAX_OCCURRENCES) return null;
    if (passages.length > 1) return nearestPassage(passages, expected);
    return findSimilarPassage(index, texts[at]!, { from: expected.position - expected.reach, to: expected.position + expected.reach });
  });
}
