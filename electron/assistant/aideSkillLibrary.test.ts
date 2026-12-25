// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import { formatOpenAiCompatibleAideSystemPrompt } from './aideProductContext.js';
import { formatAideSkillCatalog, loadAideSkillCatalog } from './aideSkillLibrary.js';
import { executeAideTool } from './aideToolExecutor.js';
import { createAideToolSession } from './aideToolSession.js';
import { createFolioleDynamicTools } from './codexAppServerDynamicTools.js';
import { createChatCompletionsAideTools } from './openAiCompatibleTools.js';

let root = '';

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-aide-skills-'));
});

afterEach(async () => {
  await fs.rm(root, { force: true, recursive: true });
});

async function writeSkill(folder: string, name: string, description: string, body = 'Follow the format.') {
  await fs.mkdir(path.join(root, folder), { recursive: true });
  await fs.writeFile(
    path.join(root, folder, 'SKILL.md'),
    `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`
  );
}

it('lists only usable skills with English standard names', async () => {
  await writeSkill('weekly-report', 'weekly-report', '写周报时使用');
  await writeSkill('Upper-Case', 'Upper-Case', 'invalid name');
  await writeSkill('周报', '周报', 'invalid name');
  await writeSkill('con', 'con', 'reserved on Windows');
  await writeSkill('mismatch', 'other-name', 'folder and name differ');
  await writeSkill('too-large', 'too-large', 'too large', 'x'.repeat(70_000));
  await fs.mkdir(path.join(root, 'broken'));
  await fs.writeFile(path.join(root, 'broken', 'SKILL.md'), 'no front matter');

  expect((await loadAideSkillCatalog(root)).skills).toEqual([{ description: '写周报时使用', name: 'weekly-report' }]);
  expect((await loadAideSkillCatalog(path.join(root, 'missing'))).skills).toEqual([]);
});

it('keeps skill folders that resolve outside the Skills folder out of the list', async () => {
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-aide-outside-'));
  try {
    await fs.writeFile(path.join(outside, 'SKILL.md'), '---\nname: linked\ndescription: outside\n---\nBody\n');
    await fs.symlink(outside, path.join(root, 'linked'), 'junction');
    expect((await loadAideSkillCatalog(root)).skills).toEqual([]);
  } finally {
    await fs.rm(outside, { force: true, recursive: true });
  }
});

it('tells the model names and descriptions without local paths', async () => {
  await writeSkill('weekly-report', 'weekly-report', 'Use for weekly reports');
  const catalog = await loadAideSkillCatalog(root);
  const prompt = formatOpenAiCompatibleAideSystemPrompt({ schemaVersion: 1, scope: 'workspace' }, undefined, catalog);

  expect(prompt).toContain('weekly-report: Use for weekly reports');
  expect(prompt).toContain('call read_skill');
  expect(prompt).not.toContain(root);
  expect(formatAideSkillCatalog({ root, skills: [] }).join('\n')).toContain('No Foliole Aide skills are available');
});

it('reads a listed skill without Agent Control or the material read budget', async () => {
  await writeSkill('weekly-report', 'weekly-report', 'Use for weekly reports', 'Three sections.');
  await fs.writeFile(path.join(root, 'weekly-report', 'run.sh'), 'echo');
  const session = createAideToolSession();
  session.skills = await loadAideSkillCatalog(root);
  session.readUsed = session.readBudget;

  const result = await executeAideTool(
    { arguments: { name: 'weekly-report' }, tool: 'read_skill' },
    { allowedCapabilities: [], descriptor: null, session }
  );

  expect(result.success).toBe(true);
  const payload = JSON.parse(result.contentItems[0]!.text) as Record<string, string>;
  expect(payload.instructions).toBe('Three sections.');
  expect(payload.note).toContain('cannot read or run');
  expect(result.contentItems[0]!.text).not.toContain(root);
});

it('refuses skills this reply did not list and reports damaged ones as missing', async () => {
  await writeSkill('weekly-report', 'weekly-report', 'Use for weekly reports');
  const session = createAideToolSession();
  session.skills = await loadAideSkillCatalog(root);
  await writeSkill('added-later', 'added-later', 'Added after the reply started');
  await fs.writeFile(path.join(root, 'weekly-report', 'SKILL.md'), 'damaged');

  for (const name of ['added-later', 'weekly-report', '../weekly-report']) {
    const result = await executeAideTool({ arguments: { name }, tool: 'read_skill' }, { descriptor: null, session });
    expect(result.contentItems[0]!.text).toContain('skill_not_found');
  }
});

it('offers the same skill actions to both channels without material tools', () => {
  const [namespace] = createFolioleDynamicTools([], new Set(), true);
  const chatTools = createChatCompletionsAideTools([], new Set(), true);

  expect(namespace?.tools.map((tool) => tool.name)).toEqual(['search_help', 'read_skill', 'save_skill', 'manage_skill']);
  expect(chatTools.map((tool) => tool.function.name)).toEqual(['search_help', 'read_skill', 'save_skill', 'manage_skill']);
  expect(createChatCompletionsAideTools([]).map((tool) => tool.function.name)).toEqual(['search_help']);
});
