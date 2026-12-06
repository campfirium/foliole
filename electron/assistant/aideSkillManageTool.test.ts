// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
vi.mock('../database/settingsStore.js', () => ({
  loadJsonSetting: (key: string) => store.get(key) ?? null,
  saveJsonSetting: (key: string, value: unknown) => { store.set(key, value); }
}));

const { loadAideSkillCatalog } = await import('./aideSkillLibrary.js');
const { loadDisabledAideSkills } = await import('./aideSkillManagement.js');
const { executeAideTool } = await import('./aideToolExecutor.js');
const { createAideToolSession } = await import('./aideToolSession.js');
const { describeAideWriteRequests } = await import('./aideWriteChangeDescriptions.js');

import type { AideWriteRequest } from './aideToolSession.js';

let root = '';

beforeEach(async () => {
  store.clear();
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-aide-manage-tool-'));
  await fs.mkdir(path.join(root, 'weekly-report'));
  await fs.writeFile(path.join(root, 'weekly-report', 'SKILL.md'), '---\nname: weekly-report\ndescription: 写周报时使用\n---\nBody\n');
});

afterEach(async () => {
  await fs.rm(root, { force: true, recursive: true });
});

async function sessionWith(approve: (requests: AideWriteRequest[]) => Promise<boolean>) {
  const session = createAideToolSession(undefined, approve);
  session.skills = await loadAideSkillCatalog(root);
  session.trashSkill = async (target) => { await fs.rm(target, { recursive: true }); };
  return session;
}

function manage(session: Awaited<ReturnType<typeof sessionWith>>, args: unknown) {
  return executeAideTool({ arguments: args, tool: 'manage_skill' }, { descriptor: null, session });
}

it('lists skills, including ones switched off, without asking', async () => {
  const approve = vi.fn<(requests: AideWriteRequest[]) => Promise<boolean>>(async () => true);
  const session = await sessionWith(approve);
  await manage(session, { action: 'disable', name: 'weekly-report' });
  approve.mockClear();

  const listed = JSON.parse((await manage(session, { action: 'list' })).contentItems[0]!.text);

  expect(listed.skills).toEqual([{ description: '写周报时使用', enabled: false, hasOtherFiles: false, name: 'weekly-report' }]);
  expect(approve).not.toHaveBeenCalled();
});

it('asks before switching a skill off and on, and the catalog follows', async () => {
  const approve = vi.fn<(requests: AideWriteRequest[]) => Promise<boolean>>(async () => true);
  const session = await sessionWith(approve);

  expect((await manage(session, { action: 'disable', name: 'weekly-report' })).success).toBe(true);
  expect(approve.mock.calls[0]![0]).toEqual([{ arguments: { description: '写周报时使用', name: 'weekly-report' }, tool: 'disable_skill' }]);
  expect((await loadAideSkillCatalog(root, loadDisabledAideSkills())).skills).toEqual([]);

  expect((await manage(session, { action: 'enable', name: 'weekly-report' })).success).toBe(true);
  expect(approve.mock.calls[1]![0][0]!.tool).toBe('enable_skill');
  expect((await loadAideSkillCatalog(root, loadDisabledAideSkills())).skills).toHaveLength(1);
});

it('moves a skill to the trash only after the person allows it', async () => {
  const declined = await manage(await sessionWith(async () => false), { action: 'delete', name: 'weekly-report' });
  expect(declined.contentItems[0]!.text).toContain('write_declined');
  expect(await fs.readdir(root)).toEqual(['weekly-report']);

  const allowed = await manage(await sessionWith(async () => true), { action: 'delete', name: 'weekly-report' });
  expect(allowed.success).toBe(true);
  expect(await fs.readdir(root)).toEqual([]);
});

it('refuses unknown skills and bad arguments without asking', async () => {
  const approve = vi.fn<(requests: AideWriteRequest[]) => Promise<boolean>>(async () => true);
  const session = await sessionWith(approve);
  expect((await manage(session, { action: 'delete', name: 'missing' })).contentItems[0]!.text).toContain('skill_not_found');
  expect((await manage(session, { action: 'delete', name: '../x' })).contentItems[0]!.text).toContain('invalid_arguments');
  expect((await manage(session, { action: 'rename', name: 'weekly-report' })).contentItems[0]!.text).toContain('invalid_arguments');
  expect(approve).not.toHaveBeenCalled();
});

it('shows the skill name and what it is for on the confirmation card', async () => {
  const [change] = await describeAideWriteRequests([{ arguments: { description: '写周报时使用', name: 'weekly-report' }, tool: 'delete_skill' }]);
  expect(change).toEqual({ details: [{ field: 'description', value: '写周报时使用' }], target: 'weekly-report', tool: 'delete_skill' });
});
