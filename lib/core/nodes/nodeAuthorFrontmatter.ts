import { readLeadingFrontmatterLines } from '../markdown/leadingFrontmatter.js';

const FRONTMATTER_KEY_VALUE_PATTERN = /^([^:#\s][^:]*?)(\s*:\s*)(.*)$/;
const FRONTMATTER_LIST_ITEM_PATTERN = /^(\s*)-\s+(.*)$/;
const WIKILINK_WRAPPER_PATTERN = /\[\[([^\]]+)\]\]/g;

function stripWrappingQuotes(value: string) {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

function normalizeAuthorValue(value: string) {
  return stripWrappingQuotes(value).replace(WIKILINK_WRAPPER_PATTERN, '$1').trim().replace(/\s+/g, ' ');
}

export function readNodeAuthorText(content: string) {
  const values: string[] = [];
  let currentKey = '';
  for (const line of readLeadingFrontmatterLines(content)) {
    const keyMatch = line.match(FRONTMATTER_KEY_VALUE_PATTERN);
    if (keyMatch) {
      currentKey = keyMatch[1]?.trim().toLocaleLowerCase() ?? '';
      if (currentKey === 'author') {
        const value = normalizeAuthorValue(keyMatch[3] ?? '');
        if (value) values.push(value);
      }
      continue;
    }
    const listMatch = line.match(FRONTMATTER_LIST_ITEM_PATTERN);
    if (listMatch && currentKey === 'author') {
      const value = normalizeAuthorValue(listMatch[2] ?? '');
      if (value) values.push(value);
    }
  }
  return values.length > 0 ? values.join(', ') : null;
}
