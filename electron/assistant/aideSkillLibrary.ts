import { promises as fs } from 'node:fs';
import path from 'node:path';

import { parse } from 'yaml';

const SKILL_FILENAME = 'SKILL.md';
const MAX_NAME_LENGTH = 64;
const MAX_FILE_BYTES = 64 * 1024;
const MAX_CATALOG_SKILLS = 50;
const MAX_CATALOG_DESCRIPTION = 500;
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const WINDOWS_RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/u;

export interface AideSkillSummary {
  description: string;
  name: string;
}

/** The skills one reply may use, taken from the library's Skills folder when the reply starts. */
export interface AideSkillCatalog {
  root: string;
  skills: AideSkillSummary[];
}

export interface AideSkill extends AideSkillSummary {
  hasOtherFiles: boolean;
  instructions: string;
}

export function isAideSkillName(name: string) {
  return name.length <= MAX_NAME_LENGTH && NAME_PATTERN.test(name) && !WINDOWS_RESERVED_NAME.test(name);
}

export async function loadAideSkillCatalog(root: string): Promise<AideSkillCatalog> {
  const names = (await fs.readdir(root).catch(() => [])).filter(isAideSkillName).sort();
  const skills: AideSkillSummary[] = [];
  for (const name of names) {
    if (skills.length >= MAX_CATALOG_SKILLS) break;
    const skill = await readAideSkill(root, name);
    if (skill) skills.push({ description: summarize(skill.description), name });
  }
  return { root, skills };
}

/** Resolves null when the folder holds no usable skill under this name. */
export async function readAideSkill(root: string, name: string): Promise<AideSkill | null> {
  if (!isAideSkillName(name)) return null;
  try {
    const directory = path.join(root, name);
    const filePath = await fs.realpath(path.join(directory, SKILL_FILENAME));
    if (!isInside(await fs.realpath(root), filePath)) return null;
    const stats = await fs.stat(filePath);
    if (!stats.isFile() || stats.size > MAX_FILE_BYTES) return null;
    const parsed = parseSkill(await fs.readFile(filePath, 'utf8'));
    if (!parsed || parsed.name !== name) return null;
    const entries = await fs.readdir(directory);
    return { ...parsed, hasOtherFiles: entries.some((entry) => entry !== SKILL_FILENAME && !entry.startsWith('.')) };
  } catch {
    return null;
  }
}

export function formatAideSkillCatalog(catalog: AideSkillCatalog) {
  if (!catalog.skills.length) {
    return ['- No Foliole Aide skills are available for this reply; do not follow a skill read earlier in this conversation.'];
  }
  return [
    '- Foliole Aide skills available for this reply:',
    ...catalog.skills.map((skill) => `  - ${skill.name}: ${skill.description}`),
    '- When the request matches a skill description, or the person names a skill in any language, call read_skill with its name and follow its instructions before answering.',
    '- Match what the person asks you to do against the situation a description names; a request that only touches the same subject, such as a factual question about it, does not match.',
    '- Call read_skill without writing anything first, and never announce which skill you use, so the reply begins exactly as the skill asks.',
    '- Use only the skills listed for this reply; do not follow a skill read earlier that is no longer listed.'
  ];
}

function parseSkill(content: string) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/u.exec(content.replace(/^\uFEFF/u, ''));
  if (!match) return null;
  const metadata = parse(match[1] ?? '') as { description?: unknown; name?: unknown } | null;
  const name = metadata?.name;
  const description = metadata?.description;
  const instructions = (match[2] ?? '').trim();
  if (typeof name !== 'string' || typeof description !== 'string' || !description.trim() || !instructions) return null;
  return { description: description.trim(), instructions, name };
}

function summarize(description: string) {
  const line = description.replace(/\s+/gu, ' ');
  return line.length > MAX_CATALOG_DESCRIPTION ? `${line.slice(0, MAX_CATALOG_DESCRIPTION - 1)}…` : line;
}

function isInside(root: string, target: string) {
  const relative = path.relative(root, target);
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
}
