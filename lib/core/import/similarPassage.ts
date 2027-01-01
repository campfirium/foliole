import { toPassage, type BookPassage, type BookTextIndex } from './bookTextIndex.js';

/** Fewer characters are alike by chance too often; more would take too long to compare. */
const MIN_LENGTH = 12;
const MAX_LENGTH = 1500;
const MAX_DIFFERENCE = 0.15;

interface Ending {
  differences: number;
  from: number;
  to: number;
}

/** For every end in `text`, the closest match of `wanted` ending there and how many characters differ. */
function closestEndings(text: string, wanted: string, allowed: number) {
  let costs = Uint16Array.from({ length: wanted.length + 1 }, (_, row) => row);
  let starts = new Int32Array(wanted.length + 1);
  const endings: Ending[] = [];
  for (let column = 1; column <= text.length; column += 1) {
    const nextCosts = new Uint16Array(wanted.length + 1);
    const nextStarts = new Int32Array(wanted.length + 1);
    nextStarts[0] = column;
    for (let row = 1; row <= wanted.length; row += 1) {
      const replaced = costs[row - 1]! + (wanted[row - 1] === text[column - 1] ? 0 : 1);
      const added = costs[row]! + 1;
      const missing = nextCosts[row - 1]! + 1;
      const best = Math.min(replaced, added, missing);
      nextCosts[row] = best;
      nextStarts[row] = best === replaced ? starts[row - 1]! : best === added ? starts[row]! : nextStarts[row - 1]!;
    }
    costs = nextCosts;
    starts = nextStarts;
    if (costs[wanted.length]! <= allowed) endings.push({ differences: costs[wanted.length]!, from: starts[wanted.length]!, to: column });
  }
  return endings;
}

/**
 * The stretches of `text` worth comparing. Cut into one piece more than characters may differ,
 * a close enough text has at least one of its pieces unchanged.
 */
function likelyStretches(text: string, wanted: string, allowed: number) {
  const size = Math.floor(wanted.length / (allowed + 1));
  const stretches: Array<{ from: number; to: number }> = [];
  for (let piece = 0; piece <= allowed; piece += 1) {
    const offset = piece * size;
    const characters = wanted.slice(offset, offset + size);
    for (let at = text.indexOf(characters); at >= 0; at = text.indexOf(characters, at + 1)) {
      stretches.push({ from: Math.max(0, at - offset - allowed), to: Math.min(text.length, at - offset + wanted.length + allowed) });
    }
  }
  const merged: typeof stretches = [];
  for (const stretch of stretches.sort((left, right) => left.from - right.from)) {
    const last = merged.at(-1);
    if (last && stretch.from <= last.to) last.to = Math.max(last.to, stretch.to);
    else merged.push(stretch);
  }
  return merged;
}

/** The only passage starting between two positions that differs in no more than a few words, or null. */
export function findSimilarPassage(index: BookTextIndex, wanted: string, between: { from: number; to: number }): BookPassage | null {
  if (wanted.length < MIN_LENGTH || wanted.length > MAX_LENGTH) return null;
  const allowed = Math.floor(wanted.length * MAX_DIFFERENCE);
  const found: Array<Ending & { passage: BookPassage }> = [];
  for (const section of index.sections) {
    const from = Math.max(0, Math.floor(between.from) - section.start);
    const to = Math.min(section.text.length, Math.ceil(between.to) - section.start + wanted.length);
    if (from >= to) continue;
    const text = section.text.slice(from, to);
    for (const stretch of likelyStretches(text, wanted, allowed)) {
      const start = from + stretch.from;
      for (const ending of closestEndings(text.slice(stretch.from, stretch.to), wanted, allowed)) {
        if (ending.to <= ending.from) continue;
        found.push({ differences: ending.differences, from: section.start + start + ending.from, to: section.start + start + ending.to,
          passage: toPassage(section, start + ending.from, start + ending.to) });
      }
    }
  }
  const best = found.reduce<(typeof found)[number] | null>((left, right) => (left && left.differences <= right.differences ? left : right), null);
  if (!best) return null;
  return found.some((other) => other.from >= best.to || other.to <= best.from) ? null : best.passage;
}
