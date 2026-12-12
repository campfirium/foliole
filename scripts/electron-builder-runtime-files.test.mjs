// @vitest-environment node

import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { copyCliScripts } from './macos/prepare-foliole-cli.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const builderConfigPath = resolve(__dirname, '../electron/builder.json');
const require = createRequire(import.meta.url);
const builderRequire = createRequire(require.resolve('electron-builder/package.json'));
// Exercise the file matcher shipped by our declared electron-builder dependency.
const { FileMatcher } = builderRequire('app-builder-lib/out/fileMatcher.js');

async function readBuilderConfig() {
  const source = await readFile(builderConfigPath, 'utf8');
  return JSON.parse(source);
}

describe('electron-builder runtime file coverage', () => {
  it('loads and uses document preparation dependencies from the selected package contents', async () => {
    const root = resolve(__dirname, '..');
    const artifactRoot = resolve(root, '.tmp/artifacts');
    await mkdir(artifactRoot, { recursive: true });
    const packagedRoot = await mkdtemp(resolve(artifactRoot, 'document-package-'));
    try {
      const config = await readBuilderConfig();
      const selected = new FileMatcher(root, packagedRoot, value => value, config.files).createFilter();
      for (const name of ['documentPreparation', 'documentRetentionCache']) {
        const target = resolve(root, `dist/src/shared/lib/documents/${name}.js`);
        if (!selected(target, { isDirectory: () => false })) continue;
        const source = await readFile(resolve(root, `src/shared/lib/documents/${name}.ts`), 'utf8');
        const output = ts.transpileModule(source, {
          compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
        }).outputText;
        const destination = resolve(packagedRoot, `dist/src/shared/lib/documents/${name}.js`);
        await mkdir(dirname(destination), { recursive: true });
        await writeFile(destination, output);
      }
      await writeFile(resolve(packagedRoot, 'package.json'), '{"type":"module"}');
      const probe = `
        import { DocumentPreparationQueue } from './dist/src/shared/lib/documents/documentPreparation.js';
        import { DocumentRetentionCache } from './dist/src/shared/lib/documents/documentRetentionCache.js';
        const cache = new DocumentRetentionCache(1, 1024, 1024, value => value.length);
        await new Promise(resolve => {
          const queue = new DocumentPreparationQueue(() => false, async key => {
            cache.set(key, 'prepared'); resolve();
          });
          queue.request(['next']);
        });
        if (cache.get('next') !== 'prepared') throw new Error('Document was not prepared');
      `;
      const result = spawnSync(process.execPath, ['--input-type=module', '-e', probe], {
        cwd: packagedRoot, encoding: 'utf8', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 10_000
      });
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
    } finally {
      await rm(packagedRoot, { recursive: true, force: true });
    }
  });

  it('omits test code and fixtures while keeping runtime hooks and workers', async () => {
    const config = await readBuilderConfig();
    const root = resolve(__dirname, '..');
    const matches = new FileMatcher(root, root, value => value, config.files).createFilter();
    const included = file => matches(resolve(root, 'dist', file), { isDirectory: () => false });
    const excluded = [
      'electron/database/nodeSqlite.testSupport.js',
      'electron/attachments/imageAddressMigrationTestSupport.js',
      'electron/database/editorHandoff.test-support.js',
      'electron/ipc/commands.window-and-utility.test.fixtures.js',
      'electron/sync/desktopFramedSyncTwoProcess.fixture.js',
      'electron/sync/desktopFramedSyncTwoProcessFaultProxy.js',
      'electron/database/databaseTestWorkspace.js',
      'electron/agentControl/agentControlTestServer.js',
      'lib/platform/fixtures/canonical-attachment-preflight-corpus.json',
      'lib/platform/syncAcceptanceSnapshotFixtures.js',
      'lib/platform/iosSyncPackAcceptanceContract.js',
      'lib/core/example.testsupport.js',
      'lib/core/example-testsupport.js',
      'lib/core/example.testSupport.js',
      'lib/core/exampleTestSupport.js',
      'lib/core/example.test.js'
    ];
    expect(excluded.filter(included)).toEqual([]);
    for (const file of [
      'electron/main.js', 'electron/hiddenNativeDesktopTest.js', 'electron/globalCapturePanelTestHook.js',
      'electron/sync/testWebDavRelayConnection.js', 'electron/database/sqliteFileWorker.js',
      'lib/core/localization/appLocaleManifest.json'
    ]) expect(included(file), file).toBe(true);
  });

  it('packages shared config files imported by the Electron main process', async () => {
    const config = await readBuilderConfig();

    expect(config.files).toContain('dist/src/shared/config/**/*');
  });

  it('packages the Agent Control registry for both Electron and the public CLI', async () => {
    const config = await readBuilderConfig();

    expect(config.files).toContain('dist/scripts/agent-control/foliole-agent-routes.mjs');
    expect(config.files).toContain('dist/scripts/agent-control/foliole-agent-runtime-paths.mjs');
    const resource = config.extraResources.find(item => item.to === 'scripts/agent-control');
    const source = resolve(resource.from);
    const matches = new FileMatcher(source, resource.to, value => value, resource.filter ?? ['**/*']).createFilter();
    const selected = (await readdir(source)).filter(file => matches(resolve(source, file), { isDirectory: () => false }));
    await mkdir(resolve('.tmp/artifacts'), { recursive: true });
    const resources = await mkdtemp(resolve('.tmp/artifacts/cli-package-'));
    try {
      await copyCliScripts(resources);
      const cli = resolve(resources, resource.to);
      const copied = await readdir(cli);
      expect(copied.sort()).toEqual(selected.sort());
      expect(copied.filter(file => /\.test\.|-online-smoke/u.test(file))).toEqual([]);
      expect(copied).toContain('foliole-agent-entry.cjs');
      const help = spawnSync(process.execPath, ['foliole-agent.mjs', '--help'], {
        cwd: cli, encoding: 'utf8', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
      });
      expect(help.status, help.stderr).toBe(0);
      expect(help.stdout).toContain('foliole');
    } finally {
      await rm(resources, { recursive: true, force: true });
    }
    expect(config.extraFiles).toContainEqual({ from: 'build/cli', to: 'bin' });
  });

  it('lists every module the packaged CLI imports in the Agent Control resource filter', async () => {
    const config = await readBuilderConfig();
    const resource = config.extraResources.find(item => item.to === 'scripts/agent-control');
    const source = resolve(resource.from);
    const reached = new Set();
    const pending = ['foliole-agent.mjs', 'foliole-agent-entry.cjs'];
    while (pending.length) {
      const file = pending.pop();
      if (reached.has(file)) continue;
      reached.add(file);
      const code = await readFile(resolve(source, file), 'utf8');
      for (const [, specifier] of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/gu)) {
        // The resource copies only this directory, so a CLI import must stay inside it.
        expect(specifier, `${file} imports ${specifier}`).toMatch(/^\.\/[^/]+$/u);
        pending.push(specifier.slice(2));
      }
    }
    expect([...reached].filter(file => !resource.filter.includes(file))).toEqual([]);
  });
});
