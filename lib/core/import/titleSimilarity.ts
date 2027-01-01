/** Leaves out what shops add in brackets, and how a title happens to be spaced, cased or punctuated. */
export function comparableTitle(title: string) {
  const plain = (value: string) => value.toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, '');
  const normalized = title.normalize('NFKC');
  return plain(normalized.replace(/\([^()]*\)|\[[^[\]]*\]|【[^【】]*】/gu, ' ')) || plain(normalized);
}

function pairsOf(text: string) {
  const pairs = new Set<string>();
  const characters = [...text];
  for (let index = 1; index < characters.length; index += 1) pairs.add(`${characters[index - 1]}${characters[index]}`);
  return pairs;
}

/** From 0 for nothing in common to 1 for the same title; only good for putting the likelier one first. */
export function titleSimilarity(left: string, right: string) {
  const [first, second] = [comparableTitle(left), comparableTitle(right)];
  if (!first || !second) return 0;
  if (first === second) return 1;
  const [longer, shorter] = first.length > second.length ? [first, second] : [second, first];
  if (shorter.length > 1 && longer.startsWith(shorter)) return 0.9;
  const [pairs, others] = [pairsOf(first), pairsOf(second)];
  const shared = [...pairs].filter((pair) => others.has(pair)).length;
  return pairs.size + others.size === 0 ? 0 : 0.9 * 2 * shared / (pairs.size + others.size);
}
