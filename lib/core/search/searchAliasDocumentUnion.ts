import { normalizeSearchAlias, parseSearchAliasDocument } from './searchAliasDocument.js';

const spellings = (line: string) => line.split('|').map((part) => part.trim());
const isGroup = (line: string) => Boolean(line.trim()) && !line.trim().startsWith('#');

/**
 * Everything either document says: the base lines, then what only the other one has.
 * A spelling may belong to one line only, so groups that share one become a single line.
 */
export function unionSearchAliasDocuments(base: string, other: string) {
  const lines = parseSearchAliasDocument(base).text.split('\n');
  while (lines.length && !lines.at(-1)!.trim()) lines.pop();
  for (const line of parseSearchAliasDocument(other).text.split('\n')) {
    if (isGroup(line)) addGroup(lines, spellings(line));
    else if (line.trim() && !lines.some((kept) => kept.trim() === line.trim())) lines.push(line);
  }
  return parseSearchAliasDocument(lines.length ? `${lines.join('\n')}\n` : '').text;
}

function addGroup(lines: string[], added: string[]) {
  const keys = new Set(added.map(normalizeSearchAlias));
  const owners = lines.flatMap((line, index) =>
    isGroup(line) && spellings(line).some((part) => keys.has(normalizeSearchAlias(part))) ? [index] : []);
  const merged = new Map<string, string>();
  for (const part of [...owners.flatMap((index) => spellings(lines[index]!)), ...added]) {
    const key = normalizeSearchAlias(part);
    if (!merged.has(key)) merged.set(key, part);
  }
  const first = owners[0];
  if (first === undefined) {
    lines.push([...merged.values()].join(' | '));
    return;
  }
  const known = new Set(spellings(lines[first]!).map(normalizeSearchAlias));
  if (known.size === merged.size) return;
  lines[first] = [...merged.values()].join(' | ');
  for (const index of owners.slice(1).reverse()) lines.splice(index, 1);
}
