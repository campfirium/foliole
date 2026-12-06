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
const { listManagedAideSkills, loadDisabledAideSkills, manageAideSkill } = await import('./aideSkillManagement.js');

let root = '';

beforeEach(async () => {
  store.clear();
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-aide-manage-'));
});

afterEach(async () => {
  await fs.rm(root, { force: true, recursive: true });
});

async function writeSkill(name: string, body = 'Body') {
  await fs.mkdir(path.join(root, name), { recursive: true });
  await fs.writeFile(path.join(root, name, 'SKILL.md'), `---\nname: ${name}\ndescription: about ${name}\n---\n${body}\n`);
}

const trash = vi.fn(async (target: string) => { await fs.rm(target, { recursive: true }); });

it('lists every skill with its state, flags extra files, and keeps switched-off ones out of the catalog', async () => {
  await writeSkill('alpha');
  await writeSkill('beta');
  await fs.mkdir(path.join(root, 'beta', 'scripts'));
  await fs.writeFile(path.join(root, 'beta', 'scripts', 'run.sh'), 'echo hi');

  expect(await manageAideSkill(root, 'disable', 'alpha', trash)).toBe('done');

  expect(await listManagedAideSkills(root, loadDisabledAideSkills())).toEqual([
    { description: 'about alpha', enabled: false, hasOtherFiles: false, name: 'alpha' },
    { description: 'about beta', enabled: true, hasOtherFiles: true, name: 'beta' }
  ]);
  expect((await loadAideSkillCatalog(root, loadDisabledAideSkills())).skills.map((skill) => skill.name)).toEqual(['beta']);

  await manageAideSkill(root, 'enable', 'alpha', trash);
  expect(loadDisabledAideSkills().size).toBe(0);
});

it('moves a deleted skill to the trash and forgets its switch, but never follows a link', async () => {
  await writeSkill('alpha');
  await manageAideSkill(root, 'disable', 'alpha', trash);
  expect(await manageAideSkill(root, 'delete', 'alpha', trash)).toBe('done');
  expect(trash).toHaveBeenCalledTimes(1);
  expect(await fs.readdir(root)).toEqual([]);
  expect(loadDisabledAideSkills().size).toBe(0);

  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-aide-manage-out-'));
  try {
    await fs.symlink(outside, path.join(root, 'linked'), 'junction');
    expect(await manageAideSkill(root, 'delete', 'linked', trash)).toBe('unsafe');
    expect(trash).toHaveBeenCalledTimes(1);
  } finally {
    await fs.rm(outside, { force: true, recursive: true });
  }
});

it('refuses unusable names', async () => {
  expect(await manageAideSkill(root, 'delete', '../x', trash)).toBe('unsafe');
  expect(await manageAideSkill(root, 'disable', 'A B', trash)).toBe('unsafe');
});
