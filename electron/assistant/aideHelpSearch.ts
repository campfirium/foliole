import type { NativeAssistantHelpLabels } from '../../lib/platform/nativeAssistantContract.js';

export interface AideHelpEntry {
  group: string;
  id: string;
  keywords: string;
  /** States the rules behind a feature; without it the entry is a guide to using one. */
  kind?: 'rule';
  platforms: 'all' | 'desktop' | 'mobile';
  related?: string[];
  status?: 'preview';
  text: string;
  title: string;
}

export interface AideHelpMatch {
  availability: string;
  id: string;
  kind: 'guide' | 'rule';
  related?: { id: string; title: string }[];
  text: string;
  title: string;
}

export type AideHelpSearchResult =
  | { kind: 'matches'; matches: AideHelpMatch[] }
  | { kind: 'titles'; titles: Record<string, string[]> };

const MAX_MATCHES = 3;
const MAX_WEAK_GROUPS = 2;
const FIELD_WEIGHTS = { keywords: 4, labels: 3, text: 1, title: 6 } as const;
/** Below this share of the query's words, the best entry is likely about something else. */
const STRONG_COVERAGE = 0.5;
/** A further entry is worth its length only when it answers nearly as well as the best one. */
const RELATED_SCORE = 0.55;
const LABEL_REF = /\[\[([^\]]+)\]\]/gu;
const STOP_WORDS = new Set((
  'a about an and any app are as at be by can do does feature foliole for from get have how i in into is it its me my '
  + 'of on or please set setting settings so that the then there this to use using way what when where which why with you your'
).split(' '));

type Field = keyof typeof FIELD_WEIGHTS;
type IndexedEntry = { entry: AideHelpEntry; localized: string[]; words: Record<Field, Set<string>> };

/** Finds the entries that answer a question about Foliole itself; without a good one, only related titles. */
export function searchAideHelp(
  entries: readonly AideHelpEntry[],
  query: string,
  labels: NativeAssistantHelpLabels = {}
): AideHelpSearchResult {
  const requested = entries.find(({ id }) => id === query.trim());
  if (requested) return { kind: 'matches', matches: [toMatch(requested, entries, labels)] };
  const indexed = entries.map((entry) => indexEntry(entry, labels));
  const words = [...new Set(splitWords(query))];
  const weights = words.map((word) => ({ weight: wordWeight(indexed, word), word }));
  const total = weights.reduce((sum, { weight }) => sum + weight, 0);
  const ranked = indexed.map((item) => {
    const named = item.localized.filter((label) => query.toLowerCase().includes(label)).length;
    let covered = 0;
    let score = named * FIELD_WEIGHTS.title;
    for (const { weight, word } of weights) {
      const field = strongestField(item, word);
      if (!field) continue;
      covered += weight;
      score += weight * FIELD_WEIGHTS[field];
    }
    return { entry: item.entry, score, strong: named > 0 || (total > 0 && covered / total >= STRONG_COVERAGE) };
  }).filter(({ score }) => score > 0).sort((left, right) => right.score - left.score);
  const best = ranked.find(({ strong }) => strong);
  if (!best) return { kind: 'titles', titles: listTitles(entries, ranked.map(({ entry }) => entry.group)) };
  const matches = ranked
    .filter(({ score, strong }) => strong && score >= best.score * RELATED_SCORE)
    .slice(0, MAX_MATCHES)
    .map(({ entry }) => toMatch(entry, entries, labels));
  return { kind: 'matches', matches };
}

function indexEntry(entry: AideHelpEntry, labels: NativeAssistantHelpLabels): IndexedEntry {
  const used = [...entry.text.matchAll(LABEL_REF)].flatMap((match) => labels[match[1] ?? ''] ?? []);
  return {
    entry,
    // Names without spaces between words, such as Chinese ones, are looked up whole inside the query.
    localized: used.map(({ current }) => current.toLowerCase()).filter((label) => /[^\p{ASCII}]/u.test(label) && label.length > 1),
    words: {
      keywords: new Set(splitWords(entry.keywords)),
      labels: new Set(used.flatMap(({ current, english }) => [...splitWords(english), ...splitWords(current)])),
      text: new Set(splitWords(entry.text.replace(LABEL_REF, ' '))),
      title: new Set(splitWords(entry.title))
    }
  };
}

function splitWords(text: string) {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !STOP_WORDS.has(word)).map(stem);
}

function stem(word: string) {
  if (word.length > 5 && word.endsWith('ing')) return trimDouble(word.slice(0, -3));
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith('ed')) return trimDouble(word.slice(0, -2));
  const singular = word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
  return singular.length > 4 && singular.endsWith('e') ? singular.slice(0, -1) : singular;
}

function trimDouble(word: string) {
  return /([b-df-hj-np-tv-z])\1$/u.test(word) && !/(ll|ss)$/u.test(word) ? word.slice(0, -1) : word;
}

/** Words most entries use say little; a word no entry uses weighs most, since it may name a feature Foliole lacks. */
function wordWeight(indexed: readonly IndexedEntry[], word: string) {
  const uses = indexed.filter((item) => strongestField(item, word)).length;
  return Math.log(1 + indexed.length / (1 + uses));
}

function strongestField(item: IndexedEntry, word: string): Field | null {
  if (item.words.title.has(word)) return 'title';
  if (item.words.keywords.has(word)) return 'keywords';
  if (item.words.labels.has(word)) return 'labels';
  return item.words.text.has(word) ? 'text' : null;
}

function listTitles(entries: readonly AideHelpEntry[], rankedGroups: readonly string[]) {
  const related = [...new Set(rankedGroups)].slice(0, MAX_WEAK_GROUPS);
  const groups = related.length ? related : [...new Set(entries.map(({ group }) => group))];
  return Object.fromEntries(groups.map((group) =>
    [group, entries.filter((entry) => entry.group === group).map(({ title }) => title)]));
}

function toMatch(entry: AideHelpEntry, entries: readonly AideHelpEntry[], labels: NativeAssistantHelpLabels): AideHelpMatch {
  const place = { all: 'Computer and phone', desktop: 'Computer only', mobile: 'Phone only' }[entry.platforms];
  const related = (entry.related ?? []).flatMap((id) => entries.find((other) => other.id === id) ?? [])
    .map(({ id, title }) => ({ id, title }));
  return {
    availability: entry.status === 'preview' ? `${place}; preview, may still change` : place,
    id: entry.id,
    kind: entry.kind ?? 'guide',
    ...(related.length ? { related } : {}),
    text: entry.text.replace(LABEL_REF, (_, ref: string) => `“${labels[ref]?.current ?? ref.replace(/^\w+:/u, '')}”`),
    title: entry.title
  };
}
