// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createDefaultAideToolPermissionSettings } from '../../lib/core/assistant/aideToolPermissionSettings.js';

import { loadFollowUpSkills } from './aideSkillFollowUp.js';
import { loadAideSkillCatalog } from './aideSkillLibrary.js';
import { executeAideTool } from './aideToolExecutor.js';
import { createAideToolSession, type AideWriteRequest } from './aideToolSession.js';
import { describeAideWriteRequests } from './aideWriteChangeDescriptions.js';

let root = '';

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-aide-save-'));
});

afterEach(async () => {
  await fs.rm(root, { force: true, recursive: true });
});

const draft = { body: 'Three sections.\n\n---\n\nEnd with risks.', description: '写周报时使用', name: 'weekly-report' };

async function sessionWith(approve: (requests: AideWriteRequest[]) => Promise<boolean>) {
  const session = createAideToolSession(undefined, approve);
  session.skills = await loadAideSkillCatalog(root);
  return session;
}

function save(session: ReturnType<typeof createAideToolSession>, args: unknown = draft) {
  return executeAideTool({ arguments: args, tool: 'save_skill' }, { descriptor: null, session });
}

it('asks when "ask before changing" is on, then writes a skill the next reply can read', async () => {
  const approve = vi.fn<(requests: AideWriteRequest[]) => Promise<boolean>>(async () => true);
  const session = await sessionWith(approve);
  expect(session.confirmWrites).toBeDefined();

  const result = await save(session);

  expect(result.success).toBe(true);
  expect(approve).toHaveBeenCalledTimes(1);
  expect(approve.mock.calls[0]![0]).toEqual([{ arguments: draft, tool: 'save_skill' }]);
  expect(await fs.readFile(path.join(root, 'weekly-report', 'SKILL.md'), 'utf8')).toBe(
    '---\ndescription: 写周报时使用\nname: weekly-report\n---\n\nThree sections.\n\n---\n\nEnd with risks.\n'
  );
  const next = await loadAideSkillCatalog(root);
  expect(next.skills).toEqual([{ description: '写周报时使用', name: 'weekly-report' }]);
  const read = await executeAideTool({ arguments: { name: 'weekly-report' }, tool: 'read_skill' }, {
    descriptor: null, session: Object.assign(createAideToolSession(), { skills: next })
  });
  expect(JSON.parse(read.contentItems[0]!.text).instructions).toBe(draft.body);
  expect(await fs.readdir(path.join(root, 'weekly-report'))).toEqual(['SKILL.md']);
});

it('saves without asking when "ask before changing" is off', async () => {
  const approve = vi.fn<(requests: AideWriteRequest[]) => Promise<boolean>>(async () => false);
  const session = createAideToolSession({ ...createDefaultAideToolPermissionSettings(), askBeforeWrite: false }, approve);
  session.skills = await loadAideSkillCatalog(root);

  expect((await save(session)).success).toBe(true);
  expect(approve).not.toHaveBeenCalled();
  expect(await fs.readFile(path.join(root, 'weekly-report', 'SKILL.md'), 'utf8')).toContain('Three sections.');
});

it('writes nothing when the person declines or nobody can answer', async () => {
  const declined = await save(await sessionWith(async () => false));
  expect(declined.contentItems[0]!.text).toContain('write_declined');

  const unattended = createAideToolSession();
  unattended.skills = await loadAideSkillCatalog(root);
  expect((await save(unattended)).contentItems[0]!.text).toContain('write_declined');
  expect(await fs.readdir(root)).toEqual([]);
});

it('refuses unusable names and oversized or empty content before asking', async () => {
  const approve = vi.fn<(requests: AideWriteRequest[]) => Promise<boolean>>(async () => true);
  const session = await sessionWith(approve);
  for (const args of [
    { ...draft, name: '../escape' },
    { ...draft, name: '周报' },
    { ...draft, name: 'CON' },
    { ...draft, name: 'con' },
    { ...draft, name: 'a--b' },
    { ...draft, description: ' ' },
    { ...draft, description: 'x'.repeat(501) },
    { ...draft, body: '  ' },
    { ...draft, body: 'x'.repeat(70_000) },
    { name: 'weekly-report' }
  ]) {
    expect((await save(session, args)).contentItems[0]!.text).toContain('invalid_arguments');
  }
  expect(approve).not.toHaveBeenCalled();
  expect(await fs.readdir(root)).toEqual([]);
});

