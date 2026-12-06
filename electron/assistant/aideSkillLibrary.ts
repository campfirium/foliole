import { promises as fs } from 'node:fs';
import path from 'node:path';

import { parse } from 'yaml';

export const AIDE_SKILL_FILENAME = 'SKILL.md';
const SKILL_FILENAME = AIDE_SKILL_FILENAME;
const MAX_NAME_LENGTH = 64;
export const MAX_AIDE_SKILL_FILE_BYTES = 64 * 1024;
const MAX_CATALOG_SKILLS = 50;
export const MAX_AIDE_SKILL_DESCRIPTION = 500;
const MAX_CATALOG_DESCRIPTION = MAX_AIDE_SKILL_DESCRIPTION;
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

export async function loadAideSkillCatalog(root: string, disabled: ReadonlySet<string> = new Set()): Promise<AideSkillCatalog> {
  const names = (await fs.readdir(root).catch(() => [])).filter((name) => isAideSkillName(name) && !disabled.has(name)).sort();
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
    if (!stats.isFile() || stats.size > MAX_AIDE_SKILL_FILE_BYTES) return null;
    const parsed = parseAideSkillFile(await fs.readFile(filePath, 'utf8'));
    if (!parsed || parsed.name !== name) return null;
    const entries = await fs.readdir(directory);
    return { ...parsed, hasOtherFiles: entries.some((entry) => entry !== SKILL_FILENAME && !entry.startsWith('.')) };
  } catch {
    return null;
  }
}

export function formatAideSkillCatalog(catalog: AideSkillCatalog) {
  if (!catalog.skills.length) {
    return [
      '- No Foliole Aide skills are available for this reply; do not follow a skill read earlier in this conversation.',
      ...SAVE_SKILL_GUIDANCE
    ];
  }
  return [
    '- Foliole Aide skills available for this reply:',
    ...catalog.skills.map((skill) => `  - ${skill.name}: ${skill.description}`),
    '- When the request matches a skill description, or the person names a skill in any language, call read_skill with its name and follow its instructions before answering.',
    '- Match what the person asks you to do against the situation a description names; a request that only touches the same subject, such as a factual question about it, does not match.',
    '- Call read_skill before writing the answer; the answer itself must begin exactly as the skill asks.',
    '- Use only the skills listed for this reply; do not follow a skill read earlier that is no longer listed.',
    ...SAVE_SKILL_GUIDANCE
  ];
}

const SAVE_SKILL_GUIDANCE = [
  '- When the person asks you to handle something a certain way from now on, for example "always write weekly reports in this format", save it as a skill with save_skill: a lowercase English name made of letters, digits and single hyphens, a one-sentence description of when to use it, and the complete instructions.',
  '- Call save_skill only for a lasting request. A request that only concerns this reply is answered directly and nothing is saved.',
  '- To change a listed skill, read it with read_skill first, then call save_skill with the same name and the complete updated instructions.',
  '- Do not ask for confirmation in your reply before calling save_skill; the app asks the person itself. Never say a skill was saved unless save_skill succeeded.',
  '- To see every skill, including ones switched off, call manage_skill with action list. To remove, switch off or switch on a skill the person names, call manage_skill with action delete, disable or enable; the app asks the person itself, so do not ask first. Delete moves the folder to the Trash. Never say a skill was removed or switched unless manage_skill succeeded.',
  '- The person may be asked to confirm before a skill is saved. If they decline, do not ask again unless they bring it up; a saved skill is available from the next reply.'
];

export function parseAideSkillFile(content: string) {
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
