import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const electronMocks = vi.hoisted(() => ({
  showOpenDialog: vi.fn(),
  stopAccess: vi.fn(),
  appPath: '',
  userData: '',
  userPath: ''
}));

vi.mock('electron', () => ({
  app: {
    get isPackaged() { return true; },
    getAppPath: () => electronMocks.appPath,
    getPath: () => electronMocks.userData,
    startAccessingSecurityScopedResource: () => electronMocks.stopAccess
  },
  dialog: { showOpenDialog: electronMocks.showOpenDialog }
}));

vi.mock('node:child_process', () => ({
  execFile: (_file: string, _args: string[], _options: object,
    done: (error: null, output: { stdout: string }) => void) => done(null, { stdout: electronMocks.userPath })
}));

import {
  inspectFolioleCliInstallation,
  resolvePackagedFolioleCliPath,
  runFolioleCliInstallAction
} from './folioleCliInstallation.js';

const roots: string[] = [];
let originalPlatform: PropertyDescriptor | undefined;
const originalExecPath = process.execPath;

beforeEach(() => {
  originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { configurable: true, value: 'darwin' });
  Object.defineProperty(process, 'mas', { configurable: true, value: true });
  electronMocks.showOpenDialog.mockReset();
  electronMocks.stopAccess.mockReset();
});

afterEach(async () => {
  Reflect.deleteProperty(process, 'mas');
  Reflect.deleteProperty(process, 'resourcesPath');
  if (originalPlatform) Object.defineProperty(process, 'platform', originalPlatform);
  Object.defineProperty(process, 'execPath', { configurable: true, value: originalExecPath });
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { force: true, recursive: true })));
});

async function preparePackagedRuntime(name = 'current') {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `foliole-cli-${name}-`));
  roots.push(root);
  const resources = path.join(root, 'Foliole.app/Contents/Resources');
  const target = resolvePackagedFolioleCliPath(resources);
  electronMocks.userData = path.join(root, 'user-data');
  Object.defineProperty(process, 'resourcesPath', { configurable: true, value: resources });
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, '#!/bin/sh\n');
  await fs.chmod(target, 0o755);
  return { root, target };
}

it('resolves the public command inside the packaged CLI wrapper', () => {
  expect(resolvePackagedFolioleCliPath('/Applications/Foliole.app/Contents/Resources')).toBe(
    '/Applications/Foliole.app/Contents/Helpers/Foliole CLI.app/Contents/MacOS/foliole'
  );
});

it('reports the DEB-managed Linux command without performing install actions', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-linux-cli-'));
  roots.push(root);
  Object.defineProperty(process, 'platform', { configurable: true, value: 'linux' });

  await expect(runFolioleCliInstallAction('install', null)).resolves.toMatchObject({
    commandPath: '/usr/bin/foliole', packageManaged: true, status: 'not_installed'
  });
  expect(electronMocks.showOpenDialog).not.toHaveBeenCalled();
});

it('distinguishes installed, moved, and conflicting commands without overwriting them', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-cli-install-'));
  roots.push(directory);
  const commandPath = path.join(directory, 'foliole');
  const oldTarget = path.join(directory, 'old-cli');
  const currentTarget = path.join(directory, 'current-cli');
  const receipt = { bookmark: 'bookmark', directory, target: oldTarget };

  await fs.symlink(currentTarget, commandPath);
  await expect(inspectFolioleCliInstallation(receipt, currentTarget)).resolves.toMatchObject({ status: 'installed' });
  await fs.unlink(commandPath);
  await fs.symlink(oldTarget, commandPath);
  await expect(inspectFolioleCliInstallation(receipt, currentTarget)).resolves.toMatchObject({ status: 'repair_required' });
  await fs.unlink(commandPath);
  await fs.writeFile(commandPath, 'third party');
  await expect(inspectFolioleCliInstallation(receipt, currentTarget)).resolves.toMatchObject({
    error: 'conflict', status: 'conflict'
  });
});

