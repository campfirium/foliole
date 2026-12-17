import { isMap, isNode, isScalar, parseDocument, stringify, type Pair, type YAMLMap } from 'yaml';

import { splitLeadingFrontmatter } from '../markdown/leadingFrontmatter.js';

export const PUBLISH_SCHEMA_VERSION = 1;

type ErrorFactory = (message: string) => Error;

export interface MarkdownFrontmatterParts {
  body: string;
  closingLine?: string;
  closingNewline: string;
  frontmatter: string | null;
  newline: string;
  openingLine?: string;
}

export function splitMarkdownFrontmatter(content: string, createError: ErrorFactory): MarkdownFrontmatterParts {
  const block = splitLeadingFrontmatter(content);
  if (!block) {
    if (/^---\r?\n/u.test(content)) throw createError('Topic frontmatter is not closed.');
    return { body: content, closingNewline: '\n', frontmatter: null, newline: '\n' };
  }
  return {
    body: block.body,
    closingLine: block.closingLine,
    closingNewline: block.closingNewline,
    frontmatter: block.frontmatter,
    newline: block.newline,
    openingLine: block.openingLine
  };
}

export function joinMarkdownFrontmatter(parts: MarkdownFrontmatterParts, frontmatter: string) {
  return `${parts.openingLine ?? '---'}${parts.newline}${frontmatter}${parts.newline}${parts.closingLine ?? '---'}${parts.closingNewline}${parts.body}`;
}

export function stripOpeningPublishTitle(content: string) {
  const openingTitle = /^(?:[ \t]*\r?\n)*[ \t]{0,3}#(?!#)[ \t]+[^\r\n]*(?:\r?\n)?(?:[ \t]*\r?\n)?/u.exec(content);
  return openingTitle ? content.slice(openingTitle[0].length) : content;
}

function parseRoot(frontmatter: string, createError: ErrorFactory) {
  const document = parseDocument(frontmatter, {
    keepSourceTokens: true,
    logLevel: 'silent',
    strict: true,
    uniqueKeys: true
  });
  if (document.errors.length > 0) throw createError('Topic frontmatter is not valid YAML.');
  if (document.contents === null) return { document, root: null };
  if (!isMap(document.contents)) throw createError('Topic frontmatter must be a YAML mapping.');
  return { document, root: document.contents };
}

function getMapValue(map: YAMLMap, key: string, createError: ErrorFactory) {
  const value = map.get(key, true);
  if (value === undefined) return null;
  if (!isMap(value)) throw createError(`Foliole ${key} frontmatter must be a YAML mapping.`);
  return value;
}

function validatePublishVersion(publish: YAMLMap, createError: ErrorFactory) {
  const version = publish.get('schemaVersion', true);
  if (!isScalar(version) || version.value !== PUBLISH_SCHEMA_VERSION) {
    throw createError('Foliole publish frontmatter uses an unsupported schema version.');
  }
}

function findPair(map: YAMLMap, key: string) {
  return map.items.find((pair) => isScalar(pair.key) && pair.key.value === key) ?? null;
}

function pairRange(pair: Pair, createError: ErrorFactory) {
  if (!isScalar(pair.key) || !pair.key.range || !isNode(pair.value) || !pair.value.range) {
    throw createError('Foliole publish frontmatter cannot be safely updated.');
  }
  return [pair.key.range[0], pair.value.range[2]] as const;
}

function insertIntoBlockMap(
  frontmatter: string,
  map: YAMLMap,
  source: string,
  newline: string,
  createError: ErrorFactory
) {
  if (map.flow || map.srcToken?.type !== 'block-map' || !map.range) {
    throw createError('Foliole publish frontmatter must use block mapping style.');
  }
  const offset = map.range[2];
  const prefix = frontmatter.slice(0, offset);
  const separator = prefix.endsWith(newline) ? '' : newline;
  return `${prefix}${separator}${source}${newline}${frontmatter.slice(offset)}`;
}

