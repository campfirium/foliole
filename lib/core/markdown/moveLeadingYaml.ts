/**
 * Moves YAML that the user typed or pasted at the top of a body into the node's own field.
 * Only a closed block at offset 0 that parses strictly as a key-value mapping moves; anything else
 * (broken YAML, two horizontal rules around prose) stays in the body.
 */
import { isMap, isScalar, parseDocument } from 'yaml';

import { findLeadingFrontmatter, NODE_FRONTMATTER_MAX_BYTES, splitLeadingFrontmatter } from './leadingFrontmatter.js';

interface TopLevelEntry {
  key: string;
  /** Source of the pair, from its key up to the next key. */
  text: string;
}

interface TopLevelMapping {
  entries: TopLevelEntry[];
  preamble: string;
}

function readMapping(yaml: string): TopLevelMapping | null {
  const document = parseDocument(yaml, { logLevel: 'silent', strict: true, uniqueKeys: true });
  if (document.errors.length > 0) return null;
  if (document.contents === null) return { entries: [], preamble: yaml };
  if (!isMap(document.contents) || document.contents.flow) return null;
  const starts: Array<{ from: number; key: string }> = [];
  for (const pair of document.contents.items) {
    if (!isScalar(pair.key) || !pair.key.range) return null;
    starts.push({ from: pair.key.range[0], key: String(pair.key.value) });
  }
  return {
    entries: starts.map(({ from, key }, index) => ({ key, text: yaml.slice(from, starts[index + 1]?.from ?? yaml.length) })),
    preamble: yaml.slice(0, starts[0]?.from ?? yaml.length)
  };
}

/** The closed block at offset 0, or nothing; a visit that leaves it as it found it moves nothing. */
export function leadingBlock(content: string) {
  const block = findLeadingFrontmatter(content);
  return block ? content.slice(0, block.bodyStart) : '';
}

function withoutTrailingNewlines(value: string) {
  return value.replace(/(?:\r?\n)+$/u, '');
}

/** Blank and comment lines that follow a pair belong to the document layout, not to the replaced value. */
function trailingLayout(text: string) {
  return /(?:\r?\n(?:#[^\r\n]*)?)*$/u.exec(withoutTrailingNewlines(text))?.[0] ?? '';
}

/** Key-level write into an existing field: incoming keys override, every other key keeps its source text. */
function mergeField(field: string, incomingYaml: string): string | null {
  const parts = splitLeadingFrontmatter(field);
  const existing = parts && readMapping(parts.frontmatter);
  const incoming = readMapping(incomingYaml.replace(/\r?\n/gu, parts?.newline ?? '\n'));
  if (!parts || !existing || !incoming || incoming.entries.length === 0) return null;
  const overrides = new Map(incoming.entries.map((entry) => [entry.key, withoutTrailingNewlines(entry.text)]));
  const kept = existing.entries.map((entry) => {
    const next = overrides.get(entry.key);
    overrides.delete(entry.key);
    return next === undefined ? withoutTrailingNewlines(entry.text) : `${next}${trailingLayout(entry.text)}`;
  });
  const yaml = [withoutTrailingNewlines(existing.preamble), ...kept,
    withoutTrailingNewlines(incoming.preamble), ...overrides.values()].filter(Boolean).join(parts.newline);
  if (!readMapping(yaml)) return null;
  const closingNewline = parts.closingNewline || parts.newline;
  return `${parts.openingLine}${parts.newline}${yaml}${parts.newline}${parts.closingLine}${closingNewline}`;
}

/** Top-level keys by line: source frontmatter such as Readwise's is often not strict YAML. */
function readKeyLines(yaml: string): TopLevelMapping {
  const entries: Array<{ key: string; lines: string[] }> = [];
  const preamble: string[] = [];
  for (const line of yaml.split(/\r?\n/u)) {
    const key = /^([^\s#-][^:]*):(?:\s|$)/u.exec(line)?.[1];
    if (key !== undefined) entries.push({ key, lines: [line] });
    else (entries.at(-1)?.lines ?? preamble).push(line);
  }
  return {
    entries: entries.map(({ key, lines }) => ({ key, text: lines.join('\n').replace(/\n+$/u, '') })),
    preamble: preamble.join('\n')
  };
}

/**
 * The field to store when a source refreshes an existing node: the source's keys override,
 * keys the user added stay. A field that would outgrow the limit is kept as it is.
 */
export function mergeSourceFrontmatter(existing: string | null, incoming: string): string {
  if (!existing) return incoming;
  const parts = splitLeadingFrontmatter(existing);
  const source = splitLeadingFrontmatter(incoming);
  if (!parts || !source) return existing;
  const stored = readKeyLines(parts.frontmatter);
  const overrides = new Map(readKeyLines(source.frontmatter).entries.map((entry) => [entry.key, entry.text]));
  if (overrides.size === 0) return existing;
  const replaced = new Set<string>();
  const kept = stored.entries.flatMap(({ key, text }) => {
    if (replaced.has(key)) return [];
    const next = overrides.get(key);
    if (next === undefined) return [text];
    overrides.delete(key);
    replaced.add(key);
    return [next];
  });
  const yaml = [stored.preamble, ...kept, ...overrides.values()].filter(Boolean).join('\n').replace(/\n/gu, parts.newline);
  const next = `${parts.openingLine}${parts.newline}${yaml}${parts.newline}${parts.closingLine}${parts.closingNewline || parts.newline}`;
  return new TextEncoder().encode(next).length <= NODE_FRONTMATTER_MAX_BYTES ? next : existing;
}

export function moveLeadingYamlIntoFrontmatter(
  content: string,
  frontmatter: string | null
): { content: string; frontmatter: string } | null {
  const block = findLeadingFrontmatter(content);
  if (!block || block.empty) return null;
  const incoming = readMapping(block.frontmatter);
  if (!incoming || incoming.entries.length === 0) return null;
  const next = frontmatter ? mergeField(frontmatter, block.frontmatter) : content.slice(0, block.bodyStart);
  if (next === null || new TextEncoder().encode(next).length > NODE_FRONTMATTER_MAX_BYTES) return null;
  return { content: content.slice(block.bodyStart), frontmatter: next };
}