it('cancels without writing and installs idempotently with an atomic receipt', async () => {
  const { root, target } = await preparePackagedRuntime();
  const directory = path.join(root, 'bin');
  await fs.mkdir(directory);
  electronMocks.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] });
  await expect(runFolioleCliInstallAction('install', null)).resolves.toMatchObject({ status: 'cancelled' });

  electronMocks.showOpenDialog.mockResolvedValue({
    bookmarks: ['bookmark'], canceled: false, filePaths: [directory]
  });
  await expect(runFolioleCliInstallAction('install', null)).resolves.toMatchObject({ status: 'installed' });
  await expect(runFolioleCliInstallAction('install', null)).resolves.toMatchObject({ status: 'installed' });
  expect(await fs.readlink(path.join(directory, 'foliole'))).toBe(target);
  const receipt = JSON.parse(await fs.readFile(
    path.join(electronMocks.userData, 'foliole-cli-installation.json'), 'utf8'
  ));
  expect(receipt).toEqual({ bookmark: 'bookmark', directory, target });
  await expect(fs.access(path.join(electronMocks.userData, 'foliole-cli-installation.json.tmp'))).rejects.toThrow();
  expect(electronMocks.stopAccess).toHaveBeenCalledTimes(2);
});

it('restores status after restart and protects a third-party replacement during removal', async () => {
  const { root } = await preparePackagedRuntime();
  const directory = path.join(root, 'bin');
  const commandPath = path.join(directory, 'foliole');
  await fs.mkdir(directory);
  electronMocks.showOpenDialog.mockResolvedValue({
    bookmarks: ['bookmark'], canceled: false, filePaths: [directory]
  });
  await runFolioleCliInstallAction('install', null);
  await expect(runFolioleCliInstallAction('status', null)).resolves.toMatchObject({ status: 'installed' });

  await fs.unlink(commandPath);
  await fs.writeFile(commandPath, 'third party');
  await expect(runFolioleCliInstallAction('remove', null)).resolves.toMatchObject({ status: 'conflict' });
  await expect(fs.readFile(commandPath, 'utf8')).resolves.toBe('third party');
});

it('repairs the managed link after the packaged app moves and then removes it', async () => {
  const first = await preparePackagedRuntime('first');
  const directory = path.join(first.root, 'bin');
  await fs.mkdir(directory);
  electronMocks.showOpenDialog.mockResolvedValue({
    bookmarks: ['bookmark'], canceled: false, filePaths: [directory]
  });
  await runFolioleCliInstallAction('install', null);
  const stableUserData = electronMocks.userData;
  const second = await preparePackagedRuntime('second');
  electronMocks.userData = stableUserData;

  await expect(runFolioleCliInstallAction('status', null)).resolves.toMatchObject({ status: 'repair_required' });
  await expect(runFolioleCliInstallAction('repair', null)).resolves.toMatchObject({ status: 'installed' });
  expect(await fs.readlink(path.join(directory, 'foliole'))).toBe(second.target);
  await expect(runFolioleCliInstallAction('remove', null)).resolves.toMatchObject({ status: 'not_installed' });
  await expect(fs.access(path.join(directory, 'foliole'))).rejects.toThrow();
});

async function prepareWindowsRuntime(channel: string) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-cli-windows-'));
  roots.push(root);
  Object.defineProperty(process, 'platform', { configurable: true, value: 'win32' });
  Object.defineProperty(process, 'execPath', { configurable: true, value: path.join(root, 'Foliole.exe') });
  electronMocks.appPath = root;
  await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ folioleBuildChannel: channel }));
  const bin = path.join(root, 'bin');
  await fs.mkdir(bin);
  await fs.writeFile(path.join(bin, 'foliole.cmd'), '@echo off\n');
  return bin;
}

it('reports the command added by the Windows installer', async () => {
  const bin = await prepareWindowsRuntime('github');
  electronMocks.userPath = `C:\\Tools;${bin.toUpperCase()}\\\r\n`;

  expect(await runFolioleCliInstallAction('status', null)).toMatchObject({ packageManaged: true, status: 'installed' });
});

it('reports a missing Windows PATH entry as not installed', async () => {
  await prepareWindowsRuntime('github');
  electronMocks.userPath = 'C:\\Tools';

  expect(await runFolioleCliInstallAction('status', null)).toMatchObject({ packageManaged: true, status: 'not_installed' });
});

it('keeps Windows builds without the CLI installer step unavailable', async () => {
  await prepareWindowsRuntime('internal');

  expect(await runFolioleCliInstallAction('status', null)).toMatchObject({ status: 'unavailable' });
});
