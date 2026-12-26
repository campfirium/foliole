import fs from 'node:fs';
import path from 'node:path';

/** The guide says how to use Foliole; knowledge entries state the rules behind it. Both share one format. */
export const HELP_SOURCES = [{ directory: 'docs/help/en' }, { directory: 'docs/knowledge/en', kind: 'rule' }];
export const HELP_ENTRIES_OUTPUT = 'electron/assistant/generated/aideHelpEntries.ts';
export const HELP_ENGLISH_LABELS_OUTPUT = 'electron/assistant/generated/aideHelpEnglishLabels.ts';
export const HELP_LABEL_REFS_OUTPUT = 'lib/core/assistant/generated/aideHelpLabelRefs.ts';

const GENERATED_NOTICE = '// Generated from docs/help/en and docs/knowledge/en by `npm run help:generate`. Do not edit.';
const HEADING = /^\[(([a-z]+)\.[a-z0-9-]+)\] (.+)$/u;
const ENTRY_ID = /^[a-z]+\.[a-z0-9-]+$/u;
const LABEL_REF = /\[\[([^\]]+)\]\]/gu;
const PLATFORMS = new Set(['all', 'desktop', 'mobile']);
const STATUSES = new Set(['preview', 'unreleased']);

function readMarker(block, name) {
  return block.match(new RegExp(`^<!-- ${name}: (.+) -->$`, 'mu'))?.[1] ?? null;
}

export function readLabelRefs(text) {
  return [...text.matchAll(LABEL_REF)].map((match) => match[1]);
}

function parseEntry(block, groupTitle, file, kind) {
  const [heading, ...lines] = block.split('\n');
  const parts = heading.match(HEADING);
  if (!parts) throw new Error(`${file}: invalid entry heading "${heading}"`);
  const [, id, , title] = parts;
  const platforms = readMarker(block, 'platforms');
  const status = readMarker(block, 'status');
  const keywords = readMarker(block, 'keywords');
  const related = readMarker(block, 'related')?.split(',').map((value) => value.trim());
  const text = lines.filter((line) => !line.startsWith('<!--')).join('\n').trim();
  if (!PLATFORMS.has(platforms)) throw new Error(`${id}: platforms must be all, desktop, or mobile`);
  if (status && !STATUSES.has(status)) throw new Error(`${id}: unknown status "${status}"`);
  const invalidId = related?.find((value) => !ENTRY_ID.test(value) || value === id);
  if (invalidId !== undefined) throw new Error(`${id}: invalid related entry "${invalidId}"`);
  if (!keywords || !text) throw new Error(`${id}: keywords and text are required`);
  const invalidRef = readLabelRefs(text).find((ref) => !/^(?:ui|sys):/u.test(ref));
  if (invalidRef) throw new Error(`${id}: name interface labels as [[ui:key]] or [[sys:id]], not "${invalidRef}"`);
  return {
    group: groupTitle, id, keywords, ...(kind ? { kind } : {}), platforms, ...(related ? { related } : {}),
    ...(status ? { status } : {}), text, title
  };
}

export function parseHelpFile(content, file, kind) {
  const [head, ...blocks] = content.split(/^## /mu);
  const groupTitle = head.match(/^# (.+)$/mu)?.[1];
  if (!groupTitle) throw new Error(`${file}: a "# " group title is required`);
  return blocks.map((block) => parseEntry(block, groupTitle, file, kind));
}

export function loadHelpEntries(repoRoot) {
  const entries = HELP_SOURCES.flatMap(({ directory, kind }) => {
    const folder = path.join(repoRoot, directory);
    return fs.readdirSync(folder).filter((file) => file.endsWith('.md')).sort()
      .flatMap((file) => parseHelpFile(fs.readFileSync(path.join(folder, file), 'utf8'), file, kind));
  });
  checkEntryIds(entries);
  return entries;
}

export function checkEntryIds(entries) {
  const ids = new Set();
  for (const { id } of entries) {
    if (ids.has(id)) throw new Error(`${id}: duplicate entry`);
    ids.add(id);
  }
  for (const { id, related = [] } of entries) {
    const missing = related.find((other) => !ids.has(other));
    if (missing) throw new Error(`${id}: related entry "${missing}" does not exist`);
  }
}

/** What ships with the app: features that are not in a release yet stay out. */
/** `readEnglishLabel` names each interface reference for readers without an open window, such as the CLI. */
export function renderHelpOutputs(entries, readEnglishLabel) {
  const released = entries.filter((entry) => entry.status !== 'unreleased');
  const ids = new Set(released.map(({ id }) => id));
  const shipped = released.map((entry) => entry.related
    ? { ...entry, related: entry.related.filter((id) => ids.has(id)) } : entry);
  const refs = [...new Set(shipped.flatMap((entry) => readLabelRefs(entry.text)))].sort();
  const pick = (prefix) => refs.filter((ref) => ref.startsWith(prefix)).map((ref) => ref.slice(prefix.length));
  return {
    [HELP_ENTRIES_OUTPUT]: [
      GENERATED_NOTICE,
      "import type { AideHelpEntry } from '../aideHelpSearch.js';",
      '',
      `export const AIDE_HELP_ENTRIES: readonly AideHelpEntry[] = ${JSON.stringify(shipped, null, 2)};`,
      ''
    ].join('\n'),
    [HELP_ENGLISH_LABELS_OUTPUT]: [
      GENERATED_NOTICE,
      "import type { NativeAssistantHelpLabels } from '../../../lib/platform/nativeAssistantContract.js';",
      '',
      `export const AIDE_HELP_ENGLISH_LABELS: NativeAssistantHelpLabels = ${JSON.stringify(Object.fromEntries(refs.map((ref) => {
        const name = readEnglishLabel(ref);
        return [ref, { current: name, english: name }];
      })), null, 2)};`,
      ''
    ].join('\n'),
    [HELP_LABEL_REFS_OUTPUT]: [
      GENERATED_NOTICE,
      `export const AIDE_HELP_COPY_KEYS = ${JSON.stringify(pick('ui:'), null, 2)} as const;`,
      '',
      `export const AIDE_HELP_SYSTEM_ENTRY_IDS = ${JSON.stringify(pick('sys:'), null, 2)} as const;`,
      ''
    ].join('\n')
  };
}
