import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

import { stringify } from 'yaml';

import {
  AIDE_SKILL_FILENAME,
  isAideSkillName,
  MAX_AIDE_SKILL_DESCRIPTION,
  MAX_AIDE_SKILL_FILE_BYTES,
  parseAideSkillFile,
  readAideSkill
} from './aideSkillLibrary.js';

export interface AideSkillDraft {
  body: string;
  description: string;
  name: string;
}

/** What the Skills folder held for one name when the person was asked; `hash` is null when nothing was there. */
export interface AideSkillTargetState {
  hash: string | null;
  previous: { body: string; description: string } | null;
}

export type AideSkillWriteOutcome = 'changed' | 'saved' | 'unsafe';

export function readAideSkillDraft(args: unknown): { draft: AideSkillDraft } | { message: string } {
  const value = (args ?? {}) as Record<string, unknown>;
  const name = typeof value.name === 'string' ? value.name.trim() : '';
  const description = typeof value.description === 'string' ? value.description.replace(/\s+/gu, ' ').trim() : '';
  const body = typeof value.body === 'string' ? value.body.trim() : '';
  if (!isAideSkillName(name)) {
    return { message: 'The name must be lowercase English letters and digits joined by single hyphens, at most 64 characters, such as weekly-report.' };
  }
  if (!description) return { message: 'Pass a one-sentence description of when the skill applies as description.' };
  if (description.length > MAX_AIDE_SKILL_DESCRIPTION) {
    return { message: `The description must be at most ${MAX_AIDE_SKILL_DESCRIPTION} characters.` };
  }
  if (!body) return { message: 'Pass the complete instructions as body.' };
  const draft = { body, description, name };
  const file = renderAideSkillFile(draft);
  if (Buffer.byteLength(file) > MAX_AIDE_SKILL_FILE_BYTES) {
    return { message: 'The skill is too long. Shorten the instructions.' };
  }
  const parsed = parseAideSkillFile(file);
  if (!parsed || parsed.name !== name || parsed.description !== description || parsed.instructions !== body) {
    return { message: 'The skill could not be written as a valid SKILL.md. Check the description and instructions.' };
  }
  return { draft };
}

export function renderAideSkillFile(draft: AideSkillDraft) {
  return `---\n${stringify({ description: draft.description, name: draft.name }, { lineWidth: 0 })}---\n\n${draft.body}\n`;
}

export async function inspectAideSkillTarget(root: string, name: string): Promise<AideSkillTargetState | null> {
  const resolved = await resolveTarget(root, name);
  if (!resolved) return null;
  const content = await readExisting(resolved.file);
  if (content === 'unsafe') return null;
  if (content === null) return { hash: null, previous: null };
  const previous = await readAideSkill(root, name);
  return { hash: hashOf(content), previous: previous ? { body: previous.instructions, description: previous.description } : null };
}

/** Writes SKILL.md only when it still matches what the person was shown; the folder is never left half-written. */
export async function writeAideSkill(root: string, draft: AideSkillDraft, expectedHash: string | null): Promise<AideSkillWriteOutcome> {
  const resolved = await resolveTarget(root, draft.name, true);
  if (!resolved) return 'unsafe';
  const current = await readExisting(resolved.file);
  if (current === 'unsafe') return 'unsafe';
  if ((current === null ? null : hashOf(current)) !== expectedHash) return 'changed';
  const temporary = path.join(resolved.directory, `.${AIDE_SKILL_FILENAME}.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temporary, renderAideSkillFile(draft), { flag: 'wx' });
    await fs.rename(temporary, resolved.file);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
  return 'saved';
}

async function resolveTarget(root: string, name: string, create = false) {
  if (!isAideSkillName(name)) return null;
  try {
    if (create) await fs.mkdir(root, { recursive: true });
    const realRoot = await fs.realpath(root);
    const directory = path.join(realRoot, name);
    const stats = await fs.lstat(directory).catch(() => null);
    if (stats && (!stats.isDirectory() || stats.isSymbolicLink())) return null;
    if (!stats) {
      if (!create) return { directory, file: path.join(directory, AIDE_SKILL_FILENAME) };
      await fs.mkdir(directory);
    }
    if (stats && path.dirname(await fs.realpath(directory)) !== realRoot) return null;
    return { directory, file: path.join(directory, AIDE_SKILL_FILENAME) };
  } catch {
    return null;
  }
}

async function readExisting(file: string): Promise<Buffer | 'unsafe' | null> {
  const stats = await fs.lstat(file).catch(() => null);
  if (!stats) return null;
  if (!stats.isFile() || stats.isSymbolicLink()) return 'unsafe';
  return fs.readFile(file);
}

function hashOf(content: Buffer) {
  return createHash('sha256').update(content).digest('hex');
}