export function readPublishProviderRecord(
  content: string,
  provider: string,
  createError: ErrorFactory
): Record<string, unknown> | null {
  const parts = splitMarkdownFrontmatter(content, createError);
  if (parts.frontmatter === null) return null;
  const { root } = parseRoot(parts.frontmatter, createError);
  if (!root) return null;
  const foliole = getMapValue(root, 'foliole', createError);
  if (!foliole) return null;
  const publish = getMapValue(foliole, 'publish', createError);
  if (!publish) return null;
  validatePublishVersion(publish, createError);
  const value = publish.get(provider, true);
  if (value === undefined) return null;
  if (!isMap(value)) throw createError(`Foliole ${provider} publish binding must be a YAML mapping.`);
  return value.toJSON() as Record<string, unknown>;
}

export function removePublishProviderRecord(content: string, provider: string, createError: ErrorFactory) {
  const parts = splitMarkdownFrontmatter(content, createError);
  if (parts.frontmatter === null) return content;
  const { root } = parseRoot(parts.frontmatter, createError);
  const foliole = root && getMapValue(root, 'foliole', createError);
  const publish = foliole && getMapValue(foliole, 'publish', createError);
  if (!publish) return content;
  validatePublishVersion(publish, createError);
  const pair = findPair(publish, provider);
  if (!pair) return content;
  const [, end] = pairRange(pair, createError);
  const updated = replacePair(parts.frontmatter, pair, '', parts.newline, createError);
  return joinMarkdownFrontmatter(parts, end === parts.frontmatter.length && updated.endsWith(parts.newline)
    ? updated.slice(0, -parts.newline.length) : updated);
}

export function writePublishProviderRecord(
  content: string,
  provider: string,
  serializedPair: string,
  createError: ErrorFactory
) {
  const parts = splitMarkdownFrontmatter(content, createError);
  const pairSource = serializedPair.replace(/\r?\n/gu, parts.newline);
  if (parts.frontmatter === null) {
    const block = `foliole:${parts.newline}  publish:${parts.newline}    schemaVersion: ${PUBLISH_SCHEMA_VERSION}${parts.newline}${pairSource}`;
    return joinMarkdownFrontmatter({ ...parts, closingNewline: parts.newline }, block);
  }
  const parsed = parseRoot(parts.frontmatter, createError);
  const root = parsed.root;
  if (!root) {
    const block = `foliole:${parts.newline}  publish:${parts.newline}    schemaVersion: ${PUBLISH_SCHEMA_VERSION}${parts.newline}${pairSource}`;
    return joinMarkdownFrontmatter(parts, block);
  }
  const foliole = getMapValue(root, 'foliole', createError);
  if (!foliole) {
    const separator = parts.frontmatter.endsWith(parts.newline) ? '' : parts.newline;
    const block = `foliole:${parts.newline}  publish:${parts.newline}    schemaVersion: ${PUBLISH_SCHEMA_VERSION}${parts.newline}${pairSource}`;
    return joinMarkdownFrontmatter(parts, `${parts.frontmatter}${separator}${block}`);
  }
  const publish = getMapValue(foliole, 'publish', createError);
  if (!publish) {
    const source = `  publish:${parts.newline}    schemaVersion: ${PUBLISH_SCHEMA_VERSION}${parts.newline}${pairSource}`;
    return joinMarkdownFrontmatter(parts, insertIntoBlockMap(parts.frontmatter, foliole, source, parts.newline, createError));
  }
  validatePublishVersion(publish, createError);
  const existing = findPair(publish, provider);
  const updated = existing
    ? replacePair(parts.frontmatter, existing, pairSource, parts.newline, createError)
    : insertIntoBlockMap(parts.frontmatter, publish, pairSource, parts.newline, createError);
  return joinMarkdownFrontmatter(parts, updated);
}

function replacePair(
  frontmatter: string,
  pair: Pair,
  source: string,
  newline: string,
  createError: ErrorFactory
) {
  const [keyStart, end] = pairRange(pair, createError);
  const start = frontmatter.lastIndexOf('\n', keyStart - 1) + 1;
  if (!/^\s*$/u.test(frontmatter.slice(start, keyStart))) {
    throw createError('Foliole publish frontmatter cannot be safely updated.');
  }
  const replaced = frontmatter.slice(start, end);
  const suffix = source && replaced.endsWith(newline) ? newline : '';
  return `${frontmatter.slice(0, start)}${source}${suffix}${frontmatter.slice(end)}`;
}

export function serializeYamlString(value: string, quoted = false) {
  if (!quoted) return stringify(value).trimEnd();
  return JSON.stringify(value);
}
