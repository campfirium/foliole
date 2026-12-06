// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import type { NativeAssistantThreadMessageRecord } from '../../lib/platform/nativeAssistantContract.js';

import { formatFollowUpSkills, listSkillsUsedEarlier, loadFollowUpSkills, MAX_AIDE_FOLLOW_UP_SKILL_CHARS } from './aideSkillFollowUp.js';
import { loadAideSkillCatalog } from './aideSkillLibrary.js';
import { executeAideTool } from './aideToolExecutor.js';
import { createAideToolSession } from './aideToolSession.js';

let root = '';

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-aide-follow-'));
});

afterEach(async () => {
  await fs.rm(root, { force: true, recursive: true });
});

async function writeSkill(name: string, body: string) {
  await fs.mkdir(path.join(root, name), { recursive: true });
  await fs.writeFile(path.join(root, name, 'SKILL.md'), `---\nname: ${name}\ndescription: about ${name}\n---\n${body}\n`);
}

function record(role: 'assistant' | 'user', skillsUsed?: string[]): NativeAssistantThreadMessageRecord {
  return { createdAt: '2026-12-06T00:00:00Z', id: Math.random().toString(), provider: 'openai-compatible', providerThreadId: 'thread', role, text: 'x', ...(skillsUsed ? { skillsUsed } : {}) };
}

it('records each skill a reply read successfully once, in first-use order', async () => {
  await writeSkill('alpha', 'Alpha body');
  await writeSkill('beta', 'Beta body');
  const session = createAideToolSession();
  session.skills = await loadAideSkillCatalog(root);
  for (const name of ['beta', 'missing', 'alpha', 'beta']) {
    await executeAideTool({ arguments: { name }, tool: 'read_skill' }, { descriptor: null, session });
  }
  expect(session.skillsUsed).toEqual(['beta', 'alpha']);
});

it('replays the current text of skills used earlier, skipping removed ones', async () => {
  await writeSkill('alpha', 'Alpha now');
  await writeSkill('beta', 'Beta now');
  const catalog = await loadAideSkillCatalog(root);
  await fs.rm(path.join(root, 'beta'), { recursive: true });
  const history = [record('user'), record('assistant', ['alpha', 'beta', 'gone']), record('assistant', ['alpha'])];

  expect(listSkillsUsedEarlier(history)).toEqual(['alpha', 'beta', 'gone']);
  const loaded = await loadFollowUpSkills(history, catalog);
  expect(loaded).toEqual([{ instructions: 'Alpha now', name: 'alpha' }]);
  expect(formatFollowUpSkills(loaded)).toContain('## alpha\nAlpha now');
  expect(formatFollowUpSkills([])).toBe('');
  expect(await loadFollowUpSkills(history, undefined)).toEqual([]);
});

it('leaves out a skill that was turned off, and keeps newer ones when the size cap is hit', async () => {
  await writeSkill('old-big', 'o'.repeat(MAX_AIDE_FOLLOW_UP_SKILL_CHARS - 10));
  await writeSkill('new-big', 'n'.repeat(MAX_AIDE_FOLLOW_UP_SKILL_CHARS - 10));
  const catalog = await loadAideSkillCatalog(root);
  const history = [record('assistant', ['old-big']), record('assistant', ['new-big'])];

  expect((await loadFollowUpSkills(history, catalog)).map((skill) => skill.name)).toEqual(['new-big']);
  const withoutNew = { ...catalog, skills: catalog.skills.filter((skill) => skill.name !== 'new-big') };
  expect((await loadFollowUpSkills(history, withoutNew)).map((skill) => skill.name)).toEqual(['old-big']);
});