it('does not write through a linked folder', async () => {
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-aide-outside-'));
  try {
    await fs.symlink(outside, path.join(root, 'weekly-report'), 'junction');
    const result = await save(await sessionWith(async () => true));
    expect(result.contentItems[0]!.text).toContain('skill_not_writable');
    expect(await fs.readdir(outside)).toEqual([]);
  } finally {
    await fs.rm(outside, { force: true, recursive: true });
  }
});

it('refuses to overwrite a skill that changed while the person was deciding', async () => {
  await fs.mkdir(path.join(root, 'weekly-report'));
  const file = path.join(root, 'weekly-report', 'SKILL.md');
  await fs.writeFile(file, '---\nname: weekly-report\ndescription: old\n---\nOld body\n');
  const session = await sessionWith(async () => {
    await fs.writeFile(file, '---\nname: weekly-report\ndescription: edited elsewhere\n---\nEdited body\n');
    return true;
  });

  const result = await save(session);

  expect(result.contentItems[0]!.text).toContain('skill_changed');
  expect(await fs.readFile(file, 'utf8')).toContain('Edited body');
});

it('treats a skill created while the person was deciding as a change too', async () => {
  const session = await sessionWith(async () => {
    await fs.mkdir(path.join(root, 'weekly-report'));
    await fs.writeFile(path.join(root, 'weekly-report', 'SKILL.md'), 'created elsewhere');
    return true;
  });
  expect((await save(session)).contentItems[0]!.text).toContain('skill_changed');
  expect(await fs.readFile(path.join(root, 'weekly-report', 'SKILL.md'), 'utf8')).toBe('created elsewhere');
});

it('replaces an existing skill and shows its current version to the person', async () => {
  await fs.mkdir(path.join(root, 'weekly-report'));
  await fs.writeFile(path.join(root, 'weekly-report', 'SKILL.md'), '---\nname: weekly-report\ndescription: old description\n---\nOld body\n');
  await fs.writeFile(path.join(root, 'weekly-report', 'template.md'), 'keep me');
  const approve = vi.fn<(requests: AideWriteRequest[]) => Promise<boolean>>(async () => true);

  const result = await save(await sessionWith(approve));

  expect(JSON.parse(result.contentItems[0]!.text).replaced).toBe(true);
  expect(approve.mock.calls[0]![0]![0]!.arguments.previous).toEqual({ body: 'Old body', description: 'old description' });
  expect((await fs.readdir(path.join(root, 'weekly-report'))).sort()).toEqual(['SKILL.md', 'template.md']);
  expect((await loadAideSkillCatalog(root)).skills[0]!.description).toBe('写周报时使用');
});

it('describes the whole skill on the confirmation card instead of a snippet', async () => {
  const body = `${'Long instruction. '.repeat(30)}\nSecond line.`;
  const [change] = await describeAideWriteRequests([{
    arguments: { ...draft, body, previous: { body: 'Old body', description: 'old description' } },
    tool: 'save_skill'
  }]);

  expect(change).toEqual({
    details: [
      { field: 'previous', value: 'old description\n\nOld body' },
      { field: 'description', value: draft.description },
      { field: 'content', value: body }
    ],
    target: 'weekly-report',
    tool: 'save_skill'
  });
});

it('gives the next reply the replaced text, and leaves a reply that only concerned itself unsaved', async () => {
  await fs.mkdir(path.join(root, 'weekly-report'));
  await fs.writeFile(path.join(root, 'weekly-report', 'SKILL.md'), '---\nname: weekly-report\ndescription: old\n---\nOld body\n');
  const history = [{
    createdAt: '2026-12-06T00:00:00Z', id: 'a', provider: 'openai-compatible' as const, providerThreadId: 't',
    role: 'assistant' as const, skillsUsed: ['weekly-report'], text: 'x'
  }];

  expect((await save(await sessionWith(async () => true))).success).toBe(true);
  const next = await loadAideSkillCatalog(root);
  expect((await loadFollowUpSkills(history, next)).map((skill) => skill.instructions)).toEqual([draft.body]);

  // A request for this reply only never reaches save_skill, so the file stays as the person last approved it.
  expect(await fs.readFile(path.join(root, 'weekly-report', 'SKILL.md'), 'utf8')).toContain(draft.body);
});
